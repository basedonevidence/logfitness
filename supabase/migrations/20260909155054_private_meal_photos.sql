SET local check_function_bodies = off;

CREATE TABLE "public"."media_assets" (
  "id"                    uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "owner_id"              uuid                     NOT NULL,
  "request_id"            uuid                     NOT NULL,
  "bucket"                text                     NOT NULL DEFAULT 'nutrition-photos'::text,
  "path"                  text                     NOT NULL,
  "content_type"          text                     NOT NULL,
  "declared_bytes"        bigint                   NOT NULL,
  "state"                 text                     NOT NULL DEFAULT 'reserved'::text,
  "actual_bytes"          bigint,
  "verified_at"           timestamp with time zone,
  "nutrition_log_id"      bigint,
  "lease_operation_id"    uuid,
  "processing_started_at" timestamp with time zone,
  "created_at"            timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"            timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "media_assets_actual_bytes_check" CHECK (((actual_bytes >= 1) AND (actual_bytes <= 10485760))),
  CONSTRAINT "media_assets_bucket_check" CHECK ((bucket = 'nutrition-photos'::text)),
  CONSTRAINT "media_assets_check1" CHECK (((state = 'attached'::text) = (nutrition_log_id IS NOT NULL))),
  CONSTRAINT "media_assets_check2" CHECK (((state <> ALL (ARRAY['ready'::text, 'attached'::text])) OR ((verified_at IS NOT NULL) AND (actual_bytes IS NOT NULL)))),
  CONSTRAINT "media_assets_check3" CHECK (((state = 'processing'::text) = (lease_operation_id IS NOT NULL))),
  CONSTRAINT "media_assets_check" CHECK ((path = ((((owner_id)::text || '/'::text) || (id)::text) ||
CASE content_type
    WHEN 'image/jpeg'::text THEN '.jpg'::text
    WHEN 'image/png'::text THEN '.png'::text
    ELSE '.webp'::text
END))),
  CONSTRAINT "media_assets_content_type_check" CHECK ((content_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text]))),
  CONSTRAINT "media_assets_declared_bytes_check" CHECK (((declared_bytes >= 1) AND (declared_bytes <= 10485760))),
  CONSTRAINT "media_assets_nutrition_log_id_key" UNIQUE (nutrition_log_id),
  CONSTRAINT "media_assets_owner_id_request_id_key" UNIQUE (owner_id, request_id),
  CONSTRAINT "media_assets_path_key" UNIQUE (path),
  CONSTRAINT "media_assets_pkey" PRIMARY KEY (id),
  CONSTRAINT "media_assets_state_check"
    CHECK ((state = ANY (ARRAY['reserved'::text, 'uploaded'::text, 'processing'::text, 'ready'::text, 'attached'::text, 'deleting'::text, 'deleted'::text])))
);

ALTER TABLE "public"."media_assets"
  ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.guard_nutrition_media()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;reference text;begin
 if tg_op in ('UPDATE','DELETE') then
  if exists(select 1 from public.media_assets where nutrition_log_id=old.id and state='attached') then
   if tg_op='DELETE' then raise exception using errcode='PT409',message='MEDIA_ATTACHED';end if;
   if row(new.user_id,new.data->>'asset_id',new.data->>'photoPath') is distinct from row(old.user_id,old.data->>'asset_id',old.data->>'photoPath') then raise exception using errcode='PT409',message='MEDIA_IMMUTABLE';end if;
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

CREATE OR REPLACE FUNCTION private.media_abort_complete (
  p_asset_id     uuid,
  p_operation_id uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;begin
 perform private.media_server();select * into asset from public.media_assets where id=p_asset_id for update;
 if not found then raise exception using errcode='PT404',message='MEDIA_NOT_FOUND';end if;
 if asset.state<>'processing' or p_operation_id is null or asset.lease_operation_id<>p_operation_id then raise exception using errcode='PT409',message='MEDIA_LEASE_REQUIRED';end if;
 update public.media_assets set state='uploaded',lease_operation_id=null,processing_started_at=null where id=asset.id returning * into asset;
 return to_jsonb(asset);
end;$function$;

CREATE OR REPLACE FUNCTION private.media_attach (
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
 -- Match the ordinary nutrition UPDATE lock order: log first, asset second.
 select * into meal from public.nutrition_logs where id=p_nutrition_log_id for update;
 if not found then raise exception using errcode='PT404',message='MEDIA_LOG_NOT_FOUND';end if;
 select * into asset from public.media_assets where id=p_asset_id for update;
 if not found then raise exception using errcode='PT404',message='MEDIA_NOT_FOUND';end if;
 if asset.owner_id<>meal.user_id or meal.data->>'asset_id' is distinct from asset.id::text or meal.data->>'photoPath' is distinct from asset.path then raise exception using errcode='PT409',message='MEDIA_REFERENCE_INVALID';end if;
 if asset.state='attached' and asset.nutrition_log_id=meal.id then return to_jsonb(asset);end if;
 if asset.state<>'ready' then raise exception using errcode='PT409',message='MEDIA_STATE_CONFLICT';end if;
 update public.media_assets set state='attached',nutrition_log_id=meal.id where id=asset.id returning * into asset;
 return to_jsonb(asset);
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
 if asset.state in ('deleting','deleted') then return to_jsonb(asset);end if;
 if asset.state='processing' then raise exception using errcode='PT409',message='MEDIA_PROCESSING';end if;
 if asset.nutrition_log_id is not null or exists(select 1 from public.nutrition_logs where data->>'asset_id'=asset.id::text or data->>'photoPath'=asset.path) then raise exception using errcode='PT409',message='MEDIA_ATTACHED';end if;
 update public.media_assets set state='deleting' where id=asset.id returning * into asset;return to_jsonb(asset);
end;$function$;

CREATE OR REPLACE FUNCTION private.media_can_read (
  object_path text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select exists(select 1 from public.media_assets a where a.path=object_path and a.state not in ('deleting','deleted') and (a.owner_id=auth.uid() or (a.state in ('ready','attached') and private.can_manage(a.owner_id))));
$function$;

CREATE OR REPLACE FUNCTION private.media_can_upload (
  object_path     text,
  object_metadata jsonb
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 -- Storage upload preflight supplies contentLength; the persisted object supplies size.
 select exists(select 1 from public.media_assets a where a.path=object_path and a.owner_id=auth.uid() and a.state='reserved' and a.created_at>now()-interval '24 hours'
 and object_metadata->>'mimetype'=a.content_type
 and case when coalesce(object_metadata->>'size',object_metadata->>'contentLength') ~ '^[0-9]{1,8}$' then coalesce(object_metadata->>'size',object_metadata->>'contentLength')::bigint=a.declared_bytes else false end);
$function$;

CREATE OR REPLACE FUNCTION private.media_claim_complete (
  p_asset_id     uuid,
  p_owner_id     uuid,
  p_operation_id uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;info jsonb;begin
 perform private.media_server();
 if p_operation_id is null then raise exception using errcode='PT400',message='MEDIA_VALIDATION';end if;
 select * into asset from public.media_assets where id=p_asset_id and owner_id=p_owner_id for update;
 if not found then raise exception using errcode='PT404',message='MEDIA_NOT_FOUND';end if;
 if asset.state in ('ready','attached') then return to_jsonb(asset)||jsonb_build_object('claimed',false);end if;
 if asset.state='processing' then
  if asset.lease_operation_id=p_operation_id then return to_jsonb(asset)||jsonb_build_object('claimed',false);end if;
  raise exception using errcode='PT409',message='MEDIA_PROCESSING';
 end if;
 if asset.state not in ('reserved','uploaded') then raise exception using errcode='PT409',message='MEDIA_STATE_CONFLICT';end if;
 info:=private.media_object_info(asset);
 if asset.state='reserved' and (info->>'size')::bigint<>asset.declared_bytes then raise exception using errcode='PT409',message='MEDIA_SIZE_MISMATCH';end if;
 update public.media_assets set state='processing',actual_bytes=(info->>'size')::bigint,lease_operation_id=p_operation_id,processing_started_at=clock_timestamp() where id=asset.id returning * into asset;
 return to_jsonb(asset)||jsonb_build_object('claimed',true);
end;$function$;

CREATE OR REPLACE FUNCTION private.media_cleanup_candidates (
  p_limit integer DEFAULT 100
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare result jsonb;begin
 perform private.media_server();if p_limit is null or p_limit<1 or p_limit>1000 then raise exception using errcode='PT400',message='MEDIA_VALIDATION';end if;
 select coalesce(jsonb_agg(to_jsonb(a)),'[]'::jsonb) into result from (
 select m.* from public.media_assets m where m.state in ('reserved','uploaded','ready') and m.created_at<now()-interval '24 hours'
 and m.nutrition_log_id is null and not exists(select 1 from public.nutrition_logs where data->>'asset_id'=m.id::text or data->>'photoPath'=m.path)
 order by m.created_at,m.id limit p_limit) a;return result;
end;$function$;

CREATE OR REPLACE FUNCTION private.media_complete (
  p_asset_id      uuid,
  p_observed_size bigint,
  p_observed_type text,
  p_verified      boolean DEFAULT false,
  p_operation_id  uuid    DEFAULT NULL::uuid
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;info jsonb;begin
 perform private.media_server();select * into asset from public.media_assets where id=p_asset_id for update;
 if not found then raise exception using errcode='PT404',message='MEDIA_NOT_FOUND';end if;
 if asset.state in ('ready','attached') then return to_jsonb(asset);end if;
 if asset.state not in ('reserved','uploaded','processing') then raise exception using errcode='PT409',message='MEDIA_STATE_CONFLICT';end if;
 if p_verified is null or (p_verified and (asset.state<>'processing' or p_operation_id is null or asset.lease_operation_id<>p_operation_id)) or (asset.state='processing' and (p_operation_id is null or asset.lease_operation_id<>p_operation_id)) then raise exception using errcode='PT409',message='MEDIA_LEASE_REQUIRED';end if;
 info:=private.media_object_info(asset);
 if p_observed_type is distinct from asset.content_type then raise exception using errcode='PT415',message='MEDIA_TYPE_MISMATCH';end if;
 if p_observed_size is null or p_observed_size<>(info->>'size')::bigint or (asset.state='reserved' and p_observed_size<>asset.declared_bytes) then raise exception using errcode='PT409',message='MEDIA_SIZE_MISMATCH';end if;
 update public.media_assets set state=case when p_verified then 'ready' else 'uploaded' end,actual_bytes=p_observed_size,verified_at=case when p_verified then clock_timestamp() else null end,lease_operation_id=null,processing_started_at=null where id=asset.id returning * into asset;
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
 if asset.state='deleted' then return to_jsonb(asset);end if;
 if asset.state<>'deleting' then raise exception using errcode='PT409',message='MEDIA_STATE_CONFLICT';end if;
 if exists(select 1 from storage.objects where bucket_id=asset.bucket and name=asset.path) then raise exception using errcode='PT409',message='MEDIA_OBJECT_REMAINS';end if;
 update public.media_assets set state='deleted' where id=asset.id returning * into asset;return to_jsonb(asset);
end;$function$;

CREATE OR REPLACE FUNCTION private.media_identity_immutable()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
 if row(new.id,new.owner_id,new.request_id,new.path,new.bucket,new.content_type,new.declared_bytes) is distinct from row(old.id,old.owner_id,old.request_id,old.path,old.bucket,old.content_type,old.declared_bytes) then raise exception using errcode='PT409',message='MEDIA_IMMUTABLE';end if;
 if old.state='attached' and row(new.state,new.nutrition_log_id) is distinct from row(old.state,old.nutrition_log_id) then raise exception using errcode='PT409',message='MEDIA_ATTACHED';end if;
 new.updated_at:=clock_timestamp();return new;
end;$function$;

CREATE OR REPLACE FUNCTION private.media_object_info (
  p_asset public.media_assets
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare info jsonb;begin
 select metadata into info from storage.objects where bucket_id=p_asset.bucket and name=p_asset.path;
 if not found then raise exception using errcode='PT404',message='MEDIA_OBJECT_MISSING';end if;
 if info->>'mimetype' is distinct from p_asset.content_type then raise exception using errcode='PT415',message='MEDIA_TYPE_MISMATCH';end if;
 if not coalesce(info->>'size' ~ '^[0-9]{1,8}$',false) then raise exception using errcode='PT422',message='MEDIA_OBJECT_INVALID';end if;
 if (info->>'size')::bigint not between 1 and 10485760 then raise exception using errcode='PT413',message='MEDIA_SIZE_INVALID';end if;
 return info;
end;$function$;

CREATE OR REPLACE FUNCTION private.media_reserve (
  p_owner_id     uuid,
  p_request_id   uuid,
  p_content_type text,
  p_byte_size    bigint
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;asset_id uuid:=gen_random_uuid();begin
 perform private.media_server();
 if p_owner_id is null or p_request_id is null then raise exception using errcode='PT400',message='MEDIA_VALIDATION';end if;
 if p_content_type is null or p_content_type not in ('image/jpeg','image/png','image/webp') then raise exception using errcode='PT415',message='MEDIA_UNSUPPORTED_TYPE';end if;
 if p_byte_size is null or p_byte_size<1 or p_byte_size>10485760 then raise exception using errcode='PT413',message='MEDIA_SIZE_INVALID';end if;
 if not exists(select 1 from public.profiles where id=p_owner_id) then raise exception using errcode='PT404',message='MEDIA_OWNER_NOT_FOUND';end if;
 insert into public.media_assets(id,owner_id,request_id,path,content_type,declared_bytes)
 values(asset_id,p_owner_id,p_request_id,p_owner_id::text||'/'||asset_id::text||case p_content_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' else '.webp' end,p_content_type,p_byte_size)
 on conflict(owner_id,request_id) do nothing returning * into asset;
 if not found then select * into asset from public.media_assets where owner_id=p_owner_id and request_id=p_request_id;
  if asset.content_type<>p_content_type or asset.declared_bytes<>p_byte_size then raise exception using errcode='PT409',message='MEDIA_REQUEST_CONFLICT';end if;
 end if;
 return to_jsonb(asset);
end;$function$;

CREATE OR REPLACE FUNCTION private.media_server()
  RETURNS void
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin if (auth.jwt()->>'role') is distinct from 'service_role' then raise exception using errcode='PT403',message='MEDIA_SERVER_REQUIRED';end if;end;$function$;

CREATE OR REPLACE FUNCTION public.media_abort_complete (
  p_asset_id     uuid,
  p_operation_id uuid
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_abort_complete(p_asset_id,p_operation_id);$function$;

CREATE OR REPLACE FUNCTION public.media_attach (
  p_asset_id         uuid,
  p_nutrition_log_id bigint
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_attach(p_asset_id,p_nutrition_log_id);$function$;

CREATE OR REPLACE FUNCTION public.media_begin_delete (
  p_asset_id uuid
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_begin_delete(p_asset_id);$function$;

CREATE OR REPLACE FUNCTION public.media_claim_complete (
  p_asset_id     uuid,
  p_owner_id     uuid,
  p_operation_id uuid
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_claim_complete(p_asset_id,p_owner_id,p_operation_id);$function$;

CREATE OR REPLACE FUNCTION public.media_cleanup_candidates (
  p_limit integer DEFAULT 100
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_cleanup_candidates(p_limit);$function$;

CREATE OR REPLACE FUNCTION public.media_complete (
  p_asset_id      uuid,
  p_observed_size bigint,
  p_observed_type text,
  p_verified      boolean DEFAULT false,
  p_operation_id  uuid    DEFAULT NULL::uuid
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_complete(p_asset_id,p_observed_size,p_observed_type,p_verified,p_operation_id);$function$;

CREATE OR REPLACE FUNCTION public.media_finish_delete (
  p_asset_id uuid
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_finish_delete(p_asset_id);$function$;

CREATE OR REPLACE FUNCTION public.media_reserve (
  p_owner_id     uuid,
  p_request_id   uuid,
  p_content_type text,
  p_byte_size    bigint
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.media_reserve(p_owner_id,p_request_id,p_content_type,p_byte_size);$function$;

ALTER TABLE "public"."media_assets"
  ADD CONSTRAINT "media_assets_nutrition_log_id_fkey" FOREIGN KEY (nutrition_log_id) REFERENCES public.nutrition_logs(id) ON DELETE RESTRICT;

ALTER TABLE "public"."media_assets"
  ADD CONSTRAINT "media_assets_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;

CREATE INDEX media_assets_cleanup ON public.media_assets USING btree (created_at, id)
  WHERE (state = ANY (ARRAY['reserved'::text, 'uploaded'::text, 'ready'::text]));

CREATE INDEX media_assets_owner_created ON public.media_assets USING btree (owner_id, created_at DESC, id);

CREATE INDEX nutrition_logs_media_asset ON public.nutrition_logs USING btree (((DATA ->> 'asset_id'::text)))
  WHERE (DATA ? 'asset_id'::text);

CREATE UNIQUE INDEX nutrition_logs_one_media_per_owner ON public.nutrition_logs USING btree (user_id, ((DATA ->> 'asset_id'::text)))
  WHERE ((DATA ? 'asset_id'::text) AND ((DATA ->> 'asset_id'::text) IS NOT NULL));

CREATE TRIGGER media_identity_immutable
  BEFORE UPDATE ON public.media_assets
  FOR EACH ROW
  EXECUTE FUNCTION private.media_identity_immutable();

CREATE TRIGGER nutrition_media_reference
  BEFORE INSERT OR DELETE OR UPDATE ON public.nutrition_logs
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_nutrition_media();

CREATE POLICY "media_assets_read" ON "public"."media_assets"
  FOR SELECT
  TO "authenticated"
  USING (((owner_id = ( SELECT auth.uid() AS uid)) OR ((state = ANY (ARRAY['ready'::text, 'attached'::text])) AND private.can_manage(owner_id))));

REVOKE ALL ON FUNCTION "private"."guard_nutrition_media"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."guard_nutrition_media"() TO "postgres";

REVOKE ALL ON FUNCTION "private"."media_abort_complete"(uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_abort_complete"(uuid, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "private"."media_attach"(uuid, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_attach"(uuid, bigint) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "private"."media_begin_delete"(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_begin_delete"(uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "private"."media_can_read"(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_can_read"(text) TO "authenticated", "postgres";

REVOKE ALL ON FUNCTION "private"."media_can_upload"(text, jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_can_upload"(text, jsonb) TO "authenticated", "postgres";

REVOKE ALL ON FUNCTION "private"."media_claim_complete"(uuid, uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_claim_complete"(uuid, uuid, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "private"."media_cleanup_candidates"(integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_cleanup_candidates"(integer) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "private"."media_complete"(uuid, bigint, text, boolean, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_complete"(uuid, bigint, text, boolean, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "private"."media_finish_delete"(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_finish_delete"(uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "private"."media_identity_immutable"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_identity_immutable"() TO "postgres";

REVOKE ALL ON FUNCTION "private"."media_object_info"(public.media_assets) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_object_info"(public.media_assets) TO "postgres";

REVOKE ALL ON FUNCTION "private"."media_reserve"(uuid, uuid, text, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_reserve"(uuid, uuid, text, bigint) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "private"."media_server"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."media_server"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."media_abort_complete"(uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_abort_complete"(uuid, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."media_attach"(uuid, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_attach"(uuid, bigint) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."media_begin_delete"(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_begin_delete"(uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."media_claim_complete"(uuid, uuid, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_claim_complete"(uuid, uuid, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."media_cleanup_candidates"(integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_cleanup_candidates"(integer) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."media_complete"(uuid, bigint, text, boolean, uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_complete"(uuid, bigint, text, boolean, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."media_finish_delete"(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_finish_delete"(uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."media_reserve"(uuid, uuid, text, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."media_reserve"(uuid, uuid, text, bigint) TO "postgres", "service_role";

REVOKE ALL ON SCHEMA "private" FROM "service_role";

GRANT USAGE ON SCHEMA "private" TO "service_role";

REVOKE ALL ON TABLE "public"."media_assets" FROM "authenticated";

GRANT SELECT ON TABLE "public"."media_assets" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."media_assets" TO "postgres";

REVOKE ALL ON TABLE "public"."media_assets" FROM "service_role";

GRANT SELECT ON TABLE "public"."media_assets" TO "service_role";


-- Keep explicit ACLs because fresh Supabase default grants are broader than live diff output.
revoke all on public.media_assets from public,anon,authenticated,service_role;
grant select on public.media_assets to authenticated,service_role;
-- Explicit ACLs override Supabase default function grants on fresh deployments.
do $$declare f record;begin
 for f in select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and (p.proname like 'media_%' or p.proname='guard_nutrition_media') loop
 execute format('revoke all on function %I.%I(%s) from public,anon,authenticated,service_role',f.nspname,f.proname,f.args);
 if f.proname in ('media_reserve','media_claim_complete','media_complete','media_abort_complete','media_attach','media_begin_delete','media_finish_delete','media_cleanup_candidates') then execute format('grant execute on function %I.%I(%s) to service_role',f.nspname,f.proname,f.args);end if;
 end loop;
end;$$;
grant execute on function private.media_can_upload(text,jsonb),private.media_can_read(text) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('nutrition-photos','nutrition-photos',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

-- App-owned policies only: managed storage schema remains Supabase-owned.
create policy nutrition_photos_insert on storage.objects for insert to authenticated with check(bucket_id='nutrition-photos' and owner_id=(select auth.uid())::text and private.media_can_upload(name,metadata));
create policy nutrition_photos_read on storage.objects for select to authenticated using(bucket_id='nutrition-photos' and private.media_can_read(name));

notify pgrst,'reload schema';
