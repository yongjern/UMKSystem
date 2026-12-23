begin;

create table if not exists public.countdown_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  linked_at timestamptz not null default now(),
  endpoint text unique not null check (length(endpoint) <= 2048 and
    endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[^[:space:]]+$'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$')
);
create index if not exists countdown_device_user on public.countdown_devices(user_id);

create table if not exists public.countdown_reminders (
  user_id uuid not null references auth.users on delete cascade,
  id text not null check (id in ('due', 'break')),
  title text not null check (length(trim(title)) between 1 and 160 and length(title) <= 160),
  at bigint not null check (at between 0 and 8640000000000000),
  occurrence uuid unique not null default gen_random_uuid(),
  primary key (user_id, id)
);
create index if not exists countdown_due on public.countdown_reminders(at);

create table if not exists public.countdown_deliveries (
  occurrence uuid references public.countdown_reminders(occurrence) on delete cascade,
  device_id uuid references public.countdown_devices on delete cascade,
  attempts integer not null default 1,
  retry_at timestamptz not null default now() + interval '2 minutes',
  finished boolean not null default false,
  primary key (occurrence, device_id)
);

alter table public.countdown_devices enable row level security;
alter table public.countdown_reminders enable row level security;
alter table public.countdown_deliveries enable row level security;
revoke all on public.countdown_devices, public.countdown_reminders, public.countdown_deliveries from public, anon, authenticated;
grant select, delete on public.countdown_devices to authenticated;
grant insert (user_id, endpoint, p256dh, auth) on public.countdown_devices to authenticated;
grant select on public.countdown_reminders to authenticated;
grant select, delete on public.countdown_devices to service_role;
grant select, update on public.countdown_deliveries to service_role;

drop policy if exists own_devices on public.countdown_devices;
create policy own_devices on public.countdown_devices for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists own_reminders on public.countdown_reminders;
create policy own_reminders on public.countdown_reminders for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.replace_countdown_reminders(account uuid, reminders jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or account is distinct from auth.uid() then
    raise exception 'Account mismatch';
  end if;
  if jsonb_typeof(reminders) is distinct from 'array' or jsonb_array_length(reminders) > 2 then
    raise exception 'Invalid schedule';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(account::text, 0));
  -- Keep delivery history when a timer is saved again without moving its deadline.
  delete from public.countdown_reminders r where r.user_id = account and not exists (
    select 1 from jsonb_to_recordset(reminders) as s(id text, at bigint)
    where s.id = r.id and s.at = r.at
  );
  insert into public.countdown_reminders(user_id, id, title, at)
    select account, s.id, s.title, s.at from jsonb_to_recordset(reminders) as s(id text, title text, at bigint)
    on conflict (user_id, id) do update set title = excluded.title;
end;
$$;
revoke all on function public.replace_countdown_reminders(uuid, jsonb) from public, anon;
grant execute on function public.replace_countdown_reminders(uuid, jsonb) to authenticated;

-- Lease each due device independently; a failed device cannot replay successful siblings.
create or replace function public.claim_countdown_push()
returns table (occurrence uuid, device_id uuid, id text, title text, endpoint text, p256dh text, auth text)
language sql security definer set search_path = '' as $$
  with candidates as (
    select r.occurrence, d.id as device_id
    from public.countdown_reminders r join public.countdown_devices d using (user_id)
    left join public.countdown_deliveries l on l.occurrence = r.occurrence and l.device_id = d.id
    where r.at between floor(extract(epoch from now()) * 1000)::bigint - 900000
                   and floor(extract(epoch from now()) * 1000)::bigint
      and d.linked_at <= to_timestamp(r.at / 1000.0)
      and (l.occurrence is null or (not l.finished and l.attempts < 3 and l.retry_at <= now()))
    order by r.at, d.id, r.occurrence limit 40
    for update of r skip locked
  ), claimed as (
    insert into public.countdown_deliveries as l (occurrence, device_id)
    select c.occurrence, c.device_id from candidates c
    on conflict (occurrence, device_id) do update
      set attempts = l.attempts + 1, retry_at = now() + interval '2 minutes'
      where not l.finished and l.attempts < 3 and l.retry_at <= now()
    returning l.occurrence, l.device_id
  )
  select c.occurrence, c.device_id, r.id, r.title, d.endpoint, d.p256dh, d.auth
  from claimed c join public.countdown_reminders r using (occurrence)
  join public.countdown_devices d on d.id = c.device_id;
$$;
revoke all on function public.claim_countdown_push() from public, anon, authenticated;
grant execute on function public.claim_countdown_push() to service_role;
commit;
