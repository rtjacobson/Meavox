/**
 * Idempotent SQL to run in the Supabase SQL Editor so the anon key can read and
 * insert restaurants + menu items. Safe to re-run: it only creates what's missing.
 *
 * TESTING ONLY — open anon inserts let anyone write to these tables. Replace with
 * authenticated, rate-limited policies once user accounts exist.
 */
export const SETUP_SQL = `-- Meavox Step 2: allow anon read + insert while testing (safe to re-run)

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
  price numeric(10,2) not null default 0,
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
alter table public.menu_items add column if not exists price numeric(10,2) not null default 0;
alter table public.menu_items add column if not exists category text;
alter table public.menu_items add column if not exists dietary_tags text[] not null default '{}';
alter table public.menu_items add column if not exists image_url text;
alter table public.menu_items add column if not exists image_source text not null default 'ai';
alter table public.menu_items add column if not exists is_active boolean not null default true;

alter table public.restaurants enable row level security;
alter table public.menu_items enable row level security;

grant select, insert on public.restaurants to anon;
grant select, insert on public.menu_items to anon;

drop policy if exists "anon can read restaurants" on public.restaurants;
create policy "anon can read restaurants" on public.restaurants
  for select to anon using (true);

drop policy if exists "anon can insert restaurants" on public.restaurants;
create policy "anon can insert restaurants" on public.restaurants
  for insert to anon with check (true);

drop policy if exists "anon can read menu_items" on public.menu_items;
create policy "anon can read menu_items" on public.menu_items
  for select to anon using (true);

drop policy if exists "anon can insert menu_items" on public.menu_items;
create policy "anon can insert menu_items" on public.menu_items
  for insert to anon with check (true);
`;

export const SQL_EDITOR_URL = "https://supabase.com/dashboard/project/mpqkjdtfkopiibrsbamo/sql/new";

/**
 * Step 3: SQL for AI photos. Creates the public `meavox-images` bucket, lets anon upload
 * to it, and lets anon update menu_items (so image_url can be saved).
 * TESTING ONLY — replace with authenticated policies (or use a service-role key on the
 * server) once accounts exist.
 */
export const IMAGES_SQL = `-- Meavox Step 3: photo bucket, anon upload/update, and the community image_source (safe to re-run)

insert into storage.buckets (id, name, public)
values ('meavox-images', 'meavox-images', true)
on conflict (id) do update set public = true;

drop policy if exists "anon can read meavox-images" on storage.objects;
create policy "anon can read meavox-images" on storage.objects
  for select to anon using (bucket_id = 'meavox-images');

drop policy if exists "anon can upload meavox-images" on storage.objects;
create policy "anon can upload meavox-images" on storage.objects
  for insert to anon with check (bucket_id = 'meavox-images');

grant select, update on public.menu_items to anon;

-- Allow image_source = 'community' (real photos uploaded by diners).
alter table public.menu_items drop constraint if exists menu_items_image_source_check;
alter table public.menu_items add constraint menu_items_image_source_check
  check (image_source in ('ai', 'owner', 'community'));

drop policy if exists "anon can update menu_items" on public.menu_items;
create policy "anon can update menu_items" on public.menu_items
  for update to anon using (true) with check (true);
`;
