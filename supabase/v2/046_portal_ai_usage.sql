-- Daily "Ask AI" allowance on the titles pages (guests, free/trial, paid plans).
-- identity_key is "u:<user id>", "g:<browser id>" or "ip:<sha256 of ip>" — never a raw IP.

create table if not exists public.portal_ai_usage (
  day_key date not null,
  identity_key text not null check (char_length(identity_key) between 3 and 120),
  used integer not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  primary key (day_key, identity_key)
);

alter table public.portal_ai_usage enable row level security;

comment on table public.portal_ai_usage is
  'How many AI answers each signed-in student / guest used per day (Dar es Salaam date). Service role only.';

-- Take one answer from today''s allowance. Returns the new used count, or -1 when the limit is reached.
create or replace function public.portal_ai_take(p_identity text, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  d date := (now() at time zone 'Africa/Dar_es_Salaam')::date;
  n integer;
begin
  insert into public.portal_ai_usage as u (day_key, identity_key, used)
  values (d, p_identity, 1)
  on conflict (day_key, identity_key)
    do update set used = u.used + 1, updated_at = now()
    where u.used < p_limit
  returning used into n;
  return coalesce(n, -1);
end;
$$;

-- Give one answer back (the AI call failed after the allowance was taken).
create or replace function public.portal_ai_refund(p_identity text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.portal_ai_usage
     set used = greatest(0, used - 1), updated_at = now()
   where day_key = (now() at time zone 'Africa/Dar_es_Salaam')::date
     and identity_key = p_identity;
$$;

revoke all on function public.portal_ai_take(text, integer) from public, anon, authenticated;
revoke all on function public.portal_ai_refund(text) from public, anon, authenticated;
