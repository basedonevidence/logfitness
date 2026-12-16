SET local check_function_bodies = off;

DROP POLICY "profiles_admin_update" ON "public"."profiles";

CREATE TABLE "private"."admin_audit_events" (
  "id"           bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "operation_id" uuid                     NOT NULL,
  "actor_id"     uuid                     NOT NULL,
  "target_id"    uuid                     NOT NULL,
  "action"       text                     NOT NULL,
  "before_state" jsonb                    NOT NULL,
  "after_state"  jsonb                    NOT NULL,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "admin_audit_events_operation_id_key" UNIQUE (operation_id),
  CONSTRAINT "admin_audit_events_pkey" PRIMARY KEY (id)
);

ALTER TABLE "private"."admin_audit_events"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "private"."admin_operations" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "actor_id"        uuid                     NOT NULL,
  "request_id"      uuid                     NOT NULL,
  "action"          text                     NOT NULL,
  "target_id"       uuid                     NOT NULL,
  "request_hash"    text                     NOT NULL,
  "request_payload" jsonb                    NOT NULL,
  "status"          text                     NOT NULL,
  "result"          jsonb                    NOT NULL,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "admin_operations_action_check" CHECK ((action = ANY (ARRAY['assign_coach'::text, 'change_role'::text]))),
  CONSTRAINT "admin_operations_actor_id_request_id_key" UNIQUE (actor_id, request_id),
  CONSTRAINT "admin_operations_pkey" PRIMARY KEY (id),
  CONSTRAINT "admin_operations_status_check" CHECK ((status = 'completed'::text))
);

ALTER TABLE "private"."admin_operations"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."profiles"
  ADD COLUMN "version" bigint NOT NULL DEFAULT 1;

ALTER TABLE "public"."profiles"
  ADD COLUMN "updated_at" timestamp WITH time zone NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION private.admin_change_profile (
  p_action           text,
  p_request_id       uuid,
  p_user_id          uuid,
  p_expected_version bigint,
  p_coach_id         uuid   DEFAULT NULL::uuid,
  p_role             text   DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid;before_row public.profiles;after_row public.profiles;prior private.admin_operations;
 payload jsonb;response jsonb;operation uuid := gen_random_uuid();before_state jsonb;after_state jsonb;
begin
 -- A waiting administrator is re-authorized after acquiring the shared mutation lock.
 perform pg_catalog.pg_advisory_xact_lock(817324,1);
 actor := private.require_admin();
 if p_request_id is null or p_user_id is null or p_expected_version is null or p_expected_version<1 or p_action not in ('assign_coach','change_role') or (p_action='change_role' and (p_role is null or p_role not in ('client','coach'))) then raise exception using errcode='PT400',message='VALIDATION';end if;
 payload := jsonb_build_object('action',p_action,'target',p_user_id,'expected_version',p_expected_version,'coach_id',p_coach_id,'role',p_role);
 select * into prior from private.admin_operations where actor_id=actor and request_id=p_request_id;
 if found then
  if prior.request_payload<>payload then raise exception using errcode='PT409',message='REQUEST_CONFLICT';end if;
  return prior.result;
 end if;
 select * into before_row from public.profiles where id=p_user_id for update;
 if not found then raise exception using errcode='PT404',message='PROFILE_NOT_FOUND';end if;
 if before_row.version<>p_expected_version then raise exception using errcode='PT409',message='VERSION_CONFLICT';end if;
 if p_action='assign_coach' then
  if before_row.role<>'client' then raise exception using errcode='PT409',message='CLIENT_REQUIRED';end if;
  if p_coach_id=p_user_id then raise exception using errcode='PT409',message='SELF_ASSIGNMENT';end if;
  if p_coach_id is not null then
   perform 1 from public.profiles where id=p_coach_id and role='coach' for update;
   if not found then raise exception using errcode='PT409',message='COACH_REQUIRED';end if;
  end if;
  if before_row.coach_id is distinct from p_coach_id then
   update public.profiles set coach_id=p_coach_id where id=p_user_id returning * into after_row;
  else after_row:=before_row;end if;
 else
  if p_user_id=actor then raise exception using errcode='PT409',message='SELF_ROLE_CHANGE';end if;
  if before_row.role='admin' and (select count(*) from public.profiles where role='admin')<=1 then raise exception using errcode='PT409',message='LAST_ADMIN';end if;
  if before_row.role='coach' and p_role<>'coach' and exists(select 1 from public.profiles where coach_id=p_user_id) then raise exception using errcode='PT409',message='COACH_HAS_CLIENTS';end if;
  if before_row.role is distinct from p_role then
   update public.profiles set role=p_role,coach_id=null where id=p_user_id returning * into after_row;
  else after_row:=before_row;end if;
 end if;
 before_state:=jsonb_build_object('role',before_row.role,'coach_id',before_row.coach_id,'version',before_row.version);
 after_state:=jsonb_build_object('role',after_row.role,'coach_id',after_row.coach_id,'version',after_row.version);
 response:=jsonb_build_object('operation_id',operation,'status','completed','profile',jsonb_build_object('id',after_row.id,'email',after_row.email,'voornaam',after_row.voornaam,'role',after_row.role,'coach_id',after_row.coach_id,'version',after_row.version,'updated_at',after_row.updated_at,'coach_email',(select email from public.profiles where id=after_row.coach_id),'coach_voornaam',(select voornaam from public.profiles where id=after_row.coach_id)));
 insert into private.admin_operations(id,actor_id,request_id,action,target_id,request_hash,request_payload,status,result)
 values(operation,actor,p_request_id,p_action,p_user_id,encode(sha256(convert_to(payload::text,'UTF8')),'hex'),payload,'completed',response);
 insert into private.admin_audit_events(operation_id,actor_id,target_id,action,before_state,after_state)
 values(operation,actor,p_user_id,p_action,before_state,after_state);
 return response;
end;$function$;

CREATE OR REPLACE FUNCTION private.admin_profiles (
  p_query  text    DEFAULT ''::text,
  p_role   text    DEFAULT NULL::text,
  p_offset integer DEFAULT 0,
  p_limit  integer DEFAULT 50
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare result jsonb;begin
 perform private.require_admin();
 if p_query is null or length(btrim(p_query))>120 or p_offset is null or p_offset<0 or p_limit is null or p_limit<1 or p_limit>100 or (p_role is not null and p_role not in ('client','coach','admin')) then raise exception using errcode='PT400',message='VALIDATION';end if;
 with filtered as (
  select p.id,p.email,p.voornaam,p.role,p.coach_id,p.version,p.updated_at,c.email coach_email,c.voornaam coach_voornaam
  from public.profiles p left join public.profiles c on c.id=p.coach_id
  where (p_role is null or p.role=p_role)
   and (btrim(p_query)='' or strpos(lower(coalesce(p.voornaam,'')),lower(btrim(p_query)))>0 or strpos(lower(p.email),lower(btrim(p_query)))>0)
 ),page as (
  select * from filtered order by lower(coalesce(voornaam,'')),lower(email),id offset p_offset limit p_limit
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page) order by lower(coalesce(voornaam,'')),lower(email),id) from page),'[]'::jsonb),'total',(select count(*) from filtered)) into result;
 return result;
end;$function$;

CREATE OR REPLACE FUNCTION private.lock_profile_changes()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin perform pg_catalog.pg_advisory_xact_lock(817324,1);return null;end;$function$;

CREATE OR REPLACE FUNCTION private.profile_integrity()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if new.coach_id is not null then
  if new.id=new.coach_id then raise exception using errcode='PT409',message='SELF_ASSIGNMENT';end if;
  if new.role<>'client' then raise exception using errcode='PT409',message='CLIENT_REQUIRED';end if;
  if not exists(select 1 from public.profiles where id=new.coach_id and role='coach') then raise exception using errcode='PT409',message='COACH_REQUIRED';end if;
 end if;
 if tg_op='UPDATE' then
  if old.role='coach' and new.role<>'coach' and exists(select 1 from public.profiles where coach_id=old.id) then raise exception using errcode='PT409',message='COACH_HAS_CLIENTS';end if;
  if old.role='admin' and new.role<>'admin' then
   if auth.uid()=old.id then raise exception using errcode='PT409',message='SELF_ROLE_CHANGE';end if;
   if (select count(*) from public.profiles where role='admin')<=1 then raise exception using errcode='PT409',message='LAST_ADMIN';end if;
  end if;
  new.version := old.version+1;new.updated_at := clock_timestamp();
 end if;
 return new;
end;$function$;

CREATE OR REPLACE FUNCTION private.require_admin()
  RETURNS uuid
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := auth.uid();
begin
 if actor is null then raise exception using errcode='PT401',message='AUTH_REQUIRED';end if;
 if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception using errcode='PT403',message='MFA_REQUIRED';end if;
 if not exists(select 1 from public.profiles where id=actor and role='admin') then raise exception using errcode='PT403',message='ADMIN_REQUIRED';end if;
 return actor;
end;$function$;

CREATE OR REPLACE FUNCTION public.admin_assign_coach (
  p_request_id       uuid,
  p_user_id          uuid,
  p_coach_id         uuid,
  p_expected_version bigint
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.admin_change_profile('assign_coach',p_request_id,p_user_id,p_expected_version,p_coach_id,null);$function$;

CREATE OR REPLACE FUNCTION public.admin_change_role (
  p_request_id       uuid,
  p_user_id          uuid,
  p_role             text,
  p_expected_version bigint
)
  RETURNS jsonb
  LANGUAGE sql
  SET search_path TO ''
  AS $function$select private.admin_change_profile('change_role',p_request_id,p_user_id,p_expected_version,null,p_role);$function$;

CREATE OR REPLACE FUNCTION public.admin_profiles (
  p_query  text    DEFAULT ''::text,
  p_role   text    DEFAULT NULL::text,
  p_offset integer DEFAULT 0,
  p_limit  integer DEFAULT 50
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$select private.admin_profiles(p_query,p_role,p_offset,p_limit);$function$;

ALTER TABLE "private"."admin_audit_events"
  ADD CONSTRAINT "admin_audit_events_operation_id_fkey" FOREIGN KEY (operation_id) REFERENCES private.admin_operations(id);

ALTER TABLE "public"."profiles"
  ADD CONSTRAINT "profiles_version_check" CHECK ((version > 0));

CREATE TRIGGER profiles_authorization_lock
  BEFORE INSERT OR DELETE OR UPDATE ON public.profiles
  FOR EACH STATEMENT
  EXECUTE FUNCTION private.lock_profile_changes();

CREATE TRIGGER profiles_integrity
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.profile_integrity();

REVOKE ALL ON FUNCTION "private"."admin_change_profile"(text, uuid, uuid, bigint, uuid, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."admin_change_profile"(text, uuid, uuid, bigint, uuid, text) TO "authenticated", "postgres";

REVOKE ALL ON FUNCTION "private"."admin_profiles"(text, text, integer, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."admin_profiles"(text, text, integer, integer) TO "authenticated", "postgres";

REVOKE ALL ON FUNCTION "private"."lock_profile_changes"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."lock_profile_changes"() TO "postgres";

REVOKE ALL ON FUNCTION "private"."profile_integrity"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."profile_integrity"() TO "postgres";

REVOKE ALL ON FUNCTION "private"."require_admin"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "private"."require_admin"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."admin_assign_coach"(uuid, uuid, uuid, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."admin_assign_coach"(uuid, uuid, uuid, bigint) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."admin_change_role"(uuid, uuid, text, bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."admin_change_role"(uuid, uuid, text, bigint) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "public"."admin_profiles"(text, text, integer, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."admin_profiles"(text, text, integer, integer) TO "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "private"."admin_audit_events" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "private"."admin_operations" TO "postgres";

REVOKE ALL ON TABLE "public"."profiles" FROM "authenticated";

GRANT SELECT ON TABLE "public"."profiles" TO "authenticated";

-- Explicit replay hardening: pg-delta's generated ACL delta does not clear
-- grants inherited from Supabase ALTER DEFAULT PRIVILEGES on a fresh database.
-- Keep these revokes even when the source database already has the correct ACL.
REVOKE ALL ON FUNCTION public.admin_profiles(text,text,integer,integer),
 public.admin_assign_coach(uuid,uuid,uuid,bigint),
 public.admin_change_role(uuid,uuid,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_profiles(text,text,integer,integer),
 public.admin_assign_coach(uuid,uuid,uuid,bigint),
 public.admin_change_role(uuid,uuid,text,bigint) TO authenticated;
REVOKE ALL ON FUNCTION private.require_admin(),private.lock_profile_changes(),private.profile_integrity(),
 private.admin_profiles(text,text,integer,integer),
 private.admin_change_profile(text,uuid,uuid,bigint,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.admin_profiles(text,text,integer,integer),
 private.admin_change_profile(text,uuid,uuid,bigint,uuid,text) TO authenticated;
REVOKE ALL ON private.admin_operations,private.admin_audit_events FROM PUBLIC,anon,authenticated;
REVOKE ALL ON SEQUENCE private.admin_audit_events_id_seq FROM PUBLIC,anon,authenticated;
