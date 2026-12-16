# Admin, onboarding and Kompas contract

Status: proposed implementation contract for coordinator review. Source inspection only; no production/API calls, app edits or schema changes were performed for this review. This document is not evidence of deployment or completed feature parity.

## 1. Authoritative source and current gap

Read sources:

- v1 `admin.html`: searchable profiles, coach assignment, promote/demote, client data inspection and recent synchronization failures.
- v1 `api/auth.js`, `opInvite`; `lib/auth.mjs`, `adminCreateUser`, `getSession`, `guardRequest`, `adminEmails`.
- v1 `lib/coach-handler.mjs`: `requireAdmin`, `adminProfiles`, `adminSetCoach`, `adminSetRole`, `adminClientOverview`.
- v1 `lib/solo-handler.mjs`: webhook, membership status, coach preview, member list, conversion in both directions, entitled program/data routes.
- v1 `lib/entitlement.mjs`, `supabase/migrations/0003_solo_entitlement.sql`, `solo/db/schema.sql`.
- v1 `apps-script/Code.gs`: `handleSetWorkflowFlags`, `set_klant_profiel`, `generatePrepJsons` and the `Klant_Profielen` fields.
- v2 `supabase/migrations/20260909141301_local_v2_baseline.sql`, service/session modules, `coach/beheer.html` and `assets/features/coach/account.js`.

Current v2 supports database-backed roles `client`, `coach`, `admin`, coach assignment reads and admin update RLS, with `aal2` required for cross-client access. The coach Beheer page only shows the current account and sign-out. There are no implemented invite/role/assignment workflows, membership tables, membership provider handlers, conversion operations or Kompas access gate. The fresh baseline has `klant_profielen` with `data` and `workflow_flags`; it does not contain the legacy entitlement bridge.

Important source contradictions:

1. The v1 `requireAdmin` implementation permits any authenticated coach; an earlier comment says `ADMIN_EMAILS`, but that allowlist is not called by this guard. V2 must use the actual `profiles.role=admin` model already established by the build contract for administrative privileges. Existing legitimate operators must be mapped deliberately during migration so admin capability is retained.
2. v1 invite accepts `role=coach` and puts it into Auth app metadata, while the new-user profile trigger defaults to `client`. V2 must not reproduce this divergence or let coaches create privileged peers.
3. Comments call conversion/event writes idempotent, but `membership_events` has no provider event identifier, each retry appends another audit row, and its write result is ignored. Account creation treats any 422 as “already exists”; other validation failures could be misclassified.
4. v1 conversion may report `ok:true` after access changed while profile/WF2 work failed. Its warning is real partial completion, not proof of a fully completed conversion.
5. `solo/db/schema.sql` is an older design, not the migration authority. Migration `0003` explicitly states the old `solo_daily_logs`, `solo_body_comp`, `solo_targets` were not used: log data lives in shared `daily_logs`, `body_metrics`, `targets`, etc. Do not create duplicate histories from the obsolete schema.

## 2. Complete feature requirements

| ID | Required user outcome | Scope and acceptance |
| --- | --- | --- |
| ADM-01 | Search all profiles and see name, email, role and assigned coach. | Admin only; stable paginated list and truthful count, including unassigned clients. Error is not an empty successful roster. |
| ADM-02 | Assign, reassign and unassign a client. | Target must be client; target coach must be coach; no self-assignment. Persisted result and audit; previous coach immediately loses reads/writes. Client history ownership never changes. |
| ADM-03 | Promote and demote coach roles. | Admin only with MFA. No self-demotion, no demotion with assigned clients, no deletion/demotion of last admin through UI. Promotion clears prior coach assignment. Existing sessions must observe the database role without waiting for stale metadata. |
| ADM-04 | Create a client account ready for email-code login. | Admin can assign an eligible coach; coach may create only a new client assigned to themselves. Existing account detected explicitly, never silently reassigned. Preserve v1 no-invitation-email behavior: account creation is not a sent invitation. |
| ADM-05 | Inspect per-client data and synchronization health. | Exact counts for daily, nutrition, workout, body, weekly, targets, programs, feedback; first/last available dates, latest daily log, recent sync failures. Admin-only sanitized details and explicit unavailable states. |
| KMP-01 | Receive membership creation, renewal, cancellation, pause and expiry events. | Authenticated provider adapter; stable event deduplication, ordering, account provisioning and durable current state. New active member can request login code; intake may remain pending. |
| KMP-02 | Read actual current access and period end. | Self only, or assigned coach/admin read-only preview. Denied/expired/configuration-failed are distinct outcomes. Fail closed on unavailable entitlement checks. |
| KMP-03 | Convert coached client to Kompas. | Preserve account/data/assignment; activate an explicit manual grant, set mode Kompas, ensure minimal intake record and daily workflow enabled. Show whether intake still needs coach completion. |
| KMP-04 | Return Kompas client to coached mode. | Immediate end of self-service access without grace; preserve account, logs, existing payment-event history and coach assignment; reenable human-feedback workflow. |
| KMP-05 | List mode/access badges and available actions. | Assigned coach or admin scope; show source/status/period/intake need without raw webhook payload. Main roster must distinguish paid/granted access from coaching mode. |
| KMP-06 | Preview a client's Kompas experience. | Persistent preview label; assigned coach/admin only; never exchange actor identity for target identity. Preview is read-only, and no client mutation route accepts a preview target. |
| KMP-07 | Preserve entitled functionality beyond login. | Data, metrics, daily advice, programs, proposal status and self-service schema actions all enforce the same access decision. A hidden navigation link is not enforcement. Shared logging eligibility must be explicitly distinct from paid Kompas features. |
| OPS-01 | Recover partial operations and inspect attempts. | Operation ID, status, retryable failure and component completion; repeated retry does not duplicate grants/accounts/audit events. No fake success after downstream failure. |

## 3. Legacy API behavior to cover

The URLs below describe the source implementation, not endpoints to call during the build.

| Legacy endpoint | Request | Response/side effects |
| --- | --- | --- |
| `GET /api/gs?op=admin-profiles` | Current coach session | `{success,profiles:[id,email,voornaam,role,coach_id,coach_email],coaches:[id,email,voornaam]}`; service-role all-profile read. |
| `POST /api/gs?op=admin-set-coach` | `{user_id,coach_id:null or UUID}` | `{success,user_id,coach_id}`; validates both profile roles. |
| `POST /api/gs?op=admin-set-role` | `{user_id,role:'client' or 'coach'}` | 409 and `klanten` if coach still has clients; profile patch then Auth metadata patch; possible partial 502. |
| `GET /api/gs?op=admin-client-overview&user_id=…` | UUID | `{success,profiel,tabellen,laatste_daglog,sync_failures}`; eight table counts and last ten failures. |
| `POST /api/auth?op=invite` | `{email,voornaam,role?}` | `{ok}`; creates confirmed Auth user with app metadata, no invitation email. |
| `POST /api/gs?op=skool-webhook` | Header `x-solo-webhook-secret`; `{email,event,status?,external_id?,member_id?,current_period_end?,voornaam?,first_name?}` | Creates missing active account, appends event and upserts member; returns `{ok,email,status,account}`. Events include `member.added`, `member.cancelled`, `member.renewed`; regex fallback derives status when absent. |
| `GET /api/gs?op=kompas-members` | Coach session | `{ok,members:[email,status,tier,source,current_period_end]}`. Source implementation returns all members; v2 requires assignment scope. |
| `POST /api/gs?op=kompas-convert` | `{email,richting:'kompas' or 'begeleiding',voornaam?,naam?}` | Forward: `{ok,email,richting,account,wf2,access,warnings}`. Reverse: `{ok,email,richting,access,warnings}`. Missing/unknown direction defaults forward in v1; v2 must reject invalid direction. |
| `GET /api/gs?op=me&as?` | Session, optional preview email | `{email,target,voornaam,previewing,access,coach,tier,status,current_period_end}`. |
| `GET /api/gs?op=metrics&metric=&range=`, `advies&date=`, `programs`, `program&id=` | Entitled self/coach preview | Metrics, own daily advice, `{success,actief,vorig,voorstel}`, owned program details respectively. |
| `POST /api/gs?op=save-program` | Program metadata and workouts | Owner forced from session; status accepts `actief`/`voorstel`. The new contract permits client proposals through a separate service, not direct active-coach-program replacement. Preserve self-service capability through that review flow. |

## 4. Proposed v2 callable contract

Use server-only privileged handlers plus database transactions. Browser services remain the UI boundary. Proposed paths and method names below are implementation specifications, not currently callable exports. No direct browser Auth Admin/service-role calls. A single `/api/admin` router and `/api/kompas` router are acceptable; exact deployment grouping may change without changing these semantics.

All mutations include `request_id` UUID, bounded validated JSON and optional `expected_version` for updates. Respond with `{operation_id,status:'completed'|'pending'|'failed',result?,error?:{code,message,retryable}}`. Use 200/201 only for completed work; 202 for durable queued/pending work; 400 invalid, 401 unauthenticated, 403 unauthorized/MFA, 404 invisible or missing target, 409 conflict/idempotency-key reuse, 429 throttled, 503 configuration/unavailable. Repeated identical request ID returns the recorded result. A changed payload using the same ID returns 409.

| Browser service / handler action | Input | Result | Authorization |
| --- | --- | --- | --- |
| `listAdminProfiles` / `GET profiles` | `query,role?,coachId?,cursor?,limit<=100` | `items,total,nextCursor`, minimal coaches list or separately paginated eligible-coach lookup | Admin + aal2 |
| `createClientAccount` / `POST accounts` | `request_id,email,voornaam,coach_id?` | `user_id,account:'created'|'existing',assigned_coach_id,onboarding_status,mail_sent:false` | Admin + aal2; coach + aal2 may create new self-assigned client only |
| `assignCoach` / `POST assignment` | `request_id,user_id,coach_id:null or UUID,expected_version` | Updated profile + new version | Admin + aal2 |
| `changeProfileRole` / `POST role` | `request_id,user_id,role:'client'|'coach',expected_version` | Updated profile; sessions are checked against this canonical role | Admin + aal2; admin bootstrap/promotion reserved for separately audited operator workflow |
| `getAdminClientOverview` / `GET client-overview` | `user_id` | Profile, per-table `{count,first,last,error?}`, last daily, sanitized recent failures | Admin + aal2 |
| `getOperation` / `GET operations/:id` | Operation UUID | Status, sanitized steps, retryable error and result | Initiating actor or admin; target scope revalidated |
| `retryOperation` / `POST operations/:id/retry` | Same immutable operation/payload; retry ID optional | Same operation progresses; no duplicate side effects | Same authorization as original action, rechecked now |
| `getKompasAccess` / `GET access` | No target for self; `preview_user_id?` for authorized preview | `actor_id,target_id,previewing,mode,access,status,tier,source,current_period_end,onboarding_status,checked_at` | Self; assigned coach/admin + aal2 for preview |
| `listKompasMembers` / `GET members` | Cursor, limit | Scoped minimal membership summaries; no raw payload | Coach/admin + aal2 |
| `convertClientMode` / `POST conversion` | `request_id,user_id,direction:'kompas'|'begeleiding',expected_version` | `mode,access,grant,workflow_flags,onboarding_status,version` after atomic finalization | Assigned coach/admin + aal2; target must be client |
| `acceptMembershipEvent` / `POST provider-events/skool` | Signed/secret-authenticated normalized event, described below | `{event_id,duplicate,applied,operation_id}` | Provider credentials only; browser sessions do not authorize provider events |

Use a normalized UUID identity for all browser actions. Server resolves provider email against Auth/profile identity; it never accepts a browser-provided role, actor, entitlement result or target ownership claim. Email canonicalization is trim + lowercase only: do not strip dots or plus suffixes.

`createClientAccount` must distinguish an existing account from invalid creation input using verified Auth result/user lookup, not blanket HTTP 422 matching. If an account already belongs to a different coach, the coach caller gets a generic conflict and no private details. An admin can follow the separate assignment workflow. Coach role creation is not exposed by this method.

## 5. Proposed persistence and invariant ownership

Existing tables retained:

- `profiles(id,email,voornaam,role,coach_id)`: canonical role and current assignment. Add a monotonic version/updated timestamp for optimistic conflicts if not otherwise supplied by a transactional RPC. Database must enforce role/assignment/self-demotion/last-admin rules, not just UI. Current broad admin update policy alone is insufficient for the proposed invariants.
- `klant_profielen(user_id,email,data,workflow_flags)`: intake data and workflow flags. Preserve unknown profile fields. Normalize `workflow_dagelijks`, `workflow_wekelijks`, `workflow_adherence` into booleans in `workflow_flags`. Do not rewrite the whole JSON with a minimal profile.
- Shared log/program/feedback/target tables retain existing `user_id` ownership through all transitions.

Proposed new tables, with private schema or explicit revoke/RLS preventing direct client access:

| Table | Required columns/uniqueness | Purpose |
| --- | --- | --- |
| `client_access_modes` | `user_id` PK/FK, `mode` enum `begeleiding/kompas`, `version`, `changed_at`, `changed_by`, `operation_id` | Canonical mode; avoids treating paid subscription state as coaching mode. Mode change and profile workflow updates committed together. |
| `membership_grants` | `id`, `user_id`, `source` enum `skool/stripe/apple/manual`, `external_id`, `status`, `tier`, `started_at`, `cancelled_at`, `current_period_end`, `source_event_id`, `source_occurred_at`, `version`; unique provider+external subscription identity, and one active manual conversion grant per user | Independent grants prevent manual conversion from overwriting billing-source history. Only Skool/manual adapters are implemented initially; no unsupported provider is advertised. |
| `membership_events` | `id`, unique `(source,provider_event_id)`, `user_id?`, canonical email, type, occurred/received times, payload hash, sanitized bounded payload, apply status/error, operation ID | Immutable accepted event record and replay evidence; state changes and event applied marker transactional. Preserve legacy audit rows with `source='legacy-import'` in import metadata if source enum differs. |
| `admin_operations` | UUID PK, actor or provider identity, action, target, request hash, status, step checkpoints, expected/result versions, attempts, timestamps, sanitized failure; unique actor/action/request ID | Durable recoverable provisioning and conversion orchestration, including external Auth side effects. |
| `admin_audit_events` | Append-only ID, operation ID, actor, target, action, before/after authorization fields, time, outcome | Auditable assignment, role, mode and grant changes; no unbounded raw health logs or secrets. |

A minimal-member response may use a compatibility view named `solo_members`; the canonical grant model remains source-separated. Do not silently retain “last provider overwrites all access” behavior from the old one-row-per-email table. Final names can be reconciled with the data agent before migration authoring; semantics and uniqueness requirements must remain.

Atomic invariants:

- Assignment update, version bump and audit in one transaction. Validate/lock both target client and destination coach; concurrent coach demotion cannot leave invalid assignments.
- Demotion checks assigned clients under locks; protect last-admin and self-demotion. RLS helper evaluates actual current role, not only cached JWT role.
- Access is true for a non-preview client only when `mode=kompas` AND at least one effective grant qualifies. Active qualifies; cancelled/paused qualifies only until a strictly future `current_period_end`; inactive never qualifies. Missing data/configuration never grants access.
- `begeleiding` transition sets mode immediately and cancels manual conversion grant without grace, while preserving provider billing records. Even a still-paid provider grant cannot enable Kompas features in coached mode. Return to Kompas is an explicit new transition. This preserves legacy immediate revocation behavior without destructively replacing independent billing state.
- Initial provider activation for a previously unclassified new client creates Kompas mode and `onboarding_status=pending_intake`; it must not silently convert an existing coached client. Existing-mode/provider conflict becomes a reviewable operation.
- Forward conversion keeps assignment, creates missing minimal intake only, sets daily flag true and Kompas mode together. Preserve weekly/adherence flags if existing; initial minimal intake defaults mirror approved legacy workflow behavior. No invented targets or clinical context.
- Local database transaction can be atomic; Auth account creation and temporary Apps Script synchronization cannot. Durable checkpoints make cross-system orchestration resumable. Only report completed when required authoritative components have succeeded; optional legacy mirror failures are explicit and separately retryable.

## 6. Provider event and replay contract

Normalized input:

```text
{ event_id, occurred_at, email, event_type, status,
  external_id, current_period_end?, first_name?, provider_version? }
```

- `event_id` must be stable across provider/Zap retries; `external_id` identifies the member/subscription, not the event. `occurred_at` is a validated UTC instant used for ordering. Enforce bounded payload, valid email, strict event/status enum and valid nullable period end. Unknown event/status/direction is rejected or quarantined, never regex-mapped into active access.
- Authenticate before provisioning or state reads. The existing Skool bridge uses a shared secret header. Verify it in constant time and rotate credentials. If the configured sender supports signed timestamped payloads, validate signature over raw bytes and bound replay age; do not invent a provider signing format.
- Event ID + payload hash duplicate: same body returns prior outcome; different body returns conflict/quarantine. Duplicate active events must not reset original `started_at` or create another Auth account, manual grant or audit state change.
- Older events are durably recorded as ignored/out-of-order and cannot overwrite newer state. Equal-time conflicting events need provider sequence or review; do not guess precedence by arrival order. A single request transaction locks the applicable grant.
- Account creation is only required before activating a new member; inactive/cancelled unknown emails can be retained as events without granting access. Auth transient failure leaves a retryable operation and no completed activation.
- No silent success if event/audit persistence fails. Acknowledgement requires durable receipt; background processing may return accepted with operation status. Errors must support sender retry without duplicate side effects.
- Existing v1 event payloads lack stable event ID/time. Provider configuration must add them before cutover. Until that is verified, retain the v1 bridge or use a clearly quarantined compatibility adapter; do not treat a guessed hash of mutable payload as a fully reliable lifecycle key.
- Access cache cannot mask revocation. Prefer a current DB function for writes and short-lived reads with explicit invalidation/versioning across workers. The old per-process 30-second cache is not sufficient proof of immediate revocation.

## 7. Environment variable names only

Observed v1 names relevant to these flows:

- Auth/provisioning: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- Legacy role/auth switches: `AUTH_ENFORCE`, `COACH_EMAILS`, `ADMIN_EMAILS`, `COACH_TOTP`.
- Provider bridge: `SOLO_WEBHOOK_SECRET`.
- Temporary Apps Script bridge: `APPS_SCRIPT_URL`, `APPS_SCRIPT_HMAC_SECRET`.
- Existing cache/rate-limit adapters: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `KV_REST_API_URL`, `KV_REST_API_TOKEN`.

Observed v2 public-runtime names: `MDK_MODE`, `MDK_SUPABASE_URL`, `MDK_SUPABASE_PUBLISHABLE_KEY`. Confirm runtime configuration module names before implementation if changed concurrently.

Only public URL/publishable configuration belongs in browser runtime JSON. Provisioning/provider/signing/cache tokens stay server-side and outside client bundles/logs. V2 privileged flows have no auth-off or MFA-off fallback. Do not infer privileges from a legacy allowlist or merely copy its default email. No secret environment values were inspected or included in this contract.

## 8. Migration source mapping and reconciliation

| Source | Target / conversion rule | Proof required |
| --- | --- | --- |
| `auth.users.id,email`, raw metadata `voornaam/naam` | Same identity UUID in migration mapping; normalized email; preserve display name. Auth migration handled through approved supported process, not handcrafted tokens. | Unique UUID↔email mapping; duplicate/case conflicts quarantined; email-change test. |
| v1 `profiles.role`, `app_metadata.role` (`klant/coach`) | v2 canonical `profiles.role` (`client/coach/admin`) | Compare both sources, resolve every conflict explicitly. Admin designation from reviewed actual operators; do not promote every coach automatically. |
| v1 `profiles.coach_id` | Same relationship by migrated UUID | Every non-null reference resolves to eligible coach; unassigned clients remain visible to admins; cross-coach denial before/after reassign. |
| `Klant_Profielen` / mirrored `klant_profielen.data` | Existing v2 intake JSON plus normalized workflow flags | Preserve `naam`, `voornaam`, phase/targets/unknown keys; normalize FALSE strings safely; compare flag counts and raw-to-normalized mapping. |
| `Klant_Profielen.begeleidingstype` | `client_access_modes.mode` | Reconcile against member state; blank defaults are recorded as inferred from source convention, not silently treated as active entitlement. |
| v1 `solo_members` | One imported grant for its known source/external identity, plus preserved legacy row snapshot | Match email to user; preserve status/tier/start/cancel/end timestamps; unmatched members remain import exceptions. Source history already overwritten in v1 cannot be reconstructed without additional evidence. |
| v1 `membership_events` | Append-only imported audit records with stable legacy-row ID key | Preserve original received timestamp and payload; lack of provider event ID/occurred time is explicit. Never replay ambiguous old events over current member state. |
| Shared `daily_logs`, `nutrition_logs`, `workout_logs`, `body_metrics`, `weekly_summaries`, `targets`, `programs`, `feedback` | Existing v2 shared tables, same user ownership | Counts, key sets, date bounds, canonical payload hashes and sampled nested content; no second copy via obsolete `solo_*` schema. |
| v1 `sync_failures` | Private import/reconciliation diagnostics | Keep failure type/reason/time and affected identity; secrets removed; admin-only inspection. Unknown or missing failures are not presented as resolved. |
| Apps Script workflow mirrors/caches | Explicit transitional bridge or native equivalent | A successful Google HTTP response must include correct action type and persisted result; test old-deployment fallback rejection. No automatic production replay. |

Migration dry run must produce row-level exception and reconciliation reports plus an explicit rollback plan. V1 remains running until staging parity and provider event handoff are proven. Source changes after snapshot require a defined delta window; don't assert zero-loss from one export. Never apply the fresh local baseline to existing production.

## 9. Verification matrix before activation

1. **Authorization:** anonymous/client/coach-a/coach-b/admin × aal1/aal2; verify every admin and Kompas action, guessed target UUID, provider endpoint and direct table/RPC route. Coach cannot promote, assign others or read unrelated memberships. Client cannot see raw events, operations of others or service credentials.
2. **Role/assignment:** new client self-assigned creation, admin chosen assignment, duplicate existing account, reassignment revokes old coach immediately, demotion conflict, self-demotion rejection, last-admin guard, concurrent assignment/demotion, preserved logs and private-note visibility after reassignment.
3. **Provisioning:** confirmed new account can request email code; no unsolicited invitation mail; explicit existing-account response; invalid 422 not treated as existence; partial Auth success resumes without creating second identity.
4. **Entitlement:** active/inactive/cancelled/paused × absent/past/exact-now/future period; mode gating; manual and provider grants coexist; reverse conversion immediately revokes self-service without deleting payment records or history.
5. **Events:** invalid credentials/body/status/time; duplicate identical payload; conflicting event ID; old renewal after cancellation; concurrent events; transient database/Auth failures; audit failure; persisted retry and cache revocation across workers.
6. **Conversion:** existing and missing intake, disabled workflow, existing assignment, provider-mode conflict, partial legacy synchronization, complete retry. Success requires authoritative mode/grant/workflow postconditions, not a green toast.
7. **Feature gate:** direct URL/API access to all Kompas data/advice/metrics/program/proposal paths after expiry/revocation. Assigned-coach preview is visibly read-only and cannot leak another client's data by email or duplicate name.
8. **Migration:** complete source-to-target identity/data/access matrix, unmatched/conflicting reports, provider freeze/delta/replay rehearsal, and rollback rehearsal. No migration is complete merely because counts match.
9. **UX:** keyboard/mobile admin table or responsive list, pending/failed operation recovery, clear role-versus-mode/access vocabulary, changed assignment reflected after reload, no success before persistence and no sensitive raw webhook payload in toast/error text.

Implementation order: agree canonical access/mode and admin role contracts; add isolated schema/RPC and transaction tests; privileged server/services; admin/onboarding UI; provider adapter and operation recovery; Kompas mode/preview UI and all feature gates; migration rehearsal; browser/provider end-to-end staging acceptance. Do not replace this full scope with only a static membership badge or a local demo grant.
