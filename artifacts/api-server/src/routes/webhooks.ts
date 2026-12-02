import { Router } from "express";
import { z } from "zod";
import { rateLimit } from "../middlewares/rate-limit";
import { recordAuditEvent } from "../lib/audit-log";
import {
  deliverWebhookPayload,
  getWorkspaceWebhook,
  isSafeWebhookUrl,
  upsertWorkspaceWebhook,
} from "../lib/workspace-webhooks";

const router = Router();

const webhookBody = z.object({
  webhookUrl: z
    .string()
    .trim()
    .max(500)
    .refine(isSafeWebhookUrl, "Webhook URL must be a valid public HTTPS address.")
    .default(""),
  enabled: z.boolean().default(false),
  notifyOnMonitoring: z.boolean().default(true),
  notifyOnHighFindings: z.boolean().default(true),
});

router.get("/settings/webhooks", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  res.json(await getWorkspaceWebhook(req.user!.sub));
});

router.put("/settings/webhooks", rateLimit(15, 60_000), async (req, res): Promise<void> => {
  const parsed = webhookBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid webhook settings." });
    return;
  }
  const updated = await upsertWorkspaceWebhook(req.user!.sub, parsed.data);
  await recordAuditEvent({
    userId: req.user!.sub,
    type: "webhook_updated",
    title: parsed.data.enabled ? "Alert webhook enabled" : "Alert webhook updated",
    description: parsed.data.webhookUrl
      ? "Workspace alert webhook configuration was updated."
      : "Workspace alert webhook URL was cleared.",
    req,
  });
  res.json(updated);
});

router.post("/settings/webhooks/test", rateLimit(5, 60_000), async (req, res): Promise<void> => {
  const cfg = await getWorkspaceWebhook(req.user!.sub);
  const url = typeof req.body?.webhookUrl === "string" && req.body.webhookUrl.trim()
    ? req.body.webhookUrl.trim()
    : cfg.webhookUrl;

  if (!url) {
    res.status(400).json({ error: "Save a webhook URL first before sending a test alert." });
    return;
  }

  // Enforce the exact same SSRF / public-HTTPS guard on ad-hoc test URLs.
  if (!isSafeWebhookUrl(url)) {
    res.status(400).json({ error: "Webhook URL must be a valid public HTTPS address." });
    return;
  }

  const delivery = await deliverWebhookPayload(url, {
    title: "Test Alert Connected",
    summary: "Your ARDI SEC alert webhook is working. Future weekly monitoring changes will appear here.",
    severity: "info",
    source: "test",
  });

  await recordAuditEvent({
    userId: req.user!.sub,
    type: "webhook_tested",
    title: delivery.delivered ? "Alert webhook test succeeded" : "Alert webhook test failed",
    description: delivery.delivered
      ? "A test alert was delivered to the configured HTTPS webhook."
      : "The configured webhook rejected or did not accept the test alert.",
    severity: delivery.delivered ? "info" : "low",
    req,
  });

  if (!delivery.delivered) {
    res.status(502).json({ error: "Webhook endpoint rejected the test alert." });
    return;
  }
  res.json({ delivered: true, status: delivery.status });
});

export default router;
