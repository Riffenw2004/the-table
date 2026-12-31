-- Utmärkelser från namngivna guider, alltid med källa. Conciergen använder dem när gästen vill ha det bästa.
create table public.accolades (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  label text not null check (length(trim(label)) between 3 and 120),
  year integer not null check (year between 2000 and 2100),
  kinds text[] not null default '{}',          -- vad utmärkelsen gäller, t.ex. steak; tom = hela restaurangen
  weight integer not null check (weight between 1 and 10),
  source_url text not null check (source_url ~ '^https://'),
  created_at timestamptz not null default now(),
  unique (restaurant_id, label, year)
);
alter table public.accolades enable row level security;
create policy read on public.accolades for select using (private.is_public(restaurant_id) or private.is_admin());
create policy manage on public.accolades for all to authenticated using (private.is_admin()) with check (private.is_admin());
grant select on public.accolades to anon, authenticated;
grant insert, update, delete on public.accolades to authenticated;
grant all on public.accolades to service_role;

insert into public.accolades (restaurant_id, label, year, kinds, weight, source_url)
select r.id, v.label, 2026, v.kinds::text[], v.weight, v.url from (values
  ('restaurang-ag', 'Topp 10 på World''s 101 Best Steak Restaurants', '{steak,meat}', 10, 'https://www.worlds101best.com/steaks/2026-list-1-101/ag'),
  ('restaurang-ag', 'Plats 18 på World''s 101 Best Burger Places', '{burger,cheeseburger}', 9, 'https://www.worlds101best.com/burgers/our-list'),
  ('sperling-och-co', 'Plats 69 på World''s 101 Best Steak Restaurants', '{steak,meat}', 8, 'https://www.worlds101best.com/steaks/2026-list-1-101/sperling-&-co.'),
  ('sperling-och-co', 'Med i Guide Michelin', '{}', 4, 'https://guide.michelin.com/en/stockholm-region/stockholm/restaurant/sperling-co'),
  ('franky-s-burger', 'Plats 94 på World''s 101 Best Burger Places', '{burger,cheeseburger}', 7, 'https://www.worlds101best.com/burgers/our-list'),
  ('franky-s-burger-vasastan', 'Plats 94 på World''s 101 Best Burger Places', '{burger,cheeseburger}', 7, 'https://www.worlds101best.com/burgers/our-list'),
  ('babette', 'Excellent Pizzeria i 50 Top Pizza Europa', '{pizza}', 8, 'https://www.50toppizza.it/50-top-pizza-europa-2026-excellent-pizzerias/'),
  ('brasserie-astoria', 'Med i Guide Michelin', '{}', 4, 'https://guide.michelin.com/us/en/stockholm-region/stockholm/restaurants'),
  ('farang', 'Med i Guide Michelin', '{}', 4, 'https://guide.michelin.com/us/en/stockholm-region/stockholm/restaurants'),
  ('frantzen', 'Tre stjärnor i Guide Michelin', '{}', 10, 'https://guide.michelin.com/se/en/article/michelin-guide-ceremony/full-list-of-michelin-star-restaurants-in-the-nordic-countries'),
  ('aira', 'Två stjärnor i Guide Michelin', '{}', 9, 'https://guide.michelin.com/se/en/article/michelin-guide-ceremony/full-list-of-michelin-star-restaurants-in-the-nordic-countries'),
  ('sushi-sho', 'En stjärna i Guide Michelin', '{sushi}', 9, 'https://guide.michelin.com/se/en/article/michelin-guide-ceremony/full-list-of-michelin-star-restaurants-in-the-nordic-countries')
) v(slug, label, kinds, weight, url) join public.restaurants r on r.slug = v.slug;
insert into public.accolades (restaurant_id, label, year, weight, source_url)
select id, 'En stjärna i Guide Michelin', 2026, 8, 'https://guide.michelin.com/se/en/article/michelin-guide-ceremony/full-list-of-michelin-star-restaurants-in-the-nordic-countries'
from public.restaurants where slug in ('adam-albin', 'dashi', 'ekstedt', 'ergo', 'nour', 'operakallaren');
insert into public.accolades (restaurant_id, label, year, weight, source_url)
select id, 'Bib Gourmand i Guide Michelin', 2026, 6, 'https://guide.michelin.com/tw/en/stockholm-region/restaurants/bib-gourmand'
from public.restaurants where slug in ('allegrine', 'arla', 'babette', 'bar-agrikultur', 'lilla-ego', 'matbaren', 'rolfs-kok', 'restaurang-triton');
