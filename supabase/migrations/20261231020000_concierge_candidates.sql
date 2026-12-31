-- Conciergen läser inte längre alla rätter. Databasen väljer ut kandidater och lämnar bara deras menyer.
create table public.menu_stats (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  dishes integer not null, mains integer not null, main_median numeric, vegetarian_mains integer not null, vegan_mains integer not null
);
alter table public.menu_stats enable row level security;
create policy "read" on public.menu_stats for select using (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.status = 'published'));
revoke all on public.menu_stats from anon, authenticated;
grant select on public.menu_stats to anon, authenticated;

create function private.refresh_menu_stats(p_ids uuid[]) returns void language sql security definer set search_path = '' as $$
  delete from public.menu_stats where restaurant_id = any (p_ids);
  insert into public.menu_stats
  select d.restaurant_id, count(*),
    count(*) filter (where x.main), percentile_cont(0.5) within group (order by d.price) filter (where x.main and d.price is not null),
    count(*) filter (where x.main and (d.vegetarian or d.vegan or d.category in ('vegetarian', 'vegan'))),
    count(*) filter (where x.main and (d.vegan or d.category = 'vegan'))
  from public.dishes d join public.menus m on m.id = d.menu_id and m.status = 'published' join public.restaurants r on r.id = d.restaurant_id
  cross join lateral (select d.category in ('mains', 'pasta', 'pizza', 'grill', 'seafood', 'sushi', 'burgers', 'vegetarian', 'vegan') as main) x
  where d.restaurant_id = any (p_ids) group by d.restaurant_id
  on conflict (restaurant_id) do update set dishes = excluded.dishes, mains = excluded.mains, main_median = excluded.main_median, vegetarian_mains = excluded.vegetarian_mains, vegan_mains = excluded.vegan_mains $$;
revoke all on function private.refresh_menu_stats(uuid[]) from public, anon, authenticated;

create function private.dishes_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.refresh_menu_stats(array(select distinct restaurant_id from changed));
  return null;
end $$;
revoke all on function private.dishes_changed() from public, anon, authenticated;
create trigger stats_insert after insert on public.dishes referencing new table as changed for each statement execute function private.dishes_changed();
create trigger stats_update after update on public.dishes referencing new table as changed for each statement execute function private.dishes_changed();
create trigger stats_delete after delete on public.dishes referencing old table as changed for each statement execute function private.dishes_changed();
create trigger stats_menu after update on public.menus referencing new table as changed for each statement execute function private.dishes_changed();
select private.refresh_menu_stats(array(select distinct restaurant_id from public.dishes));

/** Alla restauranger i ett svar, med uppgift om menyn. */
create function public.concierge_restaurants() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
    select r.id, r.slug, r.name, r.character, r.atmosphere, r.cuisines, r.price_level, r.district, r.lat, r.lng, r.opening_hours, r.rating, r.rating_source, coalesce(s.dishes, 0) as dishes
    from public.restaurants r left join public.menu_stats s on s.restaurant_id = r.id where r.status = 'published' order by r.id) x $$;

/** Rättnamn som innehåller något av orden: avgör om ett okänt ord i en fråga är något som finns på en meny. */
create function public.concierge_words(p_words text[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', n, 'category', c)), '[]') from (
    select distinct d.name as n, d.category as c from unnest(p_words[1:12]) w cross join lateral (
      select d.name, d.category from public.dishes d join public.menus m on m.id = d.menu_id and m.status = 'published' join public.restaurants r on r.id = d.restaurant_id and r.status = 'published'
      where length(w) >= 3 and d.category <> 'drinks' and d.name ilike '%' || replace(replace(w, '\', ''), '%', '') || '%' order by length(d.name) limit 60) d) x $$;

/** De restauranger vars menyer är värda att läsa för en viss fråga. */
create function public.concierge_candidates(p_terms text[], p_categories text[], p_cuisines text[], p_exclude uuid[], p_district text, p_vegetarian boolean, p_vegan boolean,
  p_max numeric, p_value boolean, p_lat double precision, p_lng double precision, p_limit integer default 30) returns uuid[]
language sql stable security definer set search_path = '' as $$
  with likes as (select array(select '%' || replace(replace(t, '\', ''), '%', '') || '%' from unnest(p_terms[1:80]) t where length(t) >= 2) as l, cardinality(p_terms) + cardinality(p_categories) > 0 as wanted),
  hits as (
    select d.restaurant_id, count(*) filter (where p_max is null or d.price <= p_max) as n, min(d.price) as cheapest
    from public.dishes d join public.menus m on m.id = d.menu_id and m.status = 'published'
    where (select wanted from likes) and d.category <> 'drinks' and (d.name ilike any ((select l from likes)::text[]) or d.category::text = any (p_categories)) group by d.restaurant_id),
  pool as (
    select r.id, r.district, h.n, h.cheapest, s.main_median, s.vegetarian_mains,
      coalesce(r.rating, 0) * 0.6 + case when exists (select 1 from public.menus m where m.restaurant_id = r.id and m.status = 'published' and m.verification <> 'needs_verification') then 1.2 else 0 end
        + least(coalesce(h.n, 0), 5) * 0.5 + case when p_vegetarian then least(s.vegetarian_mains, 4) * 0.4 else 0 end
        - case when p_lat is null or r.lat is null then 0 else least(sqrt(power((r.lat - p_lat) * 111, 2) + power((r.lng - p_lng) * 57, 2)), 10) * 0.3 end as score
    from public.restaurants r join public.menu_stats s on s.restaurant_id = r.id left join hits h on h.restaurant_id = r.id
    where r.status = 'published' and r.id <> all (p_exclude) and (cardinality(p_cuisines) = 0 or r.cuisines && p_cuisines) and (h.restaurant_id is not null or not (select wanted from likes))
      and (not p_vegan or s.vegan_mains > 0) and (not p_vegetarian or s.vegetarian_mains > 0) and s.mains > 0),
  best as (select id, row_number() over (order by (p_district is null or district = p_district) desc nulls last, (not (select wanted from likes) or n > 0) desc,
      case when p_value then coalesce(cheapest, main_median) end nulls last, score desc, id) as k from pool),
  cheap as (select id, row_number() over (order by (p_district is null or district = p_district) desc nulls last, coalesce(cheapest, main_median) nulls last, id) as k from pool),
  citywide as (select id, row_number() over (order by score desc, id) as k from pool)
  select array(select id from best where k <= least(greatest(p_limit, 1), 60) union select id from cheap where k <= 8 union select id from citywide where p_district is not null and k <= 8) $$;

/** Menyerna för några få restauranger. p_drinks = högst så många drycker per restaurang. */
create function public.concierge_menus(p_ids uuid[], p_drinks integer default 0) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) - 'k'), '[]') from (
    select d.id, d.menu_id, d.restaurant_id, d.category, d.section, d.name, left(d.description, 240) as description, d.price, d.price_note, d.price_estimated, d.ingredients, d.allergens, d.vegetarian, d.vegan,
      d.portion, d.portion_grams, d.sort, m.source_url, m.content_updated_at, m.prices_verified_at, m.shown as verification, r.slug, r.name as restaurant_name, r.district, r.lat, r.lng,
      row_number() over (partition by d.restaurant_id, d.category = 'drinks' order by (d.category = 'drinks' and (d.section ~* 'cocktail|drink|aperiti|spritz' or d.name ~* 'negroni|martini|spritz|gin.*tonic')) desc nulls last, case when d.category = 'drinks' then d.price end nulls last, d.sort) as k
    from (select m.*, public.current_verification(m) as shown from public.menus m where m.restaurant_id = any (p_ids[1:80]) and m.status = 'published') m
    join public.dishes d on d.menu_id = m.id join public.restaurants r on r.id = m.restaurant_id and r.status = 'published'
    where d.category <> 'drinks' or (p_drinks > 0 and (p_drinks >= 1000 or d.price <= 250))) x
  where k <= case when category = 'drinks' then p_drinks else 200 end $$;

revoke all on function public.concierge_restaurants(), public.concierge_words(text[]), public.concierge_candidates(text[], text[], text[], uuid[], text, boolean, boolean, numeric, boolean, double precision, double precision, integer), public.concierge_menus(uuid[], integer) from public;
grant execute on function public.concierge_restaurants(), public.concierge_words(text[]), public.concierge_candidates(text[], text[], text[], uuid[], text, boolean, boolean, numeric, boolean, double precision, double precision, integer), public.concierge_menus(uuid[], integer) to anon, authenticated, service_role;
