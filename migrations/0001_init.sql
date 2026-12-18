-- AllergyLens — initial schema (AWS Amplify Gen 3 / PostgreSQL 17)
-- Applied by `aws amplifygen3 local migration apply` (local) and by
-- `aws amplifygen3 deploy` (preview / production backend branches).
--
-- Security model: every table is owned per user through `owner_id = auth.uid()`
-- and row-level security. Browser requests run as the signed-in user, so a
-- visitor can only ever read and write their own allergy profile, journal and
-- scan log. There is no service-role key anywhere in the browser.

-- ---------------------------------------------------------------------------
-- 1. Allergy profile (one active profile per user)
-- ---------------------------------------------------------------------------
create table public.allergy_profiles (
  id           bigint generated always as identity primary key,
  owner_id     text not null default auth.uid(),
  display_name text,
  allergens    text[] not null default '{}',          -- e.g. {soy,wheat,shrimp}
  severity     text not null default 'moderate'
               check (severity in ('mild', 'moderate', 'severe')),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index allergy_profiles_owner_id_idx on public.allergy_profiles (owner_id);
create unique index allergy_profiles_one_active_idx
  on public.allergy_profiles (owner_id) where is_active;

-- ---------------------------------------------------------------------------
-- 2. Safe-places journal ("I ate safely here")
-- ---------------------------------------------------------------------------
create table public.safe_places (
  id              bigint generated always as identity primary key,
  owner_id        text not null default auth.uid(),
  restaurant_name text not null,
  dish_name       text not null,
  verdict         text not null default 'safe'
                  check (verdict in ('safe', 'ask-first')),
  note            text,
  eaten_on        date not null default current_date,
  created_at      timestamptz not null default now()
);

create index safe_places_owner_id_idx on public.safe_places (owner_id);
create index safe_places_owner_eaten_idx on public.safe_places (owner_id, eaten_on desc);

-- ---------------------------------------------------------------------------
-- 3. Scan events — token usage and real cost per scan (drives the cost footnote)
-- ---------------------------------------------------------------------------
create table public.scan_events (
  id               bigint generated always as identity primary key,
  owner_id         text not null default auth.uid(),
  model            text not null,
  input_tokens     integer not null default 0,
  output_tokens    integer not null default 0,
  cost_usd         numeric(10, 6) not null default 0,
  candidate_count  integer not null default 0,
  created_at       timestamptz not null default now()
);

create index scan_events_owner_id_idx on public.scan_events (owner_id);
create index scan_events_created_at_idx on public.scan_events (created_at desc);

-- keep updated_at fresh on the profile
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger allergy_profiles_touch_updated_at
  before update on public.allergy_profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row-level security: owner-only for every table
-- ---------------------------------------------------------------------------
alter table public.allergy_profiles enable row level security;
alter table public.safe_places     enable row level security;
alter table public.scan_events     enable row level security;

create policy "allergy_profiles_own_select" on public.allergy_profiles
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "allergy_profiles_own_insert" on public.allergy_profiles
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "allergy_profiles_own_update" on public.allergy_profiles
  for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "allergy_profiles_own_delete" on public.allergy_profiles
  for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "safe_places_own_select" on public.safe_places
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "safe_places_own_insert" on public.safe_places
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "safe_places_own_update" on public.safe_places
  for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "safe_places_own_delete" on public.safe_places
  for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "scan_events_own_select" on public.scan_events
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "scan_events_own_insert" on public.scan_events
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "scan_events_own_delete" on public.scan_events
  for delete to authenticated using ((select auth.uid()) = owner_id);

-- ---------------------------------------------------------------------------
-- Grants for signed-in users (the Data API role)
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.allergy_profiles to authenticated;
grant select, insert, update, delete on public.safe_places     to authenticated;
grant select, insert, delete         on public.scan_events     to authenticated;

grant usage, select on all sequences in schema public to authenticated;
