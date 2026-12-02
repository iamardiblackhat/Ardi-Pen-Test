import { Router } from "express";
import { startScan, cancelScan } from "../lib/scan-runner";
import { db, scansTable, assetsTable, findingsTable } from "@workspace/db";
import { and, desc, eq, lt } from "drizzle-orm";
import { rateLimit } from "../middlewares/rate-limit";
import { recordAuditEvent, safeValidationMessage } from "../lib/audit-log";
import {
  GetScansResponse,
  CreateScanBody,
  CreateScanResponse,
  GetScanParams,
  GetScanResponse,
  StartScanParams,
  StartScanResponse,
  StopScanParams,
  StopScanResponse,
  GetScanFindingsParams,
  GetScanFindingsResponse,
} from "@workspace/api-zod";

const router = Router();

async function serializeScan(s: typeof scansTable.$inferSelect) {
  const asset = await db
    .select({ name: assetsTable.name })
    .from(assetsTable)
    .where(and(eq(assetsTable.id, s.assetId), eq(assetsTable.userId, s.userId)));
  return {
    id: s.id,
    name: s.name,
    type: s.type,
    status: s.status,
    assetId: s.assetId,
    assetName: asset[0]?.name ?? "Unknown",
    progress: s.progress,
    startedAt: s.startedAt?.toISOString() ?? null,
    completedAt: s.completedAt?.toISOString() ?? null,
    findingsCount: s.findingsCount,
    criticalCount: s.criticalCount,
    highCount: s.highCount,
    duration: s.duration ?? null,
    createdAt: s.createdAt.toISOString(),
  };
}

// GET /api/scans
router.get("/scans", async (req, res): Promise<void> => {
  const scans = await db
    .select()
    .from(scansTable)
    .where(eq(scansTable.userId, req.user!.sub))
    .orderBy(scansTable.createdAt);
  const serialized = await Promise.all(scans.map(serializeScan));
  res.json(GetScansResponse.parse(serialized));
});

// POST /api/scans
router.post("/scans", rateLimit(10, 60_000), async (req, res): Promise<void> => {
  const parsed = CreateScanBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: safeValidationMessage(parsed.error, "Invalid scan parameters.") });
    return;
  }
  // Without this check a bad (or someone else's) assetId creates a scan that
  // fails silently: startScan() throws "Asset not found" and the row is
  // stuck at "pending" forever with no error surfaced anywhere.
  const [asset] = await db
    .select({ id: assetsTable.id })
    .from(assetsTable)
    .where(
      and(
        eq(assetsTable.id, parsed.data.assetId),
        eq(assetsTable.userId, req.user!.sub),
      ),
    );
  if (!asset) {
    res.status(400).json({ error: `No asset with ID ${parsed.data.assetId}.` });
    return;
  }
  const [scan] = await db
    .insert(scansTable)
    .values({
      userId: req.user!.sub,
      name: parsed.data.name,
      type: parsed.data.type,
      assetId: parsed.data.assetId,
    })
    .returning();
  res.status(201).json(CreateScanResponse.parse(await serializeScan(scan)));
});

// GET /api/scans/:id
router.get("/scans/:id", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = GetScanParams.safeParse({ id: parseInt(rawId, 10) });
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [scan] = await db
    .select()
    .from(scansTable)
    .where(
      and(
        eq(scansTable.id, parsed.data.id),
        eq(scansTable.userId, req.user!.sub),
      ),
    );
  if (!scan) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(GetScanResponse.parse(await serializeScan(scan)));
});

// POST /api/scans/:id/start
router.post("/scans/:id/start", rateLimit(6, 60_000), async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = StartScanParams.safeParse({ id: parseInt(rawId, 10) });
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  if (req.body && req.body.confirmAuthorization === false) {
    res.status(400).json({ error: "Authorised scope and Rules of Engagement must be confirmed before starting a scan." });
    return;
  }
  const [existing] = await db
    .select()
    .from(scansTable)
    .where(
      and(
        eq(scansTable.id, parsed.data.id),
        eq(scansTable.userId, req.user!.sub),
      ),
    );
  if (!existing) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  // Verify the linked target asset is still owned by this tenant and in scope.
  const [scopedAsset] = await db
    .select({ id: assetsTable.id, name: assetsTable.name, target: assetsTable.target })
    .from(assetsTable)
    .where(and(eq(assetsTable.id, existing.assetId), eq(assetsTable.userId, req.user!.sub)));
  if (!scopedAsset) {
    res.status(400).json({ error: "Target asset is no longer in authorised scope." });
    return;
  }

  if (existing.status === "running") {
    res.status(409).json({ error: "Scan is already running." });
    return;
  }

  // Actually launch the scanner. This spawns nmap/nuclei (or native serverless
  // checks on Vercel) against the asset's target and writes real findings.
  const result = startScan(parsed.data.id);
  if (!result.started) {
    res.status(409).json({ error: result.reason ?? "Could not start scan." });
    return;
  }

  const roeRef = typeof req.body?.roeReference === "string" ? req.body.roeReference.trim().slice(0, 120) : "";
  await recordAuditEvent({
    userId: req.user!.sub,
    type: "scan_started",
    title: `Scan started: ${existing.name}`,
    description: `Authorised ${existing.type} scan launched against ${scopedAsset.target}${roeRef ? ` (ROE: ${roeRef})` : ""}.`,
    severity: "info",
    req,
    meta: { scanId: existing.id, assetId: scopedAsset.id, scanType: existing.type },
  });

  // On Vercel serverless functions, the container freezes once the HTTP response
  // is sent. Await completion so the scan finishes and persists findings.
  if (process.env.VERCEL === "1" && result.completion) {
    await result.completion;
  }

  const [scan] = await db
    .select()
    .from(scansTable)
    .where(and(eq(scansTable.id, parsed.data.id), eq(scansTable.userId, req.user!.sub)));
  res.json(StartScanResponse.parse(await serializeScan(scan!)));
});

// POST /api/scans/:id/stop
router.post("/scans/:id/stop", rateLimit(20, 60_000), async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = StopScanParams.safeParse({ id: parseInt(rawId, 10) });
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  // Signal the running scanner to abort. If nothing is in flight (e.g. after
  // a restart) fall through and mark the row stopped anyway, so the UI never
  // strands on a scan that no longer exists.
  const [ownedScan] = await db
    .select({ id: scansTable.id, name: scansTable.name })
    .from(scansTable)
    .where(
      and(
        eq(scansTable.id, parsed.data.id),
        eq(scansTable.userId, req.user!.sub),
      ),
    );
  if (!ownedScan) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  cancelScan(ownedScan.id);

  const [scan] = await db
    .update(scansTable)
    .set({ status: "stopped", completedAt: new Date() })
    .where(
      and(
        eq(scansTable.id, parsed.data.id),
        eq(scansTable.userId, req.user!.sub),
      ),
    )
    .returning();
  if (!scan) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await recordAuditEvent({
    userId: req.user!.sub,
    type: "scan_stopped",
    title: `Scan stopped: ${ownedScan.name}`,
    description: `Scan #${ownedScan.id} was manually stopped by the workspace operator.`,
    severity: "info",
    req,
    meta: { scanId: ownedScan.id },
  });
  res.json(StopScanResponse.parse(await serializeScan(scan)));
});

// GET /api/scans/:id/findings
router.get("/scans/:id/findings", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = GetScanFindingsParams.safeParse({ id: parseInt(rawId, 10) });
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [ownedScan] = await db.select({ id: scansTable.id }).from(scansTable).where(
    and(eq(scansTable.id, parsed.data.id), eq(scansTable.userId, req.user!.sub)),
  );
  if (!ownedScan) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const findings = await db
    .select()
    .from(findingsTable)
    .where(
      and(
        eq(findingsTable.scanId, parsed.data.id),
        eq(findingsTable.userId, req.user!.sub),
      ),
    );
  const assets = await db
    .select()
    .from(assetsTable)
    .where(eq(assetsTable.userId, req.user!.sub));
  const assetMap = new Map(assets.map((a) => [a.id, a.name]));
  const serialized = findings.map((f) => ({
    id: f.id,
    title: f.title,
    severity: f.severity,
    status: f.status,
    category: f.category,
    assetId: f.assetId,
    assetName: assetMap.get(f.assetId) ?? "Unknown",
    scanId: f.scanId,
    cve: f.cve ?? null,
    cvss: f.cvss ?? null,
    mitreId: f.mitreId,
    mitreTactic: f.mitreTactic,
    mitreTechnique: f.mitreTechnique,
    description: f.description,
    remediation: f.remediation,
    evidence: f.evidence ?? null,
    notes: f.notes ?? null,
    resolvedAt: f.resolvedAt?.toISOString() ?? null,
    createdAt: f.createdAt.toISOString(),
  }));
  res.json(GetScanFindingsResponse.parse(serialized));
});

// GET /api/scans/:id/diff — compares this scan against the previous completed scan on the same target.
router.get("/scans/:id/diff", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [currentScan] = await db
    .select()
    .from(scansTable)
    .where(and(eq(scansTable.id, id), eq(scansTable.userId, req.user!.sub)));
  if (!currentScan) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const [previousScan] = await db
    .select()
    .from(scansTable)
    .where(
      and(
        eq(scansTable.userId, req.user!.sub),
        eq(scansTable.assetId, currentScan.assetId),
        eq(scansTable.status, "completed"),
        lt(scansTable.id, currentScan.id),
      ),
    )
    .orderBy(desc(scansTable.id))
    .limit(1);

  if (!previousScan) {
    res.json({
      hasPrevious: false,
      previousScan: null,
      newFindings: [],
      fixedFindings: [],
      unchangedCount: currentScan.findingsCount,
    });
    return;
  }

  const [currentFindings, previousFindings] = await Promise.all([
    db
      .select()
      .from(findingsTable)
      .where(and(eq(findingsTable.scanId, currentScan.id), eq(findingsTable.userId, req.user!.sub))),
    db
      .select()
      .from(findingsTable)
      .where(and(eq(findingsTable.scanId, previousScan.id), eq(findingsTable.userId, req.user!.sub))),
  ]);

  const keyFor = (f: { title: string; category: string }) =>
    `${f.category.toLowerCase()}::${f.title.toLowerCase()}`;
  const prevKeys = new Set(previousFindings.map(keyFor));
  const currKeys = new Set(currentFindings.map(keyFor));

  const newFindings = currentFindings
    .filter((f) => !prevKeys.has(keyFor(f)))
    .map((f) => ({ id: f.id, title: f.title, severity: f.severity, category: f.category }));
  const fixedFindings = previousFindings
    .filter((f) => !currKeys.has(keyFor(f)))
    .map((f) => ({ id: f.id, title: f.title, severity: f.severity, category: f.category }));
  const unchangedCount = currentFindings.length - newFindings.length;

  res.json({
    hasPrevious: true,
    previousScan: {
      id: previousScan.id,
      name: previousScan.name,
      completedAt: previousScan.completedAt?.toISOString() ?? null,
      findingsCount: previousScan.findingsCount,
    },
    newFindings,
    fixedFindings,
    unchangedCount,
  });
});

export default router;
