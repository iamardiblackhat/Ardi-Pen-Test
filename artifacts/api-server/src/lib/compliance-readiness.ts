import crypto from "node:crypto";

export interface ComplianceControlTag {
  framework: "NIS2" | "ISO/IEC 27001:2022" | "DORA" | "OWASP LLM Top 10";
  controlId: string;
  controlTitle: string;
  rationale: string;
}

export interface ReadinessMappingResult {
  isAccreditedCertification: false;
  disclaimer: string;
  controls: ComplianceControlTag[];
}

export interface ExecutiveFindingSummary {
  priorityLabel: "Immediate" | "High Priority" | "Scheduled" | "Low Priority" | "Informational";
  recommendedTimeframe: string;
  businessImpact: string;
  plainLanguageSummary: string;
}

export const READINESS_DISCLAIMER =
  "Readiness mapping only: links technical findings to relevant NIS2, ISO/IEC 27001:2022, DORA, and OWASP LLM Top 10 preparation controls. It does not constitute accredited third-party certification, licensed auditing, or legal compliance attestation.";

export function buildExecutiveSummary(finding: {
  title: string;
  severity: string;
  category: string;
}): ExecutiveFindingSummary {
  const sev = finding.severity.toLowerCase();
  const cat = finding.category.toLowerCase();

  const priorityBySeverity: Record<string, { priorityLabel: ExecutiveFindingSummary["priorityLabel"]; recommendedTimeframe: string; businessImpact: string }> = {
    critical: {
      priorityLabel: "Immediate",
      recommendedTimeframe: "Within 24 hours",
      businessImpact: "High risk of unauthorised access, data exposure, or service disruption if left unaddressed.",
    },
    high: {
      priorityLabel: "High Priority",
      recommendedTimeframe: "Within 72 hours",
      businessImpact: "Material security weakness that attackers can exploit to gain footholds or expose sensitive data.",
    },
    medium: {
      priorityLabel: "Scheduled",
      recommendedTimeframe: "Within 14 days",
      businessImpact: "Moderate exposure that weakens defence-in-depth and increases operational or compliance risk.",
    },
    low: {
      priorityLabel: "Low Priority",
      recommendedTimeframe: "Within 30 days",
      businessImpact: "Minor hardening gap with limited standalone impact; best addressed in routine maintenance.",
    },
  };

  const tier = priorityBySeverity[sev] ?? {
    priorityLabel: "Informational" as const,
    recommendedTimeframe: "Review as needed",
    businessImpact: "Informational observation recorded for visibility and baseline tracking.",
  };

  const plainByCategory: Record<string, string> = {
    ai_security: `An AI or model-facing endpoint (${finding.title}) is exposed without sufficient access boundaries and should be locked down before wider use.`,
    exposure: `Sensitive configuration or internal data (${finding.title}) is publicly reachable and should be restricted and rotated immediately.`,
    tls: `Connection encryption (${finding.title}) has a gap that can weaken protection of visitor and customer traffic in transit.`,
    headers: `Browser-level security protections (${finding.title}) are incomplete, reducing protection against client-side attacks.`,
  };

  const plainLanguageSummary =
    plainByCategory[cat] ??
    `${finding.title} was observed during testing and should be reviewed by engineering on the recommended ${tier.recommendedTimeframe.toLowerCase()} schedule.`;

  return {
    priorityLabel: tier.priorityLabel,
    recommendedTimeframe: tier.recommendedTimeframe,
    businessImpact: tier.businessImpact,
    plainLanguageSummary,
  };
}

export function mapFindingToReadinessControls(finding: {
  title: string;
  category: string;
  severity: string;
  cve?: string | null;
}): ReadinessMappingResult {
  const cat = finding.category.toLowerCase();
  const title = finding.title.toLowerCase();
  const controls: ComplianceControlTag[] = [];

  if (cat === "ai_security" || /\b(llm|ollama|openai|ai-plugin|prompt|model)\b/i.test(title)) {
    controls.push(
      {
        framework: "OWASP LLM Top 10",
        controlId: "LLM02 / LLM06",
        controlTitle: "Sensitive Information Disclosure & Excessive Agency",
        rationale: "Unauthenticated AI model endpoints or agent manifests can expose model inventory, internal tools, or sensitive prompts.",
      },
      {
        framework: "NIS2",
        controlId: "Art. 21(2)(i)",
        controlTitle: "Access Control & Asset Management",
        rationale: "AI inference and agent endpoints require explicit authentication and network access controls.",
      },
      {
        framework: "ISO/IEC 27001:2022",
        controlId: "A.8.26",
        controlTitle: "Application Security Requirements",
        rationale: "AI-enabled endpoints must enforce authentication, input boundaries, and least-privilege tool access.",
      },
    );
  } else if (cat === "tls" || cat === "crypto" || /\b(ssl|tls|https|hsts|certificate|cipher)\b/i.test(title)) {
    controls.push(
      {
        framework: "NIS2",
        controlId: "Art. 21(2)(h)",
        controlTitle: "Policies & Procedures on Cryptography and Encryption",
        rationale: "Transport encryption gaps weaken confidentiality and integrity of data in transit.",
      },
      {
        framework: "ISO/IEC 27001:2022",
        controlId: "A.8.24",
        controlTitle: "Use of Cryptography",
        rationale: "Requires modern TLS configuration, valid certificates, and HSTS enforcement.",
      },
      {
        framework: "DORA",
        controlId: "Art. 9(2)",
        controlTitle: "Protection and Prevention of ICT Systems",
        rationale: "Requires strong cryptographic controls to protect data in transit.",
      },
    );
  } else if (cat === "exposure" || cat === "secrets" || /\b(\.env|\.git|backup|config|secret|key|credential|admin)\b/i.test(title)) {
    controls.push(
      {
        framework: "NIS2",
        controlId: "Art. 21(2)(i)",
        controlTitle: "Human Resources Security, Access Control & Asset Management",
        rationale: "Exposed configuration files or credentials allow unauthorised access to systems and data.",
      },
      {
        framework: "ISO/IEC 27001:2022",
        controlId: "A.5.17",
        controlTitle: "Authentication Information",
        rationale: "Secrets and configuration files must be protected from public retrieval and rotated on exposure.",
      },
      {
        framework: "DORA",
        controlId: "Art. 9(4)(c)",
        controlTitle: "Access Rights & Credential Protection",
        rationale: "Mandates strict protection of credentials and sensitive ICT configuration data.",
      },
    );
  } else if (cat === "headers" || cat === "web" || /\b(csp|xss|clickjacking|cors|header|cookie|redirect)\b/i.test(title)) {
    controls.push(
      {
        framework: "ISO/IEC 27001:2022",
        controlId: "A.8.26",
        controlTitle: "Application Security Requirements",
        rationale: "Browser security headers and safe CORS/cookie policies reduce client-side exploitation.",
      },
      {
        framework: "NIS2",
        controlId: "Art. 21(2)(e)",
        controlTitle: "Security in Network & Information Systems Acquisition and Maintenance",
        rationale: "Covers secure web application configuration and hardening.",
      },
      {
        framework: "DORA",
        controlId: "Art. 24",
        controlTitle: "Digital Operational Resilience Testing",
        rationale: "Web application hardening findings inform recurring resilience testing.",
      },
    );
  } else {
    controls.push(
      {
        framework: "NIS2",
        controlId: "Art. 21(2)(e)",
        controlTitle: "Vulnerability Handling and Disclosure",
        rationale: "Requires timely identification, triage, and remediation of technical vulnerabilities.",
      },
      {
        framework: "ISO/IEC 27001:2022",
        controlId: "A.8.8",
        controlTitle: "Management of Technical Vulnerabilities",
        rationale: "Requires tracking technical exposures and applying timely fixes or mitigations.",
      },
      {
        framework: "DORA",
        controlId: "Art. 25",
        controlTitle: "Testing of ICT Tools and Systems",
        rationale: "Vulnerability and network exposure findings feed operational resilience remediation.",
      },
    );
  }

  return {
    isAccreditedCertification: false,
    disclaimer: READINESS_DISCLAIMER,
    controls,
  };
}

export function computeEvidenceDigest(payload: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex");
}
