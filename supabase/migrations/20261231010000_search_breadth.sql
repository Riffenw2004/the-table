-- Med hundratals menyer ska jämförelsen visa många restauranger, inte alla rätter från de första.
-- Högst fem rätter per restaurang, och aldrig dryck: en öl är inte en rätt att jämföra.
create or replace function public.search_dishes(p_terms text[], p_limit integer default 200) returns setof public.dish_catalog
language sql stable security invoker set search_path = '' as $$
  with hits as (
    select d.id, d.price, d.restaurant_id,
           exists (select 1 from unnest(p_terms) t where d.name ilike '%' || replace(replace(t, '%', ''), '_', '') || '%') as in_name
    from public.dishes d
    where d.category <> 'drinks' and cardinality(p_terms) between 1 and 40 and exists (
      select 1 from unnest(p_terms) t where length(t) >= 2 and
        (d.name ilike '%' || replace(replace(t, '%', ''), '_', '') || '%'
         or d.description ilike '%' || replace(replace(t, '%', ''), '_', '') || '%'
         or d.section ilike '%' || replace(replace(t, '%', ''), '_', '') || '%'))
  ), ranked as (
    select h.*, row_number() over (partition by h.restaurant_id order by h.in_name desc, h.price nulls last, h.id) as n from hits h
  )
  select c.* from ranked x join public.dish_catalog c on c.id = x.id
  where x.n <= 5
  order by x.in_name desc, x.n, c.price nulls last, c.id
  limit least(greatest(p_limit, 1), 1000) $$;
