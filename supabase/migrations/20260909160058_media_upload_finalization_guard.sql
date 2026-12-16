SET local check_function_bodies = off;

CREATE OR REPLACE FUNCTION private.guard_media_object_write()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare asset public.media_assets;bytes text;actor jsonb;token text;payload text;begin
 if tg_op='UPDATE' and old.bucket_id='nutrition-photos' and row(new.bucket_id,new.name) is distinct from row(old.bucket_id,old.name) then raise exception using errcode='PT409',message='MEDIA_IMMUTABLE';end if;
 if new.bucket_id<>'nutrition-photos' then return new;end if;
 -- Storage verifies this exact Authorization header before creating the request DB.
 -- Its superuser finalize scope replaces auth.jwt(), but preserves request.headers.
 begin
  token:=regexp_replace(current_setting('request.headers',true)::jsonb->>'authorization','^Bearer[[:space:]]+','','i');
  if token is null or token !~ '^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$' then raise exception 'missing verified bearer';end if;
  payload:=translate(split_part(token,'.',2),'-_','+/');
  actor:=convert_from(decode(payload||repeat('=',(4-length(payload)%4)%4),'base64'),'UTF8')::jsonb;
 exception when others then raise exception using errcode='PT403',message='MEDIA_ACTOR_REQUIRED';end;
 select * into asset from public.media_assets where path=new.name for update;
 if not found then raise exception using errcode='PT409',message='MEDIA_RESERVATION_REQUIRED';end if;
 if tg_op='UPDATE' and row(new.bucket_id,new.name) is distinct from row(old.bucket_id,old.name) then raise exception using errcode='PT409',message='MEDIA_IMMUTABLE';end if;
 if actor->>'role'='authenticated' then
  if actor->>'sub' is distinct from asset.owner_id::text or new.owner_id is distinct from asset.owner_id::text or asset.state<>'reserved' or tg_op='UPDATE' then raise exception using errcode='PT409',message='MEDIA_ORIGINAL_IMMUTABLE';end if;
 elsif actor->>'role'='service_role' then
  if asset.state<>'processing' or asset.lease_operation_id is null then raise exception using errcode='PT409',message='MEDIA_LEASE_REQUIRED';end if;
 else raise exception using errcode='PT403',message='MEDIA_ACTOR_REQUIRED';end if;
 bytes:=coalesce(new.metadata->>'size',new.metadata->>'contentLength');
 if new.metadata->>'mimetype' is distinct from asset.content_type then raise exception using errcode='PT415',message='MEDIA_TYPE_MISMATCH';end if;
 if not coalesce(bytes ~ '^[0-9]{1,8}$',false) then raise exception using errcode='PT422',message='MEDIA_OBJECT_INVALID';end if;
 if bytes::bigint not between 1 and 10485760 then raise exception using errcode='PT413',message='MEDIA_SIZE_INVALID';end if;
 if actor->>'role'='authenticated' and bytes::bigint<>asset.declared_bytes then raise exception using errcode='PT409',message='MEDIA_SIZE_MISMATCH';end if;
 return new;
end;$function$;

REVOKE ALL ON FUNCTION "private"."guard_media_object_write"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."guard_media_object_write"() TO "postgres";


-- Explicit ACLs and the app-owned trigger are not fully represented by schema-only diff.
revoke all on function private.guard_media_object_write() from public,anon,authenticated,service_role;
create trigger nutrition_photos_final_write before insert or update on storage.objects for each row execute function private.guard_media_object_write();
