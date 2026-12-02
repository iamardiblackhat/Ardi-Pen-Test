import { Router } from "express";
import { db, reportsTable, scansTable, assetsTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { rateLimit } from "../middlewares/rate-limit";
import { recordAuditEvent, safeValidationMessage } from "../lib/audit-log";
import {
  GetReportsResponse,
  CreateReportBody,
  CreateReportResponse,
  GetReportParams,
  GetReportResponse,
} from "@workspace/api-zod";
import {
  gatherReportData,
  renderIncidentHandoffJson,
  renderReportHtml,
  renderReportJson,
} from "../lib/report-generator";
import { createOrGetReportShare, revokeReportShares } from "../lib/report-shares";

const router = Router();

function serializeReport(r: typeof reportsTable.$inferSelect) {
  return {
    id: r.id,
    title: r.title,
    type: r.type,
    status: r.status,
    format: r.format,
    scanId: r.scanId ?? null,
    assetId: r.assetId ?? null,
    summary: r.summary ?? null,
    downloadUrl: r.downloadUrl ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

// GET /api/reports
router.get("/reports", async (req, res): Promise<void> => {
  const reports = await db.select().from(reportsTable).where(eq(reportsTable.userId, req.user!.sub)).orderBy(reportsTable.createdAt);
  res.json(GetReportsResponse.parse(reports.map(serializeReport)));
});

// POST /api/reports
router.post("/reports", rateLimit(15, 60_000), async (req, res): Promise<void> => {
  const parsed = CreateReportBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: safeValidationMessage(parsed.error, "Invalid report parameters.") });
    return;
  }

  // A report can reference a scan/asset the caller doesn't own — reject
  // rather than let it silently attach to someone else's data.
  if (parsed.data.scanId !== undefined) {
    const [scan] = await db.select({ id: scansTable.id }).from(scansTable).where(and(eq(scansTable.id, parsed.data.scanId), eq(scansTable.userId, req.user!.sub)));
    if (!scan) { res.status(400).json({ error: `No scan with ID ${parsed.data.scanId}.` }); return; }
  }
  if (parsed.data.assetId !== undefined) {
    const [asset] = await db.select({ id: assetsTable.id }).from(assetsTable).where(and(eq(assetsTable.id, parsed.data.assetId), eq(assetsTable.userId, req.user!.sub)));
    if (!asset) { res.status(400).json({ error: `No asset with ID ${parsed.data.assetId}.` }); return; }
  }

  const [report] = await db
    .insert(reportsTable)
    .values({
      userId: req.user!.sub,
      title: parsed.data.title,
      type: parsed.data.type,
      format: parsed.data.format,
      scanId: parsed.data.scanId ?? null,
      assetId: parsed.data.assetId ?? null,
      status: "ready",
      summary: `${parsed.data.type.charAt(0).toUpperCase() + parsed.data.type.slice(1)} report generated for ${parsed.data.title}`,
      downloadUrl: null,
    })
    .returning();

  // The download endpoint generates the file on demand from live findings, so
  // the URL is real the moment the row exists. Point at it now.
  const downloadUrl = `/api/reports/${report.id}/download`;
  await db.update(reportsTable).set({ downloadUrl }).where(eq(reportsTable.id, report.id));
  res.status(201).json(CreateReportResponse.parse(serializeReport({ ...report, downloadUrl })));
});

// GET /api/reports/:id/download — generate and stream the report from real data.
router.get("/reports/:id/download", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = GetReportParams.safeParse({ id: parseInt(rawId, 10) });
  if (!parsed.success) { res.status(400).json({ error: "Invalid id" }); return; }

  const [report] = await db.select().from(reportsTable).where(and(eq(reportsTable.id, parsed.data.id), eq(reportsTable.userId, req.user!.sub)));
  if (!report) { res.status(404).json({ error: "Not found" }); return; }

  const data = await gatherReportData(req.user!.sub, report);
  const slug = report.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || `report-${report.id}`;

  if (report.format === "json") {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${slug}.json"`);
    res.send(renderReportJson(data));
    return;
  }

  // Both "html" and legacy "pdf" rows are served as a self-contained,
  // print-ready HTML document (browsers save it to PDF via print).
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}.html"`);
  res.send(renderReportHtml(data));
});

// GET /api/reports/:id/incident-handoff — Timestamped, SHA-256 hashed evidence-preservation handoff bundle.
router.get("/reports/:id/incident-handoff", rateLimit(10, 60_000), async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = GetReportParams.safeParse({ id: parseInt(rawId, 10) });
  if (!parsed.success) { res.status(400).json({ error: "Invalid id" }); return; }

  const [report] = await db.select().from(reportsTable).where(and(eq(reportsTable.id, parsed.data.id), eq(reportsTable.userId, req.user!.sub)));
  if (!report) { res.status(404).json({ error: "Not found" }); return; }

  const data = await gatherReportData(req.user!.sub, report);
  const slug = report.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || `report-${report.id}`;

  await recordAuditEvent({
    userId: req.user!.sub,
    type: "incident_handoff_exported",
    title: `Incident handoff exported: ${report.title}`,
    description: `SHA-256 hashed incident & evidence-preservation handoff bundle exported for report #${report.id}.`,
    severity: "info",
    req,
    meta: { reportId: report.id },
  });

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="incident-handoff-${slug}.json"`);
  res.send(renderIncidentHandoffJson(data));
});

// POST /api/reports/:id/share — Create or retrieve a 14-day public read-only client link
router.post("/reports/:id/share", rateLimit(10, 60_000), async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = GetReportParams.safeParse({ id: parseInt(rawId, 10) });
  if (!parsed.success) { res.status(400).json({ error: "Invalid id" }); return; }

  const [report] = await db.select().from(reportsTable).where(and(eq(reportsTable.id, parsed.data.id), eq(reportsTable.userId, req.user!.sub)));
  if (!report) { res.status(404).json({ error: "Not found" }); return; }

  const share = await createOrGetReportShare(req.user!.sub, report.id, 14);
  await recordAuditEvent({
    userId: req.user!.sub,
    type: "report_shared",
    title: `Report share link created: ${report.title}`,
    description: `A 14-day read-only share link was created for report #${report.id}.`,
    severity: "info",
    req,
    meta: { reportId: report.id },
  });
  res.setHeader("Cache-Control", "no-store");
  res.json({
    token: share.token,
    sharePath: `/api/share/${share.token}`,
    expiresAt: share.expiresAt,
  });
});

// DELETE /api/reports/:id/share — Revoke all active public share links for this report
router.delete("/reports/:id/share", rateLimit(20, 60_000), async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = GetReportParams.safeParse({ id: parseInt(rawId, 10) });
  if (!parsed.success) { res.status(400).json({ error: "Invalid id" }); return; }

  const revokedCount = await revokeReportShares(req.user!.sub, parsed.data.id);
  if (revokedCount > 0) {
    await recordAuditEvent({
      userId: req.user!.sub,
      type: "report_share_revoked",
      title: `Report share link revoked (#${parsed.data.id})`,
      description: `${revokedCount} public share link(s) revoked for report #${parsed.data.id}.`,
      severity: "info",
      req,
      meta: { reportId: parsed.data.id, revokedCount },
    });
  }
  res.json({ revoked: revokedCount > 0, revokedCount });
});

// GET /api/reports/:id
router.get("/reports/:id", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const parsed = GetReportParams.safeParse({ id: parseInt(rawId, 10) });
  if (!parsed.success) { res.status(400).json({ error: "Invalid id" }); return; }
  const [report] = await db.select().from(reportsTable).where(and(eq(reportsTable.id, parsed.data.id), eq(reportsTable.userId, req.user!.sub)));
  if (!report) { res.status(404).json({ error: "Not found" }); return; }
  res.json(GetReportResponse.parse(serializeReport(report)));
});

export default router;
