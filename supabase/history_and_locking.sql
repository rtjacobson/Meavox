-- Meavox soft-delete, edit history and owner locking (safe to re-run)
-- Run after the earlier setup steps (needs owner claims, item locks and contributor badges).

-- ===== 1) Columns =====
alter table public.menu_items add column if not exists is_locked boolean not null default false;    -- whole item
alter table public.menu_items add column if not exists photo_locked boolean not null default false; -- official photo
alter table public.menu_items add column if not exists price_locked boolean not null default false; -- price
alter table public.menu_items add column if not exists deleted_at timestamptz;
alter table public.menu_items add column if not exists deleted_by uuid; -- no foreign key: history stays accurate

-- ===== 2) Helpers: a linked location follows its root restaurant's owner and lock =====
create or replace function public.can_manage_restaurant(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or exists (
      select 1 from public.restaurants r
      where r.owner_id = auth.uid()
        and (r.id = rid or r.id = (select l.menu_source_id from public.restaurants l where l.id = rid))
    );
$$;
grant execute on function public.can_manage_restaurant(uuid) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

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

-- ===== 3) Restaurants: nobody can create or re-point an owned, locked or linked record =====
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

-- ===== 4) Menu items: field locks and soft-delete rules, enforced for every API write =====
create or replace function public.menu_items_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- A deleted item is also inactive, so every "is_active" query already hides it.
  if tg_op = 'INSERT' then
    if new.deleted_at is not null then
      new.is_active := false;
      new.deleted_by := auth.uid();
    else
      new.deleted_by := null;
    end if;
  elsif new.deleted_at is null then
    new.deleted_by := null;
    if old.deleted_at is not null then new.is_active := true; end if;
  else
    new.is_active := false;
    if old.deleted_at is null then
      new.deleted_by := auth.uid();
    else
      new.deleted_by := old.deleted_by;
    end if;
  end if;

  if auth.uid() is null then return new; end if; -- SQL editor / service role

  if tg_op = 'INSERT' then
    if public.can_manage_restaurant(new.restaurant_id) then return new; end if;
    if new.is_locked or new.photo_locked or new.price_locked or new.deleted_at is not null then
      raise exception 'Only the verified owner or an admin can lock or delete items this way.' using errcode = '42501';
    end if;
    return new;
  end if;

  if public.can_manage_restaurant(old.restaurant_id) and public.can_manage_restaurant(new.restaurant_id) then
    return new;
  end if;
  if (new.is_locked, new.photo_locked, new.price_locked)
       is distinct from (old.is_locked, old.photo_locked, old.price_locked) then
    raise exception 'Only the verified owner or an admin can lock or unlock an item.' using errcode = '42501';
  end if;
  if new.restaurant_id is distinct from old.restaurant_id then
    raise exception 'Only the verified owner or an admin can move an item.' using errcode = '42501';
  end if;
  if old.deleted_at is not null then
    raise exception 'Only the verified owner or an admin can restore a deleted item.' using errcode = '42501';
  end if;
  if old.is_locked then
    raise exception 'This item is locked by the owner.' using errcode = '42501';
  end if;
  if new.deleted_at is not null and (old.photo_locked or old.price_locked) then
    raise exception 'The owner locked part of this item, so it cannot be deleted.' using errcode = '42501';
  end if;
  if new.deleted_at is null and new.is_active is distinct from old.is_active then
    raise exception 'Only the verified owner or an admin can hide or show an item.' using errcode = '42501';
  end if;
  if old.photo_locked and (new.image_url, new.image_source) is distinct from (old.image_url, old.image_source) then
    raise exception 'The official photo is locked by the owner.' using errcode = '42501';
  end if;
  if old.price_locked and new.price is distinct from old.price then
    raise exception 'The price is locked by the owner.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists menu_items_guard on public.menu_items;
create trigger menu_items_guard before insert or update on public.menu_items
  for each row execute function public.menu_items_guard();

-- Deleted items are invisible to everyone except the owner and admins.
drop policy if exists "menu_items: deleted visible to managers" on public.menu_items;
create policy "menu_items: deleted visible to managers" on public.menu_items
  as restrictive for select to anon, authenticated
  using (deleted_at is null or public.can_manage_restaurant(restaurant_id));

-- Items are never hard-deleted from the app (deleting a whole restaurant still removes them).
revoke delete on public.menu_items from anon, authenticated;

-- Community delete goes through this function: the row disappears from the caller's view,
-- which a plain update under row-level security would reject.
create or replace function public.soft_delete_menu_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  it public.menu_items%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Please sign in to delete items.' using errcode = '42501';
  end if;
  select * into it from public.menu_items where id = p_item_id for update;
  if not found or it.deleted_at is not null then
    raise exception 'That item is no longer on the menu.';
  end if;
  if not public.can_manage_restaurant(it.restaurant_id) then
    if not public.can_edit_menu(it.restaurant_id) then
      raise exception 'This menu is managed by its owner.' using errcode = '42501';
    end if;
    if it.is_locked or it.photo_locked or it.price_locked then
      raise exception 'The owner locked this item, so it cannot be deleted.' using errcode = '42501';
    end if;
  end if;
  update public.menu_items set deleted_at = now() where id = p_item_id;
end;
$$;
revoke execute on function public.soft_delete_menu_item(uuid) from public, anon;
grant execute on function public.soft_delete_menu_item(uuid) to authenticated;

-- ===== 5) Edit history: written only by the trigger below =====
create table if not exists public.edit_history (
  id bigint generated always as identity primary key,
  item_id uuid not null, -- no foreign key, so history outlives the item row
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  action text not null check (action in ('create', 'update', 'soft_delete', 'restore')),
  changed_by uuid, -- null = SQL editor / server
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists edit_history_restaurant_idx on public.edit_history (restaurant_id, id desc);
alter table public.edit_history enable row level security;
revoke all on public.edit_history from anon, authenticated;
grant select on public.edit_history to authenticated;
drop policy if exists "edit_history: managers read" on public.edit_history;
create policy "edit_history: managers read" on public.edit_history
  for select to authenticated using (public.can_manage_restaurant(restaurant_id));

create or replace function public.record_menu_item_history()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  act text := 'create';
  before_row jsonb;
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(old) - 'deleted_by' = to_jsonb(new) - 'deleted_by' then return new; end if;
    before_row := to_jsonb(old);
    act := case
      when old.deleted_at is null and new.deleted_at is not null then 'soft_delete'
      when old.deleted_at is not null and new.deleted_at is null then 'restore'
      else 'update'
    end;
  end if;
  insert into public.edit_history (item_id, restaurant_id, action, changed_by, old_data, new_data)
  values (new.id, new.restaurant_id, act, auth.uid(), before_row, to_jsonb(new));
  return new;
end;
$$;
drop trigger if exists menu_items_history on public.menu_items;
create trigger menu_items_history after insert or update on public.menu_items
  for each row execute function public.record_menu_item_history();

-- History for the app: one restaurant (owner or admin) or, with null, everything (admin only).
-- Names are masked the same way as contributor badges; user ids are not returned.
create or replace function public.menu_item_history(
  p_restaurant_id uuid default null,
  p_deleted_only boolean default false,
  p_before_id bigint default null,
  p_limit integer default 30
)
returns table (
  id bigint, item_id uuid, restaurant_id uuid, restaurant_name text, action text, changed_by_name text,
  old_data jsonb, new_data jsonb, created_at timestamptz, item_deleted boolean
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not coalesce(
    case when p_restaurant_id is null then public.is_admin() else public.can_manage_restaurant(p_restaurant_id) end,
    false
  ) then
    raise exception 'Only the verified owner or an admin can see this history.' using errcode = '42501';
  end if;
  return query
    select h.id, h.item_id, h.restaurant_id, r.name::text, h.action,
           case
             when h.changed_by is null then 'System'
             when h.changed_by = auth.uid() then 'You'
             else coalesce(public.public_contributor_name(p.display_name, u.email::text), 'Diner')
           end,
           h.old_data, h.new_data, h.created_at, m.deleted_at is not null
    from public.edit_history h
    join public.restaurants r on r.id = h.restaurant_id
    join public.menu_items m on m.id = h.item_id
    left join auth.users u on u.id = h.changed_by
    left join public.profiles p on p.id = h.changed_by
    where (p_restaurant_id is null or h.restaurant_id = p_restaurant_id)
      and (p_before_id is null or h.id < p_before_id)
      -- "Deleted" view: just the latest deletion of each item that is still deleted.
      and (not p_deleted_only or (
        h.action = 'soft_delete' and m.deleted_at is not null
        and h.id = (select max(x.id) from public.edit_history x where x.item_id = h.item_id and x.action = 'soft_delete')
      ))
    order by h.id desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;
revoke execute on function public.menu_item_history(uuid, boolean, bigint, integer) from public, anon;
grant execute on function public.menu_item_history(uuid, boolean, bigint, integer) to authenticated;

-- One-click Restore / Undo. An edit puts back only the fields that entry changed.
create or replace function public.undo_menu_change(p_history_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  h public.edit_history%rowtype;
  cur public.menu_items%rowtype;
  prev public.menu_items%rowtype;
  patch jsonb;
begin
  select * into h from public.edit_history where id = p_history_id;
  if not found or auth.uid() is null or not public.can_manage_restaurant(h.restaurant_id) then
    raise exception 'Only the verified owner or an admin can undo this change.' using errcode = '42501';
  end if;
  select * into cur from public.menu_items where id = h.item_id for update;
  if not found then raise exception 'That item no longer exists.'; end if;
  if not public.can_manage_restaurant(cur.restaurant_id) then
    raise exception 'That item now belongs to another restaurant.' using errcode = '42501';
  end if;

  if h.action = 'soft_delete' then
    if cur.deleted_at is null then raise exception 'That item is already restored.'; end if;
    update public.menu_items set deleted_at = null where id = cur.id;
  elsif h.action in ('create', 'restore') then
    if cur.deleted_at is not null then raise exception 'That item is already deleted.'; end if;
    update public.menu_items set deleted_at = now() where id = cur.id;
  else
    select coalesce(jsonb_object_agg(k, h.old_data -> k), '{}'::jsonb) into patch
    from unnest(array['name', 'description', 'price', 'category', 'dietary_tags', 'image_url', 'image_source',
                      'is_locked', 'photo_locked', 'price_locked']) as k
    where h.old_data ? k and (h.old_data -> k) is distinct from (h.new_data -> k);
    if patch = '{}'::jsonb then raise exception 'There is nothing to undo in that change.'; end if;
    prev := jsonb_populate_record(cur, patch);
    update public.menu_items set
      name = prev.name, description = prev.description, price = prev.price, category = prev.category,
      dietary_tags = prev.dietary_tags, image_url = prev.image_url, image_source = prev.image_source,
      is_locked = prev.is_locked, photo_locked = prev.photo_locked, price_locked = prev.price_locked
    where id = cur.id;
  end if;
end;
$$;
revoke execute on function public.undo_menu_change(bigint) from public, anon;
grant execute on function public.undo_menu_change(bigint) to authenticated;

notify pgrst, 'reload schema';
