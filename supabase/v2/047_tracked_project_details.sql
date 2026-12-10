-- Record of every project done under Honic: a reference number, who it was for, who did it, what was delivered.
-- Additive only: new nullable columns, then a reference number for existing projects.

alter table public.tracked_projects
  add column if not exists reference_code text,
  add column if not exists institution text,
  add column if not exists course text,
  add column if not exists academic_year text,
  add column if not exists honic_lead text,
  add column if not exists team_members text,
  add column if not exists deliverables text;

create unique index if not exists tracked_projects_reference_code_key
  on public.tracked_projects (reference_code)
  where reference_code is not null;

-- HON-<year created>-<001…> for projects that already exist, oldest first.
with numbered as (
  select
    id,
    extract(year from created_at at time zone 'Africa/Dar_es_Salaam')::int as y,
    row_number() over (
      partition by extract(year from created_at at time zone 'Africa/Dar_es_Salaam')
      order by created_at, id
    ) as n
  from public.tracked_projects
  where reference_code is null
)
update public.tracked_projects t
set reference_code = 'HON-' || numbered.y || '-' || lpad(numbered.n::text, 3, '0')
from numbered
where t.id = numbered.id;

comment on column public.tracked_projects.reference_code is 'Honic project number, e.g. HON-2026-007. Set on create.';
comment on column public.tracked_projects.honic_lead is 'Honic staff member responsible for the project.';
comment on column public.tracked_projects.team_members is 'Other Honic people who worked on it (free text).';
comment on column public.tracked_projects.deliverables is 'What is handed over (one item per line).';
