SET local check_function_bodies = off;

ALTER TABLE "public"."media_assets"
  DROP CONSTRAINT "media_assets_check1";

ALTER TABLE "public"."media_assets"
  ADD COLUMN "deletion_kind" text;

ALTER TABLE "public"."media_assets"
  ADD COLUMN "deleted_nutrition_log_id" bigint;

-- Preserve pre-existing unattached deletion receipts before validating the new constraint.
UPDATE public.media_assets SET deletion_kind='asset' WHERE state IN ('deleting','deleted');

CREATE OR REPLACE FUNCTION private.guard_nutrition_media()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;reference text;begin
 if tg_op in ('UPDATE','DELETE') then
  select * into asset from public.media_assets where nutrition_log_id=old.id or (state='ready' and owner_id=old.user_id and id::text=old.data->>'asset_id' and path=old.data->>'photoPath');
  if found then
   if asset.state='deleting' then raise exception using errcode='PT409',message='MEDIA_DELETE_PENDING';end if;
   if tg_op='DELETE' then raise exception using errcode='PT409',message='MEDIA_ATTACHED';end if;
   if row(new.user_id,new.data->>'asset_id',new.data->>'photoPath') is distinct from row(old.user_id,old.data->>'asset_id',old.data->>'photoPath') then raise exception using errcode='PT409',message='MEDIA_IMMUTABLE';end if;
  end if;
  if tg_op='DELETE' and exists(select 1 from public.media_assets where state='deleted' and deletion_kind='meal' and deleted_nutrition_log_id=old.id and owner_id=old.user_id and id::text=old.data->>'asset_id' and path=old.data->>'photoPath') then
   -- Only the atomic finish RPC exposes this intermediate state under its row locks.
   perform private.media_server();
  end if;
 end if;
 if tg_op='DELETE' then return old;end if;
 reference:=new.data->>'asset_id';
 if reference is null and new.data->>'photoPath' is null then return new;end if;
 if reference is null or reference !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception using errcode='PT400',message='MEDIA_REFERENCE_INVALID';end if;
 select * into asset from public.media_assets where id=reference::uuid for update;
 if not found or asset.owner_id<>new.user_id or asset.state not in ('ready','attached') or (asset.nutrition_log_id is not null and asset.nutrition_log_id<>new.id) or new.data->>'photoPath' is distinct from asset.path then raise exception using errcode='PT409',message='MEDIA_REFERENCE_INVALID';end if;
 if exists(select 1 from public.nutrition_logs where data->>'asset_id'=asset.id::text and id<>new.id) then raise exception using errcode='PT409',message='MEDIA_ALREADY_REFERENCED';end if;
 return new;
end;$function$;

CREATE OR REPLACE FUNCTION private.media_begin_delete (
  p_asset_id uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;begin
 perform private.media_server();select * into asset from public.media_assets where id=p_asset_id for update;
 if not found then raise exception using errcode='PT404',message='MEDIA_NOT_FOUND';end if;
 if asset.deletion_kind='meal' then raise exception using errcode='PT409',message='MEDIA_MEAL_DELETE_REQUIRED';end if;
 if asset.state in ('deleting','deleted') then return to_jsonb(asset);end if;
 if asset.state='processing' then raise exception using errcode='PT409',message='MEDIA_PROCESSING';end if;
 if asset.nutrition_log_id is not null or exists(select 1 from public.nutrition_logs where data->>'asset_id'=asset.id::text or data->>'photoPath'=asset.path) then raise exception using errcode='PT409',message='MEDIA_ATTACHED';end if;
 update public.media_assets set state='deleting',deletion_kind='asset' where id=asset.id returning * into asset;return to_jsonb(asset);
end;$function$;

CREATE OR REPLACE FUNCTION private.media_begin_meal_delete (
  p_owner_id         uuid,
  p_asset_id         uuid,
  p_nutrition_log_id bigint
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;meal public.nutrition_logs;begin
 perform private.media_server();
 if p_owner_id is null or p_asset_id is null or p_nutrition_log_id is null or p_nutrition_log_id<1 then raise exception using errcode='PT400',message='MEDIA_VALIDATION';end if;
 -- Global media/log operations use log first, then asset; retries keep that order.
 select * into meal from public.nutrition_logs where id=p_nutrition_log_id for update;
 select * into asset from public.media_assets where id=p_asset_id and owner_id=p_owner_id for update;
 if not found then raise exception using errcode='PT404',message='MEDIA_NOT_FOUND';end if;
 if asset.deletion_kind='meal' then
  if asset.deleted_nutrition_log_id<>p_nutrition_log_id then raise exception using errcode='PT409',message='MEDIA_REFERENCE_INVALID';end if;
  return to_jsonb(asset);
 end if;
 if asset.state not in ('ready','attached') then raise exception using errcode='PT409',message='MEDIA_STATE_CONFLICT';end if;
 if meal.id is null then raise exception using errcode='PT404',message='MEDIA_LOG_NOT_FOUND';end if;
 if meal.user_id<>p_owner_id or meal.data->>'asset_id' is distinct from asset.id::text or meal.data->>'photoPath' is distinct from asset.path or (asset.nutrition_log_id is not null and asset.nutrition_log_id<>meal.id) then raise exception using errcode='PT409',message='MEDIA_REFERENCE_INVALID';end if;
 update public.media_assets set state='deleting',deletion_kind='meal',nutrition_log_id=meal.id,deleted_nutrition_log_id=meal.id where id=asset.id returning * into asset;
 return to_jsonb(asset);
end;$function$;

CREATE OR REPLACE FUNCTION private.media_finish_delete (
  p_asset_id uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;begin
 perform private.media_server();select * into asset from public.media_assets where id=p_asset_id for update;
 if not found then raise exception using errcode='PT404',message='MEDIA_NOT_FOUND';end if;
 if asset.deletion_kind='meal' then raise exception using errcode='PT409',message='MEDIA_MEAL_DELETE_REQUIRED';end if;
 if asset.state='deleted' then return to_jsonb(asset);end if;
 if asset.state<>'deleting' then raise exception using errcode='PT409',message='MEDIA_STATE_CONFLICT';end if;
 if exists(select 1 from storage.objects where bucket_id=asset.bucket and name=asset.path) then raise exception using errcode='PT409',message='MEDIA_OBJECT_REMAINS';end if;
 update public.media_assets set state='deleted' where id=asset.id returning * into asset;return to_jsonb(asset);
end;$function$;

CREATE OR REPLACE FUNCTION private.media_finish_meal_delete (
  p_owner_id         uuid,
  p_asset_id         uuid,
  p_nutrition_log_id bigint
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;meal public.nutrition_logs;affected integer;begin
 perform private.media_server();
 if p_owner_id is null or p_asset_id is null or p_nutrition_log_id is null or p_nutrition_log_id<1 then raise exception using errcode='PT400',message='MEDIA_VALIDATION';end if;
 select * into meal from public.nutrition_logs where id=p_nutrition_log_id for update;
 select * into asset from public.media_assets where id=p_asset_id and owner_id=p_owner_id for update;
 if not found then raise exception using errcode='PT404',message='MEDIA_NOT_FOUND';end if;
 if asset.deletion_kind is distinct from 'meal' or asset.deleted_nutrition_log_id<>p_nutrition_log_id then raise exception using errcode='PT409',message='MEDIA_REFERENCE_INVALID';end if;
 if asset.state='deleted' then return to_jsonb(asset);end if;
 if asset.state<>'deleting' or asset.nutrition_log_id<>p_nutrition_log_id then raise exception using errcode='PT409',message='MEDIA_STATE_CONFLICT';end if;
 if meal.id is null or meal.user_id<>p_owner_id or meal.data->>'asset_id' is distinct from asset.id::text or meal.data->>'photoPath' is distinct from asset.path then raise exception using errcode='PT409',message='MEDIA_REFERENCE_INVALID';end if;
 if exists(select 1 from storage.objects where bucket_id=asset.bucket and name=asset.path) then raise exception using errcode='PT409',message='MEDIA_OBJECT_REMAINS';end if;
 -- Clear the restrictive FK and establish the receipt, then delete exactly that log
 -- in this transaction. Any trigger/error rolls both changes back.
 update public.media_assets set state='deleted',nutrition_log_id=null where id=asset.id returning * into asset;
 delete from public.nutrition_logs where id=meal.id and user_id=p_owner_id and data->>'asset_id'=asset.id::text and data->>'photoPath'=asset.path;
 get diagnostics affected=row_count;
 if affected<>1 then raise exception using errcode='PT409',message='MEDIA_REFERENCE_INVALID';end if;
 return to_jsonb(asset);
end;$function$;

CREATE OR REPLACE FUNCTION private.media_identity_immutable()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
 if row(new.id,new.owner_id,new.request_id,new.path,new.bucket,new.content_type,new.declared_bytes) is distinct from row(old.id,old.owner_id,old.request_id,old.path,old.bucket,old.content_type,old.declared_bytes) then raise exception using errcode='PT409',message='MEDIA_IMMUTABLE';end if;
 if old.deletion_kind is not null and row(new.deletion_kind,new.deleted_nutrition_log_id) is distinct from row(old.deletion_kind,old.deleted_nutrition_log_id) then raise exception using errcode='PT409',message='MEDIA_RECEIPT_IMMUTABLE';end if;
 if old.state='deleted' and row(new.state,new.nutrition_log_id) is distinct from row(old.state,old.nutrition_log_id) then raise exception using errcode='PT409',message='MEDIA_RECEIPT_IMMUTABLE';end if;
 if old.state='deleting' and new.state not in ('deleting','deleted') then raise exception using errcode='PT409',message='MEDIA_DELETE_PENDING';end if;
 if old.state='attached' and row(new.state,new.nutrition_log_id) is distinct from row(old.state,old.nutrition_log_id) then
  if not (new.state='deleting' and new.deletion_kind='meal' and new.nutrition_log_id=old.nutrition_log_id and new.deleted_nutrition_log_id=old.nutrition_log_id) then raise exception using errcode='PT409',message='MEDIA_ATTACHED';end if;
 end if;
 new.updated_at:=clock_timestamp();return new;
end;$function$;

CREATE OR REPLACE FUNCTION public.media_begin_meal_delete (
  p_owner_id         uuid,
  p_asset_id         uuid,
  p_nutrition_log_id bigint
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_begin_meal_delete(p_owner_id,p_asset_id,p_nutrition_log_id);$function$;

CREATE OR REPLACE FUNCTION public.media_finish_meal_delete (
  p_owner_id         uuid,
  p_asset_id         uuid,
  p_nutrition_log_id bigint
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_finish_meal_delete(p_owner_id,p_asset_id,p_nutrition_log_id);$function$;

ALTER TABLE "public"."media_assets"
  ADD CONSTRAINT "media_assets_active_meal_ref" CHECK ((((state = 'attached'::text) OR ((state = 'deleting'::text) AND (deletion_kind = 'meal'::text))) = (nutrition_log_id IS
    NOT NULL)));

ALTER TABLE "public"."media_assets"
  ADD CONSTRAINT "media_assets_deletion_receipt"
    CHECK
    (((((state <> ALL (ARRAY['deleting'::text, 'deleted'::text])) AND (deletion_kind IS NULL) AND (deleted_nutrition_log_id IS NULL)) OR ((state = ANY (ARRAY['deleting'::text,
    'deleted'::text])) AND (deletion_kind = 'asset'::text) AND (deleted_nutrition_log_id IS NULL) AND (nutrition_log_id IS NULL)) OR
    ((state = ANY (ARRAY['deleting'::text, 'deleted'::text])) AND (deletion_kind = 'meal'::text) AND (deleted_nutrition_log_id > 0) AND ((state = 'deleted'::text) OR
    (nutrition_log_id = deleted_nutrition_log_id)))) IS TRUE));

REVOKE ALL ON FUNCTION "private"."media_begin_meal_delete"(uuid, uuid, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_begin_meal_delete"(uuid, uuid, bigint) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "private"."media_finish_meal_delete"(uuid, uuid, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_finish_meal_delete"(uuid, uuid, bigint) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."media_begin_meal_delete"(uuid, uuid, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_begin_meal_delete"(uuid, uuid, bigint) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."media_finish_meal_delete"(uuid, uuid, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_finish_meal_delete"(uuid, uuid, bigint) TO "postgres", "service_role";


-- Override broad default RPC privileges on fresh Supabase databases.
revoke all on function public.media_begin_meal_delete(uuid,uuid,bigint),public.media_finish_meal_delete(uuid,uuid,bigint),private.media_begin_meal_delete(uuid,uuid,bigint),private.media_finish_meal_delete(uuid,uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.media_begin_meal_delete(uuid,uuid,bigint),public.media_finish_meal_delete(uuid,uuid,bigint),private.media_begin_meal_delete(uuid,uuid,bigint),private.media_finish_meal_delete(uuid,uuid,bigint) to service_role;
notify pgrst,'reload schema';
