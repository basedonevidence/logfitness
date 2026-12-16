-- Legacy photo import (docs/migration/ontwerp.md §9). The service role cannot bring a reserved asset
-- to 'processing' without a Storage object, and cannot write the object without the lease. This
-- service-only RPC creates the asset directly in 'processing' with the importer's lease; every later
-- step (service upload, media_complete verified, nutrition update, media_attach) is the existing,
-- unchanged chain. No trigger, policy or browser grant changes.
create function private.media_import_begin(p_owner_id uuid,p_request_id uuid,p_content_type text,p_byte_size bigint,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare asset public.media_assets;asset_id uuid:=gen_random_uuid();begin
 perform private.media_server();
 if p_owner_id is null or p_request_id is null or p_operation_id is null then raise exception using errcode='PT400',message='MEDIA_VALIDATION';end if;
 if p_content_type is null or p_content_type not in ('image/jpeg','image/png','image/webp') then raise exception using errcode='PT415',message='MEDIA_UNSUPPORTED_TYPE';end if;
 if p_byte_size is null or p_byte_size<1 or p_byte_size>10485760 then raise exception using errcode='PT413',message='MEDIA_SIZE_INVALID';end if;
 if not exists(select 1 from public.profiles where id=p_owner_id) then raise exception using errcode='PT404',message='MEDIA_OWNER_NOT_FOUND';end if;
 insert into public.media_assets(id,owner_id,request_id,path,content_type,declared_bytes,state,lease_operation_id,processing_started_at)
 values(asset_id,p_owner_id,p_request_id,p_owner_id::text||'/'||asset_id::text||case p_content_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' else '.webp' end,p_content_type,p_byte_size,'processing',p_operation_id,clock_timestamp())
 on conflict(owner_id,request_id) do nothing returning * into asset;
 if found then return to_jsonb(asset)||jsonb_build_object('claimed',true);end if;
 select * into asset from public.media_assets where owner_id=p_owner_id and request_id=p_request_id for update;
 if asset.content_type<>p_content_type or asset.declared_bytes<>p_byte_size then raise exception using errcode='PT409',message='MEDIA_REQUEST_CONFLICT';end if;
 if asset.state in ('ready','attached','deleting','deleted') then return to_jsonb(asset)||jsonb_build_object('claimed',false);end if;
 if asset.state='processing' then
  if asset.lease_operation_id=p_operation_id then return to_jsonb(asset)||jsonb_build_object('claimed',false);end if;
  -- A lease older than an hour without any Storage object belongs to an importer that died before uploading:
  -- take it over so the asset cannot stay leased forever (nothing can still be in flight for a missing object).
  if asset.processing_started_at<clock_timestamp()-interval '1 hour' and not exists(select 1 from storage.objects o where o.bucket_id=asset.bucket and o.name=asset.path) then
   update public.media_assets set lease_operation_id=p_operation_id,processing_started_at=clock_timestamp() where id=asset.id returning * into asset;
   return to_jsonb(asset)||jsonb_build_object('claimed',true,'reclaimed',true);
  end if;
  raise exception using errcode='PT409',message='MEDIA_PROCESSING';
 end if;
 if asset.state<>'uploaded' then raise exception using errcode='PT409',message='MEDIA_STATE_CONFLICT';end if;
 -- 'uploaded' only arises from media_abort_complete after a failed import: re-lease without requiring an object.
 update public.media_assets set state='processing',lease_operation_id=p_operation_id,processing_started_at=clock_timestamp() where id=asset.id returning * into asset;
 return to_jsonb(asset)||jsonb_build_object('claimed',true);
end;$$;
create function public.media_import_begin(p_owner_id uuid,p_request_id uuid,p_content_type text,p_byte_size bigint,p_operation_id uuid) returns jsonb
language sql set search_path='' as $$select private.media_import_begin(p_owner_id,p_request_id,p_content_type,p_byte_size,p_operation_id);$$;
-- Explicit ACLs override Supabase default function grants on fresh deployments: service role only.
revoke all on function public.media_import_begin(uuid,uuid,text,bigint,uuid),private.media_import_begin(uuid,uuid,text,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.media_import_begin(uuid,uuid,text,bigint,uuid),private.media_import_begin(uuid,uuid,text,bigint,uuid) to service_role;
notify pgrst,'reload schema';
