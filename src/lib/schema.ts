// The whole database in one idempotent script.
// Safety rules live here, in Postgres, so no bug in app code can bypass them:
//   Row Level Security keeps every agency (and every role) inside its own rows.
//   The exclusion constraint makes a double booking impossible.
//   The audit trigger records every change, and the app cannot edit the log.
// The app never queries as the owner: every request runs as `app_user`,
// a role with only the column grants it needs.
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
  work_start smallint not null default 9 check (work_start between 0 and 23),
  work_end smallint not null default 17 check (work_end between 1 and 24),
  check (work_end > work_start)
);
-- production accounts: access can be removed, links and sessions carry a version that is bumped to end them,
-- and a person added by an admin has no password until they open their one time link
alter table users add column if not exists active boolean not null default true;
alter table users add column if not exists token_version int not null default 0;
alter table users alter column password_hash drop not null;
alter table users add column if not exists has_password boolean generated always as (password_hash is not null) stored;
alter table agencies add column if not exists created_at timestamptz not null default now();

create table if not exists properties (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  landlord_id uuid references users(id),
  address text not null check (char_length(address) between 3 and 120),
  postcode text not null default '',
  lat double precision not null check (lat between 49 and 61),
  lng double precision not null check (lng between -9 and 3)
);

create table if not exists viewings (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id),
  property_id uuid not null references properties(id),
  agent_id uuid not null references users(id),
  applicant_name text not null check (char_length(applicant_name) between 1 and 80),
  applicant_email text not null check (char_length(applicant_email) between 3 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked','confirmed','cancelled')),
  link_version int not null default 1,
  updated_at timestamptz not null default now(),
  check (ends_at = starts_at + interval '30 minutes'),
  constraint no_double_booking exclude using gist (
    agent_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status <> 'cancelled')
);
create index if not exists viewings_time on viewings (agency_id, starts_at);

create table if not exists audit_log (
  id bigserial primary key,
  agency_id uuid not null,
  actor text not null,
  action text not null,
  viewing_id uuid,
  detail jsonb,
  at timestamptz not null default now()
);
create index if not exists audit_agency_time on audit_log (agency_id, at desc);

-- failed sign in attempts, used for rate limiting (app_user has no access)
create table if not exists login_failures (
  key text not null,
  at timestamptz not null default now()
);
create index if not exists login_failures_key on login_failures (key, at);

-- who is asking, set per transaction by the app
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
grant app_user to current_user;

-- least privilege: column level grants only
revoke all on agencies, users, properties, viewings, audit_log, login_failures from app_user;
grant usage on schema public to app_user;
grant select on agencies, properties, viewings, audit_log to app_user;
grant select (id, agency_id, name, email, role, work_start, work_end, active, has_password, token_version) on users to app_user;
grant insert (agency_id, name, email, role, work_start, work_end) on users to app_user;
grant update (name, work_start, work_end, active, token_version) on users to app_user;
grant insert (agency_id, landlord_id, address, postcode, lat, lng) on properties to app_user;
grant insert (agency_id, property_id, agent_id, applicant_name, applicant_email, starts_at, ends_at) on viewings to app_user;
grant update (agent_id, starts_at, ends_at, status, link_version, updated_at) on viewings to app_user;

alter table agencies enable row level security;
alter table users enable row level security;
alter table properties enable row level security;
alter table viewings enable row level security;
alter table audit_log enable row level security;

drop policy if exists agencies_sel on agencies;
create policy agencies_sel on agencies for select using (id = app_agency());

-- small owner level helpers that answer yes or no about the current caller,
-- so policies never query each other in a loop
create or replace function landlord_owns(pid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from properties where id = pid and landlord_id = app_uid() and agency_id = app_agency()) $$;
create or replace function applicant_sees_property(pid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from viewings where id = app_viewing() and property_id = pid and agency_id = app_agency()) $$;
create or replace function applicant_sees_agent(uid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from viewings where id = app_viewing() and agent_id = uid and agency_id = app_agency()) $$;

drop policy if exists users_sel on users;
create policy users_sel on users for select using (
  agency_id = app_agency() and (app_role() in ('admin','agent','landlord') or (app_role() = 'applicant' and applicant_sees_agent(id))));

drop policy if exists users_ins on users;
create policy users_ins on users for insert with check (agency_id = app_agency() and app_role() = 'admin');
drop policy if exists users_upd on users;
create policy users_upd on users for update using (agency_id = app_agency() and app_role() = 'admin')
  with check (agency_id = app_agency() and app_role() = 'admin');

drop policy if exists props_sel on properties;
create policy props_sel on properties for select using (
  agency_id = app_agency() and (
    app_role() in ('admin','agent')
    or (app_role() = 'landlord' and landlord_id = app_uid())
    or (app_role() = 'applicant' and applicant_sees_property(id))
  ));
drop policy if exists props_ins on properties;
create policy props_ins on properties for insert with check (agency_id = app_agency() and app_role() = 'admin');

create or replace function viewing_visible(v viewings) returns boolean language sql stable as $$
  select v.agency_id = app_agency() and (
    app_role() = 'admin'
    or (app_role() = 'agent' and v.agent_id = app_uid())
    or (app_role() = 'landlord' and landlord_owns(v.property_id))
    or (app_role() = 'applicant' and v.id = app_viewing())
  ) $$;
create or replace function viewing_writable(v viewings) returns boolean language sql stable as $$
  select v.agency_id = app_agency() and (
    app_role() = 'admin'
    or (app_role() = 'agent' and v.agent_id = app_uid())
    or (app_role() = 'applicant' and v.id = app_viewing())
  ) $$;

drop policy if exists v_sel on viewings;
create policy v_sel on viewings for select using (viewing_visible(viewings));
drop policy if exists v_ins on viewings;
create policy v_ins on viewings for insert with check (viewing_writable(viewings) and app_role() in ('admin','agent'));
drop policy if exists v_upd on viewings;
create policy v_upd on viewings for update using (viewing_writable(viewings)) with check (viewing_writable(viewings));

drop policy if exists audit_sel on audit_log;
create policy audit_sel on audit_log for select using (agency_id = app_agency() and app_role() = 'admin');

-- the trigger runs as the owner (security definer), so app_user never needs write access to the log
create or replace function audit_viewing() returns trigger language plpgsql security definer set search_path = public as $$
declare act text;
begin
  if tg_op = 'INSERT' then act := 'created';
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then act := 'cancelled';
  elsif new.starts_at <> old.starts_at or new.agent_id <> old.agent_id then act := 'moved';
  elsif new.status = 'confirmed' and old.status <> 'confirmed' then act := 'confirmed';
  elsif new.link_version <> old.link_version then act := 'new link';
  else return new;
  end if;
  insert into audit_log(agency_id, actor, action, viewing_id, detail)
  values (new.agency_id, coalesce(nullif(current_setting('app.actor', true), ''), 'system'), act, new.id,
    jsonb_build_object('starts_at', new.starts_at, 'agent_id', new.agent_id,
      'old_starts_at', case when tg_op = 'UPDATE' then old.starts_at end,
      'old_agent_id', case when tg_op = 'UPDATE' then old.agent_id end));
  return new;
end $$;
drop trigger if exists viewings_audit on viewings;
create trigger viewings_audit after insert or update on viewings
  for each row execute function audit_viewing();

-- team changes are logged too: who added, removed or restored whom
create or replace function audit_user() returns trigger language plpgsql security definer set search_path = public as $$
declare act text;
begin
  if tg_op = 'INSERT' then
    act := case when exists (select 1 from users where agency_id = new.agency_id and id <> new.id) then 'member added' else 'agency created' end;
  elsif old.active and not new.active then act := 'access removed';
  elsif new.active and not old.active then act := 'access restored';
  elsif old.password_hash is null and new.password_hash is not null then act := 'joined';
  elsif new.token_version <> old.token_version and new.password_hash is not distinct from old.password_hash then act := 'new access link';
  elsif new.name <> old.name or new.work_start <> old.work_start or new.work_end <> old.work_end then act := 'details changed';
  else return new;
  end if;
  insert into audit_log(agency_id, actor, action, detail)
  values (new.agency_id, coalesce(nullif(current_setting('app.actor', true), ''), new.name), act,
    jsonb_build_object('user_id', new.id, 'name', new.name, 'role', new.role, 'work_start', new.work_start, 'work_end', new.work_end));
  return new;
end $$;
drop trigger if exists users_audit on users;
create trigger users_audit after insert or update on users
  for each row execute function audit_user();

-- defence in depth for hosted Postgres (Neon or Supabase can expose tables through a data API):
-- no other role may touch our tables, and only app_user may call the helper functions
alter table login_failures enable row level security;
revoke all on function app_agency(), app_uid(), app_role(), app_viewing(), landlord_owns(uuid),
  applicant_sees_property(uuid), applicant_sees_agent(uuid), viewing_visible(viewings), viewing_writable(viewings), audit_viewing(), audit_user() from public;
grant execute on function app_agency(), app_uid(), app_role(), app_viewing(), landlord_owns(uuid),
  applicant_sees_property(uuid), applicant_sees_agent(uuid), viewing_visible(viewings), viewing_writable(viewings) to app_user;
do $$ declare r text; begin
  foreach r in array array['anonymous', 'authenticated', 'anon', 'authenticator', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
      execute format('revoke all on all functions in schema public from %I', r);
    end if;
  end loop;
end $$;
`;
