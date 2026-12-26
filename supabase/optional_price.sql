-- Meavox optional prices (safe to re-run)
-- 0 means free, null means the menu doesn't list a price.
alter table public.menu_items alter column price drop not null;
alter table public.menu_items alter column price drop default;

notify pgrst, 'reload schema';
