-- Meavox contributor badges (safe to re-run)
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
        from (select btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')) as n) a) b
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
