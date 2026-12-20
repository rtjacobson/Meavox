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
