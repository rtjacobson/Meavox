-- Meavox favorites: saved restaurants and dishes (safe to re-run)
-- Paste into the Supabase SQL Editor. Requires public.restaurants and public.menu_items.

-- The primary keys double as the "my favorites" lookup index and stop duplicate hearts.
create table if not exists public.favorite_restaurants (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, restaurant_id)
);
create index if not exists favorite_restaurants_restaurant_idx
  on public.favorite_restaurants (restaurant_id);

create table if not exists public.favorite_items (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  -- The location the dish was saved from. Chains share one menu, so this is where "Saved" links back to.
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, menu_item_id)
);
create index if not exists favorite_items_item_idx on public.favorite_items (menu_item_id);
create index if not exists favorite_items_restaurant_idx on public.favorite_items (restaurant_id);

alter table public.favorite_restaurants enable row level security;
alter table public.favorite_items enable row level security;

-- Signed-in users only; no updates (a favorite is either there or not).
revoke all on public.favorite_restaurants, public.favorite_items from anon, authenticated;
grant select, insert, delete on public.favorite_restaurants, public.favorite_items to authenticated;

drop policy if exists "favorite_restaurants: read own" on public.favorite_restaurants;
create policy "favorite_restaurants: read own" on public.favorite_restaurants
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "favorite_restaurants: insert own" on public.favorite_restaurants;
create policy "favorite_restaurants: insert own" on public.favorite_restaurants
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "favorite_restaurants: delete own" on public.favorite_restaurants;
create policy "favorite_restaurants: delete own" on public.favorite_restaurants
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "favorite_items: read own" on public.favorite_items;
create policy "favorite_items: read own" on public.favorite_items
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "favorite_items: insert own" on public.favorite_items;
create policy "favorite_items: insert own" on public.favorite_items
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "favorite_items: delete own" on public.favorite_items;
create policy "favorite_items: delete own" on public.favorite_items
  for delete to authenticated using (user_id = auth.uid());

notify pgrst, 'reload schema';
