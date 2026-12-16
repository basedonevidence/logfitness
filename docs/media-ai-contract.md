# Media and AI contract — MDK v2

Status: implementation proposal, 2026-09-09. Based on local v1 and current v2 source inspection only. No production request, external AI call, upload, secret-file read, or service modification was performed for this report. Environment variable names below are names only. Proposed behavior is explicitly separated from observed v1 behavior.

## 1. Authoritative source map

Paths under `../mdk-loggen/` are the read-only v1 reference; all other paths are v2.

| Concern | Existing source |
|---|---|
| Camera/file selection, upload, recognition, editable result, meal commit | `../mdk-loggen/voeding.html:1255` (file input at 962; logging at 1197) |
| Signed Cloudinary upload | `../mdk-loggen/api/upload-sign.js:1`, `../mdk-loggen/lib/cloudinary.mjs:13` |
| Recognition and macro matching | `../mdk-loggen/api/voeding-analyze.js:1`, `../mdk-loggen/lib/claude.mjs:146` and `:427` |
| Final nutrition write contract | `../mdk-loggen/api/voeding-log.js:1` |
| Coach schema suggestions and dictation parser | `../mdk-loggen/api/save-program.js:1`, `../mdk-loggen/lib/claude.mjs:214` and `:383` |
| Client generation, pending state, coach decisions | `../mdk-loggen/lib/client-handler.mjs:440` through `:620` |
| Client proposal/program save | `../mdk-loggen/lib/solo-handler.mjs:283` |
| Proxy routing | `../mdk-loggen/api/gs.js:30` and `:63` |
| Cookie/session guards, optional enforcement, MFA | `../mdk-loggen/lib/auth.mjs:196` and `:259` |
| Kompas entitlement, rate limits | `../mdk-loggen/lib/entitlement.mjs:47`, `../mdk-loggen/lib/rate-limit.mjs:46` |
| v2 missing photo flow | `app/voeding.html:147` disabled `knop-foto`; rows still support `data.photoUrl` |
| v2 manual program builder and data access | `assets/features/coach/programs.js`, `assets/services/core.js` |

These are source-level findings, not claims that the corresponding deployed endpoints currently work.

## 2. Observed v1 nutrition-photo sequence

1. `<input type=file accept="image/*" capture="environment">` allows a camera or file. The browser previews the original file via `URL.createObjectURL`. This path has no explicit file-size or MIME allowlist validation, compression, or image metadata removal.
2. `POST /api/upload-sign`, JSON `{email:string}`. The handler uses `guardRequest`, rejects a foreign email for a client, and replaces a client's email with the session email. Coaches can specify another email. When auth enforcement is disabled, a missing email falls back to `anonymous`. Folder is `voeding/<email with every character outside a-z0-9_.- replaced by _>`.
3. Success 200 is exactly `{timestamp:number,signature:string,apiKey:string,cloudName:string,folder:string,uploadUrl:string}`. `lib/cloudinary.mjs` signs `{timestamp,folder}` (optional `public_id` exists in the helper but the handler does not supply it).
4. The browser posts `FormData` with fields `file`, `api_key`, `timestamp`, `signature`, `folder` directly to `uploadUrl`. It requires a successful HTTP response and `secure_url`; provider errors use `error.message`. It stores only the resulting URL in this flow, not a Cloudinary object identifier or deletion capability.
5. `POST /api/voeding-analyze`, JSON `{imageUrl:string}`. Any nonempty string passes handler input validation; no object ownership, host allowlist, uploaded-file association, or per-user cost limit is checked here. `guardRequest` is called without coach requirements.
6. `analyzePhoto` sends that URL to Anthropic as an image URL with a Dutch portion-estimation prompt. Source code specifies a maximum of 8 items in the prompt, but does not enforce that bound on the parsed array. Source model IDs are `claude-haiku-4-5-20251001` for recognition/parsing/estimation and `claude-sonnet-4-6` for schema suggestion. These are observed source constants, not verified recommendations about currently available models.
7. Identification returns `[{name:string,grams:number|null,confidence:'high'|'med'|'low'}]`. Missing/invalid confidence becomes `med`. Invalid JSON, a non-array response, or absent text collapse to `[]`.
8. Each identified item is enriched sequentially: first best hit from the bundled MDK food database, then Open Food Facts, finally a separate Anthropic per-100g macro estimate. Invalid/nonpositive grams become 100. The MDK search simply takes its top hit; recognition itself is still an estimate.

Successful analysis response:

```ts
{
  imageUrl: string,
  items: Array<{
    name: string,
    sourceItem: object | null,
    grams: number,
    macros: {
      kcal: number, eiwit: number, vet: number, kh: number, vezels: number,
      grams: number, scaled: boolean, estimated?: boolean
    },
    confidence: 'high' | 'med' | 'low',
    source: 'mdk' | 'off' | 'claude' | 'none'
  }>,
  message?: string
}
```

`sourceItem` for an MDK match contains the bundled catalog record: `{id:"mdk_<zero-padded catalog index>",name,aliases,category,subcategory,portie:{display,grams,unit},macros:{kcal,eiwit,vet,kh,vezels},micros}`. Search-only `score` and `searchKey` are stripped from the JSON response. Those catalog macros are per stated portion and `scaleToGrams` scales by `targetGrams/portie.grams`; do not reinterpret them as per-100g values. OFF `sourceItem` is `{id:"off_<barcode>",name,brand,source:'off',portie:{display,grams,unit:'g'},macros,per100,micros:[],image,nutriscore}`. `per100` may contain nulls, although the old display macros coalesce them to zero. AI/none matching has `sourceItem:null`.

`items:[]` returns 200 with `message:'Geen items geïdentificeerd op de foto.'`. The `none` fallback returns all macros as zero, `scaled:false`, `estimated:true`, `confidence:'low'`. Malformed estimate JSON also returns zero macros. This conflates unknown nutritional values with real zero and must not be retained as a success behavior.

The browser review step displays/edit/removes recognized items, permits choosing `ontbijt|lunch|diner|snack`, adjusts portions/macros, and requires “Toevoegen aan dag”. Confirmation builds:

```ts
POST /api/voeding-log
{
  email: string, datum: 'YYYY-MM-DD', maaltijd: 'ontbijt'|'lunch'|'diner'|'snack',
  photoUrl: string | null,
  items: [{name,grams,kcal,eiwit,vet,kh,vezels,source,confidence,edited,sourceId?}]
}
```

The handler normalizes numeric strings with `parseFloat` and replaces NaN with zero, then calls `postLog('voeding',payload)`. Observed response is `{ok:true,logged:number,applsScriptResult:object}` (including the existing spelling). A returned non-`voeding` type becomes 502. Other downstream rejection shapes can still reach `ok:true`; this matches the previous audit's false-success finding. The UI also updates local items before the write and catches failure without rethrowing. v2 must instead confirm one idempotent database write before displaying success; the existing outbox is the foundation.

Upload/sign/analyse handlers return 405 for wrong method, 400 for the described missing input, and generally 500 `{error:string}` for caught failures. Raw provider `err.message` is exposed and sometimes raw AI output is logged in v1. There is no image cancellation/delete lifecycle in the inspected flow.

## 3. Observed v1 program AI and approval formats

### Coach dictation

`POST /api/save-program`:

```ts
{action:'parse_dictation',tekst:string,exercises:Array<{id:string,name_nl:string}>}
// 200
{workouts:Array<Workout>}
```

Requires nonempty trimmed text, maximum 8,000 characters; only the first 200 supplied exercises enter the prompt. Missing/too-long text produces 400. Parser result is normalized to:

```ts
type Workout = {
  workout_id:string, workout_name:string, workout_focus:string,
  duration_min:number, rpe_range:string,
  exercises:Array<{
    exercise_id:string, exercise_name:string, sets:number,
    reps_target:string, weight_target_kg:number, notes:string
  }>
}
```

Defaults are 60 minutes, RPE `7-9`, 3 sets, reps `8-12`, weight 0. Unknown exercises have an empty `exercise_id`; there is no server verification against the authoritative catalog after parsing. Unreadable/missing JSON `workouts` throws, surfaced as 500 by the handler.

### Coach contextual suggestion

`POST /api/save-program`, `{action:'suggest_schema',email:string,focusHint?:string}` → 200 `{tekst:string,programs_meegenomen:number}`. It reads client profile and programs using Apps Script; a missing profile returns 400. Per-program detail failures become empty workouts; no distinct partial-history warning is returned. The response is human-readable three-block text: rationale/program overview, a machine-parseable dictation block (“BLOK 2”), and open questions. The coach can edit it then invoke the parser. The source comment explicitly calls its training system prompt a placeholder pending an MDK master prompt.

Both coach sub-actions call `guardRequest({coach:true})`. With `AUTH_ENFORCE=true`, this checks coach role and AAL2 unless TOTP is configured off; with enforcement disabled it can return `{session:null}` and this endpoint does not add a fail-closed check. No assigned-client restriction is applied at this endpoint. The ordinary save branch requires `program_id`, `klant_email`, nonempty `workouts`, then calls `postLog('save_program',body)`.

### Client generation and coach proposal review

All routes are `/api/gs?op=<operation>` and use the existing cookie session; they are not browser bearer-token APIs in v1.

| Operation | Request | Response / behavior |
|---|---|---|
| `schema-status` | GET; no target identity | `{success:true,mag_bouwen:true,pending:boolean,voorstel:null|{program_id,program_name}}` |
| `schema-genereer` | POST; identity from session; no required body | `{success:true,program:{program_id,program_name,description,workouts_per_week,weeks_total:12,workouts}}`. Returns a draft without persisting; existing pending ID reused or `voorstel-<timestamp>` generated. No status/start date supplied by generation. |
| `save-program` | POST program fields `{program_id,program_name,description?,status?,start_date?,end_date?,weeks_total,workouts_per_week,workouts}` | Forces `klant_email` from session; returns the `postLog` result. Program ID regex `[A-Za-z0-9_-]{1,64}`. **Observed old default status is `actief`, and `actief|voorstel` are both accepted.** |
| `schema-voorstellen` | GET, coach | `{success:true,voorstellen:[{program_id,email,program_name,workouts}]}`. Reads only 1,000 newest Supabase rows, groups `user_id+program_id`, filters latest status `voorstel`. |
| `schema-beslis` | POST `{program_id,email,actie:'activeren'|'afwijzen'}` | `{success:true,program_id,status:'actief'|'afgewezen',applsScriptResult}` after copying program detail and calling `postLog`. `start_date` defaults to today when activating. |

`schema-status` and `schema-genereer` require an actual session regardless of optional global auth enforcement, plus Kompas access from `solo_has_access(email)` unless the user is a coach. Generation limits are intended as 3/day/user plus 120 requests/15 minutes/IP. It reads the profile, all returned program details, and 6 recent workout sessions; those actual weights are incorporated in the focus hint. Suggestion text is parsed between BLOK 2 and BLOK 3, then converted to workouts. No workouts produces 502. Several upstream profile/history errors silently become empty history; pending-proposal read failure silently means “no pending proposal”.

`save-program` uses the Solo entitlement guard. A coach may preview another email through `?as=<email>` there; clients cannot use a foreign `as`. That preview path does not independently require AAL2 or assigned-client access. Its existing-owner check is best effort: unavailable program detail does not block writing. Review operations require a coach session and use the common coach MFA guard; they do not confirm coach assignment to the submitted target, and a decision trusts the supplied email rather than explicitly comparing it with the loaded program owner. `schema-beslis` reports `success:true` around its downstream result. These are security/reliability defects to correct, not necessary product behavior to preserve.

Rate limiting depends on Redis/KV; missing configuration or a store error permits requests. The 3/day limit is therefore not guaranteed in v1. Ordinary coached clients do not get the Kompas generation entitlement automatically.

## 4. Current v2 gaps and invariants to preserve

- Photo-analysis button is disabled; no media upload, recognition service, review dialog, or storage deletion exists yet. Nutrition rows still retain `photoUrl:null` for new manual entries and can read grouped legacy photo items.
- Manual coach program builder exists; AI suggestion/dictation, client generation, entitled access, pending proposals, and approve/reject UI/service are absent from the inspected v2 files.
- Current `saveProgram` allows coach-written `concept|actief|afgerond`. Clients cannot author programs. Do **not** broaden that generic API to allow active client writes. Add a separate proposal API and narrowly scoped server/database transition.
- Keep all existing workout/exercise fields, editable review, history-based suggestions, client proposal edits, and coach decision workflow. Approving creates a real program version that the existing client workout screen can execute.
- v1 also contains section AI advice (`ai-advies`) and coach day interpretation (`interpretDaySummary`). They are adjacent parity work, not substitutes for the program/photo features documented here; keep them on the main feature ledger.

## 5. Proposed safe local/staging replacement

This section is a design contract for agreement, not implemented behavior.

### Common server boundary

Use same-origin `/api/v2/…` routes, no browser calls to Anthropic/Cloudinary. The server must reject any runtime outside the existing explicit local/staging policy. Authenticate `Authorization: Bearer <Supabase access token>` with Auth, then load role/assignment from profiles. Use a user-scoped Supabase client for owned reads/writes and private Storage access; service keys never enter the browser. Coach operations require actual AAL2 plus assigned-client access (admin may access all), always enforced by database policies as well.

All writes and paid requests carry `request_id` UUID. A server-persisted receipt binds `(actor_id,operation,request_id)` to a canonical payload hash. Same key/same payload returns the original result; same key/different payload returns 409. An in-progress request returns 202 plus a polling reference; a lost browser response never blindly repeats a paid call. Persist quota reservation before provider work, use bounded timeouts, and fail closed for unavailable quota/authorization stores. A provider timeout after an uncertain charge is an explicit recoverable request state, not a reason for automatic unlimited retries.

Success/error envelope:

```ts
// Success
{ok:true,request_id,data:object,warnings?:[{code,message}]}
// Failure: no raw provider payload, secret, prompt, or personal profile in message/log
{ok:false,request_id?,error:{code,message,retryable:boolean}}
```

Use 400 validation, 401 session required, 403 role/MFA/entitlement, 404 inaccessible object, 409 idempotency/state conflict, 413 file too large, 415 unsupported image, 422 unusable AI result, 429 quota with Retry-After, 502 provider failure, 503 feature/config unavailable, 504 bounded timeout. Capability absence must be stated honestly in UI; a fixture result is only usable in local automated tests with an injected provider and visible test provenance, never as a production-looking fallback.

### Private meal-photo storage

Use a private Supabase Storage bucket `nutrition-photos` plus a metadata table (`media_assets`) with ID, owner UUID, opaque object path, MIME, size, state, creation time, and optional attached nutrition-row ID. Path: `<user_id>/<asset_uuid>.<normalized-extension>`; never use email in URLs/paths. Clients upload/read only their own objects; assigned coach/admin reads require AAL2. Public-read bucket is prohibited.

Proposed initial limits: JPEG, PNG, WebP; 10 MiB accepted original; normalize orientation/re-encode, strip metadata, constrain dimensions before provider submission. HEIC camera input must offer conversion or a clear unsupported-format explanation with a manual-entry route; do not show a successful empty analysis. Enforce decoded MIME and dimensions server-side, not just the file extension. Proposed TTLs: 60-second authorized preview URL; unattached upload cleanup after 24 hours. Confirm retention policy for attached meal photos before staging release; do not delete historical photos by inference.

Routes:

```ts
POST /api/v2/media/uploads
{request_id,content_type,byte_size}
=> {asset_id,bucket:'nutrition-photos',path,upload_token,expires_at}

POST /api/v2/media/uploads/:asset_id/complete
{request_id}
=> {asset_id,state:'ready',preview_url,preview_expires_at}

POST /api/v2/media/:asset_id/preview
{} => {preview_url,expires_at}

DELETE /api/v2/media/:asset_id
{request_id} => {asset_id,deleted:true}
```

Completion verifies the uploaded object, ownership, size/type, and normalization. API chooses path; arbitrary URL input is not accepted. Delete handles orphan/cancelled assets and explicit user removal, with attachment/reference rules. A signed URL expiring cannot invalidate the saved nutrition log: persist `{asset_id,photoPath}` in `nutrition_logs.data`, resolve previews on demand, and retain existing legacy `photoUrl` for read compatibility without copying legacy remote media.

### Photo AI and confirmed meal save

```ts
POST /api/v2/ai/nutrition
{request_id,asset_id}
=> {analysis_id,asset_id,items:[{
  id,name,grams,confidence:'high'|'med'|'low',source:'mdk'|'off'|'ai'|'manual',
  sourceId:null|string,macros:null|{kcal,eiwit,vet,kh,vezels},
  per100:null|{kcal,eiwit,vet,kh,vezels},estimated:boolean,requires_review:boolean
}],warnings:[]}
```

Server loads only authorized private image bytes and sends those to the configured provider. Resolve MDK catalog first, optional bounded OFF second, provider estimate last; retain visible source/confidence. Validate response schema and enforce at most 8 recognized items. Missing macro data stays `null` with `requires_review:true`; it cannot silently count as zero. Invalid AI JSON is 422. Legitimate no-food recognition is a distinct result, with manual entry/retry choices.

The browser preserves editable drafts, preview, meal selection, item removal, name/grams/macros edits and estimate labels. Nothing is logged by recognition alone. Confirmation calls the existing outbox/saveRecord for one grouped nutrition row with `request_id`, `log_date`, and `data:{datum,maaltijd,items,asset_id,photoPath,photoUrl:null,analysis_id}`. Numeric validation and actual persisted-row confirmation are mandatory. Link the asset to the saved log atomically or via an idempotent attachment confirmation; failure leaves a clearly recoverable receipt, not duplicate meals. Removing the last referenced meal/asset needs an explicit linked cleanup policy.

### AI programs and separate proposal lifecycle

```ts
POST /api/v2/ai/programs/parse
{request_id,tekst} => {workouts,unmatched_exercises:[],warnings:[]}

POST /api/v2/ai/programs/suggest
{request_id,user_id,focusHint?} => {tekst,workouts,programs_meegenomen,context_as_of,warnings:[]}

GET /api/v2/program-proposals/status
=> {eligible:boolean,pending:null|Proposal}

POST /api/v2/ai/program-proposals/generate
{request_id,focusHint?} => {proposal_draft,context_as_of,warnings:[]}

POST /api/v2/program-proposals
{request_id,proposal_id?,expected_version?,program:ProgramData}
=> {proposal:Proposal}

GET /api/v2/program-proposals?status=pending&offset=0&limit=100
=> {items:Proposal[],next_offset:null|number}

POST /api/v2/program-proposals/:id/decision
{request_id,expected_version,decision:'approve'|'reject',reason?:string}
=> {proposal:Proposal,program_version:null|PersistedProgramRow}
```

Coach parser/suggestion is AAL2 plus assignment; catalog is loaded server-side, not trusted from browser IDs. Preserve 8,000-character dictation limit and complete workout field structure. Unknown exercises remain an explicit editable unresolved match; no active save until resolved against the catalog. Program validation reuses and extends the current `saveProgram` rules (IDs, bounded sets/reps/weights, duration, finite numbers). Context reads all latest program versions with real pagination and the relevant recent logs; profile/history failures produce a useful error or explicit partial-context warning, not an empty-history claim. Do not send names/emails or unrelated private notes merely because they exist in the profile.

Client eligibility is an explicit server-owned entitlement equivalent to Kompas access, not editable user metadata and not “all clients”. The proposal draft stays editable and unpersisted until user confirmation, preserving v1 behavior. Proposal writes force owner to the session, force `pending`, and use optimistic versions to avoid overwriting coach decisions. Clients can edit their pending proposal but cannot mark it active/rejected/approved. One pending proposal per owner/program is enforced in the database, not by a read-then-write race.

Suggested dedicated `program_proposals` record: `{id,user_id,program_id,version,status:'pending'|'approved'|'rejected',data,created_at,updated_at,reviewer_id?,reviewed_at?,review_reason?,approved_program_row_id?}`. Owner reads their proposals; assigned coach/admin AAL2 reads/reviews. Approve performs a transactional, idempotent transition that creates a validated immutable `programs` version with `data.status:'actief'`; reject creates no active version. A stale `expected_version` or already-conflicting decision is 409. Grouping/deduplication always includes owner UUID plus program ID. Preserve pending/rejected visibility separately from executable programs.

The v1 ability for a client to set `actief` directly is deliberately corrected to the accepted v2 authorization contract; self-service editing and proposal submission remain available. Manual coach programs continue working when the AI provider is unavailable. Initial generation quota should preserve v1's 3/day/client entitlement limit, implemented in a reliable server store; coach/photo quotas need explicit configurable values before external staging calls.

## 6. Configuration and separate credentials

Observed v1 environment names:

- Anthropic: `ANTHROPIC_API_KEY`.
- Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- Supabase/Auth: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_ENFORCE`, `COACH_EMAILS`, `ADMIN_EMAILS`, `COACH_TOTP`.
- Apps Script compatibility: `APPS_SCRIPT_URL`, `APPS_SCRIPT_HMAC_SECRET`.
- Rate/cache storage: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, alternatives `KV_REST_API_URL`, `KV_REST_API_TOKEN`.
- Open Food Facts identification: `OFF_USER_AGENT` (not a credential).

Proposed v2 names, pending coordinator agreement:

- Keep existing `MDK_MODE`, `MDK_SUPABASE_URL`, `MDK_SUPABASE_PUBLISHABLE_KEY` browser-safe runtime contract.
- Server only: `MDK_AI_ENABLED`, `MDK_AI_PROVIDER`, `MDK_ANTHROPIC_API_KEY`, `MDK_AI_MODEL_VISION`, `MDK_AI_MODEL_PROGRAM`, `MDK_AI_MODEL_PARSE`, `MDK_AI_DAILY_CLIENT_LIMIT`, `MDK_AI_DAILY_COACH_LIMIT`, `MDK_AI_DAILY_PHOTO_LIMIT`, `MDK_OFF_ENABLED`, `OFF_USER_AGENT`.
- Only if server service operations are actually necessary: `MDK_SUPABASE_SERVICE_ROLE_KEY`, server process only. Prefer user-scoped RLS and narrow reviewed database functions over general service-role data access. Persist provider receipts/quotas server-side in private database tables; Redis is not required if the database implements those atomically.

A separate staging Supabase project (Auth/DB/Storage) and separately authorized Anthropic development/staging key with a bounded spend budget are required for genuine external staging verification. No existing production secret is to be copied or used by inference. Local Storage/DB do not need external credentials. Provider contract tests can run with injected local fixtures; those tests prove API handling, not real AI quality. Cloudinary credentials are unnecessary for new v2 media if private Supabase Storage is used. Apps Script/HMAC credentials are unnecessary for new v2 writes; any legacy read/sync verification is a separate explicitly isolated integration task. OFF is public, but external lookups should be explicitly enabled in staging and mocked in local deterministic tests.

## 7. Concrete implementation and evidence checklist

Proposed files (create only after agreeing this contract):

1. `server/api.mjs`, `server/auth.mjs`: route dispatcher, bearer validation, assignment/AAL2/entitlement, same-origin policy, safe errors, limits. Wire into existing `scripts/serve.mjs`; deployment adapter must use the same handlers.
2. `server/media.mjs`, `server/image-normalize.mjs`: upload completion, private asset access, validated normalization, preview/delete lifecycle.
3. `server/ai/provider.mjs`, `server/ai/anthropic.mjs`, `server/ai/nutrition.mjs`, `server/ai/programs.mjs`: injected provider, strict schemas, catalog matching, context assembly, bounded failures.
4. `server/ai/requests.mjs`, `server/program-proposals.mjs`: durable quota/receipt state and transactional proposal transition.
5. `assets/services/media.js`, `assets/services/ai.js`, `assets/services/proposals.js`: browser bearer requests, safe typed errors, persistent request IDs. Add named exports in `assets/services/index.js` only after implementation.
6. `assets/features/client/nutrition-photo.js` + `app/voeding.html`: camera/file workflow, analysis/edit/retry/confirmation, integrate existing outbox. `assets/features/client/program-proposal.js` + appropriate training page: entitlement-aware generation/editor/pending state.
7. `assets/features/coach/program-ai.js`, `assets/features/coach/proposals.js`, existing program builder/page: dictation, suggestion, unresolved exercises, review/approve/reject.
8. New CLI-generated migration(s): private bucket/storage policies; `media_assets`; durable AI request/quota records; entitlement lookup; `program_proposals` plus optimistic/idempotent decision transaction. Coordinator owns schema and checks real RLS.
9. `tests/media.test.mjs`, `tests/ai.test.mjs`, `tests/proposals.test.mjs`; expand actual database tests and browser suites with deterministic injected-provider responses. Do not substitute mocks for real local DB/Auth/Storage evidence.

Required proof before claiming parity:

- Anonymous, foreign client, unassigned coach, and AAL1 coach blocked from image/program operations; assigned AAL2 coach and owner granted only their intended actions.
- Actual local private upload, completion, authorized preview, expired preview refresh, cancellation, and unauthorized path access tested against Storage.
- Wrong file type, oversized file, failed normalization, AI invalid JSON, legitimate no items, partial macro failure, provider timeout/rate limit/missing credentials all visible and recoverable.
- Original photo items remain editable; no zero-placeholder calories accepted; only confirmed persisted meal changes totals; repeated confirm/reload/lost response creates exactly one meal and one paid-operation receipt.
- Program dictation maps catalog IDs; unresolved exercises block activation; recent history is demonstrably supplied; context failures are explicit.
- Kompas eligibility is server-owned; client draft remains editable; pending proposal survives reload; reject never activates; approve creates exactly one executable program version; concurrent edit/decision is detected; no pagination truncation.
- Real staging provider test uses a synthetic meal image and synthetic client context only, after separate credentials/configuration exist. Record model/config/test date and distinguish provider quality checks from deterministic fixture coverage.
