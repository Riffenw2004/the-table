-- THE TABLE: restauranger, menyer, rätter, importer, roller.
create extension if not exists pg_trgm with schema extensions;
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

create type public.publish_status as enum ('draft', 'published', 'archived');
create type public.menu_source as enum ('website', 'file', 'restaurant', 'manual');
create type public.menu_verification as enum
  ('verified_by_restaurant', 'imported_website', 'uploaded_by_user', 'needs_verification', 'outdated');
create type public.dish_category as enum
  ('snacks', 'starters', 'mains', 'pasta', 'pizza', 'grill', 'seafood', 'sushi', 'burgers',
   'vegetarian', 'vegan', 'sides', 'set_menus', 'desserts', 'drinks', 'other');
create type public.import_status as enum ('processing', 'review', 'published', 'discarded', 'failed');

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(trim(name)) between 1 and 120),
  character text check (length(character) <= 1200),
  atmosphere text[] not null default '{}',
  cuisines text[] not null default '{}',
  price_level smallint check (price_level between 1 and 4),
  address text, district text, city text not null default 'Stockholm',
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  opening_hours text,                       -- OpenStreetMap-syntax, t.ex. "Mo-Th 17:00-23:00"
  phone text,
  website text check (website ~ '^https?://'),
  booking_url text check (booking_url ~ '^https?://'),
  rating numeric(2,1) check (rating between 0 and 5),
  rating_count integer check (rating_count >= 0),
  rating_source text,
  data_source text,                         -- varifrån adress, tider m.m. kommer
  status public.publish_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rating_needs_source check (rating is null or rating_source is not null)
);

create table public.restaurant_images (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  path text not null, alt text, credit text,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index on public.restaurant_images (restaurant_id, sort);

create table public.menus (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  name text not null default 'À la carte' check (length(trim(name)) between 1 and 80),
  status public.publish_status not null default 'draft',
  source public.menu_source not null default 'manual',
  source_url text check (source_url ~ '^https?://'),
  source_file text,
  verification public.menu_verification not null default 'needs_verification',
  content_updated_at timestamptz not null default now(),
  prices_verified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint website_needs_url check (source <> 'website' or source_url is not null)
);
create index on public.menus (restaurant_id, status);

create table public.dishes (
  id uuid primary key default gen_random_uuid(),
  menu_id uuid not null references public.menus on delete cascade,
  restaurant_id uuid not null references public.restaurants on delete cascade,
  category public.dish_category not null default 'other',
  section text,                             -- rubriken som den står i restaurangens meny
  name text not null check (length(trim(name)) between 1 and 200),
  description text check (length(description) <= 1500),
  price numeric(8,2) check (price > 0 and price < 50000),   -- null = priset saknas i källan
  price_note text,                          -- t.ex. "Liten 145 / stor 245" eller "per hg"
  price_estimated boolean not null default false,
  image_path text, image_credit text,
  ingredients text[] not null default '{}',
  allergens text[],                         -- null = okänt, tom = restaurangen anger inga
  vegetarian boolean, vegan boolean,        -- null = okänt
  portion text,
  portion_grams integer check (portion_grams > 0),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vegan_is_vegetarian check (vegan is not true or vegetarian is true)
);
create index on public.dishes (menu_id, sort);
create index on public.dishes (restaurant_id);
create index dishes_name_trgm on public.dishes using gin (name extensions.gin_trgm_ops);
create index dishes_description_trgm on public.dishes using gin (description extensions.gin_trgm_ops);

create table public.menu_imports (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  created_by uuid references auth.users on delete set null,
  method text not null check (method in ('url', 'pdf', 'image', 'text')),
  source_url text, source_file text,
  extractor text check (extractor in ('claude', 'rules')),
  raw_text text,
  items jsonb not null default '[]',
  warnings text[] not null default '{}',
  status public.import_status not null default 'processing',
  error text,
  menu_id uuid references public.menus on delete set null,
  created_at timestamptz not null default now()
);
create index on public.menu_imports (restaurant_id, created_at desc);
create index on public.menu_imports (created_by);
create index on public.menu_imports (menu_id);

-- Roller. Administratörer sköter allt; medlemmar sköter bara sin egen restaurang.
create table public.admins (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create table public.restaurant_members (
  restaurant_id uuid not null references public.restaurants on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (restaurant_id, user_id)
);
create index on public.restaurant_members (user_id);
create table public.restaurant_claims (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  contact text not null check (length(contact) between 3 and 200),
  message text check (length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (restaurant_id, user_id)
);
create index on public.restaurant_claims (user_id);

create table private.admin_codes (code_hash text primary key, created_at timestamptz not null default now());
create table private.allowance (day date not null, bucket text not null, used integer not null, primary key (day, bucket));

create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
create function private.can_manage(p_restaurant uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select private.is_admin() or exists (
     select 1 from public.restaurant_members where restaurant_id = p_restaurant and user_id = (select auth.uid())) $$;
create function private.is_public(p_restaurant uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.restaurants where id = p_restaurant and status = 'published') $$;

-- Det appen frågar för att veta om admin ska visas.
create function public.my_access() returns jsonb language sql stable security invoker set search_path = '' as
$$ select jsonb_build_object('admin', private.is_admin(),
     'restaurants', coalesce((select jsonb_agg(restaurant_id) from public.restaurant_members where user_id = (select auth.uid())), '[]'::jsonb)) $$;

-- Engångskod som gör det inloggade kontot till administratör.
create function public.redeem_admin_code(p_code text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not public.take_allowance('admin-code:' || auth.uid(), 10) then raise exception 'too_many_attempts' using errcode = 'P0001'; end if;
  delete from private.admin_codes where code_hash = encode(sha256(convert_to(trim(p_code), 'UTF8')), 'hex');
  if not found then return false; end if;
  insert into public.admins (user_id) values (auth.uid()) on conflict do nothing;
  return true;
end $$;

-- Räknar anrop per dag och nyckel. Bara servern får anropa den.
create function public.take_allowance(p_bucket text, p_limit integer) returns boolean language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  delete from private.allowance where day < current_date - 2;
  insert into private.allowance as a (day, bucket, used) values (current_date, p_bucket, 1)
    on conflict (day, bucket) do update set used = a.used + 1 returning used into v;
  return v <= p_limit;
end $$;

create function private.touch() returns trigger language plpgsql set search_path = '' as
$$ begin new.updated_at = now(); return new; end $$;
create trigger touch before update on public.restaurants for each row execute function private.touch();
create trigger touch before update on public.dishes for each row execute function private.touch();

-- En restaurangägare får inte ändra betyg, publicering eller länkadress.
create function private.guard_restaurant() returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_admin() and
     (new.id, new.slug, new.rating, new.rating_count, new.rating_source, new.status, new.data_source)
     is distinct from (old.id, old.slug, old.rating, old.rating_count, old.rating_source, old.status, old.data_source)
  then raise exception 'protected_field' using errcode = '42501'; end if;
  return new;
end $$;
create trigger guard before update on public.restaurants for each row execute function private.guard_restaurant();

-- En meny kan inte flyttas mellan restauranger, och rätten följer alltid sin meny.
create function private.guard_menu() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.restaurant_id <> old.restaurant_id then raise exception 'menu_is_bound_to_restaurant' using errcode = '42501'; end if;
  return new;
end $$;
create trigger guard before update on public.menus for each row execute function private.guard_menu();

create function private.bind_dish() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.menu_id <> old.menu_id then raise exception 'dish_is_bound_to_menu' using errcode = '42501'; end if;
  select restaurant_id into new.restaurant_id from public.menus where id = new.menu_id;
  if new.restaurant_id is null then raise exception 'menu_not_found' using errcode = '23503'; end if;
  return new;
end $$;
create trigger bind before insert or update on public.dishes for each row execute function private.bind_dish();

create function private.dish_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.menus set content_updated_at = now() where id = coalesce(new.menu_id, old.menu_id) and content_updated_at < now();
  return null;
end $$;
create trigger changed after insert or update or delete on public.dishes for each row execute function private.dish_changed();

-- En meny vars priser inte kontrollerats på 180 dagar räknas som inaktuell oavsett sparad status.
create function public.current_verification(m public.menus) returns public.menu_verification language sql stable set search_path = '' as
$$ select case when coalesce(m.prices_verified_at, m.content_updated_at) < now() - interval '180 days'
     then 'outdated'::public.menu_verification else m.verification end $$;

-- Allt publicerat, en rad per rätt. Används av jämförelsen och av conciergen.
create view public.dish_catalog with (security_invoker = true) as
select d.id, d.menu_id, d.restaurant_id, d.category, d.section, d.name, d.description, d.price, d.price_note,
       d.price_estimated, d.image_path, d.ingredients, d.allergens, d.vegetarian, d.vegan, d.portion, d.portion_grams, d.sort,
       m.name as menu_name, m.source_url, m.content_updated_at, m.prices_verified_at,
       public.current_verification(m) as verification,
       r.slug, r.name as restaurant_name, r.address, r.district, r.lat, r.lng, r.rating, r.rating_source
from public.dishes d
join public.menus m on m.id = d.menu_id and m.status = 'published'
join public.restaurants r on r.id = d.restaurant_id and r.status = 'published';

create function public.search_dishes(p_terms text[], p_limit integer default 200) returns setof public.dish_catalog
language sql stable security invoker set search_path = '' as $$
  select c.* from public.dish_catalog c
  where cardinality(p_terms) between 1 and 40 and exists (
    select 1 from unnest(p_terms) t where length(t) >= 2 and
      (c.name ilike '%' || replace(replace(t, '%', ''), '_', '') || '%'
       or c.description ilike '%' || replace(replace(t, '%', ''), '_', '') || '%'
       or c.section ilike '%' || replace(replace(t, '%', ''), '_', '') || '%'
       or extensions.word_similarity(t, c.name) > 0.6))
  order by exists (select 1 from unnest(p_terms) t where c.name ilike '%' || t || '%') desc, c.price nulls last, c.id
  limit least(greatest(p_limit, 1), 500) $$;

-- Publicerar en granskad import i ett svep: ny meny, alla rätter, och den gamla menyn arkiveras.
create function public.publish_import(p_import uuid, p_items jsonb, p_menu_name text, p_replaces uuid default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v public.menu_imports; v_menu uuid; v_member boolean;
begin
  select * into v from public.menu_imports where id = p_import for update;
  if not found or not private.can_manage(v.restaurant_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v.status <> 'review' then raise exception 'import_not_reviewable' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 600 then
    raise exception 'no_dishes' using errcode = 'P0001'; end if;
  v_member := not private.is_admin();
  insert into public.menus (restaurant_id, name, status, source, source_url, source_file, verification, prices_verified_at)
  values (v.restaurant_id, p_menu_name, 'published',
    (case when v.method = 'url' then 'website' when v_member then 'restaurant' when v.source_file is not null then 'file' else 'manual' end)::public.menu_source,
    v.source_url, v.source_file,
    (case when v_member then 'verified_by_restaurant' when v.method = 'url' then 'imported_website'
          when v.source_file is not null then 'uploaded_by_user' else 'needs_verification' end)::public.menu_verification,
    case when v_member or v.method = 'url' then v.created_at end)
  returning id into v_menu;
  insert into public.dishes (menu_id, restaurant_id, category, section, name, description, price, price_note,
                             ingredients, allergens, vegetarian, vegan, portion, portion_grams, sort)
  select v_menu, v.restaurant_id, coalesce(i.category, 'other'), nullif(trim(i.section), ''), trim(i.name), nullif(trim(i.description), ''),
         i.price, nullif(trim(i.price_note), ''), coalesce(i.ingredients, '{}'), i.allergens,
         case when i.vegan then true else i.vegetarian end, i.vegan, nullif(trim(i.portion), ''), i.portion_grams, (o.n)::integer
  from jsonb_array_elements(p_items) with ordinality o(j, n),
       jsonb_to_record(o.j) as i(category public.dish_category, section text, name text, description text, price numeric, price_note text,
         ingredients text[], allergens text[], vegetarian boolean, vegan boolean, portion text, portion_grams integer);
  if p_replaces is not null then
    update public.menus set status = 'archived' where id = p_replaces and restaurant_id = v.restaurant_id; end if;
  update public.menu_imports set status = 'published', items = p_items, menu_id = v_menu where id = p_import;
  return v_menu;
end $$;

create function public.decide_claim(p_claim uuid, p_approve boolean) returns void language plpgsql security definer set search_path = '' as $$
declare v public.restaurant_claims;
begin
  if not private.is_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.restaurant_claims set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now()
    where id = p_claim and status = 'pending' returning * into v;
  if not found then raise exception 'claim_not_pending' using errcode = 'P0001'; end if;
  if p_approve then insert into public.restaurant_members (restaurant_id, user_id) values (v.restaurant_id, v.user_id) on conflict do nothing; end if;
end $$;

-- Behörigheter
alter table public.restaurants enable row level security;
alter table public.restaurant_images enable row level security;
alter table public.menus enable row level security;
alter table public.dishes enable row level security;
alter table public.menu_imports enable row level security;
alter table public.admins enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.restaurant_claims enable row level security;

create policy read on public.restaurants for select using (status = 'published' or private.can_manage(id));
create policy add on public.restaurants for insert to authenticated with check (private.is_admin());
create policy edit on public.restaurants for update to authenticated using (private.can_manage(id)) with check (private.can_manage(id));
create policy remove on public.restaurants for delete to authenticated using (private.is_admin());

create policy read on public.restaurant_images for select using (private.is_public(restaurant_id) or private.can_manage(restaurant_id));
create policy add on public.restaurant_images for insert to authenticated with check (private.can_manage(restaurant_id));
create policy edit on public.restaurant_images for update to authenticated using (private.can_manage(restaurant_id)) with check (private.can_manage(restaurant_id));
create policy remove on public.restaurant_images for delete to authenticated using (private.can_manage(restaurant_id));

create policy read on public.menus for select using ((status = 'published' and private.is_public(restaurant_id)) or private.can_manage(restaurant_id));
create policy add on public.menus for insert to authenticated with check (private.can_manage(restaurant_id));
create policy edit on public.menus for update to authenticated using (private.can_manage(restaurant_id)) with check (private.can_manage(restaurant_id));
create policy remove on public.menus for delete to authenticated using (private.can_manage(restaurant_id));

create policy read on public.dishes for select using (private.can_manage(restaurant_id) or exists (
  select 1 from public.menus m where m.id = menu_id and m.status = 'published' and private.is_public(m.restaurant_id)));
create policy add on public.dishes for insert to authenticated with check (private.can_manage(restaurant_id));
create policy edit on public.dishes for update to authenticated using (private.can_manage(restaurant_id)) with check (private.can_manage(restaurant_id));
create policy remove on public.dishes for delete to authenticated using (private.can_manage(restaurant_id));

create policy manage on public.menu_imports for all to authenticated using (private.can_manage(restaurant_id)) with check (private.can_manage(restaurant_id));
create policy own on public.admins for select to authenticated using (user_id = (select auth.uid()));
create policy own on public.restaurant_members for select to authenticated using (user_id = (select auth.uid()) or private.is_admin());
create policy see on public.restaurant_claims for select to authenticated using (user_id = (select auth.uid()) or private.is_admin());
create policy ask on public.restaurant_claims for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and decided_at is null and private.is_public(restaurant_id));

grant select on public.restaurants, public.restaurant_images, public.menus, public.dishes, public.dish_catalog to anon, authenticated;
grant insert, update, delete on public.restaurants, public.restaurant_images, public.menus, public.dishes to authenticated;
grant select, insert, update, delete on public.menu_imports to authenticated;
grant select on public.admins, public.restaurant_members to authenticated;
grant select, insert on public.restaurant_claims to authenticated;
grant all on all tables in schema public to service_role;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.my_access(), public.redeem_admin_code(text), public.publish_import(uuid, jsonb, text, uuid),
  public.decide_claim(uuid, boolean) to authenticated;
grant execute on function public.current_verification(public.menus), public.search_dishes(text[], integer) to anon, authenticated;
grant execute on all functions in schema public to service_role;

-- Filer: bilder är publika, menyfiler är privata. Första mappen är alltid restaurangens id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('images', 'images', true, 6291456, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('menu-files', 'menu-files', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']);
create function private.file_restaurant(p_name text) returns uuid language sql immutable set search_path = '' as
$$ select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then split_part(p_name, '/', 1)::uuid end $$;
create policy "table files read" on storage.objects for select to authenticated
  using (bucket_id in ('images', 'menu-files') and private.can_manage(private.file_restaurant(name)));
create policy "table files add" on storage.objects for insert to authenticated
  with check (bucket_id in ('images', 'menu-files') and private.can_manage(private.file_restaurant(name)));
create policy "table files remove" on storage.objects for delete to authenticated
  using (bucket_id in ('images', 'menu-files') and private.can_manage(private.file_restaurant(name)));
