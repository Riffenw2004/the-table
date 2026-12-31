-- Drinkar, vin och öl läses före läsk och sprit per centiliter, så att de ryms i urvalet.
create or replace function public.concierge_menus(p_ids uuid[], p_drinks integer default 0) returns json
language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x), '[]') from (
    select d.id, d.menu_id, d.restaurant_id, d.category, d.section, d.name, left(d.description, 240) as description, d.price, d.price_note, d.price_estimated, d.allergens, d.vegetarian, d.vegan,
      d.portion, d.portion_grams, d.sort, m.source_url, m.content_updated_at, m.prices_verified_at, m.shown as verification, r.slug,
      row_number() over (partition by d.restaurant_id, d.category = 'drinks' order by (d.category <> 'drinks' or d.price >= 60) desc nulls last, (d.category = 'drinks' and (d.section ~* 'cocktail|drink|aperiti|spritz' or d.name ~* 'negroni|martini|spritz|gin.*tonic')) desc nulls last, case when d.category = 'drinks' then d.price end nulls last, d.sort) as k
    from (select m.*, public.current_verification(m) as shown from public.menus m where m.restaurant_id = any (p_ids[1:80]) and m.status = 'published') m
    join public.dishes d on d.menu_id = m.id join public.restaurants r on r.id = m.restaurant_id and r.status = 'published'
    where d.category <> 'drinks' or (p_drinks > 0 and (p_drinks >= 1000 or d.price <= 250))) x
  where k <= case when category = 'drinks' then p_drinks else 200 end $$;
