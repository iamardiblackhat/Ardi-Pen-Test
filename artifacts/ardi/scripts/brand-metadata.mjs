import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const origin=new URL(process.env.ARDI_SITE_URL||'https://secure.omnelia.si');
if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password)throw new Error('ARDI_SITE_URL must be an HTTPS origin');
const homepageCopy=JSON.parse(await readFile(new URL('../src/features/security-home/homepage-copy.json',import.meta.url),'utf8'));
const appShellTitle='Authorised Penetration Testing, OSINT & Security Workspace';
const site=origin.origin,esc=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
export const pages={
 '/':homepageCopy.title,
 '/capabilities':'Security Capabilities: Pentesting, OSINT & AI Security',
 '/security':'Authorised by Design: Scope, Isolation & Guardrails',
 '/intelligence':'Live Threat Intelligence, KEV & CVE Context',
 '/faq':'Cybersecurity & NIS2 Readiness FAQ',
 '/terms':'Terms of Authorised Use',
 '/privacy':'Privacy Notice',
 '/cookies':'Cookie Policy',
 '/login':'Sign in',
 '/register':'Create an account',
};
export const descriptions={
 '/':'ARDI Sec by Omnelia SI: authorised penetration testing, public-source OSINT research, AI endpoint checks, NIS2/ISO 27001/DORA readiness mapping and SHA-256 incident handoff reports.',
 '/capabilities':'Explore ARDI Sec capabilities: web and infrastructure security checks, lookalike domain monitoring, email DNS audits, AI/LLM gateway exposure checks and dual-audience evidence reports.',
 '/security':'How ARDI Sec enforces tenant isolation, explicit target authorisation, Rules of Engagement checks, structured audit logs and fail-closed security controls.',
 '/intelligence':'Live threat intelligence and vulnerability context in ARDI Sec: CISA KEV, EPSS, CVSS and MITRE ATT&CK mapping connected only to real sources.',
 '/faq':'Direct answers on ARDI Sec scope, authorised testing, North Macedonia NIS2 and ISO/IEC 27001:2022 readiness mapping, AI security checks and Omnelia Secure escalation.',
 '/terms':'Terms of authorised use for ARDI Sec by Omnelia SI.',
 '/privacy':'Privacy notice explaining how ARDI Sec handles workspace account, asset, scan and audit records.',
 '/cookies':'Essential browser storage and cookie usage on ARDI Sec.',
 '/login':'Sign in to your ARDI Sec workspace.',
 '/register':'Create an authorised ARDI Sec security workspace.',
};
const faqSchemaEntries=[
 ['What are the four homepage steps?','They describe the authorised workflow: confirm permission, test only approved systems, review the returned evidence, then investigate relevant context.'],
 ['Does ARDI launch tests by itself?','No. ARDI guides users into the right route, and scans run only after an authorised target and scope are explicitly confirmed.'],
 ['Does ARDI Sec cover NIS2, ISO/IEC 27001:2022 and DORA readiness?','ARDI Sec maps technical findings to NIS2 (including North Macedonia Law on Security of Network and Information Systems, Official Gazette No. 135/2025), ISO/IEC 27001:2022 Annex A and DORA preparation controls. Readiness mapping supports preparation and is not accredited third-party certification or licensed auditing.'],
 ['Does ARDI Sec test AI and LLM application endpoints?','Yes. ARDI Sec includes safe, read-only checks for exposed local LLM gateways, unauthenticated OpenAI-compatible inference endpoints and public AI agent manifests, mapped to OWASP LLM Top 10 readiness controls.'],
 ['Is threat intelligence live?','Threat intelligence appears only when a real source is connected. ARDI Sec does not invent substitute dashboards or sample threat records.'],
 ['Is a finding proof of compromise?','No. A finding is technical evidence that requires review. Confirm the affected asset, reproducibility and scope before acting or escalating with a SHA-256 hashed incident handoff bundle.'],
 ['When should we use ARDI Sec versus Omnelia Secure?','Use ARDI Sec for ongoing authorised scans, OSINT research, email/SSL monitoring and evidence exports. Engage Omnelia Secure at omnelia.si/services/secure/ when you need a human-led scoped security review or incident support.'],
 ['Can I use ARDI Sec on any website?','No. Use ARDI Sec only on systems you own or have explicit written permission to assess.']
];
export function brandDocument(html,path='/',{appShell=false}={}){
 const title=`${(appShell?appShellTitle:pages[path])||'Security workspace'} | ARDI Sec`,url=site+path,image=site+'/branding/ardi-sec-social-en-v1.png';
 const description=descriptions[path]||descriptions['/'];
 html=html.replace(/<!-- BRAND:START -->[\s\S]*?<!-- BRAND:END -->/g,'').replace(/<title>[\s\S]*?<\/title>/g,'').replace(/<meta\b[^>]*(?:name="(?:description|robots|twitter:[^"]*|theme-color|application-name|apple-mobile-web-app-title)"|property="og:[^"]*")[^>]*>/g,'').replace(/<link\b[^>]*rel="(?:canonical|icon|shortcut icon|apple-touch-icon|manifest)"[^>]*>/g,'').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g,'');
 html=html.replace(/<!-- ARDI HOME:START -->[\s\S]*?<!-- ARDI HOME:END -->/g,'');
 if(path==='/'&&!appShell){
  const [first,second,third]=homepageCopy.heading.map(esc);
  const fallback=`<!-- ARDI HOME:START --><main style="max-width:72rem;margin:auto;padding:clamp(2rem,8vw,7rem) 1.5rem;color:#f0eeff;background:#100c2a"><p>ARDI SEC / SECURITY OPERATIONS</p><h1 style="font-size:clamp(2rem,6vw,4rem);line-height:1.08">${first}<br>${second}<br><em>${third}</em></h1><p style="max-width:36rem;line-height:1.6">${esc(homepageCopy.summary)}</p><nav aria-label="Explore ARDI Sec"><a style="color:#a1e5ff;text-decoration:underline" href="/capabilities">Explore the tools</a> · <a style="color:#a1e5ff;text-decoration:underline" href="/security">Security and authorised use</a></nav></main><!-- ARDI HOME:END -->`;
  html=html.replace('<div id="root"></div>',`<div id="root">${fallback}</div>`);
 }
 const nodes=[
  {'@type':'Organization','@id':site+'/#publisher',name:'Omnelia SI',url:'https://omnelia.si/',sameAs:['https://omnelia.si/services/secure/','https://omnelia.si/ardi/sec/']},
  {'@type':'WebSite','@id':site+'/#website',name:'ARDI Sec',url:site,image:site+'/branding/ardi-sec-icon-512.png',publisher:{'@id':site+'/#publisher'}},
  {'@type':'SoftwareApplication','@id':site+'/#app',name:'ARDI Sec',applicationCategory:'SecurityApplication',operatingSystem:'Web',url:site+'/',description:descriptions['/'],publisher:{'@id':site+'/#publisher'}},
  {'@type':'WebPage',name:title,url,description,isPartOf:{'@id':site+'/#website'}}
 ];
 if(path==='/faq'){
  nodes.push({'@type':'FAQPage',mainEntity:faqSchemaEntries.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))});
 }
 const graph={'@context':'https://schema.org','@graph':nodes};
 return html.replace('</head>',`<!-- BRAND:START --><title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta name="robots" content="${['/login','/register'].includes(path)||!pages[path]||process.env.VERCEL_ENV==='preview'?'noindex,follow':'index,follow'}"><link rel="canonical" href="${url}"><meta property="og:type" content="website"><meta property="og:site_name" content="ARDI Sec"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/png"><meta property="og:image:alt" content="ARDI Sec by Omnelia SI, green and cyan liquid-glass mascot"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${image}"><meta name="twitter:image:alt" content="ARDI Sec liquid-glass mascot"><meta name="application-name" content="ARDI Sec"><meta name="apple-mobile-web-app-title" content="ARDI Sec"><meta name="theme-color" content="#09121b"><link rel="icon" type="image/png" sizes="48x48" href="/branding/ardi-sec-icon-48.png"><link rel="icon" type="image/png" sizes="192x192" href="/branding/ardi-sec-icon-192.png"><link rel="icon" type="image/png" sizes="32x32" href="/branding/ardi-sec-icon-32.png"><link rel="shortcut icon" href="/favicon.ico"><link rel="apple-touch-icon" sizes="180x180" href="/branding/ardi-sec-icon-180.png"><link rel="manifest" href="/site.webmanifest"><script type="application/ld+json">${JSON.stringify(graph).replaceAll('<','\\u003c')}</script><!-- BRAND:END --></head>`);
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const source=process.argv.includes('--source'),dir=new URL(source?'../':'../dist/public/',import.meta.url),template=await readFile(new URL('index.html',dir),'utf8');
 await writeFile(new URL('index.html',dir),brandDocument(template));
 if(!source){
  await writeFile(new URL('_app-shell.html',dir),brandDocument(template,'/',{appShell:true}));
  for(const path of Object.keys(pages).filter(p=>p!=='/')){await mkdir(new URL(path.slice(1)+'/',dir),{recursive:true});await writeFile(new URL(path.slice(1)+'/index.html',dir),brandDocument(template,path));}
  await writeFile(new URL('sitemap.xml',dir),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+Object.keys(pages).filter(p=>!['/login','/register'].includes(p)).map(p=>`<url><loc>${site+p}</loc></url>`).join('')+'</urlset>\n');
  await writeFile(new URL('robots.txt',dir),process.env.VERCEL_ENV==='preview'?'User-agent: *\nDisallow: /\n':`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /dashboard\nDisallow: /settings\nDisallow: /login\nDisallow: /register\nSitemap: ${site}/sitemap.xml\n`);
 }
}
