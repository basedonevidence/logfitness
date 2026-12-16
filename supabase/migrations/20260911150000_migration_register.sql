-- Service-only migration register (docs/migration/ontwerp.md §7): which target rows a batch
-- inserted, their content hash at insert time, hash-guarded rollback and a private snapshot of
-- legacy memberships. Reachable through PostgREST only via public.* wrappers with the service key;
-- the private implementations re-check auth.jwt()->>'role' exactly like private.media_server().
create table private.migration_batches(
 id uuid primary key default gen_random_uuid(),
 batch_key text not null unique check(batch_key ~ '^[a-z0-9][a-z0-9._-]{2,119}$'),
 source_project text not null check(source_project ~ '^[A-Za-z0-9._:-]{3,120}$'),
 target_project text not null check(target_project ~ '^[A-Za-z0-9._:-]{3,120}$'),
 operator text not null check(length(operator) between 1 and 200),
 status text not null default 'open' check(status in ('open','committed','partial','rolled_back','failed')),
 plan_sha256 text check(plan_sha256 ~ '^[a-f0-9]{64}$'),
 expected jsonb not null default '{}'::jsonb check(jsonb_typeof(expected)='object'),
 counts jsonb not null default '{}'::jsonb check(jsonb_typeof(counts)='object'),
 notes jsonb not null default '{}'::jsonb check(jsonb_typeof(notes)='object'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create trigger touch_updated before update on private.migration_batches for each row execute function private.touch_updated();
create table private.migration_records(
 id bigint generated always as identity primary key,
 batch_id uuid not null references private.migration_batches(id) on delete restrict,
 migration_key text not null unique check(length(migration_key) between 1 and 1000),
 target_table text not null check(target_table in ('daily_logs','nutrition_logs','workout_logs','body_metrics','weekly_summaries','targets','programs','feedback','coach_notes','dag_summaries','klant_profielen','consents','personal_meals','media_assets','legacy_memberships')),
 target_id text not null check(length(target_id) between 1 and 320),
 user_id uuid not null,
 sources jsonb not null default '[]'::jsonb check(jsonb_typeof(sources)='array'),
 source_hash text check(source_hash ~ '^[a-f0-9]{64}$'),
 row_hash text not null check(row_hash ~ '^[a-f0-9]{64}$'),
 columns jsonb not null default '[]'::jsonb check(jsonb_typeof(columns)='array'),
 state text not null default 'present' check(state in ('present','rolled_back')),
 inserted_at timestamptz not null default now(),
 rolled_back_at timestamptz,
 check((state='rolled_back')=(rolled_back_at is not null)),
 unique(target_table,target_id)
);
create index migration_records_batch on private.migration_records(batch_id,id);
create index migration_records_owner on private.migration_records(user_id,target_table);
-- Kompas/solo memberships have no v2 table or access gate: private snapshot only (ontwerp §5, §12).
create table private.legacy_memberships(
 email text primary key check(email=lower(btrim(email)) and length(email) between 3 and 320),
 snapshot jsonb not null default '{}'::jsonb check(jsonb_typeof(snapshot)='object'),
 events jsonb not null default '[]'::jsonb check(jsonb_typeof(events)='array'),
 imported_batch text not null references private.migration_batches(batch_key),
 imported_at timestamptz not null default now()
);

create function private.migration_server() returns void language plpgsql stable security definer set search_path='' as $$
begin if (auth.jwt()->>'role') is distinct from 'service_role' then raise exception using errcode='PT403',message='MIGRATION_SERVER_REQUIRED';end if;end;$$;
-- Canonical row hash: sha256 of the row's jsonb minus 'id', restricted to the column list captured at registration
-- (p_columns null = every column). Pinning the columns keeps the hash stable when a later migration adds columns.
-- Callers pin timezone UTC so timestamptz text is session independent.
create function private.migration_hash_json(p_row jsonb,p_columns jsonb default null) returns text language sql immutable set search_path='' as $$
 select encode(sha256(convert_to(((select coalesce(jsonb_object_agg(e.key,e.value),'{}'::jsonb) from jsonb_each(p_row) e where p_columns is null or jsonb_typeof(p_columns)<>'array' or p_columns ? e.key) - 'id')::text,'UTF8')),'hex');$$;
create function private.migration_row_columns(p_row jsonb) returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(k order by k),'[]'::jsonb) from jsonb_object_keys(p_row - 'id') k;$$;
-- Table catalogue: schema, primary key, key type and whether migration_apply may insert. Null for unknown tables.
create function private.migration_table_info(p_table text) returns jsonb language sql immutable set search_path='' as $$
 select case p_table
  when 'daily_logs' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'nutrition_logs' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'workout_logs' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'body_metrics' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'weekly_summaries' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'targets' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'programs' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'feedback' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'coach_notes' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'dag_summaries' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'klant_profielen' then '{"schema":"public","pk":"user_id","type":"uuid","insertable":true}'
  when 'consents' then '{"schema":"public","pk":"id","type":"bigint","insertable":true}'
  when 'legacy_memberships' then '{"schema":"private","pk":"email","type":"text","insertable":true}'
  when 'personal_meals' then '{"schema":"public","pk":"id","type":"uuid","insertable":false}'
  when 'media_assets' then '{"schema":"public","pk":"id","type":"uuid","insertable":false}'
 end::jsonb;$$;
create function private.migration_bump(p_counts jsonb,p_table text,p_bucket text) returns jsonb language sql immutable set search_path='' as $$
 select p_counts||jsonb_build_object(p_table,coalesce(p_counts->p_table,'{}'::jsonb)||jsonb_build_object(p_bucket,coalesce((p_counts->p_table->>p_bucket)::int,0)+1));$$;

create function private.migration_row_hash(p_table text,p_target_id text,p_columns jsonb default null) returns text
language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare info jsonb:=private.migration_table_info(p_table);result text;begin
 perform private.migration_server();
 if info is null then raise exception using errcode='PT400',message='MIGRATION_TABLE_INVALID';end if;
 if p_target_id is null or (info->>'type'='bigint' and p_target_id !~ '^[1-9][0-9]{0,18}$') or (info->>'type'='uuid' and p_target_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then raise exception using errcode='PT400',message='MIGRATION_VALIDATION';end if;
 execute format('select private.migration_hash_json(to_jsonb(r),$1) from %I.%I r where r.%I=%L::%s',info->>'schema',p_table,info->>'pk',p_target_id,info->>'type') into result using p_columns;
 return result; -- null when the target row no longer exists
end;$$;

-- Open or reuse a batch. Idempotent on batch_key; a changed plan replaces plan_sha256/expected and keeps the previous one in notes.
create function private.migration_open_batch(p_batch_key text,p_source text,p_target text,p_operator text,p_plan_sha256 text default null,p_expected jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare batch private.migration_batches;begin
 perform private.migration_server();
 if p_batch_key is null or p_batch_key !~ '^[a-z0-9][a-z0-9._-]{2,119}$' or p_source is null or p_target is null or p_operator is null or p_expected is null or jsonb_typeof(p_expected)<>'object' or (p_plan_sha256 is not null and p_plan_sha256 !~ '^[a-f0-9]{64}$') then raise exception using errcode='PT400',message='MIGRATION_VALIDATION';end if;
 if p_source=p_target then raise exception using errcode='PT400',message='MIGRATION_TARGET_INVALID';end if;
 perform pg_catalog.pg_advisory_xact_lock(hashtext('migration:'||p_batch_key));
 insert into private.migration_batches(batch_key,source_project,target_project,operator,plan_sha256,expected) values(p_batch_key,p_source,p_target,p_operator,p_plan_sha256,p_expected) on conflict(batch_key) do nothing;
 select * into batch from private.migration_batches where batch_key=p_batch_key for update;
 if batch.source_project<>p_source or batch.target_project<>p_target then raise exception using errcode='PT409',message='MIGRATION_BATCH_MISMATCH';end if;
 if batch.status<>'open' then raise exception using errcode='PT409',message='MIGRATION_BATCH_NOT_OPEN';end if;
 if batch.plan_sha256 is distinct from p_plan_sha256 or batch.expected<>p_expected then
  update private.migration_batches set plan_sha256=p_plan_sha256,expected=p_expected,
   notes=notes||jsonb_build_object('previous_plans',coalesce(notes->'previous_plans','[]'::jsonb)||jsonb_build_array(jsonb_build_object('plan_sha256',batch.plan_sha256,'expected',batch.expected,'replaced_at',now())))
   where id=batch.id;
 end if;
 return batch.id;
end;$$;

-- One client per call, one transaction: guard against profiles, insert-if-absent by migration key, register the row hash.
-- p_rows: [{table,key,source_hash,sources,row}] where row holds insertable columns only (never id/fingerprint).
create function private.migration_apply(p_batch_key text,p_user_id uuid,p_rows jsonb,p_guard jsonb) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare batch private.migration_batches;profile public.profiles;existing private.migration_records;item jsonb;info jsonb;row_data jsonb;
 tbl text;key text;cols text;new_id text;hash text;constraint_name text;err text;inserted int:=0;skipped int:=0;position int:=0;has_record boolean;
 per_table jsonb:='{}'::jsonb;allowed jsonb:='{}'::jsonb;column_list jsonb;
begin
 perform private.migration_server();
 if p_batch_key is null or p_user_id is null or p_rows is null or jsonb_typeof(p_rows)<>'array' or p_guard is null or jsonb_typeof(p_guard)<>'object' then raise exception using errcode='PT400',message='MIGRATION_VALIDATION';end if;
 select * into batch from private.migration_batches where batch_key=p_batch_key for update;
 if not found then raise exception using errcode='PT404',message='MIGRATION_BATCH_NOT_FOUND';end if;
 if batch.status<>'open' then raise exception using errcode='PT409',message='MIGRATION_BATCH_NOT_OPEN';end if;
 select * into profile from public.profiles where id=p_user_id;
 if not found or profile.email is distinct from lower(btrim(p_guard->>'email')) or profile.role is distinct from p_guard->>'role' or profile.coach_id is distinct from nullif(p_guard->>'coach_id','')::uuid then raise exception using errcode='PT409',message='MIGRATION_GUARD_FAILED';end if;
 for item in select value from jsonb_array_elements(p_rows) loop
  position:=position+1;
  if jsonb_typeof(item)<>'object' then raise exception using errcode='PT400',message='MIGRATION_ROW_INVALID',detail=jsonb_build_object('position',position)::text;end if;
  tbl:=item->>'table';key:=item->>'key';row_data:=item->'row';info:=private.migration_table_info(tbl);
  if info is null or not (info->>'insertable')::boolean then raise exception using errcode='PT400',message='MIGRATION_TABLE_INVALID',detail=jsonb_build_object('position',position,'table',tbl)::text;end if;
  if key is null or length(key) not between 1 and 1000 or row_data is null or jsonb_typeof(row_data)<>'object' or row_data ? 'id' or row_data ? 'fingerprint'
   or item->>'source_hash' is null or item->>'source_hash' !~ '^[a-f0-9]{64}$' or (item ? 'sources' and jsonb_typeof(item->'sources')<>'array')
   or jsonb_typeof(coalesce(row_data->'data','{}'::jsonb))<>'object' then raise exception using errcode='PT400',message='MIGRATION_ROW_INVALID',detail=jsonb_build_object('position',position,'table',tbl,'key',key)::text;end if;
  if tbl='legacy_memberships' then
   if row_data ? 'user_id' then
    if coalesce(row_data->>'user_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or (row_data->>'user_id')::uuid<>p_user_id then raise exception using errcode='PT400',message='MIGRATION_OWNER_MISMATCH',detail=jsonb_build_object('position',position,'table',tbl,'key',key)::text;end if;
    row_data:=row_data-'user_id';
   end if;
   if not (row_data ? 'email') or exists(select 1 from jsonb_object_keys(row_data) k where k not in ('email','snapshot','events')) then raise exception using errcode='PT400',message='MIGRATION_COLUMN_INVALID',detail=jsonb_build_object('position',position,'table',tbl,'key',key)::text;end if;
   row_data:=row_data||jsonb_build_object('email',lower(btrim(row_data->>'email')),'imported_batch',batch.batch_key);
  else
   if coalesce(row_data->>'user_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or (row_data->>'user_id')::uuid<>p_user_id then raise exception using errcode='PT400',message='MIGRATION_OWNER_MISMATCH',detail=jsonb_build_object('position',position,'table',tbl,'key',key)::text;end if;
   if allowed->tbl is null then
    select coalesce(jsonb_agg(c.column_name::text order by c.ordinal_position),'[]'::jsonb) into column_list from information_schema.columns c where c.table_schema='public' and c.table_name=tbl and c.is_identity='NO' and c.is_generated='NEVER';
    allowed:=allowed||jsonb_build_object(tbl,column_list);
   end if;
   if exists(select 1 from jsonb_object_keys(row_data) k where not (allowed->tbl) ? k) then raise exception using errcode='PT400',message='MIGRATION_COLUMN_INVALID',detail=jsonb_build_object('position',position,'table',tbl,'key',key)::text;end if;
   -- Imported meals never feed personal recipes; provenance stays {batch,key} in data (ontwerp §1.6, §5).
   if tbl='nutrition_logs' then row_data:=row_data||jsonb_build_object('data',coalesce(row_data->'data','{}'::jsonb)||'{"remember":false}'::jsonb);end if;
   -- The profile row is the verified identity: an imported profile can never carry another address.
   if tbl='klant_profielen' then row_data:=row_data||jsonb_build_object('email',profile.email);end if;
   row_data:=row_data||jsonb_build_object('data',coalesce(row_data->'data','{}'::jsonb)||jsonb_build_object('_migration',coalesce(row_data->'data'->'_migration','{}'::jsonb)||jsonb_build_object('batch',batch.batch_key,'key',key)));
  end if;
  select * into existing from private.migration_records where migration_key=key;
  has_record:=found;
  if has_record and existing.state='present' then
   if existing.user_id<>p_user_id then raise exception using errcode='PT409',message='MIGRATION_OWNER_MISMATCH',detail=jsonb_build_object('position',position,'table',tbl,'key',key)::text;end if;
   if existing.target_table<>tbl then raise exception using errcode='PT409',message='MIGRATION_TABLE_INVALID',detail=jsonb_build_object('position',position,'table',tbl,'key',key)::text;end if;
   -- A registered row that the app has since deleted is never resurrected: reported as missing, not skipped.
   if private.migration_row_hash(tbl,existing.target_id,existing.columns) is null then per_table:=private.migration_bump(per_table,tbl,'missing');continue;end if;
   skipped:=skipped+1;per_table:=private.migration_bump(per_table,tbl,'skipped');continue;
  end if;
  -- Tables without a unique natural key get a content guard: same owner, same date column, same data (minus provenance).
  if tbl in ('targets','programs','feedback','coach_notes','consents') then
   if (tbl='targets' and exists(select 1 from public.targets t where t.user_id=p_user_id and t.valid_from=(row_data->>'valid_from')::date and (t.data-'_migration')=((row_data->'data')-'_migration')))
    or (tbl='programs' and exists(select 1 from public.programs t where t.user_id=p_user_id and (t.data-'_migration')=((row_data->'data')-'_migration')))
    or (tbl='feedback' and exists(select 1 from public.feedback t where t.user_id=p_user_id and t.log_date=(row_data->>'log_date')::date and (t.data-'_migration')=((row_data->'data')-'_migration')))
    or (tbl='coach_notes' and exists(select 1 from public.coach_notes t where t.user_id=p_user_id and t.log_date=(row_data->>'log_date')::date and (t.data-'_migration')=((row_data->'data')-'_migration')))
    or (tbl='consents' and exists(select 1 from public.consents t where t.user_id=p_user_id and (t.data-'_migration')=((row_data->'data')-'_migration')))
   then raise exception using errcode='PT409',message='MIGRATION_TARGET_EXISTS',detail=jsonb_build_object('position',position,'table',tbl,'key',key,'constraint','content')::text;end if;
  end if;
  select string_agg(format('%I',k),',') into cols from jsonb_object_keys(row_data) k;
  begin
   execute format('insert into %I.%I(%s) select %s from jsonb_populate_record(null::%I.%I,$1) returning (%I)::text',info->>'schema',tbl,cols,cols,info->>'schema',tbl,info->>'pk') into new_id using row_data;
  exception
   when unique_violation then
    get stacked diagnostics constraint_name=constraint_name;
    raise exception using errcode='PT409',message='MIGRATION_TARGET_EXISTS',detail=jsonb_build_object('position',position,'table',tbl,'key',key,'constraint',constraint_name)::text;
   when others then
    get stacked diagnostics err=message_text;
    raise exception using errcode=sqlstate,message=err,detail=jsonb_build_object('position',position,'table',tbl,'key',key)::text;
  end;
  execute format('select private.migration_row_columns(to_jsonb(r)) from %I.%I r where r.%I=%L::%s',info->>'schema',tbl,info->>'pk',new_id,info->>'type') into column_list;
  hash:=private.migration_row_hash(tbl,new_id,column_list);
  if has_record then
   update private.migration_records set batch_id=batch.id,target_table=tbl,target_id=new_id,user_id=p_user_id,sources=coalesce(item->'sources','[]'::jsonb),source_hash=item->>'source_hash',row_hash=hash,columns=column_list,state='present',inserted_at=now(),rolled_back_at=null where id=existing.id;
  else
   insert into private.migration_records(batch_id,migration_key,target_table,target_id,user_id,sources,source_hash,row_hash,columns) values(batch.id,key,tbl,new_id,p_user_id,coalesce(item->'sources','[]'::jsonb),item->>'source_hash',hash,column_list);
  end if;
  inserted:=inserted+1;per_table:=private.migration_bump(per_table,tbl,'inserted');
 end loop;
 return jsonb_build_object('batch',batch.batch_key,'user_id',p_user_id,'inserted',inserted,'skipped',skipped,'per_table',per_table);
end;$$;

-- Close a batch: committed when the register matches expected (and the reported counts, when given), otherwise partial.
create function private.migration_commit_batch(p_batch_key text,p_counts jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare batch private.migration_batches;actual jsonb;matches boolean;new_status text;reported jsonb;begin
 perform private.migration_server();
 select * into batch from private.migration_batches where batch_key=p_batch_key for update;
 if not found then raise exception using errcode='PT404',message='MIGRATION_BATCH_NOT_FOUND';end if;
 if batch.status<>'open' then raise exception using errcode='PT409',message='MIGRATION_BATCH_NOT_OPEN';end if;
 if p_counts is not null and jsonb_typeof(p_counts)<>'object' then raise exception using errcode='PT400',message='MIGRATION_VALIDATION';end if;
 select coalesce(jsonb_object_agg(target_table,n),'{}'::jsonb) into actual from (select target_table,count(*) n from private.migration_records where batch_id=batch.id and state='present' group by 1) s;
 -- Rows already registered by an earlier batch are reported by the caller (inserted+skipped per table); they satisfy
 -- the expectation without belonging to this batch, so a full re-apply of an identical plan commits as a no-op.
 reported:=coalesce(p_counts,actual);
 select coalesce(bool_and(coalesce((reported->>k)::bigint,0)=coalesce((batch.expected->>k)::bigint,0) and coalesce((actual->>k)::bigint,0)<=coalesce((reported->>k)::bigint,0)),true) into matches
  from (select jsonb_object_keys(batch.expected) k union select jsonb_object_keys(actual) union select jsonb_object_keys(reported)) keys;
 new_status:=case when matches then 'committed' else 'partial' end;
 update private.migration_batches set status=new_status,counts=actual,notes=notes||jsonb_build_object('reported_counts',reported,'skipped_registered',(select coalesce(jsonb_object_agg(k,coalesce((reported->>k)::bigint,0)-coalesce((actual->>k)::bigint,0)),'{}'::jsonb) from jsonb_object_keys(reported) k)) where id=batch.id;
 return jsonb_build_object('batch',batch.batch_key,'status',new_status,'expected',batch.expected,'counts',actual);
end;$$;

-- Hash-guarded rollback in reverse insertion order. Dry run unless p_execute. The hash is re-evaluated inside the DELETE
-- so a concurrent edit cannot be removed. personal_meals/media_assets are never touched; delete guards (MEDIA_ATTACHED) are
-- reported per row as blocked instead of failing the run.
create function private.migration_rollback(p_batch_key text,p_execute boolean default false) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare batch private.migration_batches;rec private.migration_records;info jsonb;current_hash text;affected int;err text;
 deleted int:=0;deletable int:=0;modified int:=0;missing int:=0;blocked int:=0;protected int:=0;kept jsonb:='[]'::jsonb;
begin
 perform private.migration_server();
 if p_execute is null then raise exception using errcode='PT400',message='MIGRATION_VALIDATION';end if;
 select * into batch from private.migration_batches where batch_key=p_batch_key for update;
 if not found then raise exception using errcode='PT404',message='MIGRATION_BATCH_NOT_FOUND';end if;
 for rec in select * from private.migration_records where batch_id=batch.id and state='present' order by id desc loop
  info:=private.migration_table_info(rec.target_table);
  if not (info->>'insertable')::boolean then protected:=protected+1;kept:=kept||jsonb_build_object('table',rec.target_table,'key',rec.migration_key,'reason','protected');continue;end if;
  current_hash:=private.migration_row_hash(rec.target_table,rec.target_id,rec.columns);
  if current_hash is null then missing:=missing+1;kept:=kept||jsonb_build_object('table',rec.target_table,'key',rec.migration_key,'reason','missing');continue;end if;
  if current_hash<>rec.row_hash then modified:=modified+1;kept:=kept||jsonb_build_object('table',rec.target_table,'key',rec.migration_key,'reason','modified');continue;end if;
  deletable:=deletable+1;
  if not p_execute then continue;end if;
  begin
   execute format('delete from %I.%I t where t.%I=%L::%s and private.migration_hash_json(to_jsonb(t),%L::jsonb)=%L',info->>'schema',rec.target_table,info->>'pk',rec.target_id,info->>'type',rec.columns::text,rec.row_hash);
   get diagnostics affected=row_count;
  exception when sqlstate 'PT409' then
   get stacked diagnostics err=message_text;
   blocked:=blocked+1;deletable:=deletable-1;kept:=kept||jsonb_build_object('table',rec.target_table,'key',rec.migration_key,'reason','blocked','error',err);continue;
  end;
  if affected=0 then
   -- A concurrent app edit landed between the check and the guarded DELETE: classify it, keep it, continue.
   deletable:=deletable-1;current_hash:=private.migration_row_hash(rec.target_table,rec.target_id,rec.columns);
   if current_hash is null then missing:=missing+1;kept:=kept||jsonb_build_object('table',rec.target_table,'key',rec.migration_key,'reason','missing');
   else modified:=modified+1;kept:=kept||jsonb_build_object('table',rec.target_table,'key',rec.migration_key,'reason','modified');end if;
   continue;
  end if;
  if affected<>1 then raise exception using errcode='PT409',message='MIGRATION_ROLLBACK_RACE',detail=jsonb_build_object('table',rec.target_table,'key',rec.migration_key)::text;end if;
  update private.migration_records set state='rolled_back',rolled_back_at=now() where id=rec.id;
  deleted:=deleted+1;
 end loop;
 if p_execute then
  update private.migration_batches set status=case when modified+missing+blocked+protected=0 then 'rolled_back' else 'partial' end,
   notes=notes||jsonb_build_object('rollback',jsonb_build_object('at',now(),'deleted',deleted,'modified',modified,'missing',missing,'blocked',blocked,'protected',protected)) where id=batch.id;
 end if;
 return jsonb_build_object('batch',batch.batch_key,'executed',p_execute,'deletable',deletable,'deleted',deleted,'modified',modified,'missing',missing,'blocked',blocked,'protected',protected,
  'kept',case when jsonb_array_length(kept)>500 then (select jsonb_agg(k) from (select k from jsonb_array_elements(kept) k limit 500) s) else kept end,'kept_truncated',jsonb_array_length(kept)>500);
end;$$;

-- Batch row plus per-table register state: present (hash unchanged), modified, missing, rolled_back.
create function private.migration_status(p_batch_key text) returns jsonb
language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare batch private.migration_batches;rec private.migration_records;tables jsonb:='{}'::jsonb;current_hash text;bucket text;begin
 perform private.migration_server();
 select * into batch from private.migration_batches where batch_key=p_batch_key;
 if not found then raise exception using errcode='PT404',message='MIGRATION_BATCH_NOT_FOUND';end if;
 for rec in select * from private.migration_records where batch_id=batch.id order by id loop
  if rec.state='rolled_back' then bucket:='rolled_back';
  else current_hash:=private.migration_row_hash(rec.target_table,rec.target_id,rec.columns);
   bucket:=case when current_hash is null then 'missing' when current_hash<>rec.row_hash then 'modified' else 'present' end;
  end if;
  tables:=private.migration_bump(tables,rec.target_table,bucket);
 end loop;
 return jsonb_build_object('batch',to_jsonb(batch),'tables',tables,'records',(select count(*) from private.migration_records where batch_id=batch.id));
end;$$;

-- Service-only listing of the register (all batches, or one batch) so plan/delta/verify never need psql.
create function private.migration_records(p_batch_key text default null) returns jsonb
language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb;begin
 perform private.migration_server();
 if p_batch_key is not null and not exists(select 1 from private.migration_batches where batch_key=p_batch_key) then raise exception using errcode='PT404',message='MIGRATION_BATCH_NOT_FOUND';end if;
 select coalesce(jsonb_agg(jsonb_build_object('migration_key',r.migration_key,'target_table',r.target_table,'target_id',r.target_id,'user_id',r.user_id,'sources',r.sources,'source_hash',r.source_hash,'row_hash',r.row_hash,'columns',r.columns,'state',r.state,'inserted_at',r.inserted_at,'rolled_back_at',r.rolled_back_at,'batch_key',b.batch_key) order by r.id),'[]'::jsonb)
  into result from private.migration_records r join private.migration_batches b on b.id=r.batch_id where p_batch_key is null or b.batch_key=p_batch_key;
 return jsonb_build_object('records',result,'batches',(select coalesce(jsonb_agg(to_jsonb(b) order by b.created_at),'[]'::jsonb) from private.migration_batches b where p_batch_key is null or b.batch_key=p_batch_key));
end;$$;

-- Register a row that already exists: RPC-created media assets, or backfill of the pre-register pilot batch.
create function private.migration_register_existing(p_batch_key text,p_migration_key text,p_table text,p_target_id text,p_sources jsonb default '[]'::jsonb,p_source_hash text default null) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare batch private.migration_batches;existing private.migration_records;info jsonb:=private.migration_table_info(p_table);hash text;owner text;has_record boolean;column_list jsonb;begin
 perform private.migration_server();
 if info is null then raise exception using errcode='PT400',message='MIGRATION_TABLE_INVALID';end if;
 if p_migration_key is null or length(p_migration_key) not between 1 and 1000 or p_sources is null or jsonb_typeof(p_sources)<>'array' or (p_source_hash is not null and p_source_hash !~ '^[a-f0-9]{64}$') then raise exception using errcode='PT400',message='MIGRATION_VALIDATION';end if;
 select * into batch from private.migration_batches where batch_key=p_batch_key for update;
 if not found then raise exception using errcode='PT404',message='MIGRATION_BATCH_NOT_FOUND';end if;
 if batch.status not in ('open','committed','partial') then raise exception using errcode='PT409',message='MIGRATION_BATCH_NOT_OPEN';end if;
 select * into existing from private.migration_records where migration_key=p_migration_key;
 has_record:=found;
 if has_record and existing.state='present' then
  if existing.target_table<>p_table or existing.target_id<>p_target_id then raise exception using errcode='PT409',message='MIGRATION_KEY_CONFLICT',detail=jsonb_build_object('key',p_migration_key,'table',existing.target_table)::text;end if;
  return jsonb_build_object('registered',false,'target_id',existing.target_id,'row_hash',existing.row_hash);
 end if;
 execute format('select private.migration_row_columns(to_jsonb(r)) from %I.%I r where r.%I=%L::%s',info->>'schema',p_table,info->>'pk',p_target_id,info->>'type') into column_list;
 hash:=private.migration_row_hash(p_table,p_target_id,column_list);
 if hash is null then raise exception using errcode='PT404',message='MIGRATION_TARGET_MISSING';end if;
 execute format('select coalesce(to_jsonb(r)->>''user_id'',to_jsonb(r)->>''owner_id'') from %I.%I r where r.%I=%L::%s',info->>'schema',p_table,info->>'pk',p_target_id,info->>'type') into owner;
 if owner is null then raise exception using errcode='PT400',message='MIGRATION_OWNER_REQUIRED';end if;
 begin
  if has_record then
   update private.migration_records set batch_id=batch.id,target_table=p_table,target_id=p_target_id,user_id=owner::uuid,sources=p_sources,source_hash=p_source_hash,row_hash=hash,columns=column_list,state='present',inserted_at=now(),rolled_back_at=null where id=existing.id;
  else
   insert into private.migration_records(batch_id,migration_key,target_table,target_id,user_id,sources,source_hash,row_hash,columns) values(batch.id,p_migration_key,p_table,p_target_id,owner::uuid,p_sources,p_source_hash,hash,column_list);
  end if;
 exception when unique_violation then raise exception using errcode='PT409',message='MIGRATION_TARGET_REGISTERED';end;
 return jsonb_build_object('registered',true,'target_id',p_target_id,'row_hash',hash);
end;$$;

-- Public wrappers exposed through PostgREST for the service key only.
create function public.migration_row_hash(p_table text,p_target_id text,p_columns jsonb default null) returns text language sql set search_path='' as $$select private.migration_row_hash(p_table,p_target_id,p_columns);$$;
create function public.migration_open_batch(p_batch_key text,p_source text,p_target text,p_operator text,p_plan_sha256 text default null,p_expected jsonb default '{}'::jsonb) returns uuid language sql set search_path='' as $$select private.migration_open_batch(p_batch_key,p_source,p_target,p_operator,p_plan_sha256,p_expected);$$;
create function public.migration_apply(p_batch_key text,p_user_id uuid,p_rows jsonb,p_guard jsonb) returns jsonb language sql set search_path='' as $$select private.migration_apply(p_batch_key,p_user_id,p_rows,p_guard);$$;
create function public.migration_commit_batch(p_batch_key text,p_counts jsonb default null) returns jsonb language sql set search_path='' as $$select private.migration_commit_batch(p_batch_key,p_counts);$$;
create function public.migration_rollback(p_batch_key text,p_execute boolean default false) returns jsonb language sql set search_path='' as $$select private.migration_rollback(p_batch_key,p_execute);$$;
create function public.migration_status(p_batch_key text) returns jsonb language sql set search_path='' as $$select private.migration_status(p_batch_key);$$;
create function public.migration_records(p_batch_key text default null) returns jsonb language sql set search_path='' as $$select private.migration_records(p_batch_key);$$;
create function public.migration_register_existing(p_batch_key text,p_migration_key text,p_table text,p_target_id text,p_sources jsonb default '[]'::jsonb,p_source_hash text default null) returns jsonb language sql set search_path='' as $$select private.migration_register_existing(p_batch_key,p_migration_key,p_table,p_target_id,p_sources,p_source_hash);$$;

-- ACL: like admin_operations, the register is reachable only through the SECURITY DEFINER RPCs (owner postgres).
-- No role has direct table privileges, so row hashes and batch states cannot be rewritten around the checks.
alter table private.migration_batches enable row level security;
alter table private.migration_records enable row level security;
alter table private.legacy_memberships enable row level security;
revoke all on private.migration_batches,private.migration_records,private.legacy_memberships from public,anon,authenticated,service_role;
revoke all on sequence private.migration_records_id_seq from public,anon,authenticated,service_role;
-- Explicit function ACLs override Supabase default grants on fresh deployments: service_role only, helpers owner-only.
do $$declare f record;begin
 for f in select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname like 'migration_%' loop
  execute format('revoke all on function %I.%I(%s) from public,anon,authenticated,service_role',f.nspname,f.proname,f.args);
  if f.proname in ('migration_row_hash','migration_open_batch','migration_apply','migration_commit_batch','migration_rollback','migration_status','migration_register_existing','migration_records') then execute format('grant execute on function %I.%I(%s) to service_role',f.nspname,f.proname,f.args);end if;
 end loop;
end;$$;
notify pgrst,'reload schema';
