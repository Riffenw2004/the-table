-- Conciergen: "pizza med lufttorkad skinka", cocktailbarer, och mittpriser som inte dras ned av lösa sushibitar.
alter table public.menu_stats add column cocktails integer not null default 0;
create or replace function private.refresh_menu_stats(p_ids uuid[]) returns void language sql security definer set search_path = '' as $$
  delete from public.menu_stats where restaurant_id = any (p_ids);
  insert into public.menu_stats
  select d.restaurant_id, count(*),
    count(*) filter (where x.main), percentile_cont(0.5) within group (order by d.price) filter (where x.main and d.price >= 70),
    count(*) filter (where x.main and (d.vegetarian or d.vegan or d.category in ('vegetarian', 'vegan'))),
    count(*) filter (where x.main and (d.vegan or d.category = 'vegan')),
    count(*) filter (where d.category = 'drinks' and d.price between 90 and 250 and (d.section ~* 'cocktail|drink|aperiti|spritz' or d.name ~* 'negroni|martini|spritz|margarita|old fashioned|mojito|sour'))
  from public.dishes d join public.menus m on m.id = d.menu_id and m.status = 'published' join public.restaurants r on r.id = d.restaurant_id
  cross join lateral (select d.category in ('mains', 'pasta', 'pizza', 'grill', 'seafood', 'sushi', 'burgers', 'vegetarian', 'vegan') as main) x
  where d.restaurant_id = any (p_ids) group by d.restaurant_id
  on conflict (restaurant_id) do update set dishes = excluded.dishes, mains = excluded.mains, main_median = excluded.main_median, vegetarian_mains = excluded.vegetarian_mains, vegan_mains = excluded.vegan_mains, cocktails = excluded.cocktails $$;
select private.refresh_menu_stats(array(select distinct restaurant_id from public.dishes));

drop function public.concierge_candidates(text[], text[], text[], uuid[], text, boolean, boolean, numeric, boolean, double precision, double precision, integer);
create function public.concierge_candidates(p_terms text[], p_categories text[], p_cuisines text[], p_exclude uuid[], p_district text, p_vegetarian boolean, p_vegan boolean,
  p_max numeric, p_value boolean, p_lat double precision, p_lng double precision, p_limit integer default 20, p_with text[] default '{}', p_bar boolean default false) returns uuid[]
language plpgsql stable security definer set search_path = '' set enable_seqscan = off as $$
declare
  v_likes text[] := array(select '%' || replace(replace(t, '\', ''), '%', '') || '%' from unnest(p_terms[1:80]) t where length(t) >= 2);
  v_with text[] := array(select '%' || replace(replace(t, '\', ''), '%', '') || '%' from unnest(p_with[1:3]) t);
  v_categories public.dish_category[] := p_categories::public.dish_category[];
  v_wanted boolean := cardinality(p_terms) + cardinality(p_categories) > 0;
begin
  return (with hits as (
    select d.restaurant_id, count(*) filter (where p_max is null or d.price <= p_max) as n, min(d.price) filter (where d.price >= 60) as cheapest,
      count(*) filter (where (p_max is null or d.price <= p_max) and d.name || ' ' || coalesce(d.description, '') ilike all (v_with)) as exact
    from public.dishes d where v_wanted and d.category <> 'drinks' and (d.name ilike any (v_likes) or d.category = any (v_categories)) group by d.restaurant_id),
  pool as (
    select r.id, r.district, h.n, h.cheapest, s.main_median, s.vegetarian_mains,
      coalesce(r.rating, 0) * 0.6 + case when exists (select 1 from public.menus m where m.restaurant_id = r.id and m.status = 'published' and m.verification <> 'needs_verification') then 1.2 else 0 end
        + least(coalesce(h.n, 0), 5) * 0.5 + case when cardinality(v_with) > 0 and h.exact > 0 then 6 else 0 end + case when p_bar then least(s.cocktails, 4) * 1.0 else 0 end + case when p_vegetarian then least(s.vegetarian_mains, 4) * 0.4 else 0 end
        - case when p_lat is null or r.lat is null then 0 else least(sqrt(power((r.lat - p_lat) * 111, 2) + power((r.lng - p_lng) * 57, 2)), 10) * 0.3 end as score
    from public.menu_stats s join public.restaurants r on r.id = s.restaurant_id left join hits h on h.restaurant_id = r.id
    where r.status = 'published' and r.id <> all (p_exclude) and (cardinality(p_cuisines) = 0 or r.cuisines && p_cuisines) and (h.restaurant_id is not null or not v_wanted)
      and (not p_vegan or s.vegan_mains > 0) and (not p_vegetarian or s.vegetarian_mains > 0) and s.mains > 0),
  best as (select id, row_number() over (order by (p_district is null or district = p_district) desc nulls last, (not v_wanted or n > 0) desc,
      case when p_value then coalesce(cheapest, main_median) end nulls last, score desc, id) as k from pool),
  cheap as (select id, row_number() over (order by (p_district is null or district = p_district) desc nulls last, coalesce(cheapest, main_median) nulls last, id) as k from pool),
  citywide as (select id, row_number() over (order by score desc, id) as k from pool)
  select array(select id from best where k <= least(greatest(p_limit, 1), 60) union select id from cheap where k <= 8 union select id from citywide where p_district is not null and k <= 8));
end $$;

revoke all on function public.concierge_candidates(text[], text[], text[], uuid[], text, boolean, boolean, numeric, boolean, double precision, double precision, integer, text[], boolean) from public;
grant execute on function public.concierge_candidates(text[], text[], text[], uuid[], text, boolean, boolean, numeric, boolean, double precision, double precision, integer, text[], boolean) to anon, authenticated, service_role;
