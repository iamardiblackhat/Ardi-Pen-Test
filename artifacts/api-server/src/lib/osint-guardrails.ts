import net from "node:net";

export const OSINT_PURPOSES = [
  "due_diligence",
  "threat_research",
  "incident_triage",
  "asset_monitoring",
  "authorised_assessment",
] as const;

export type OsintPurpose = (typeof OSINT_PURPOSES)[number];

export function parseOsintPurpose(raw: unknown): OsintPurpose {
  const val = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if ((OSINT_PURPOSES as readonly string[]).includes(val)) {
    return val as OsintPurpose;
  }
  return "threat_research";
}

function isPrivateOrReservedHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (
    lower === "localhost" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".localhost") ||
    lower === "0.0.0.0" ||
    lower === "::1"
  ) {
    return true;
  }
  if (net.isIPv4(lower)) {
    const parts = lower.split(".").map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  }
  return false;
}

/**
 * Validates that an OSINT target is a well-formed public domain name and
 * rejects private, loopback, link-local, or internal hostnames.
 */
export function validatePublicOsintDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "");
  if (!cleaned || cleaned.length > 253) return null;
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(cleaned)) {
    return null;
  }
  if (isPrivateOrReservedHost(cleaned)) return null;
  return cleaned;
}

const SECRET_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, replacement: "$1[REDACTED_TOKEN]" },
  { pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, replacement: "[REDACTED_JWT]" },
  { pattern: /\b(?:sk-proj-|sk-live-|sk-test-|sk-|AIza|gsk_|ghp_|gho_|xoxb-|xoxp-|ardi_)[A-Za-z0-9_-]{12,}\b/g, replacement: "[REDACTED_API_KEY]" },
  { pattern: /\b(password|passwd|pwd|secret|api[_-]?key|access[_-]?token|private[_-]?key)\s*([:=])\s*["']?[^\s"',;]{4,}["']?/gi, replacement: "$1$2[REDACTED]" },
];

/**
 * Strips raw credentials, API keys, JWTs, and secret assignments from text
 * before any indicator, evidence snippet, or summary leaves tenant context.
 */
export function sanitizeIndicatorText(input: string): string {
  let out = input;
  for (const { pattern, replacement } of SECRET_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function sanitizeSharedEvidence(evidence: string | null | undefined): string | null {
  if (!evidence) return null;
  return sanitizeIndicatorText(evidence);
}
