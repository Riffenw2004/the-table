create index if not exists dishes_category_idx on public.dishes (category, restaurant_id);
create or replace function public.concierge_candidates(p_terms text[], p_categories text[], p_cuisines text[], p_exclude uuid[], p_district text, p_vegetarian boolean, p_vegan boolean,
  p_max numeric, p_value boolean, p_lat double precision, p_lng double precision, p_limit integer default 20) returns uuid[]
language plpgsql stable security definer set search_path = '' set enable_seqscan = off as $$
declare
  v_likes text[] := array(select '%' || replace(replace(t, '\', ''), '%', '') || '%' from unnest(p_terms[1:80]) t where length(t) >= 2);
  v_categories public.dish_category[] := p_categories::public.dish_category[];
  v_wanted boolean := cardinality(p_terms) + cardinality(p_categories) > 0;
begin
  return (with hits as (
    select d.restaurant_id, count(*) filter (where p_max is null or d.price <= p_max) as n, min(d.price) as cheapest
    from public.dishes d where v_wanted and d.category <> 'drinks' and (d.name ilike any (v_likes) or d.category = any (v_categories)) group by d.restaurant_id),
  pool as (
    select r.id, r.district, h.n, h.cheapest, s.main_median, s.vegetarian_mains,
      coalesce(r.rating, 0) * 0.6 + case when exists (select 1 from public.menus m where m.restaurant_id = r.id and m.status = 'published' and m.verification <> 'needs_verification') then 1.2 else 0 end
        + least(coalesce(h.n, 0), 5) * 0.5 + case when p_vegetarian then least(s.vegetarian_mains, 4) * 0.4 else 0 end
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

create or replace function public.concierge_words(p_words text[]) returns jsonb language sql stable security definer set search_path = '' set enable_seqscan = off as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', n, 'category', c)), '[]') from (
    select distinct d.name as n, d.category as c from unnest(p_words[1:12]) w cross join lateral (
      select d.name, d.category from public.dishes d join public.menu_stats s on s.restaurant_id = d.restaurant_id join public.menus m on m.id = d.menu_id and m.status = 'published'
      where length(w) >= 3 and d.category <> 'drinks' and d.name ilike '%' || replace(replace(w, '\', ''), '%', '') || '%' order by length(d.name) limit 60) d) x $$;

drop function public.concierge_menus(uuid[], integer);
create function public.concierge_menus(p_ids uuid[], p_drinks integer default 0) returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x), '[]') from (
    select d.id, d.menu_id, d.restaurant_id, d.category, d.section, d.name, left(d.description, 240) as description, d.price, d.price_note, d.price_estimated, d.allergens, d.vegetarian, d.vegan,
      d.portion, d.portion_grams, d.sort, m.source_url, m.content_updated_at, m.prices_verified_at, m.shown as verification, r.slug,
      row_number() over (partition by d.restaurant_id, d.category = 'drinks' order by (d.category = 'drinks' and (d.section ~* 'cocktail|drink|aperiti|spritz' or d.name ~* 'negroni|martini|spritz|gin.*tonic')) desc nulls last, case when d.category = 'drinks' then d.price end nulls last, d.sort) as k
    from (select m.*, public.current_verification(m) as shown from public.menus m where m.restaurant_id = any (p_ids[1:80]) and m.status = 'published') m
    join public.dishes d on d.menu_id = m.id join public.restaurants r on r.id = m.restaurant_id and r.status = 'published'
    where d.category <> 'drinks' or (p_drinks > 0 and (p_drinks >= 1000 or d.price <= 250))) x
  where k <= case when category = 'drinks' then p_drinks else 200 end $$;
revoke all on function public.concierge_menus(uuid[], integer) from public;
grant execute on function public.concierge_menus(uuid[], integer) to anon, authenticated, service_role;
