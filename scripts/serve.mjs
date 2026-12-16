import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runtimeConfig } from './runtime.mjs';
import { scriptSrc } from './sync-csp.mjs';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
try { process.loadEnvFile(path.join(root, '.env.local')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const config = runtimeConfig();
const mime = { '.html': 'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json', '.svg':'image/svg+xml', '.wasm':'application/wasm', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.gif':'image/gif', '.webp':'image/webp', '.woff2':'font/woff2', '.ttf':'font/ttf' };
const server = http.createServer(async(req,res)=>{
  // Een adres dat geen geldige URL is (bv. '//') krijgt een 400 en legt de server niet plat.
  if(!URL.canParse(req.url,'http://localhost')){res.writeHead(400);res.end('Ongeldig adres');return;}
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  // Dezelfde strenge regel voor scripts als in vercel.json, hier als echte kop (doorlichting M2).
  res.setHeader('Content-Security-Policy',`script-src ${scriptSrc()}`);
  if(new URL(req.url,'http://localhost').pathname==='/api/v2/csp-melding'){const {createCspMeldingHandler}=await import('../lib/server/csp-melding.mjs');await createCspMeldingHandler()(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/log/')){const {logRoute}=await import('../lib/server/log-route.mjs');await logRoute(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/food/')){const {foodRoute}=await import('../lib/server/food-route.mjs');await foodRoute(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/vraag/')){const {vraagRoute}=await import('../lib/server/vraag-route.mjs');await vraagRoute(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/ai/')){const {aiRoute}=await import('../lib/server/ai-route.mjs');await aiRoute(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/beheer/')){const {beheerRoute}=await import('../lib/server/beheer-route.mjs');await beheerRoute(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/account/')){const {accountRoute}=await import('../lib/server/account-route.mjs');await accountRoute(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/kookboek/')){const {kookboekRoute}=await import('../lib/server/kookboek-route.mjs');await kookboekRoute(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/coach/report/')){const {reportRoute}=await import('../lib/server/report-route.mjs');await reportRoute(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/coach/')){const {coachRoute}=await import('../lib/server/coach-route.mjs');await coachRoute(req,res);return;}
  if(new URL(req.url,'http://localhost').pathname.startsWith('/api/v2/media/')){
    try{const {mediaRoute}=await import('../lib/server/media-route.mjs');await mediaRoute(req,res);}
    catch{if(!res.headersSent)res.writeHead(503,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({ok:false,error:{code:'MEDIA_UNAVAILABLE',message:'Foto-opslag is tijdelijk niet beschikbaar.',retryable:true}}));}
    return;
  }
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end('Method not allowed');return;}
  try {
    const url = new URL(req.url,'http://localhost');
    if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(config));return;}
    let pathname = decodeURIComponent(url.pathname);
    if(!/^\/(?:index\.html|privacy\.html|manifest\.json|sw\.js|app(?:\/|$)|coach(?:\/|$)|beheer(?:\/|$)|assets\/|data\/|favicon\.ico|)$/.test(pathname) && !/^\/(app|coach|beheer|assets|data)\//.test(pathname)){res.writeHead(404);res.end('Niet gevonden');return;}
    if(pathname.split('/').some(p=>p==='..'||p.startsWith('.'))){res.writeHead(404);res.end();return;}
    if(pathname.endsWith('/'))pathname+='index.html';
    const filename=path.resolve(root,'.'+pathname);
    if(!filename.startsWith(root+path.sep)){res.writeHead(404);res.end();return;}
    const info=await stat(filename);if(!info.isFile())throw Error('not file');
    res.setHeader('Content-Type',mime[path.extname(filename)]||'application/octet-stream');
    res.end(req.method==='HEAD'?undefined:await readFile(filename));
  }catch{res.writeHead(404);res.end('Niet gevonden');}
});
const port=Number(process.env.PORT||4173);
server.requestTimeout=30000;
server.headersTimeout=15000;
server.listen(port,'127.0.0.1',()=>console.log(`MDK v2: http://127.0.0.1:${port} (${config.mode}; database ${config.configured?'geconfigureerd':'nog instellen'})`));
