import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import app from '../src/app';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../src/lib/auth';
import { parseTarget } from '../../../lib/scan-engine/src/targets';
let server: Server;
let base: string;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
});
after(async () => { server.closeAllConnections(); await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve())); });
test('health response includes browser security headers and hides server framework', async () => {
  const response=await fetch(`${base}/api/healthz`);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  assert.equal(response.headers.get('x-frame-options'),'DENY');
  assert.equal(response.headers.get('x-powered-by'),null);
});
test('malformed JSON is a safe client error', async () => {
  const response=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'content-type':'application/json'},body:'{broken'});
  assert.equal(response.status,400);
  const body=await response.json(); assert.equal(body.error,'Invalid JSON request.');
  assert(!JSON.stringify(body).includes('SyntaxError'));
});
test('oversized input is rejected before authentication or schema validation', async () => {
  const response=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({padding:'x'.repeat(70_000)})});
  assert.equal(response.status,413);
});
test('unsupported compressed input cannot enter the body parser inflater', async () => {
  const response=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'content-type':'application/json','content-encoding':'gzip'},body:'not a gzip stream'});
  assert.equal(response.status,415);
});
test('malformed chat entries are rejected without starting an AI request', async () => {
  for(const messages of [[null],[42],['hello'],[{role:'system',content:'ignored'}]]) {
    const response=await fetch(`${base}/api/ardi/chat`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({messages})});
    assert.equal(response.status,400);
  }
});
test('private workspace endpoints reject missing and forged sessions', async () => {
  for(const path of ['/assets','/scans','/findings','/reports','/dashboard/stats','/osint/lookup']) {
    for(const token of ['', 'Bearer fake.session.value']) {
      const response=await fetch(`${base}/api${path}`,{headers:token?{authorization:token}:{}});
      assert.equal(response.status,401,`${path}: ${token?'forged':'missing'} session`);
    }
  }
});

test('password hashes verify the right password and reject a different password', async () => {
  const hash=await hashPassword('Fixture-only-passphrase-2026');
  assert.notEqual(hash,'Fixture-only-passphrase-2026');
  assert(await verifyPassword('Fixture-only-passphrase-2026',hash));
  assert.equal(await verifyPassword('different-passphrase',hash),false);
});
test('signed sessions reject payload tampering', () => {
  const token=signToken({id:123,email:'fixture@example.com',role:'analyst'});
  assert.equal(verifyToken(token)?.sub,123);
  const parts=token.split('.');
  parts[1]=Buffer.from(JSON.stringify({sub:1,role:'admin',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
  assert.equal(verifyToken(parts.join('.')),null);
});
test('target validation rejects option injection, shell syntax and private address literals', () => {
  for(const value of ['--script=anything','example.com;id','127.0.0.1','169.254.169.254','10.0.0.1','https://trusted.example@127.0.0.1/']) {
    assert.throws(()=>parseTarget(value),undefined,value);
  }
  assert.doesNotThrow(()=>parseTarget('example.com'));
});

test('deployment-forwarded honeypot probes reach the actual tripwire', async () => {
  const response=await fetch(`${base}/api/honeypot/.env`);
  assert.equal(response.status,404);
  assert.deepEqual(await response.json(),{error:'Not found.'});
});

test('signed-in assistant tools build valid SDK JSON schemas and validate inputs', async () => {
  const { buildCyberTools } = await import('../../../lib/ardi/src/verticals/cyber/tools');
  const tools=buildCyberTools(123);
  assert(tools.length >= 8);
  for(const tool of tools) {
    assert.equal(tool.input_schema.type,'object',tool.name);
    assert.equal(typeof tool.parse,'function',tool.name);
  }
  const start=tools.find(tool=>tool.name==='start_pen_test')!;
  assert.throws(()=>start.parse({assetId:'invalid'}));
  assert.deepEqual(start.parse({assetId:12}),{assetId:12,name:'ARDI authorised Pen Test',type:'full_stack'});
});

test('cron trigger fails closed without CRON_SECRET and rejects spoofed x-vercel-cron headers', async () => {
  const prev = process.env['CRON_SECRET'];
  delete process.env['CRON_SECRET'];
  try {
    const r1 = await fetch(`${base}/api/cron/weekly-monitor`, { headers: { 'x-vercel-cron': '1' } });
    assert.equal(r1.status, 503);
    process.env['CRON_SECRET'] = 'super-secret-cron-token';
    const r2 = await fetch(`${base}/api/cron/weekly-monitor`, { headers: { 'x-vercel-cron': '1' } });
    assert.equal(r2.status, 401);
  } finally {
    if (prev === undefined) delete process.env['CRON_SECRET'];
    else process.env['CRON_SECRET'] = prev;
  }
});

test('audit-log endpoint requires authentication and webhook URL validator blocks private SSRF targets', async () => {
  const r = await fetch(`${base}/api/audit-log`);
  assert.equal(r.status, 401);
  const { isSafeWebhookUrl } = await import('../src/lib/workspace-webhooks');
  assert.equal(isSafeWebhookUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafeWebhookUrl('http://127.0.0.1:8080/admin'), false);
  assert.equal(isSafeWebhookUrl('https://hooks.slack.com/services/T000/B000/XXXX'), true);
});

test('compliance readiness mapping and incident handoff bundle enforce non-certification disclaimer and SHA-256 digest', async () => {
  const unauth = await fetch(`${base}/api/reports/1/incident-handoff`);
  assert.equal(unauth.status, 401);

  const { mapFindingToReadinessControls } = await import('../src/lib/compliance-readiness');
  const aiMap = mapFindingToReadinessControls({ title: 'Unauthenticated Ollama / Local LLM Model Gateway Exposed', category: 'ai_security', severity: 'high' });
  assert.equal(aiMap.isAccreditedCertification, false);
  assert.match(aiMap.disclaimer, /does not constitute accredited/i);
  assert.ok(aiMap.controls.some((c) => c.framework === 'OWASP LLM Top 10'));
  assert.ok(aiMap.controls.some((c) => c.framework === 'NIS2'));
  assert.ok(aiMap.controls.some((c) => c.framework === 'ISO/IEC 27001:2022'));

  const tlsMap = mapFindingToReadinessControls({ title: 'Missing HSTS Header', category: 'tls', severity: 'medium' });
  assert.ok(tlsMap.controls.some((c) => c.framework === 'DORA'));

  const { renderIncidentHandoffJson } = await import('../src/lib/report-renderer');
  const raw = renderIncidentHandoffJson({
    report: { id: 7, userId: 1, title: 'Q4 Audit', type: 'technical', status: 'ready', format: 'json', scanId: null, assetId: null, summary: null, downloadUrl: null, createdAt: new Date('2026-12-02T00:00:00Z') },
    generatedAt: new Date('2026-12-02T10:00:00Z'),
    owner: { name: 'Analyst', email: 'a@example.com', orgName: 'Omnelia' },
    scan: null,
    asset: null,
    counts: { high: 1, low: 1 },
    findings: [
      { id: 1, userId: 1, title: 'Exposed .env', severity: 'critical', status: 'open', category: 'exposure', assetId: 1, scanId: 1, cve: null, cvss: 9.1, mitreId: 'T1552', mitreTactic: 'Credential Access', mitreTechnique: 'Unsecured Credentials', description: 'desc', remediation: 'fix', evidence: 'HTTP 200', notes: null, resolvedAt: null, createdAt: new Date('2026-12-02T09:00:00Z') },
      { id: 2, userId: 1, title: 'Resolved Header', severity: 'low', status: 'resolved', category: 'headers', assetId: 1, scanId: 1, cve: null, cvss: 3.1, mitreId: 'T1190', mitreTactic: 'Initial Access', mitreTechnique: 'Exploit Public-Facing Application', description: 'desc', remediation: 'fix', evidence: null, notes: null, resolvedAt: new Date('2026-12-02T09:30:00Z'), createdAt: new Date('2026-12-02T09:00:00Z') },
    ],
  });
  const bundle = JSON.parse(raw);
  assert.equal(bundle.isAccreditedCertification, false);
  assert.equal(bundle.openFindingsCount, 1);
  assert.equal(bundle.openFindings[0].title, 'Exposed .env');
  assert.equal(bundle.openFindings[0].executiveSummary.priorityLabel, 'Immediate');
  assert.match(bundle.integrity.sha256EvidenceDigest, /^[a-f0-9]{64}$/);
  assert.equal(bundle.escalation.contactUrl, 'https://omnelia.si/contact/?topic=security&service=secure&ref=ardi-sec-handoff');
});

test('OSINT guardrails reject private targets and strip raw credentials from shared indicators', async () => {
  const { validatePublicOsintDomain, sanitizeIndicatorText, parseOsintPurpose } = await import('../src/lib/osint-guardrails');
  assert.equal(validatePublicOsintDomain('localhost'), null);
  assert.equal(validatePublicOsintDomain('127.0.0.1'), null);
  assert.equal(validatePublicOsintDomain('192.168.1.10'), null);
  assert.equal(validatePublicOsintDomain('internal.local'), null);
  assert.equal(validatePublicOsintDomain('https://Omnelia.si/path'), 'omnelia.si');
  assert.equal(parseOsintPurpose('incident_triage'), 'incident_triage');
  assert.equal(parseOsintPurpose('unknown'), 'threat_research');

  const dirty = 'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig1234567890 key=AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234 password=MySecret123';
  const clean = sanitizeIndicatorText(dirty);
  assert.doesNotMatch(clean, /eyJhbGci/);
  assert.doesNotMatch(clean, /AIzaSy/);
  assert.doesNotMatch(clean, /MySecret123/);
  assert.match(clean, /REDACTED/);
});

test('JSON and HTML reports include dual-audience executive summary and non-certification scope', async () => {
  const { renderReportJson, renderReportHtml } = await import('../src/lib/report-renderer');
  const sampleData = {
    report: { id: 9, userId: 1, title: 'Dual Audience Report', type: 'executive', status: 'ready', format: 'json', scanId: null, assetId: 3, summary: null, downloadUrl: null, createdAt: new Date('2026-12-02T00:00:00Z') },
    generatedAt: new Date('2026-12-02T11:00:00Z'),
    owner: { name: 'Lead', email: 'lead@omnelia.si', orgName: 'Omnelia SI' },
    scan: null,
    asset: { id: 3, userId: 1, name: 'Main Web', type: 'web', target: 'https://omnelia.si', status: 'active', riskLevel: 'medium', tags: [], lastScannedAt: null, openFindings: 1, description: null, createdAt: new Date('2026-12-01T00:00:00Z') },
    counts: { high: 1 },
    findings: [
      { id: 10, userId: 1, title: 'Unauthenticated OpenAI-Compatible AI Inference Endpoint Exposed', severity: 'high', status: 'open', category: 'ai_security', assetId: 3, scanId: 2, cve: null, cvss: 7.5, mitreId: 'T1190', mitreTactic: 'Initial Access', mitreTechnique: 'Exploit Public-Facing Application', description: 'Endpoint responds without auth', remediation: 'Require bearer auth', evidence: 'GET /v1/models -> 200', notes: null, resolvedAt: null, createdAt: new Date('2026-12-02T10:00:00Z') },
    ],
  };
  const json = JSON.parse(renderReportJson(sampleData));
  assert.equal(json.isAccreditedCertification, false);
  assert.match(json.readinessDisclaimer, /not constitute accredited third-party certification/i);
  assert.equal(json.findings[0].affectedAsset.target, 'https://omnelia.si');
  assert.equal(json.findings[0].executiveSummary.priorityLabel, 'High Priority');
  assert.ok(json.findings[0].readinessControls.some((c: { framework: string }) => c.framework === 'OWASP LLM Top 10'));

  const html = renderReportHtml(sampleData);
  assert.match(html, /Business Impact \(Plain Language\)/);
  assert.match(html, /Technical Description/);
  assert.match(html, /OWASP LLM Top 10/);
});
