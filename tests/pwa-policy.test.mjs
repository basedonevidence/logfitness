import test from 'node:test';
import assert from 'node:assert/strict';
import {CACHE_NAME,PUBLIC_ASSETS,canCacheRequest,canKeepCached,canCacheResponse,canCacheStaticResponse,canCachePageResponse,shouldHandleNavigation,isObsoleteMdkCache,isLegacyV1Cache} from '../assets/ui/pwa-policy.js';
const origin='https://staging.mdk.test';
const request=(path,overrides={})=>({url:new URL(path,origin).href,method:'GET',mode:'cors',headers:new Headers(),...overrides});
test('de statische schil is cachebaar, API- en persoonlijke routes nooit',()=>{
 for(const path of PUBLIC_ASSETS)assert.equal(canCacheRequest(request(path),origin),true,path);
 // Offline na recent gebruik (31/10): scripts, stijlen, zoekdata en de publieke runtime-config horen erbij.
 for(const path of ['/assets/services/index.js','/assets/features/client/today.js','/assets/stijl.css','/data/exercises.json','/data/voedingsmiddelen.json','/runtime-config.json'])assert.equal(canCacheRequest(request(path),origin),true,path);
 // Pagina's lopen via de navigatieroute, niet via canCacheRequest; API, auth en alles met query of ander origin blijft erbuiten.
 for(const path of ['/','/index.html','/app/','/app/daglog.html','/coach/klant.html','/api/gs','/api/v2/food/search','/rest/v1/daily_logs','/auth/v1/token','/app/offline.html?email=person@example.com','/assets/stijl.css?v=2','https://project.supabase.co/rest/v1/daily_logs'])assert.equal(canCacheRequest(request(path),origin),false,path);
 assert.equal(canCacheRequest(request('/manifest.json',{method:'POST'}),origin),false);
 assert.equal(canCacheRequest(request('/manifest.json',{headers:new Headers({Authorization:'Bearer example'})}),origin),false);
});

test('bij activatie blijven schil en gecachte paginapaden staan, de rest niet',()=>{
 for(const path of ['/app/daglog.html','/app/','/coach/klant.html','/','/assets/stijl.css','/runtime-config.json'])assert.equal(canKeepCached(request(path),origin),true,path);
 for(const path of ['/api/gs','/rest/v1/daily_logs','/app/daglog.html?x=1','https://project.supabase.co/rest/v1/daily_logs'])assert.equal(canKeepCached(request(path),origin),false,path);
});

test('alleen eigen volledige 200-antwoorden worden offline herbruikt',()=>{
 const response=(other={})=>({status:200,type:'basic',redirected:false,headers:new Headers({'Content-Type':'text/html; charset=utf-8'}),...other});
 assert.equal(canCacheStaticResponse(response()),true);
 assert.equal(canCacheStaticResponse(response({status:404})),false);
 assert.equal(canCacheStaticResponse(response({redirected:true})),false);
 assert.equal(canCacheStaticResponse(response({type:'opaque'})),false);
 assert.equal(canCachePageResponse(response()),true);
 assert.equal(canCachePageResponse(response({headers:new Headers({'Content-Type':'application/json'})})),false);
});
test('personal app navigation can use generic fallback but API/auth traffic bypasses worker',()=>{
 assert.equal(shouldHandleNavigation(request('/app/account.html',{mode:'navigate'}),origin),true);
 for(const path of ['/api/gs','/runtime-config.json','/auth/v1/callback','https://project.supabase.co/auth/v1/authorize'])assert.equal(shouldHandleNavigation(request(path,{mode:'navigate'}),origin),false,path);
 assert.equal(shouldHandleNavigation(request('/app/'),origin),false);
});
test('unexpected content and redirects are never accepted as public assets',()=>{
 const response=(type,other={})=>({status:200,type:'basic',redirected:false,headers:new Headers({'Content-Type':type}),...other});
 assert.equal(canCacheResponse(response('text/css; charset=utf-8'),'/assets/ui/offline.css'),true);
 assert.equal(canCacheResponse(response('text/html'),'/assets/ui/offline.css'),false);
 assert.equal(canCacheResponse(response('application/json'),'/runtime-config.json'),false);
 assert.equal(canCacheResponse(response('application/json',{redirected:true}),'/manifest.json'),false);
 assert.equal(canCacheResponse(response('application/json',{status:500}),'/manifest.json'),false);
 assert.equal(canCacheResponse(response('application/json',{type:'opaque'}),'/manifest.json'),false);
});
test('purge handles prior MDK caches without deleting unrelated caches or current public cache',()=>{
 assert.equal(isObsoleteMdkCache('mdk-v32-2026-08-31'),true);
 assert.equal(isObsoleteMdkCache('mdk-v2-public-old'),true);
 assert.equal(isObsoleteMdkCache('other-app-data'),false);
 assert.equal(isObsoleteMdkCache(CACHE_NAME),false);
});

test('only a Loggen 1 cache counts as the upgrade signal that reloads a stale window',()=>{
 // Caches van Loggen 1: hierbij staat er nog een pagina van de oude app in beeld.
 for(const name of ['mdk-v32-2026-08-31','mdk-v31-2026-07-01','mdk-v9-2025-12-31'])assert.equal(isLegacyV1Cache(name),true,name);
 // Een oudere of huidige v2-cache is een gewone update; open vensters blijven dan met rust.
 for(const name of ['mdk-v2-public-old','mdk-v2-public-20260101-1',CACHE_NAME])assert.equal(isLegacyV1Cache(name),false,name);
 // Caches van andere apps blijven buiten schot.
 for(const name of ['other-app-data','workbox-precache','mdk-something'])assert.equal(isLegacyV1Cache(name),false,name);
 // De twee begrippen mogen elkaar niet tegenspreken: elke v1-cache is ook verouderd.
 for(const name of ['mdk-v32-2026-08-31','mdk-v31-2026-07-01'])assert.equal(isObsoleteMdkCache(name),true,name);
});
