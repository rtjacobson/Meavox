-- Meavox owner claims & menu locking (safe to re-run)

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
    or exists (
      select 1 from public.restaurants r
      where r.owner_id = auth.uid()
        and (r.id = rid or r.id = (select l.menu_source_id from public.restaurants l where l.id = rid))
    );
$$;
grant execute on function public.can_manage_restaurant(uuid) to authenticated;

create or replace function public.can_edit_menu(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_manage_restaurant(rid)
    or not exists (
      select 1 from public.restaurants r
      where r.is_locked
        and (r.id = rid or r.id = (select l.menu_source_id from public.restaurants l where l.id = rid))
    );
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
  if tg_op = 'INSERT' then
    if new.owner_id is not null or new.is_claimed or new.is_locked or new.is_test
       or new.menu_source_id is not null then
      raise exception 'Only admins can set ownership, locks, test flags or linked menus.' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.owner_id is distinct from old.owner_id
     or new.is_claimed is distinct from old.is_claimed
     or new.is_test is distinct from old.is_test
     or new.menu_source_id is distinct from old.menu_source_id then
    raise exception 'Only admins can change ownership, test flags or linked menus.' using errcode = '42501';
  end if;
  if new.is_locked is distinct from old.is_locked and old.owner_id is distinct from auth.uid() then
    raise exception 'Only the verified owner or an admin can lock or unlock the menu.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists restaurants_guard_ownership on public.restaurants;
create trigger restaurants_guard_ownership before insert or update on public.restaurants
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
