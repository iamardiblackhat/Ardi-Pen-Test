import { Router } from "express";
import { db, activityTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";

const router = Router();

// GET /api/audit-log — Tenant-scoped immutable security audit trail for the signed-in workspace.
router.get("/audit-log", async (req, res): Promise<void> => {
  const rawLimit = typeof req.query["limit"] === "string" ? parseInt(req.query["limit"], 10) : 50;
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;

  const events = await db
    .select()
    .from(activityTable)
    .where(eq(activityTable.userId, req.user!.sub))
    .orderBy(desc(activityTable.createdAt))
    .limit(limit);

  res.setHeader("Cache-Control", "no-store");
  res.json({
    events: events.map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      description: e.description,
      severity: e.severity,
      createdAt: e.createdAt.toISOString(),
    })),
  });
});

export default router;
