-- T-REX core schema. Apply this file in Supabase SQL Editor or with Supabase CLI.
-- App IDs are kept as text so existing localStorage records can be migrated unchanged.

create table if not exists public.projects (
  id text primary key,
  name text not null,
  location text not null default '',
  room_count integer not null default 0 check (room_count >= 0),
  floor_count integer not null default 1 check (floor_count > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_memberships (
  project_id text not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('site_engineer', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table if not exists public.inspection_requests (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  request_no text not null,
  revision text not null default '',
  stage text not null,
  requested_works text[] not null default '{}',
  appointment_date date not null,
  appointment_time time,
  coordinator text not null default '',
  rooms text[] not null default '{}',
  status text not null default 'Scheduled',
  reference_files jsonb not null default '[]'::jsonb,
  record_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, request_no, revision)
);

create index if not exists inspection_requests_project_date_idx
  on public.inspection_requests (project_id, appointment_date);
create index if not exists inspection_requests_project_status_idx
  on public.inspection_requests (project_id, status);

create table if not exists public.inspection_events (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  request_id text references public.inspection_requests(id) on delete set null,
  request_no text not null default '',
  room text not null,
  stage text not null default '',
  requested_works text[] not null default '{}',
  inspection_date date not null,
  inspector text not null default '',
  result text not null default 'Pending',
  checklist jsonb not null default '{}'::jsonb,
  note text not null default '',
  revision_note text not null default '',
  record_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inspection_events_project_date_idx
  on public.inspection_events (project_id, inspection_date desc);
create index if not exists inspection_events_request_room_idx
  on public.inspection_events (request_id, room);

create table if not exists public.inspection_evidence (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  inspection_id text references public.inspection_events(id) on delete cascade,
  request_id text references public.inspection_requests(id) on delete set null,
  room text not null default '',
  task_name text not null default '',
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  file_size bigint not null default 0 check (file_size >= 0),
  storage_path text not null,
  created_at timestamptz not null default now()
);

create index if not exists inspection_evidence_project_idx
  on public.inspection_evidence (project_id, created_at desc);

create table if not exists public.project_documents (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  document_no text not null default '',
  name text not null,
  document_type text not null default 'Other',
  request_id text references public.inspection_requests(id) on delete set null,
  request_no text not null default '',
  building text not null default '',
  floor text not null default '',
  room text not null default '',
  trade text not null default '',
  revision text not null default '',
  document_date date,
  status text not null default 'Active',
  file_name text not null default '',
  mime_type text not null default 'application/octet-stream',
  file_size bigint not null default 0 check (file_size >= 0),
  storage_path text,
  metadata jsonb not null default '{}'::jsonb,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists project_documents_location_idx
  on public.project_documents (project_id, building, floor, room, trade);
create index if not exists project_documents_date_idx
  on public.project_documents (project_id, document_date desc);

create table if not exists public.inspection_drafts (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  request_id text references public.inspection_requests(id) on delete cascade,
  room text not null default '',
  payload jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_activity_log (
  id bigint generated always as identity primary key,
  project_id text not null references public.projects(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.project_auxiliary_records (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  record_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists project_activity_log_project_created_idx
  on public.project_activity_log (project_id, created_at desc);
create index if not exists project_auxiliary_records_project_type_idx
  on public.project_auxiliary_records (project_id, record_type);

create or replace function public.trex_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at before update on public.projects
for each row execute function public.trex_set_updated_at();
drop trigger if exists inspection_requests_set_updated_at on public.inspection_requests;
create trigger inspection_requests_set_updated_at before update on public.inspection_requests
for each row execute function public.trex_set_updated_at();
drop trigger if exists inspection_events_set_updated_at on public.inspection_events;
create trigger inspection_events_set_updated_at before update on public.inspection_events
for each row execute function public.trex_set_updated_at();
drop trigger if exists project_documents_set_updated_at on public.project_documents;
create trigger project_documents_set_updated_at before update on public.project_documents
for each row execute function public.trex_set_updated_at();
drop trigger if exists inspection_drafts_set_updated_at on public.inspection_drafts;
create trigger inspection_drafts_set_updated_at before update on public.inspection_drafts
for each row execute function public.trex_set_updated_at();
drop trigger if exists project_auxiliary_records_set_updated_at on public.project_auxiliary_records;
create trigger project_auxiliary_records_set_updated_at before update on public.project_auxiliary_records
for each row execute function public.trex_set_updated_at();

create or replace function public.trex_is_project_member(target_project_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.project_memberships m
    where m.project_id = target_project_id and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.trex_can_edit_project(target_project_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.project_memberships m
    where m.project_id = target_project_id
      and m.user_id = (select auth.uid())
      and m.role = 'site_engineer'
  );
$$;

revoke all on function public.trex_is_project_member(text) from public;
revoke all on function public.trex_can_edit_project(text) from public;
grant execute on function public.trex_is_project_member(text) to authenticated;
grant execute on function public.trex_can_edit_project(text) to authenticated;

alter table public.projects enable row level security;
alter table public.project_memberships enable row level security;
alter table public.inspection_requests enable row level security;
alter table public.inspection_events enable row level security;
alter table public.inspection_evidence enable row level security;
alter table public.project_documents enable row level security;
alter table public.inspection_drafts enable row level security;
alter table public.project_activity_log enable row level security;
alter table public.project_auxiliary_records enable row level security;

drop policy if exists "Project members can view projects" on public.projects;
create policy "Project members can view projects" on public.projects
for select to authenticated using (public.trex_is_project_member(id));

drop policy if exists "Users can view own memberships" on public.project_memberships;
create policy "Users can view own memberships" on public.project_memberships
for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Project members read requests" on public.inspection_requests;
create policy "Project members read requests" on public.inspection_requests
for select to authenticated using (public.trex_is_project_member(project_id));
drop policy if exists "Site engineers create requests" on public.inspection_requests;
create policy "Site engineers create requests" on public.inspection_requests
for insert to authenticated with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers update requests" on public.inspection_requests;
create policy "Site engineers update requests" on public.inspection_requests
for update to authenticated using (public.trex_can_edit_project(project_id)) with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers delete requests" on public.inspection_requests;
create policy "Site engineers delete requests" on public.inspection_requests
for delete to authenticated using (public.trex_can_edit_project(project_id));

drop policy if exists "Project members read inspection events" on public.inspection_events;
create policy "Project members read inspection events" on public.inspection_events
for select to authenticated using (public.trex_is_project_member(project_id));
drop policy if exists "Site engineers create inspection events" on public.inspection_events;
create policy "Site engineers create inspection events" on public.inspection_events
for insert to authenticated with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers update inspection events" on public.inspection_events;
create policy "Site engineers update inspection events" on public.inspection_events
for update to authenticated using (public.trex_can_edit_project(project_id)) with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers delete inspection events" on public.inspection_events;
create policy "Site engineers delete inspection events" on public.inspection_events
for delete to authenticated using (public.trex_can_edit_project(project_id));

drop policy if exists "Project members read evidence metadata" on public.inspection_evidence;
create policy "Project members read evidence metadata" on public.inspection_evidence
for select to authenticated using (public.trex_is_project_member(project_id));
drop policy if exists "Site engineers create evidence metadata" on public.inspection_evidence;
create policy "Site engineers create evidence metadata" on public.inspection_evidence
for insert to authenticated with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers update evidence metadata" on public.inspection_evidence;
create policy "Site engineers update evidence metadata" on public.inspection_evidence
for update to authenticated using (public.trex_can_edit_project(project_id)) with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers delete evidence metadata" on public.inspection_evidence;
create policy "Site engineers delete evidence metadata" on public.inspection_evidence
for delete to authenticated using (public.trex_can_edit_project(project_id));

drop policy if exists "Project members read project documents" on public.project_documents;
create policy "Project members read project documents" on public.project_documents
for select to authenticated using (public.trex_is_project_member(project_id));
drop policy if exists "Site engineers create project documents" on public.project_documents;
create policy "Site engineers create project documents" on public.project_documents
for insert to authenticated with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers update project documents" on public.project_documents;
create policy "Site engineers update project documents" on public.project_documents
for update to authenticated using (public.trex_can_edit_project(project_id)) with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers delete project documents" on public.project_documents;
create policy "Site engineers delete project documents" on public.project_documents
for delete to authenticated using (public.trex_can_edit_project(project_id));

drop policy if exists "Project members read drafts" on public.inspection_drafts;
create policy "Project members read drafts" on public.inspection_drafts
for select to authenticated using (public.trex_is_project_member(project_id));
drop policy if exists "Site engineers create drafts" on public.inspection_drafts;
create policy "Site engineers create drafts" on public.inspection_drafts
for insert to authenticated with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers update drafts" on public.inspection_drafts;
create policy "Site engineers update drafts" on public.inspection_drafts
for update to authenticated using (public.trex_can_edit_project(project_id)) with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers delete drafts" on public.inspection_drafts;
create policy "Site engineers delete drafts" on public.inspection_drafts
for delete to authenticated using (public.trex_can_edit_project(project_id));

drop policy if exists "Project members read activity log" on public.project_activity_log;
create policy "Project members read activity log" on public.project_activity_log
for select to authenticated using (public.trex_is_project_member(project_id));
drop policy if exists "Site engineers append activity log" on public.project_activity_log;
create policy "Site engineers append activity log" on public.project_activity_log
for insert to authenticated with check (public.trex_can_edit_project(project_id));

drop policy if exists "Project members read auxiliary records" on public.project_auxiliary_records;
create policy "Project members read auxiliary records" on public.project_auxiliary_records
for select to authenticated using (public.trex_is_project_member(project_id));
drop policy if exists "Site engineers create auxiliary records" on public.project_auxiliary_records;
create policy "Site engineers create auxiliary records" on public.project_auxiliary_records
for insert to authenticated with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers update auxiliary records" on public.project_auxiliary_records;
create policy "Site engineers update auxiliary records" on public.project_auxiliary_records
for update to authenticated using (public.trex_can_edit_project(project_id)) with check (public.trex_can_edit_project(project_id));
drop policy if exists "Site engineers delete auxiliary records" on public.project_auxiliary_records;
create policy "Site engineers delete auxiliary records" on public.project_auxiliary_records
for delete to authenticated using (public.trex_can_edit_project(project_id));

grant select on public.projects, public.project_memberships, public.inspection_requests,
  public.inspection_events, public.inspection_evidence, public.project_documents,
  public.inspection_drafts, public.project_activity_log, public.project_auxiliary_records to authenticated;
grant insert, update, delete on public.inspection_requests, public.inspection_events,
  public.inspection_evidence, public.project_documents, public.inspection_drafts to authenticated;
grant insert on public.project_activity_log to authenticated;
grant insert, update, delete on public.project_auxiliary_records to authenticated;

insert into public.projects (id, name, location, room_count, floor_count) values
  ('PJ00459', 'Reference BAIE River Bangpo', 'Bangpo · Bangkok Metropolis', 216, 12),
  ('PJ00442', 'Siam Pan Pacific Hotel', 'Pathum Wan · Bangkok Metropolis', 186, 10),
  ('PJ00446', 'Plum Condo Ladprao', 'Lat Phrao · Bangkok Metropolis', 320, 8),
  ('PJ00888', 'T-REX HOUSE', 'Bangkok Metropolis', 144, 8)
on conflict (id) do nothing;

-- Private bucket; folder path must start with project_id/building/floor/room/filename.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'trex-project-files',
  'trex-project-files',
  false,
  5242880,
  array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Project members can read project files" on storage.objects;
create policy "Project members can read project files" on storage.objects
for select to authenticated using (
  bucket_id = 'trex-project-files'
  and public.trex_is_project_member((storage.foldername(name))[1])
);
drop policy if exists "Site engineers can upload project files" on storage.objects;
create policy "Site engineers can upload project files" on storage.objects
for insert to authenticated with check (
  bucket_id = 'trex-project-files'
  and public.trex_can_edit_project((storage.foldername(name))[1])
);
drop policy if exists "Site engineers can update project files" on storage.objects;
create policy "Site engineers can update project files" on storage.objects
for update to authenticated using (
  bucket_id = 'trex-project-files'
  and public.trex_can_edit_project((storage.foldername(name))[1])
) with check (
  bucket_id = 'trex-project-files'
  and public.trex_can_edit_project((storage.foldername(name))[1])
);
drop policy if exists "Site engineers can delete project files" on storage.objects;
create policy "Site engineers can delete project files" on storage.objects
for delete to authenticated using (
  bucket_id = 'trex-project-files'
  and public.trex_can_edit_project((storage.foldername(name))[1])
);
