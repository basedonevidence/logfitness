\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('20000000-0000-4000-8000-000000000001','admin-transaction@mdk.example','{}'),
 ('20000000-0000-4000-8000-000000000002','client-transaction@mdk.example','{}'),
 ('20000000-0000-4000-8000-000000000003','coach-transaction@mdk.example','{}');
update public.profiles set role='admin' where id='20000000-0000-4000-8000-000000000001';
update public.profiles set role='coach' where id='20000000-0000-4000-8000-000000000003';
create function pg_temp.reject_admin_audit() returns trigger language plpgsql as $$begin raise exception using errcode='23514',message='AUDIT_TEST_FAILURE';end;$$;
create trigger inject_admin_audit_failure before insert on private.admin_audit_events for each row execute function pg_temp.reject_admin_audit();
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
do $$begin
 begin
  perform public.admin_assign_coach('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003',1);
  raise exception 'audit failure did not abort';
 exception when check_violation then if sqlerrm<>'AUDIT_TEST_FAILURE' then raise;end if;end;
 if (select coach_id from public.profiles where id='20000000-0000-4000-8000-000000000002') is not null then raise exception 'profile changed after failed audit';end if;
 if (select version from public.profiles where id='20000000-0000-4000-8000-000000000002')<>1 then raise exception 'version changed after failed audit';end if;
end;$$;
reset role;
do $$begin
 if exists(select 1 from private.admin_operations where request_id='30000000-0000-4000-8000-000000000001') then raise exception 'receipt survived failed audit';end if;
end;$$;
drop trigger inject_admin_audit_failure on private.admin_audit_events;
-- Operator-only attempted demotion of the last admin is blocked too. All changes
-- remain inside this rollback transaction and are never visible to other sessions.
select set_config('request.jwt.claims','{}',true);
update public.profiles set role='client' where role='admin' and id<>'20000000-0000-4000-8000-000000000001';
do $$begin
 begin
  update public.profiles set role='coach' where id='20000000-0000-4000-8000-000000000001';
  raise exception 'last admin was demoted';
 exception when sqlstate 'PT409' then if sqlerrm<>'LAST_ADMIN' then raise;end if;end;
end;$$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
do $$declare v bigint;begin
 select version into v from public.profiles where id=auth.uid();
 begin
  perform public.admin_change_role('30000000-0000-4000-8000-000000000002',auth.uid(),'client',v);
  raise exception 'self admin demotion succeeded';
 exception when sqlstate 'PT409' then if sqlerrm<>'SELF_ROLE_CHANGE' then raise;end if;end;
end;$$;
rollback;
\echo 'Admin atomicity, last-admin and self-demotion checks passed; all fixtures rolled back.'
