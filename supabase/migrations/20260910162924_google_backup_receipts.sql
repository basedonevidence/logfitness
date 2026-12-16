create table public.backup_documents (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 coach_id uuid not null references public.profiles(id),
 document_id text not null check(document_id ~ '^[A-Za-z0-9_-]{10,160}$'),
 folder_id text not null check(folder_id ~ '^[A-Za-z0-9_-]{10,160}$'),
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
 last_synced_at timestamptz not null default now()
);
create index backup_documents_coach_idx on public.backup_documents(coach_id);
alter table public.backup_documents enable row level security;
revoke all on public.backup_documents from public,anon,authenticated;
grant select on public.backup_documents to authenticated;
grant select,insert,update,delete on public.backup_documents to service_role;
create policy backup_documents_coach_read on public.backup_documents for select to authenticated
 using(coach_id=(select auth.uid()) and private.can_manage(user_id));
