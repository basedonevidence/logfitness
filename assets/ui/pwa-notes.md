# PWA scope and verification

The v1 source is `work/mdk-loggen/sw.js` (`mdk-v32-2026-08-31`), `manifest.json` and `icons/icon-source.svg`. V1 cached app HTML and used broad asset/data caching. V2 deliberately stores only the exact public set below. The icons reuse the original SVG artwork with v2 background/accent colors; the maskable variant adds an inset. No remote image or raster-generation dependency was introduced.

Integration contract: import `./pwa.js` from `assets/ui/shell.js`. Serve and build must expose/copy `/manifest.json` and `/sw.js`; `/assets/**` and `/app/**` already cover other files. The worker is registered as a module at root scope with `updateViaCache: none`. It is optional: registration failure does not block the online application. Root is responsible for these integration edits and browser verification.

Cache name: `mdk-v2-public-20260909-1`. Bump for changes to the following cached files:

- `/app/offline.html`
- `/assets/ui/offline.css`
- `/assets/icons/icon.svg`
- `/assets/icons/icon-maskable.svg`
- `/manifest.json`

Public cache requests must be same-origin GET, exact path, no query/hash/Authorization header. Public fetches omit credentials, bypass HTTP cache and reject redirects. Cache insertion requires status 200 and the expected MIME type. No generic cache fallback exists. API, runtime config, auth, Supabase requests, feature modules, catalogs, authenticated HTML and all non-GET requests are excluded. Same-origin app/coach navigation uses a fresh network fetch with `cache: no-store`; on fetch failure it returns only the generic public offline page. It does not store the navigation response. HTTP errors from an available server remain visible as returned responses.

Activation deletes only old known MDK cache families (`mdk-v<number>-*`, `mdk-v2-public-*`) and entries outside the current explicit allowlist. This removes the broad v1 HTML cache if an origin is upgraded. Other applications' caches are left intact. Installation must fetch the full public set successfully before activation. No automatic reload occurs. Worker updates use immediate activation because no app HTML/modules are version-cached by this worker.

Account/privacy boundary: no session, token, profile, health data or outbox records are read by this feature. Logout/account switches therefore cannot expose another account through this public cache. Existing app-side local draft and auth storage behavior remains separate and must still be tested. The offline page is independent of shell/auth/config and does not inspect local drafts or claim a successful write. No background sync, push, message-based writes or automatic submissions are implemented. First-install offline fallback is unavailable until successful online installation; device storage eviction may remove it.

Verification: four policy tests cover the exact allowlist, sensitive paths, Authorization, cross-origin/non-GET rejection, MIME/redirect/status validation and scoped cache purging. JS syntax checked. Real browser installation, root worker serving/MIME, update lifecycle, offline navigation and a CacheStorage audit remain root integration checks. SVG-only icons may not meet every platform's install/home-screen icon requirements (notably platforms expecting PNG/apple-touch icons); this is a PWA foundation, not a claim of universal installability. No browser settings changed.

Primary platform references checked: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers and https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/icons .
