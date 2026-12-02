import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "wouter";
import "./public-info.css";

type InfoSection = {
  heading: string;
  body: string;
};

type PublicInfoPageProps = {
  eyebrow: string;
  title: string;
  introduction: string;
  sections: InfoSection[];
};

function PublicInfoPage({
  eyebrow,
  title,
  introduction,
  sections,
}: PublicInfoPageProps) {
  return (
    <div className="ardi-info-page">
      <header className="ardi-info-header">
        <Link href="/" className="ardi-info-brand">
          ARDI SEC <small>AUTHORISED SECURITY PLATFORM</small>
        </Link>
        <Link href="/" className="ardi-info-back">
          <ArrowLeft /> Back to ARDI SEC
        </Link>
      </header>
      <main className="ardi-info-main">
        <p className="ardi-info-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="ardi-info-intro">{introduction}</p>
        <p className="ardi-info-date">Last updated 2 December 2026</p>
        <div className="ardi-info-sections">
          {sections.map((section, index) => (
            <section key={section.heading}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <div>
                <h2>{section.heading}</h2>
                <p>{section.body}</p>
              </div>
            </section>
          ))}
        </div>
        <div className="ardi-info-actions">
          <Link href="/register">
            Create a workspace <ArrowRight />
          </Link>
          <Link href="/faq">
            Read common questions <ArrowRight />
          </Link>
        </div>
      </main>
      <footer className="ardi-info-footer">
        <Link href="/terms">Terms</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/cookies">Cookies</Link>
        <Link href="/faq">FAQs</Link>
        <Link href="/security">Security</Link>
        <a href="https://omnelia.si/services/secure/" target="_blank" rel="noopener noreferrer">Omnelia Secure</a>
        <a href="https://omnelia.si/" target="_blank" rel="noopener noreferrer">Omnelia SI</a>
      </footer>
    </div>
  );
}

export function Terms() {
  return (
    <PublicInfoPage
      eyebrow="LEGAL / TERMS"
      title="Terms of authorised use."
      introduction="These terms set the ground rules for using Ardi Sec as an authorised security workspace."
      sections={[
        {
          heading: "Authorisation comes first",
          body: "Use Ardi Sec only on systems you own or have explicit permission to assess. You are responsible for defining and respecting the approved scope.",
        },
        {
          heading: "Keep the workspace lawful",
          body: "Do not use the service to disrupt systems, access data without permission, evade safeguards, distribute malware, or carry out unlawful activity.",
        },
        {
          heading: "Protect account access",
          body: "Keep sign-in details secure and ensure workspace members have the authority and role they need. Report suspected account misuse promptly through the available support channel.",
        },
        {
          heading: "Evidence needs review",
          body: "Security results support professional judgement; they do not guarantee that a system is secure or compliant. Validate findings before acting on them or sharing a report.",
        },
        {
          heading: "Service changes",
          body: "Features and integrations may change as the product develops. Material changes to these terms will be reflected on this page with an updated date.",
        },
      ]}
    />
  );
}

export function Privacy() {
  return (
    <PublicInfoPage
      eyebrow="LEGAL / PRIVACY"
      title="Privacy without guesswork."
      introduction="This notice explains the categories of information the Ardi Sec workspace is designed to process and why."
      sections={[
        {
          heading: "Information you provide",
          body: "The workspace may process account details, approved asset information, assessment configuration, findings, reports, intelligence queries, and messages you submit to ARDI.",
        },
        {
          heading: "Operational information",
          body: "Security and reliability logs may include timestamps, browser or device information, network identifiers, request status, and actions taken inside the workspace.",
        },
        {
          heading: "How information is used",
          body: "Information is used to provide the requested workspace features, protect accounts, troubleshoot faults, maintain auditability, and improve product reliability.",
        },
        {
          heading: "Sharing and processors",
          body: "Information may be handled by infrastructure and service providers needed to operate the product. Ardi Sec does not present workspace data as public content.",
        },
        {
          heading: "Retention and choices",
          body: "Retention depends on the type of workspace record, operational need, and applicable obligations. Use the available account or support channel for access, correction, export, or deletion requests.",
        },
      ]}
    />
  );
}

export function Cookies() {
  return (
    <PublicInfoPage
      eyebrow="LEGAL / COOKIES"
      title="Essential storage, explained."
      introduction="Ardi Sec uses browser storage where it is needed to run the workspace and remember limited interface state."
      sections={[
        {
          heading: "Sign-in and security",
          body: "Authentication and security storage keeps a session working, protects account access, and helps prevent misuse.",
        },
        {
          heading: "Interface preferences",
          body: "The product may remember limited choices such as whether a mobile introduction has already been shown during the current session.",
        },
        {
          heading: "Service measurement",
          body: "Operational measurement may be used to understand reliability and errors. It should not be treated as permission to insert unnecessary advertising trackers.",
        },
        {
          heading: "Your controls",
          body: "Browser controls can clear or block storage, but disabling essential storage may stop sign-in or workspace features from operating correctly.",
        },
      ]}
    />
  );
}

export function Faq() {
  return (
    <PublicInfoPage
      eyebrow="SUPPORT / FAQ"
      title="Common questions, direct answers."
      introduction="Direct answers about authorised scope, testing guardrails, NIS2 and ISO/IEC 27001:2022 readiness mapping, AI security checks, and Omnelia Secure."
      sections={[
        {
          heading: "What are the four homepage steps?",
          body: "They describe the authorised workflow: confirm permission, test only approved systems, review the returned evidence, then investigate relevant context.",
        },
        {
          heading: "Does ARDI launch tests by itself?",
          body: "No. ARDI guides users into the right route, and scans run only after an authorised target and scope are explicitly confirmed.",
        },
        {
          heading: "Does ARDI Sec cover NIS2, ISO/IEC 27001:2022, and DORA readiness?",
          body: "ARDI Sec maps technical findings to NIS2 (including North Macedonia's Law on Security of Network and Information Systems, Official Gazette No. 135/2025), ISO/IEC 27001:2022 Annex A, and DORA preparation controls. Readiness mapping supports preparation and incident handoff planning (such as MKD-CIRT or national CSIRT reporting timelines), and is clearly distinct from accredited third-party certification or licensed auditing.",
        },
        {
          heading: "Does ARDI Sec check AI and LLM application endpoints?",
          body: "Yes. ARDI Sec runs safe, read-only checks for unauthenticated local LLM gateways, OpenAI-compatible inference proxies, and public AI agent plugin manifests, mapped to OWASP LLM Top 10 readiness controls.",
        },
        {
          heading: "Is threat intelligence live?",
          body: "Threat intelligence appears only when a real source is connected. ARDI Sec does not show substitute dashboards or sample threat records when live intelligence is unavailable.",
        },
        {
          heading: "Is a finding proof of compromise?",
          body: "No. A finding is technical evidence that requires review. Confirm the affected asset, reproducibility, and scope before acting or exporting a SHA-256 hashed incident handoff bundle.",
        },
        {
          heading: "When should we use ARDI Sec versus Omnelia Secure?",
          body: "Use ARDI Sec for ongoing authorised scans, OSINT domain research, SSL/email monitoring, and dual-audience evidence exports. Engage Omnelia Secure at omnelia.si/services/secure/ when you need a human-led scoped security review or incident response support.",
        },
        {
          heading: "Can I use ARDI Sec on any website?",
          body: "No. Use ARDI Sec only on systems you own or have explicit written permission to assess.",
        },
      ]}
    />
  );
}
