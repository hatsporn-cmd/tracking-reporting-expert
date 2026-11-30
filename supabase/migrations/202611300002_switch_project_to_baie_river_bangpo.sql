-- Replace the retired Chapter Charoenkrung project identity while preserving its data.
-- New project code follows the application's existing PJ + five digit convention.
insert into public.projects (id, name, location, room_count, floor_count)
values ('PJ00459', 'Reference BAIE River Bangpo', 'Bangpo · Bangkok Metropolis', 216, 12)
on conflict (id) do update set
  name = excluded.name,
  location = excluded.location,
  room_count = excluded.room_count,
  floor_count = excluded.floor_count;

-- Carry memberships forward; the new project entry is created above so all foreign keys remain valid.
insert into public.project_memberships (project_id, user_id, role)
select 'PJ00459', user_id, role
from public.project_memberships
where project_id = 'PJ00440'
on conflict (project_id, user_id) do update set role = excluded.role;

-- Move files and stored path references before deleting the old project.
update storage.objects
set name = 'PJ00459/' || substr(name, length('PJ00440/') + 1)
where bucket_id = 'trex-project-files'
  and name like 'PJ00440/%';

update public.inspection_evidence
set project_id = 'PJ00459',
    storage_path = replace(storage_path, 'PJ00440/', 'PJ00459/')
where project_id = 'PJ00440';

update public.project_documents
set project_id = 'PJ00459',
    request_no = replace(request_no, '00440', '00459'),
    storage_path = replace(storage_path, 'PJ00440/', 'PJ00459/'),
    metadata = replace(replace(metadata::text, 'PJ00440', 'PJ00459'), 'RI-00440', 'RI-00459')::jsonb
where project_id = 'PJ00440';

update public.inspection_requests
set project_id = 'PJ00459',
    request_no = replace(request_no, '00440', '00459'),
    reference_files = replace(replace(reference_files::text, 'PJ00440', 'PJ00459'), 'RI-00440', 'RI-00459')::jsonb,
    record_json = replace(replace(record_json::text, 'PJ00440', 'PJ00459'), 'RI-00440', 'RI-00459')::jsonb
where project_id = 'PJ00440';

update public.inspection_events
set project_id = 'PJ00459',
    request_no = replace(request_no, '00440', '00459'),
    record_json = replace(replace(record_json::text, 'PJ00440', 'PJ00459'), 'RI-00440', 'RI-00459')::jsonb
where project_id = 'PJ00440';

update public.inspection_drafts
set project_id = 'PJ00459',
    payload = replace(payload::text, 'PJ00440', 'PJ00459')::jsonb
where project_id = 'PJ00440';

update public.project_activity_log
set project_id = 'PJ00459',
    details = replace(details::text, 'PJ00440', 'PJ00459')::jsonb
where project_id = 'PJ00440';

update public.project_auxiliary_records
set project_id = 'PJ00459',
    payload = replace(payload::text, 'PJ00440', 'PJ00459')::jsonb
where project_id = 'PJ00440';

delete from public.project_memberships where project_id = 'PJ00440';
delete from public.projects where id = 'PJ00440';
