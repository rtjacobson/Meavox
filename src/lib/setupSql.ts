/**
 * SQL to run in the Supabase SQL Editor. Everything is idempotent (safe to re-run).
 * Run order: SETUP_SQL, IMAGES_SQL, AUTH_SQL, then ACCESSIBILITY_SQL, then ADMIN_SQL. MIGRATION_SQL is all five in one paste.
 * The same SQL lives in supabase/migration.sql (generated from this file).
 */

/** Tables + public read. Writes are granted in AUTH_SQL (signed-in users only). */
export const SETUP_SQL = `-- Meavox 1/3: tables (safe to re-run)

create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  google_place_id text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  description text,
  price numeric(10,2),
  category text,
  dietary_tags text[] not null default '{}',
  image_url text,
  image_source text not null default 'ai',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- If the tables already existed, make sure every column we write is present.
alter table public.restaurants add column if not exists created_at timestamptz not null default now();
alter table public.menu_items add column if not exists created_at timestamptz not null default now();
alter table public.restaurants add column if not exists address text;
alter table public.restaurants add column if not exists google_place_id text;
alter table public.menu_items add column if not exists description text;
alter table public.menu_items add column if not exists price numeric(10,2);
-- Price is optional: 0 means free, null means the menu doesn't list one.
alter table public.menu_items alter column price drop not null;
alter table public.menu_items alter column price drop default;
alter table public.menu_items add column if not exists category text;
alter table public.menu_items add column if not exists dietary_tags text[] not null default '{}';
alter table public.menu_items add column if not exists image_url text;
alter table public.menu_items add column if not exists image_source text not null default 'ai';
alter table public.menu_items add column if not exists is_active boolean not null default true;

alter table public.restaurants enable row level security;
alter table public.menu_items enable row level security;
`;

/** Public photo bucket + allow image_source = 'community'. Storage policies are in AUTH_SQL. */
export const IMAGES_SQL = `-- Meavox 2/3: photo bucket and image_source values (safe to re-run)

insert into storage.buckets (id, name, public)
values ('meavox-images', 'meavox-images', true)
on conflict (id) do update set public = true;

alter table public.menu_items drop constraint if exists menu_items_image_source_check;
alter table public.menu_items add constraint menu_items_image_source_check
  check (image_source in ('ai', 'owner', 'community'));
`;

/** Step 4: profiles, points ledger, leaderboard, and locking writes behind sign-in. */
export const AUTH_SQL = `-- Meavox 3/3: accounts, points ledger, and RLS lockdown (safe to re-run)

-- ===== profiles =====
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  city text,
  state text,
  country text not null default 'US',
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
grant select, insert, update on public.profiles to authenticated;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = auth.uid());
drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own" on public.profiles
  for insert to authenticated with check (id = auth.uid());
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Create a profile automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$fn$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles for people who signed up before this migration.
insert into public.profiles (id, display_name)
select id, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- ===== points_ledger =====
create table if not exists public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('menu_import', 'real_photo', 'item_edit', 'accessibility_note')),
  points integer not null,
  city text,
  state text,
  country text not null default 'US',
  created_at timestamptz not null default now(),
  -- Point values are fixed per action, so a user can't write themselves arbitrary points.
  constraint points_match_action check (
    (action = 'menu_import' and points = 100) or
    (action = 'real_photo' and points = 25) or
    (action = 'item_edit' and points = 10) or
    (action = 'accessibility_note' and points = 10)
  )
);
create index if not exists points_ledger_user_idx on public.points_ledger (user_id);
create index if not exists points_ledger_city_idx on public.points_ledger (lower(city), lower(state));
alter table public.points_ledger enable row level security;
grant select, insert on public.points_ledger to authenticated;

drop policy if exists "ledger: read own" on public.points_ledger;
create policy "ledger: read own" on public.points_ledger
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "ledger: insert own" on public.points_ledger;
create policy "ledger: insert own" on public.points_ledger
  for insert to authenticated with check (user_id = auth.uid());

-- "Ryan Jacobson" -> "Ryan J.", a one-word handle stays as is. Returns null when the name
-- would reveal the email: new accounts default to the part of the address before the @.
create or replace function public.public_contributor_name(p_name text, p_email text)
returns text
language sql
immutable
set search_path = ''
as $fn$
  select case
    when n = '' or position('@' in n) > 0 or lower(n) = lower(split_part(coalesce(p_email, ''), '@', 1))
      or lower(n) = 'diner' then null
    when cardinality(w) = 1 then left(n, 20)
    else left(w[1], 20) || ' ' || upper(left(w[cardinality(w)], 1)) || '.'
  end
  from (select n, string_to_array(n, ' ') as w
        from (select btrim(regexp_replace(coalesce(p_name, ''), '\\s+', ' ', 'g')) as n) a) b
$fn$;
revoke execute on function public.public_contributor_name(text, text) from public, anon, authenticated;

-- Top Contributors: totals only (masked public name, city, points), never raw ledger rows.
-- Pass p_city (and optionally p_state) for a local board, or leave null for all-time.
create or replace function public.leaderboard(
  p_city text default null,
  p_state text default null,
  p_limit integer default 20
)
returns table (user_id uuid, display_name text, city text, state text, total_points bigint)
language sql
stable
security definer
set search_path = ''
as $fn$
  select p.id,
         coalesce(public.public_contributor_name(p.display_name, u.email::text), 'Diner') as public_name,
         p.city,
         p.state,
         sum(l.points)::bigint as total_points
  from public.points_ledger l
  join public.profiles p on p.id = l.user_id
  join auth.users u on u.id = p.id
  where (p_city is null or lower(l.city) = lower(p_city))
    and (p_state is null or lower(l.state) = lower(p_state))
  group by p.id, p.display_name, u.email, p.city, p.state
  order by total_points desc, public_name
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$fn$;
grant execute on function public.leaderboard(text, text, integer) to anon, authenticated;

-- ===== RLS lockdown: reading is public, writing needs a signed-in user =====
revoke insert, update, delete on public.restaurants from anon;
revoke insert, update, delete on public.menu_items from anon;
grant select on public.restaurants, public.menu_items to anon, authenticated;
grant insert, update on public.restaurants, public.menu_items to authenticated;

-- Remove the open testing policies from earlier steps.
drop policy if exists "anon can read restaurants" on public.restaurants;
drop policy if exists "anon can insert restaurants" on public.restaurants;
drop policy if exists "anon can read menu_items" on public.menu_items;
drop policy if exists "anon can insert menu_items" on public.menu_items;
drop policy if exists "anon can update menu_items" on public.menu_items;

drop policy if exists "public can read restaurants" on public.restaurants;
create policy "public can read restaurants" on public.restaurants
  for select to anon, authenticated using (true);
drop policy if exists "signed-in can insert restaurants" on public.restaurants;
create policy "signed-in can insert restaurants" on public.restaurants
  for insert to authenticated with check (true);
drop policy if exists "signed-in can update restaurants" on public.restaurants;
create policy "signed-in can update restaurants" on public.restaurants
  for update to authenticated using (true) with check (true);

drop policy if exists "public can read menu_items" on public.menu_items;
create policy "public can read menu_items" on public.menu_items
  for select to anon, authenticated using (true);
drop policy if exists "signed-in can insert menu_items" on public.menu_items;
create policy "signed-in can insert menu_items" on public.menu_items
  for insert to authenticated with check (true);
drop policy if exists "signed-in can update menu_items" on public.menu_items;
create policy "signed-in can update menu_items" on public.menu_items
  for update to authenticated using (true) with check (true);

-- Photo storage: public read, signed-in upload.
drop policy if exists "anon can read meavox-images" on storage.objects;
drop policy if exists "anon can upload meavox-images" on storage.objects;
drop policy if exists "public can read meavox-images" on storage.objects;
create policy "public can read meavox-images" on storage.objects
  for select to anon, authenticated using (bucket_id = 'meavox-images');
drop policy if exists "signed-in can upload meavox-images" on storage.objects;
create policy "signed-in can upload meavox-images" on storage.objects
  for insert to authenticated with check (bucket_id = 'meavox-images');
`;

/** Step 5: one shared sensory & accessibility profile per restaurant. */
export const ACCESSIBILITY_SQL = `-- Meavox Step 5: restaurant sensory & accessibility profiles (safe to re-run)

create table if not exists public.restaurant_accessibility (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  noise_level text check (noise_level in ('quiet', 'moderate', 'loud')),
  seating_type text[] not null default '{}'
    check (seating_type <@ array['booths', 'spacious_tables', 'outdoor', 'high_chairs']::text[]),
  restroom_notes text check (char_length(restroom_notes) <= 500),
  lighting_vibe text check (lighting_vibe in ('dim', 'normal', 'bright')),
  crowd_notes text check (char_length(crowd_notes) <= 500),
  wheelchair_accessible boolean, -- null = nobody has said yet
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.restaurant_accessibility enable row level security;
grant select on public.restaurant_accessibility to anon, authenticated;
grant insert, update on public.restaurant_accessibility to authenticated;

drop policy if exists "public can read accessibility" on public.restaurant_accessibility;
create policy "public can read accessibility" on public.restaurant_accessibility
  for select to anon, authenticated using (true);

-- Signed-in families can add or update; they can only sign their own name to it.
drop policy if exists "signed-in can insert accessibility" on public.restaurant_accessibility;
create policy "signed-in can insert accessibility" on public.restaurant_accessibility
  for insert to authenticated with check (updated_by = auth.uid());
drop policy if exists "signed-in can update accessibility" on public.restaurant_accessibility;
create policy "signed-in can update accessibility" on public.restaurant_accessibility
  for update to authenticated using (true) with check (updated_by = auth.uid());
`;

/** Step 6: admin role (is_admin) + the per-user, per-restaurant AI image generation log. */
export const ADMIN_SQL = `-- Meavox Step 6: admin role + AI image cap (safe to re-run)

-- ===== is_admin =====
alter table public.profiles add column if not exists is_admin boolean not null default false;

-- Nobody can promote themselves: signed-in users may only write these profile columns.
-- (is_admin is changed only from the SQL Editor / service role.)
revoke insert, update on public.profiles from authenticated;
grant insert (id, display_name, city, state, country) on public.profiles to authenticated;
grant update (display_name, city, state, country) on public.profiles to authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$fn$;
grant execute on function public.is_admin() to authenticated;

-- Only admins can delete a restaurant (its menu items and accessibility profile go with it).
grant delete on public.restaurants to authenticated;
drop policy if exists "admin can delete restaurants" on public.restaurants;
create policy "admin can delete restaurants" on public.restaurants
  for delete to authenticated using (public.is_admin());

-- ===== AI image generation log (the cap is 5 per user per restaurant) =====
create table if not exists public.ai_image_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid, -- no foreign key, so counts stay accurate if the item is later removed
  created_at timestamptz not null default now()
);
create index if not exists ai_image_generations_user_rest_idx
  on public.ai_image_generations (user_id, restaurant_id);
alter table public.ai_image_generations enable row level security;
grant select, insert on public.ai_image_generations to authenticated;

drop policy if exists "ai gens: read own" on public.ai_image_generations;
create policy "ai gens: read own" on public.ai_image_generations
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "ai gens: insert own" on public.ai_image_generations;
create policy "ai gens: insert own" on public.ai_image_generations
  for insert to authenticated with check (user_id = auth.uid());
`;

/** Everything in one paste, in the right order. */
/** Multi-location chains: a linked location shares its root restaurant's menu and photos. */
export const LOCATIONS_SQL = `-- Meavox multi-location support (safe to re-run)
-- A linked location points at its root restaurant and shares its menu & photos.
-- Sensory/accessibility profiles stay per restaurant row.
alter table public.restaurants
  add column if not exists menu_source_id uuid references public.restaurants(id) on delete set null;
create index if not exists restaurants_menu_source_idx on public.restaurants (menu_source_id);

alter table public.restaurants drop constraint if exists restaurants_no_self_source;
alter table public.restaurants
  add constraint restaurants_no_self_source check (menu_source_id is null or menu_source_id <> id);

-- Keep it one level deep: the source must be a root, and a restaurant that others link to can't be linked itself.
create or replace function public.restaurants_check_menu_source()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.menu_source_id is not null then
    if exists (select 1 from public.restaurants where id = new.menu_source_id and menu_source_id is not null) then
      raise exception 'menu_source_id must point to a root restaurant (one that is not itself linked)';
    end if;
    if exists (select 1 from public.restaurants where menu_source_id = new.id) then
      raise exception 'this restaurant already has linked locations, so it cannot be linked to another';
    end if;
  end if;
  return new;
end;
$fn$;
drop trigger if exists restaurants_menu_source_guard on public.restaurants;
create trigger restaurants_menu_source_guard
  before insert or update of menu_source_id on public.restaurants
  for each row execute function public.restaurants_check_menu_source();
`;

/** Google Places location fields: address autofill and distance sorting. */
export const PLACES_SQL = `-- Meavox Google Places location fields (safe to re-run)
alter table public.restaurants add column if not exists latitude double precision;
alter table public.restaurants add column if not exists longitude double precision;
alter table public.restaurants add column if not exists google_place_id text;
alter table public.restaurants add column if not exists google_maps_url text;
`;

/** User reports (flag a photo/price/closed place) and feedback. */
export const REPORTS_SQL = `-- Meavox reports & feedback (safe to re-run)
-- reports: any signed-in user can flag a restaurant/dish; only admins can read or delete.
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  reason text not null check (reason in ('wrong_photo', 'incorrect_info', 'closed', 'other')),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists reports_created_idx on public.reports (created_at desc);
alter table public.reports enable row level security;
grant select, insert, delete on public.reports to authenticated;

drop policy if exists "reports: insert own" on public.reports;
create policy "reports: insert own" on public.reports
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "reports: admin read" on public.reports;
create policy "reports: admin read" on public.reports
  for select to authenticated using (public.is_admin());
drop policy if exists "reports: admin delete" on public.reports;
create policy "reports: admin delete" on public.reports
  for delete to authenticated using (public.is_admin());

-- feedback: anyone (signed in or not) can send a note; only admins can read or delete.
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  message text not null check (char_length(message) between 1 and 2000),
  contact text check (contact is null or char_length(contact) <= 200),
  page text check (page is null or char_length(page) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists feedback_created_idx on public.feedback (created_at desc);
alter table public.feedback enable row level security;
grant insert on public.feedback to anon;
grant select, insert, delete on public.feedback to authenticated;

drop policy if exists "feedback: insert" on public.feedback;
create policy "feedback: insert" on public.feedback
  for insert to anon, authenticated with check (user_id is null or user_id = auth.uid());
drop policy if exists "feedback: admin read" on public.feedback;
create policy "feedback: admin read" on public.feedback
  for select to authenticated using (public.is_admin());
drop policy if exists "feedback: admin delete" on public.feedback;
create policy "feedback: admin delete" on public.feedback
  for delete to authenticated using (public.is_admin());

-- Category and context for the feedback/report forms (used by Sheets + email notifications).
alter table public.feedback add column if not exists category text
  check (category in ('bug', 'feature', 'general', 'restaurant_info'));
alter table public.feedback add column if not exists restaurant_id uuid references public.restaurants(id) on delete set null;
alter table public.feedback add column if not exists menu_item_id uuid references public.menu_items(id) on delete set null;
alter table public.reports add column if not exists category text
  check (category in ('bug', 'feature', 'general', 'restaurant_info'));
alter table public.reports add column if not exists page text check (page is null or char_length(page) <= 300);
alter table public.reports add column if not exists contact text check (contact is null or char_length(contact) <= 200);
notify pgrst, 'reload schema';
`;

export const OWNERSHIP_SQL = `-- Meavox owner claims & menu locking (safe to re-run)

-- 1) Ownership / lock columns on restaurants
alter table public.restaurants add column if not exists owner_id uuid references auth.users(id) on delete set null;
-- Legacy installs may point owner_id at profiles; re-point it at auth.users (NOT VALID: old rows don't block it).
do $$
declare r record;
begin
  for r in
    select c.conname from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.restaurants'::regclass and c.contype = 'f' and a.attname = 'owner_id'
  loop
    execute format('alter table public.restaurants drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.restaurants add constraint restaurants_owner_id_fkey
  foreign key (owner_id) references auth.users(id) on delete set null not valid;
alter table public.restaurants add column if not exists is_claimed boolean not null default false;
alter table public.restaurants add column if not exists is_locked boolean not null default false;
alter table public.restaurants add column if not exists is_test boolean not null default false;

-- 2) Owner claims
create table if not exists public.owner_claims (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  business_email text not null check (char_length(business_email) between 3 and 200),
  role_or_note text check (role_or_note is null or char_length(role_or_note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
-- Reconcile an older owner_claims table (e.g. one created with method / proof_url columns). Keeps existing rows.
alter table public.owner_claims add column if not exists business_email text;
alter table public.owner_claims add column if not exists role_or_note text;
alter table public.owner_claims add column if not exists reviewed_at timestamptz;
do $$
declare r record;
begin
  -- Any legacy column the app doesn't write (method, proof_url, ...) must not block inserts.
  for r in
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'owner_claims' and is_nullable = 'NO'
      and column_default is null
      and column_name not in ('id', 'restaurant_id', 'user_id', 'status', 'created_at')
  loop
    execute format('alter table public.owner_claims alter column %I drop not null', r.column_name);
  end loop;
  -- Drop every legacy foreign key (e.g. user_id -> profiles); they are re-added below.
  for r in
    select conname from pg_constraint where conrelid = 'public.owner_claims'::regclass and contype = 'f'
  loop
    execute format('alter table public.owner_claims drop constraint %I', r.conname);
  end loop;
  -- Drop legacy policies (permissive policies OR together) and user triggers; ours are re-created below.
  for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'owner_claims' loop
    execute format('drop policy %I on public.owner_claims', r.policyname);
  end loop;
  for r in select tgname from pg_trigger where tgrelid = 'public.owner_claims'::regclass and not tgisinternal loop
    execute format('drop trigger %I on public.owner_claims', r.tgname);
  end loop;
end $$;
-- NOT VALID: new rows are checked; any old orphaned rows don't block the migration.
alter table public.owner_claims add constraint owner_claims_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade not valid;
alter table public.owner_claims add constraint owner_claims_restaurant_id_fkey
  foreign key (restaurant_id) references public.restaurants(id) on delete cascade not valid;
alter table public.owner_claims drop constraint if exists owner_claims_status_check;
alter table public.owner_claims add constraint owner_claims_status_check
  check (status in ('pending', 'approved', 'rejected'));

create unique index if not exists owner_claims_one_pending
  on public.owner_claims (restaurant_id, user_id) where status = 'pending';
create index if not exists owner_claims_status_idx on public.owner_claims (status, created_at desc);

alter table public.owner_claims enable row level security;
grant select, insert, update on public.owner_claims to authenticated;

drop policy if exists "owner_claims: insert own" on public.owner_claims;
create policy "owner_claims: insert own" on public.owner_claims
  for insert to authenticated with check (user_id = auth.uid() and status = 'pending');
drop policy if exists "owner_claims: read own" on public.owner_claims;
create policy "owner_claims: read own" on public.owner_claims
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "owner_claims: admin update" on public.owner_claims;
create policy "owner_claims: admin update" on public.owner_claims
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 3) Helpers (security definer so they can read restaurants regardless of the caller's RLS)
create or replace function public.can_manage_restaurant(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or exists (select 1 from public.restaurants r where r.id = rid and r.owner_id = auth.uid());
$$;
grant execute on function public.can_manage_restaurant(uuid) to authenticated;

create or replace function public.can_edit_menu(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_manage_restaurant(rid)
    or not coalesce((select r.is_locked from public.restaurants r where r.id = rid), false);
$$;
grant execute on function public.can_edit_menu(uuid) to authenticated;

-- 4) Restaurants: replace the open update policy
drop policy if exists "signed-in can update restaurants" on public.restaurants;
drop policy if exists "restaurants: update unless locked" on public.restaurants;
create policy "restaurants: update unless locked" on public.restaurants
  for update to authenticated using (public.can_edit_menu(id)) with check (public.can_edit_menu(id));

-- Only admins may change owner_id / is_claimed / is_test; owners may toggle is_locked.
create or replace function public.restaurants_guard_ownership()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if; -- SQL editor / admins
  if new.owner_id is distinct from old.owner_id
     or new.is_claimed is distinct from old.is_claimed
     or new.is_test is distinct from old.is_test then
    raise exception 'Only admins can change ownership or test flags.';
  end if;
  if new.is_locked is distinct from old.is_locked and old.owner_id is distinct from auth.uid() then
    raise exception 'Only the verified owner or an admin can lock or unlock the menu.';
  end if;
  return new;
end;
$$;
drop trigger if exists restaurants_guard_ownership on public.restaurants;
create trigger restaurants_guard_ownership before update on public.restaurants
  for each row execute function public.restaurants_guard_ownership();

-- 5) Menu items: locked menus are editable only by the owner and admins
drop policy if exists "signed-in can insert menu_items" on public.menu_items;
drop policy if exists "signed-in can update menu_items" on public.menu_items;
drop policy if exists "menu_items: insert unless locked" on public.menu_items;
create policy "menu_items: insert unless locked" on public.menu_items
  for insert to authenticated with check (public.can_edit_menu(restaurant_id));
drop policy if exists "menu_items: update unless locked" on public.menu_items;
create policy "menu_items: update unless locked" on public.menu_items
  for update to authenticated using (public.can_edit_menu(restaurant_id)) with check (public.can_edit_menu(restaurant_id));

notify pgrst, 'reload schema';
`;

export const ITEM_LOCK_SQL = `-- Meavox item-level edit locking (safe to re-run)
-- Requires the owner claims & menu locking step first (it creates can_manage_restaurant()).
alter table public.menu_items add column if not exists is_locked boolean not null default false;

-- RESTRICTIVE policies are AND-ed with the menu-level ones: a locked item can be written only by
-- the verified owner or an admin, and only they can set or clear the flag.
-- Being separate policies, re-running an older setup step doesn't undo them.
drop policy if exists "menu_items: locked item insert by managers" on public.menu_items;
create policy "menu_items: locked item insert by managers" on public.menu_items
  as restrictive for insert to authenticated
  with check (not is_locked or public.can_manage_restaurant(restaurant_id));
drop policy if exists "menu_items: locked item update by managers" on public.menu_items;
create policy "menu_items: locked item update by managers" on public.menu_items
  as restrictive for update to authenticated
  using (not is_locked or public.can_manage_restaurant(restaurant_id))
  with check (not is_locked or public.can_manage_restaurant(restaurant_id));

notify pgrst, 'reload schema';
`;

/** Public "added by" badges: contribution log, triggers and a safe name-only reader. */
export const CONTRIBUTORS_SQL = `-- Meavox contributor badges (safe to re-run)
-- Run after the earlier steps (needs menu_source_id, is_test, is_admin() and restaurant_accessibility).

-- Who added or edited what. No grants and no policies: the browser can't read or write it.
-- Rows come only from the triggers below, and names leave only through restaurant_contributor().
create table if not exists public.restaurant_contributors (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_menu boolean not null default false,
  last_at timestamptz not null default now(),
  primary key (restaurant_id, user_id)
);
alter table public.restaurant_contributors enable row level security;
revoke all on public.restaurant_contributors from anon, authenticated;

create or replace function public.record_menu_contribution()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  first_menu boolean := false;
begin
  if auth.uid() is null then return new; end if; -- SQL editor / service role
  if tg_op = 'INSERT' then
    -- "Added the menu" = no item existed before this transaction.
    first_menu := not exists (
      select 1 from public.menu_items m where m.restaurant_id = new.restaurant_id and m.created_at < now()
    );
  end if;
  insert into public.restaurant_contributors as c (restaurant_id, user_id, added_menu)
  values (new.restaurant_id, auth.uid(), first_menu)
  on conflict (restaurant_id, user_id)
  do update set last_at = now(), added_menu = c.added_menu or excluded.added_menu;
  return new;
end;
$fn$;

drop trigger if exists menu_items_contribution_insert on public.menu_items;
create trigger menu_items_contribution_insert
  after insert on public.menu_items
  for each row execute function public.record_menu_contribution();

-- Real content changes only: locking an item or generating an AI picture doesn't count.
drop trigger if exists menu_items_contribution_update on public.menu_items;
create trigger menu_items_contribution_update
  after update on public.menu_items
  for each row
  when (
    (old.name, old.description, old.price, old.category, old.dietary_tags, old.is_active)
      is distinct from (new.name, new.description, new.price, new.category, new.dietary_tags, new.is_active)
    or (old.image_url is distinct from new.image_url and new.image_source in ('owner', 'community'))
  )
  execute function public.record_menu_contribution();

create or replace function public.record_accessibility_contribution()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if auth.uid() is null then return new; end if;
  insert into public.restaurant_contributors (restaurant_id, user_id)
  values (new.restaurant_id, auth.uid())
  on conflict (restaurant_id, user_id) do update set last_at = now();
  return new;
end;
$fn$;

drop trigger if exists accessibility_contribution on public.restaurant_accessibility;
create trigger accessibility_contribution
  after insert or update on public.restaurant_accessibility
  for each row execute function public.record_accessibility_contribution();

-- The only history that already exists: who last saved each accessibility card.
insert into public.restaurant_contributors (restaurant_id, user_id, last_at)
select restaurant_id, updated_by, updated_at from public.restaurant_accessibility where updated_by is not null
on conflict (restaurant_id, user_id) do nothing;

-- "Ryan Jacobson" -> "Ryan J.", a one-word handle stays as is. Returns null when the name
-- would reveal the email: new accounts default to the part of the address before the @.
create or replace function public.public_contributor_name(p_name text, p_email text)
returns text
language sql
immutable
set search_path = ''
as $fn$
  select case
    when n = '' or position('@' in n) > 0 or lower(n) = lower(split_part(coalesce(p_email, ''), '@', 1))
      or lower(n) = 'diner' then null
    when cardinality(w) = 1 then left(n, 20)
    else left(w[1], 20) || ' ' || upper(left(w[cardinality(w)], 1)) || '.'
  end
  from (select n, string_to_array(n, ' ') as w
        from (select btrim(regexp_replace(coalesce(p_name, ''), '\\s+', ' ', 'g')) as n) a) b
$fn$;
revoke execute on function public.public_contributor_name(text, text) from public, anon, authenticated;

-- The most recent contributor to a restaurant page (its own rows plus the shared menu's),
-- and how many others there are. Never returns user ids, emails or full last names.
create or replace function public.restaurant_contributor(p_restaurant_id uuid)
returns table (display_name text, action text, other_count integer)
language sql
stable
security definer
set search_path = ''
as $fn$
  with page as (
    select r.id, coalesce(r.menu_source_id, r.id) as menu_id
    from public.restaurants r
    where r.id = p_restaurant_id and (not r.is_test or public.is_admin())
  ),
  people as (
    select c.user_id, max(c.last_at) as last_at, bool_or(c.added_menu) as added_menu
    from public.restaurant_contributors c
    join page on c.restaurant_id in (page.id, page.menu_id)
    group by c.user_id
  )
  select public.public_contributor_name(p.display_name, u.email::text),
         case when count(*) over () = 1 and x.added_menu then 'added' else 'updated' end,
         (count(*) over () - 1)::integer
  from people x
  join auth.users u on u.id = x.user_id
  left join public.profiles p on p.id = x.user_id
  order by x.last_at desc
  limit 1
$fn$;
grant execute on function public.restaurant_contributor(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
`;

export const MIGRATION_SQL = `${SETUP_SQL}\n${IMAGES_SQL}\n${AUTH_SQL}\n${ACCESSIBILITY_SQL}\n${ADMIN_SQL}\n${LOCATIONS_SQL}\n${PLACES_SQL}\n${REPORTS_SQL}\n${OWNERSHIP_SQL}\n${ITEM_LOCK_SQL}\n${CONTRIBUTORS_SQL}`;

export const SQL_EDITOR_URL = "https://supabase.com/dashboard/project/mpqkjdtfkopiibrsbamo/sql/new";

/** Just the optional-price change, for databases set up before prices could be blank. */
export const PRICE_SQL = `-- Meavox optional prices (safe to re-run)
-- 0 means free, null means the menu doesn't list a price.
alter table public.menu_items alter column price drop not null;
alter table public.menu_items alter column price drop default;

notify pgrst, 'reload schema';
`;
