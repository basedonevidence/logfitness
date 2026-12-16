// Public-only allowlist shared with tests. Bump the version when these files change.
export const CACHE_NAME='mdk-v2-public-20261102-1';
export const OFFLINE_URL='/app/offline.html';
export const PUBLIC_ASSETS=Object.freeze([
 OFFLINE_URL,
 '/assets/ui/offline.css',
 '/assets/icons/icon.svg',
 '/assets/icons/icon-maskable.svg',
 '/manifest.json',
]);
// Offline na recent gebruik (wens Max, 31/10): de statische app-schil mag mee in de
// cache. Dat zijn voor iedereen identieke bestanden (scripts, stijlen, zoekdata en de
// publieke runtime-config); persoonlijke data komt van Supabase (ander origin) en van
// de lokale caches van de pagina's zelf, en blijft dus buiten de service worker.
const STATIC_PREFIXES=Object.freeze(['/assets/','/data/']);
const STATIC_FILES=Object.freeze(['/runtime-config.json']);
// De oefenvideo's (14/12/2026) blijven buiten de werker: geen cache, en de browser vraagt ze zelf in stukken op
// (Range), wat Safari via een werker niet goed doet. Hun index (index.json) gaat wel gewoon netwerk eerst mee.
export const isOefenvideo=pathname=>pathname.startsWith('/data/exercise-video/')&&pathname.endsWith('.mp4');
export function canCacheRequest(request,origin){
 const url=new URL(request.url,origin);
 if(request.method!=='GET'||url.origin!==origin||url.search||url.hash||request.headers?.has('authorization'))return false;
 if(isOefenvideo(url.pathname))return false;
 return PUBLIC_ASSETS.includes(url.pathname)||STATIC_FILES.includes(url.pathname)||STATIC_PREFIXES.some(prefix=>url.pathname.startsWith(prefix));
}
// Lettertypes en het logo wijzigen niet onder dezelfde naam. Die komen eerst uit de cache: zo staan ze er
// bij elke paginawissel meteen, zonder ze telkens opnieuw te downloaden (anders verspringt de tekst bij elke
// pagina van een noodlettertype naar het echte). Wijzigt er toch een, verhoog dan CACHE_NAME.
const UNCHANGING_PREFIXES=Object.freeze(['/assets/fonts/','/assets/icons/']);
export function isUnchangingAsset(request,origin){
 return canCacheRequest(request,origin)&&UNCHANGING_PREFIXES.some(prefix=>new URL(request.url,origin).pathname.startsWith(prefix));
}
// Wat bij activatie in de cache mag blijven staan: de statische schil plus de
// paginapaden die via navigatie gecachet worden (een bewaarde Request heeft geen
// mode 'navigate' meer, dus hier geldt een padcontrole).
export function canKeepCached(request,origin){
 if(canCacheRequest(request,origin))return true;
 const url=new URL(request.url,origin);
 return request.method==='GET'&&url.origin===origin&&!url.search&&!url.hash&&(url.pathname==='/'||url.pathname==='/index.html'||/^\/(app|coach)(\/|$)/.test(url.pathname));
}
// Antwoorden die offline herbruikt mogen worden: alleen eigen, volledige 200-antwoorden.
export function canCacheStaticResponse(response){
 return response.status===200&&!response.redirected&&response.type==='basic';
}
export function canCachePageResponse(response){
 return canCacheStaticResponse(response)&&(response.headers.get('content-type')||'').toLowerCase().startsWith('text/html');
}
export function shouldHandleNavigation(request,origin){
 const url=new URL(request.url,origin);
 return request.method==='GET'&&request.mode==='navigate'&&url.origin===origin&&!request.headers?.has('authorization')&&(url.pathname==='/'||url.pathname==='/index.html'||/^\/(app|coach)(\/|$)/.test(url.pathname));
}
export function isObsoleteMdkCache(name){return name!==CACHE_NAME&&(name.startsWith('mdk-v2-public-')||/^mdk-v\d+-/.test(name));}
// Een cache van Loggen 1 (mdk-v32-…), niet een oudere v2-cache. Alleen bij zo'n vondst staat er
// nog een pagina van de oude app in beeld die uit zichzelf niet wijkt.
export function isLegacyV1Cache(name){return /^mdk-v\d+-/.test(name)&&!name.startsWith('mdk-v2-public-');}
export function canCacheResponse(response,path){
 const type=response.headers.get('content-type')||'';
 const expected=path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':path.endsWith('.svg')?'image/svg+xml':'application/json';
 return PUBLIC_ASSETS.includes(path)&&response.status===200&&!response.redirected&&response.type!=='opaque'&&type.toLowerCase().startsWith(expected);
}
