// Postgres schema. Tenant separation is enforced by Row Level Security, double
// bookings by an exclusion constraint. The app always queries as `app_user`
// (never superuser), with the caller's identity set per transaction.
export const SCHEMA = `
create extension if not exists btree_gist;

create table if not exists agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  name text not null,
  email text not null unique,
  password_hash text not null,
  role text not null check (role in ('admin','agent','landlord')),
  work_start smallint not null default 9,
  work_end smallint not null default 17
);

create table if not exists properties (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  landlord_id uuid references users(id),
  address text not null,
  lat double precision not null,
  lng double precision not null
);

create table if not exists viewings (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  property_id uuid not null references properties(id),
  agent_id uuid not null references users(id),
  applicant_name text not null,
  applicant_email text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked','confirmed','cancelled')),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  constraint no_double_booking exclude using gist (
    agent_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status <> 'cancelled')
);

create table if not exists audit_log (
  id bigserial primary key,
  agency_id uuid not null,
  actor text not null,
  action text not null,
  viewing_id uuid,
  detail jsonb,
  at timestamptz not null default now()
);

-- helpers reading the per-transaction identity
create or replace function app_agency() returns uuid language sql stable as
  $$ select nullif(current_setting('app.agency_id', true), '')::uuid $$;
create or replace function app_uid() returns uuid language sql stable as
  $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
create or replace function app_role() returns text language sql stable as
  $$ select coalesce(current_setting('app.role', true), '') $$;
create or replace function app_viewing() returns uuid language sql stable as
  $$ select nullif(current_setting('app.viewing_id', true), '')::uuid $$;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user nologin;
  end if;
end $$;
grant usage on schema public to app_user;
grant select, insert, update on agencies, users, properties, viewings, audit_log to app_user;
grant usage on all sequences in schema public to app_user;

alter table agencies enable row level security;
alter table users enable row level security;
alter table properties enable row level security;
alter table viewings enable row level security;
alter table audit_log enable row level security;

drop policy if exists agencies_sel on agencies;
create policy agencies_sel on agencies for select using (id = app_agency());

drop policy if exists users_sel on users;
create policy users_sel on users for select using (agency_id = app_agency());

drop policy if exists props_sel on properties;
create policy props_sel on properties for select using (
  agency_id = app_agency() and (app_role() <> 'landlord' or landlord_id = app_uid())
);

-- who may SEE a viewing
create or replace function viewing_visible(v viewings) returns boolean language sql stable as $$
  select v.agency_id = app_agency() and (
    app_role() = 'admin'
    or (app_role() = 'agent' and v.agent_id = app_uid())
    or (app_role() = 'landlord' and exists (
          select 1 from properties p where p.id = v.property_id and p.landlord_id = app_uid()))
    or (app_role() = 'applicant' and v.id = app_viewing())
  ) $$;
-- who may WRITE a viewing (landlords never)
create or replace function viewing_writable(v viewings) returns boolean language sql stable as $$
  select v.agency_id = app_agency() and (
    app_role() = 'admin'
    or (app_role() = 'agent' and v.agent_id = app_uid())
    or (app_role() = 'applicant' and v.id = app_viewing())
  ) $$;

drop policy if exists v_sel on viewings;
create policy v_sel on viewings for select using (viewing_visible(viewings));
drop policy if exists v_ins on viewings;
create policy v_ins on viewings for insert with check (viewing_writable(viewings) and app_role() <> 'applicant');
drop policy if exists v_upd on viewings;
create policy v_upd on viewings for update using (viewing_writable(viewings)) with check (viewing_writable(viewings));

drop policy if exists audit_sel on audit_log;
create policy audit_sel on audit_log for select using (agency_id = app_agency() and app_role() = 'admin');
drop policy if exists audit_ins on audit_log;
create policy audit_ins on audit_log for insert with check (agency_id = app_agency());

-- audit every viewing change in the same transaction (cannot be forgotten by app code)
create or replace function audit_viewing() returns trigger language plpgsql as $$
begin
  insert into audit_log(agency_id, actor, action, viewing_id, detail)
  values (new.agency_id, coalesce(nullif(current_setting('app.actor', true), ''), 'system'),
    case when tg_op = 'INSERT' then 'created'
         when new.status = 'cancelled' and old.status <> 'cancelled' then 'cancelled'
         when new.status = 'confirmed' and old.status <> 'confirmed' then 'confirmed'
         else 'moved' end,
    new.id,
    jsonb_build_object('starts_at', new.starts_at, 'agent_id', new.agent_id,
      'old_starts_at', case when tg_op = 'UPDATE' then old.starts_at end));
  return new;
end $$;
drop trigger if exists viewings_audit on viewings;
create trigger viewings_audit after insert or update on viewings
  for each row execute function audit_viewing();
`;
