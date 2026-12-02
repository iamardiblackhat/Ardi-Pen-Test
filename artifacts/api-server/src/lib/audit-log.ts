import type { Request } from "express";
import { db, activityTable } from "@workspace/db";
import { logger } from "./logger";

export type AuditSeverity = "info" | "low" | "medium" | "high" | "critical";

export interface AuditEventInput {
  userId: number;
  type: string;
  title: string;
  description: string;
  severity?: AuditSeverity;
  req?: Request;
  meta?: Record<string, string | number | boolean | null | undefined>;
}

function extractClientIp(req?: Request): string {
  if (!req) return "system";
  if (process.env["TRUST_PROXY"] === "true") {
    const xff = req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.length > 0) {
      return xff.split(",")[0]!.trim().slice(0, 64);
    }
  }
  return (req.socket?.remoteAddress ?? "unknown").slice(0, 64);
}

/**
 * Records a structured security audit event both to the database activity log
 * (strictly scoped to the owning tenant) and to structured server logs.
 * Never throws so an audit write hiccup cannot break a valid response, while
 * always logging write failures for operators.
 */
export async function recordAuditEvent(input: AuditEventInput): Promise<void> {
  const severity = input.severity ?? "info";
  const ip = extractClientIp(input.req);
  const path = input.req ? `${input.req.method} ${input.req.originalUrl || reqPath(input.req)}` : "internal";

  logger.info(
    {
      audit: true,
      userId: input.userId,
      eventType: input.type,
      severity,
      ip,
      path,
      ...(input.meta ?? {}),
    },
    input.title,
  );

  try {
    await db.insert(activityTable).values({
      userId: input.userId,
      type: input.type.slice(0, 64),
      title: input.title.slice(0, 180),
      description: input.description.slice(0, 500),
      severity,
    });
  } catch (err) {
    logger.error({ err, eventType: input.type, userId: input.userId }, "Failed to persist audit event");
  }
}

function reqPath(req: Request): string {
  return `${req.baseUrl || ""}${req.path || ""}`;
}

/**
 * Converts a Zod error into a clean, single-sentence user-facing message
 * without leaking internal schema structures or stack traces.
 */
export function safeValidationMessage(
  error: { issues?: Array<{ message?: string; path?: ReadonlyArray<PropertyKey> }> },
  fallback = "Invalid request parameters.",
): string {
  const first = error.issues?.[0];
  if (!first?.message) return fallback;
  const field = first.path && first.path.length > 0 ? `${first.path.map(String).join(".")}: ` : "";
  const msg = `${field}${first.message}`.replace(/[\r\n]+/g, " ").trim();
  return msg.slice(0, 180) || fallback;
}
