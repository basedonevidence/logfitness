-- Explicit product choice: all roles use email OTP without mandatory TOTP.
-- Canonical roles, client assignment, RLS and admin mutation/audit guards remain.
create or replace function private.can_manage(owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.profiles actor where actor.id=auth.uid()
 and (actor.role='admin' or (actor.role='coach' and exists(
 select 1 from public.profiles client where client.id=owner and client.coach_id=actor.id))));
$$;
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;
create or replace function private.require_admin() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if actor is null then raise exception using errcode='PT401',message='AUTH_REQUIRED';end if;
 if not exists(select 1 from public.profiles where id=actor and role='admin') then raise exception using errcode='PT403',message='ADMIN_REQUIRED';end if;
 return actor;
end;$$;
-- CREATE OR REPLACE retains the existing restricted grants.
