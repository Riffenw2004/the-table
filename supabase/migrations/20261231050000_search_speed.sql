-- Jämförelsen hann inte klart när menyerna blev många: sök via index, och visa högst fyra rätter per restaurang.
drop function public.search_dishes(text[], integer);
create function public.search_dishes(p_terms text[], p_limit integer default 200, p_categories text[] default '{}') returns setof public.dish_catalog
language plpgsql stable security definer set search_path = '' set enable_seqscan = off as $$
declare
  v_likes text[] := array(select '%' || replace(replace(replace(t, '\', ''), '%', ''), '_', '') || '%' from unnest(p_terms[1:40]) t where length(t) >= 2);
  v_categories public.dish_category[] := p_categories::public.dish_category[];
begin
  if cardinality(v_likes) = 0 then return; end if;
  return query
  with hits as (
    select d.id, d.price, d.restaurant_id, 0 as tier from public.dishes d where d.name ilike any (v_likes) and d.category <> 'drinks'
    union all select d.id, d.price, d.restaurant_id, 1 from public.dishes d where d.category = any (v_categories)
    union all select d.id, d.price, d.restaurant_id, 2 from public.dishes d where d.description ilike any (v_likes) and d.category <> 'drinks'
  ), best as (
    select h.id, h.price, h.restaurant_id, min(h.tier) as tier from hits h group by h.id, h.price, h.restaurant_id
  ), ranked as (
    select b.*, row_number() over (partition by b.restaurant_id order by b.tier, b.price nulls last, b.id) as n from best b
  ), chosen as (
    select r.id, r.tier, r.n, r.price from ranked r where r.n <= 4 order by r.tier, r.n, r.price nulls last, r.id limit least(greatest(p_limit, 1), 600)
  )
  select c.* from chosen x join public.dish_catalog c on c.id = x.id
    join public.menus m on m.id = c.menu_id and m.status = 'published' join public.restaurants p on p.id = c.restaurant_id and p.status = 'published'
  order by x.tier, x.n, x.price nulls last, x.id;
end $$;
revoke all on function public.search_dishes(text[], integer, text[]) from public;
grant execute on function public.search_dishes(text[], integer, text[]) to anon, authenticated, service_role;
