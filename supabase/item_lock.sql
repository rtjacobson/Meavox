-- Meavox item-level edit locking (safe to re-run)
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
