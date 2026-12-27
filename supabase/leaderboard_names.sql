-- Meavox: hide email-derived names on the public leaderboard (safe to re-run)
-- Requires the accounts step (profiles and points_ledger).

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

notify pgrst, 'reload schema';
