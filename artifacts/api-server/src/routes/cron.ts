import { Router } from "express";
import crypto from "node:crypto";
import { runWeeklyMonitoring } from "../lib/monitoring-alerts";
import { logger } from "../lib/logger";

const router = Router();

function safeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// GET /api/cron/weekly-monitor
// Called automatically by Vercel Cron every Monday at 08:00 UTC.
// Fails closed if CRON_SECRET is unset in production; never trusts
// client-spoofable headers alone.
router.get("/cron/weekly-monitor", async (req, res): Promise<void> => {
  const cronSecret = process.env["CRON_SECRET"]?.trim();
  const authHeader = typeof req.headers["authorization"] === "string" ? req.headers["authorization"].trim() : "";

  if (!cronSecret) {
    logger.warn("Blocked weekly-monitor cron trigger because CRON_SECRET is not configured");
    res.status(503).json({ error: "Scheduled monitoring trigger is not configured." });
    return;
  }

  if (!safeTokenMatch(authHeader, `Bearer ${cronSecret}`)) {
    logger.warn({ ip: req.socket.remoteAddress }, "Rejected unauthorized cron trigger attempt");
    res.status(401).json({ error: "Unauthorized cron trigger." });
    return;
  }

  res.setHeader("Cache-Control", "no-store");
  try {
    const summary = await runWeeklyMonitoring();
    res.json({
      ok: true,
      ranAt: new Date().toISOString(),
      ...summary,
    });
  } catch (err) {
    logger.error({ err }, "Weekly monitoring cron failed");
    res.status(500).json({ error: "Weekly monitoring run failed." });
  }
});

export default router;
