-- Återkommande kontroll av publicerade menyer mot restaurangens egen sida.
alter table public.menus add column checked_at timestamptz, add column check_result text
  check (check_result in ('same', 'updated', 'changed', 'gone', 'unlinked', 'unclear', 'refused', 'unreachable')), add column check_baseline integer;
create index on public.menus (checked_at nulls first) where status = 'published';
create table private.watch_key (one boolean primary key default true check (one), value text not null);
insert into private.watch_key (value) values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

-- Alla prisändringar som görs automatiskt går att följa i efterhand.
create table public.price_changes (
  id bigint generated always as identity primary key,
  restaurant_id uuid not null references public.restaurants on delete cascade,
  dish_id uuid references public.dishes on delete set null,
  dish_name text not null, old_price numeric(8,2), new_price numeric(8,2), source_url text, created_at timestamptz not null default now()
);
create index on public.price_changes (restaurant_id, created_at desc);
alter table public.price_changes enable row level security;
create policy read on public.price_changes for select to authenticated using (private.can_manage(restaurant_id));
revoke all on public.price_changes from anon, authenticated;
grant select on public.price_changes to authenticated;

create function public.next_menu_check(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.menus;
begin
  if not exists (select 1 from private.watch_key where value = p_key) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into v from public.menus m where m.status = 'published' and m.source_url is not null and (m.checked_at is null or m.checked_at < now() - interval '3 days')
    order by m.checked_at nulls first limit 1 for update skip locked;
  if not found then return null; end if;
  update public.menus set checked_at = now() where id = v.id;
  return jsonb_build_object('menu_id', v.id, 'restaurant_id', v.restaurant_id, 'source_url', v.source_url, 'baseline', v.check_baseline,
    'website', (select website from public.restaurants where id = v.restaurant_id),
    'dishes', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'price', d.price, 'price_note', d.price_note, 'category', d.category)), '[]') from public.dishes d where d.menu_id = v.id));
end $$;

create function public.save_menu_check(p_menu uuid, p_result text, p_lost integer, p_updates jsonb, p_draft jsonb, p_text text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.menus;
begin
  select * into strict v from public.menus where id = p_menu for update;
  with u as (select (x->>'id')::uuid as id, (x->>'from')::numeric as was, (x->>'to')::numeric as now from jsonb_array_elements(p_updates) x),
  done as (update public.dishes d set price = u.now from u where d.id = u.id and d.menu_id = p_menu and d.price = u.was returning d.id, d.name, u.was, u.now)
  insert into public.price_changes (restaurant_id, dish_id, dish_name, old_price, new_price, source_url) select v.restaurant_id, id, name, was, now, v.source_url from done;
  update public.menus set checked_at = now(), check_result = p_result, check_baseline = coalesce(p_lost, check_baseline),
    prices_verified_at = case when p_result in ('same', 'updated') then now() else prices_verified_at end,
    content_updated_at = case when p_result = 'updated' then now() else content_updated_at end,
    verification = case when p_result in ('changed', 'gone') then 'outdated'::public.menu_verification else verification end where id = p_menu;
  -- Den nya menyn väntar på granskning. Ett utkast per källa räcker.
  if p_result = 'changed' and p_draft is not null and not exists (select 1 from public.menu_imports where restaurant_id = v.restaurant_id and source_url = v.source_url and status = 'review') then
    insert into public.menu_imports (restaurant_id, method, source_url, status, items, raw_text, extractor, warnings)
      values (v.restaurant_id, 'url', v.source_url, 'review', p_draft, p_text, 'rules', array['Restaurangen har ändrat sin meny sedan den publicerades hos oss.']);
  end if;
end $$;
revoke execute on function public.next_menu_check(text), public.save_menu_check(uuid, text, integer, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.next_menu_check(text), public.save_menu_check(uuid, text, integer, jsonb, jsonb, text) to service_role;

-- Schemat finns bara hos Supabase, inte i den lokala provmiljön.
do $do$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron; create extension if not exists pg_net with schema extensions;
    perform cron.schedule('menu-watch', '*/5 * * * *', $c$select net.http_post(url := 'https://syjwhbogvvlyqdigzqyw.supabase.co/functions/v1/menu-watch',
      headers := jsonb_build_object('content-type', 'application/json', 'x-watch-key', (select value from private.watch_key)), body := '{}'::jsonb, timeout_milliseconds := 60000)$c$);
  end if;
end $do$;
