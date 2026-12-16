# Explicit owner deletion of a meal and its photo

Implemented locally on 2026-09-09 by migration `20260909162112_attached_meal_deletion.sql`. This extends `media-foundation-status.md`; it does not broaden browser table or Storage DELETE grants.

## Server contract

Both RPCs take exactly `p_owner_id uuid`, `p_asset_id uuid`, `p_nutrition_log_id bigint` and return the complete asset JSON. All arguments are required; the log ID must be positive. Public functions are invoker wrappers and private implementations are service-only definers with an empty search path and a service JWT check. Explicit ACLs remove PUBLIC/anon/authenticated execution even under broad Supabase default grants.

The HTTP server must authenticate the real current user, load the asset through that user's RLS, and pass the established user ID as `p_owner_id`. A coach's read access is not authority to delete a client's meal. Do not accept an owner ID or role from uploaded metadata or the request body.

- `media_begin_meal_delete`: lock the exact meal row first, then the owned asset. Accept an `attached` pair or a `ready` asset whose same-owner meal was already saved with exact `data.asset_id` and `data.photoPath`. Set `state='deleting'`, `deletion_kind='meal'`, `nutrition_log_id=meal.id`, and `deleted_nutrition_log_id=meal.id`. Keep the meal, its data and the active restrictive foreign key. Repeating the same owner/asset/log operation returns the same pending or completed receipt.
- The HTTP server removes the exact `bucket/path` through the Storage API. A timeout or failure leaves the pending meal visible and retryable. Do not assume an absent HTTP response means either success or failure; repeat the same lifecycle operation.
- `media_finish_meal_delete`: lock in the same order, verify the same owner/asset/log receipt and actual absence from `storage.objects`. Atomically set `state='deleted'`, clear `nutrition_log_id`, and delete exactly the owned meal ID with the original asset/path reference. Keep `deletion_kind='meal'` and `deleted_nutrition_log_id` permanently. Any error rolls back both metadata transition and meal deletion. A completed retry returns its receipt without touching a currently existing row, even if a privileged restore has reused the old numeric ID.

`deleted_nutrition_log_id` is intentionally a historical bigint, not a foreign key. The active `nutrition_log_id` remains a restrictive foreign key until finish. New receipt constraints are null-safe. Existing unattached deletion rows are backfilled to `deletion_kind='asset'` during migration.

## Concurrent and failed operations

All ordinary attach/delete/update operations use the existing log-first, asset-second lock order. The nutrition trigger blocks all updates and direct deletes while a meal deletion is pending. Before begin, immutable photo references and blocked direct DELETE apply both to attached meals and to saved meals whose photo is still ready. A raw delete racing begin therefore cannot leave the photo without its saved meal. During finish, the tombstone is established and its active FK cleared inside the same locked transaction before the exact meal DELETE. This narrow intermediate state permits the service-only finish transaction; it does not become a browser bypass.

Concurrent begin/finish calls converge on one immutable receipt. Concurrent attachment either completes first or observes the pending deletion and fails. A stale outbox save with the deleted asset reference cannot recreate the meal. The final Storage write trigger prevents a delayed original or normalized upload from replacing bytes after deletion begins.

The older `media_begin_delete` and `media_finish_delete` reject a meal deletion receipt in every phase with `MEDIA_MEAL_DELETE_REQUIRED`; neither can remove only the photo and silently drop its meal reference. Cleanup candidates never include meal deletions or attached history. Pending deletion has no automatic cancellation or age-based finalization: the explicit owner retry continues the same operation.

## Responses that matter to HTTP/UI

| Code | Meaning |
| --- | --- |
| `MEDIA_NOT_FOUND` / 404 | Asset does not exist for the established owner. |
| `MEDIA_LOG_NOT_FOUND` / 404 | Begin cannot find the requested meal and there is no matching deletion receipt. |
| `MEDIA_REFERENCE_INVALID` / 409 | Owner, meal, photo reference or historical receipt does not match. |
| `MEDIA_DELETE_PENDING` / 409 | A direct meal mutation attempted to bypass the pending lifecycle. |
| `MEDIA_OBJECT_REMAINS` / 409 | Finish cannot delete the meal because Storage still records its object. |
| `MEDIA_MEAL_DELETE_REQUIRED` / 409 | The older photo-only lifecycle was used for a meal deletion. |
| `MEDIA_STATE_CONFLICT` / 409 | The asset is not eligible for that transition. |

`state='deleting'` is pending, not success. Only `state='deleted'` with the exact historical log ID confirms meal deletion. A missing meal row alone is not a successful deletion receipt.

## Local evidence

- `tests/integration/meal-delete.test.mjs`: 9 passing tests with disposable synthetic users and real local Storage. Covers service-only/owner checks, idempotent parallel begin/finish, retained pending meal, blocked old lifecycle, real byte removal requirement, exact-row deletion, preserved unrelated meals, privileged ID reuse, deletion before attachment acknowledgement, blocked direct-delete/reference-change races, concurrent attach/begin and rollback after injected exact-log deletion failure.
- `tests/integration/media-migration.test.mjs`: replays all five migrations in a disposable database with broad Supabase default grants, existing photo deletion tombstones and an in-progress photo deletion. Confirms backfill, media/admin ACLs, private bucket/final-write guard, indexes and old lifecycle compatibility.
- Existing `media.test.mjs` and the coordinator's `media-http.test.mjs` pass after this change; the latter independently exercises HTTP removal failure followed by successful retry.
- `supabase db advisors --local --type security`: no issues found.

No production mutations, persistent account changes or provider credentials were used. The migration was generated by CLI local schema pull after direct local iteration; data backfill and explicit ACL overrides are included because schema-only diff does not preserve those requirements automatically.
