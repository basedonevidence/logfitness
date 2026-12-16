import {CACHE_NAME,OFFLINE_URL,PUBLIC_ASSETS,canCacheRequest,canKeepCached,shouldHandleNavigation,isObsoleteMdkCache,isLegacyV1Cache,canCacheResponse,canCacheStaticResponse,canCachePageResponse,isUnchangingAsset} from './assets/ui/pwa-policy.js';
const origin=self.location.origin;
async function publicResponse(path){
 const response=await fetch(new Request(new URL(path,origin),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error'}));
 if(!canCacheResponse(response,path))throw new Error('Public asset unavailable');
 return response;
}
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE_NAME);
  await Promise.all(PUBLIC_ASSETS.map(async path=>cache.put(path,await publicResponse(path))));
  await self.skipWaiting();
 })());
});
// Bij de overstap vanaf Loggen 1 heeft de oude werker de pagina uit zijn eigen cache getoond.
// Die staat dan nog in beeld terwijl wij de cache al gewist hebben, en op iOS hervat een PWA
// zonder nieuwe navigatie: de klant blijft dus naar de oude app kijken. Alleen in dat geval
// duwen we open vensters zelf opnieuw door het net. Bij een gewone v2-update laten we ze staan,
// zodat niemand midden in een formulier wordt onderbroken.
async function reloadWindowsFromLegacy(){
 const windows=await self.clients.matchAll({type:'window'}).catch(()=>[]);
 for(const client of windows){
  // navigate() ontbreekt op oudere Safari-versies. Lukt het niet, dan valt de klant terug op
  // de gewone weg: de eerstvolgende keer dat hij de app opent, krijgt hij Loggen 2.
  try{await client.navigate(client.url);}catch{/* niet ondersteund of niet toegestaan */}
 }
}
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  // Remove only known MDK cache families, including v1 cached HTML on an upgraded origin.
  const obsolete=(await caches.keys()).filter(isObsoleteMdkCache);
  const cameFromLoggen1=obsolete.some(isLegacyV1Cache);
  await Promise.all(obsolete.map(key=>caches.delete(key)));
  const cache=await caches.open(CACHE_NAME);
  await Promise.all((await cache.keys()).filter(request=>!canKeepCached(request,origin)).map(request=>cache.delete(request)));
  await self.clients.claim();
  if(cameFromLoggen1)await reloadWindowsFromLegacy();
 })());
});
// Netwerk eerst, cache als terugval (wens Max, 31/10): online blijft alles even vers
// als zonder worker; wie de app recent gebruikte, krijgt bezochte pagina's en de
// statische schil ook zonder verbinding.
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(shouldHandleNavigation(request,origin)){
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE_NAME);
   const path=new URL(request.url).pathname;
   try{
    const response=await fetch(request,{cache:'no-store'});
    if(canCachePageResponse(response))await cache.put(path,response.clone());
    return response;
   }catch{
    const cachedPage=await cache.match(path);
    if(cachedPage)return cachedPage;
    const cached=await cache.match(OFFLINE_URL);
    return cached||new Response('Geen verbinding. Verbind opnieuw om je coachinggegevens te openen.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
   }
  })());
  return;
 }
 if(!canCacheRequest(request,origin))return;
 event.respondWith((async()=>{
  const path=new URL(request.url).pathname,cache=await caches.open(CACHE_NAME);
  // Lettertypes en het logo: eerst de cache (zie pwa-policy.js). Al de rest blijft netwerk eerst.
  if(isUnchangingAsset(request,origin)){const kept=await cache.match(path);if(kept)return kept;}
  try{
   // Altijd bij de server navragen, maar zonder het bestand opnieuw te downloaden als het niet veranderd is
   // (13/11): de browser stuurt de vingerafdruk mee en krijgt dan een leeg antwoord terug. Zo blijft alles even
   // vers en kost een paginawissel geen megabyte meer. De pagina's zelf (hierboven) komen altijd volledig vers.
   const response=await fetch(request,{cache:'no-cache'});
   if(canCacheStaticResponse(response))await cache.put(path,response.clone());
   return response;
  }catch(error){
   const cached=await cache.match(path);
   if(cached)return cached;
   throw error;
  }
 })());
});
// No sync, push, message-based writes, auth state or personal-data storage.
