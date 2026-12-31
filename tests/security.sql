\set ON_ERROR_STOP 1
\set QUIET 1
create function pg_temp.fails(q text, why text) returns void language plpgsql as $$
begin begin execute q; exception when others then return; end; raise exception 'SKULLE HA NEKATS: %', why; end $$;
create function pg_temp.is(a bigint, b bigint, what text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception '%: fick %, väntade %', what, a, b; end if; end $$;
create function pg_temp.changed(q text) returns bigint language plpgsql as $$ declare n bigint; begin execute q; get diagnostics n = row_count; return n; end $$;
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
insert into private.admin_codes values (encode(sha256('kod'), 'hex'));
insert into restaurants (id, slug, name, status) values
 ('10000000-0000-0000-0000-000000000001', 'ett', 'Ett', 'published'), ('10000000-0000-0000-0000-000000000002', 'tva', 'Två', 'published'),
 ('10000000-0000-0000-0000-000000000003', 'tre', 'Utkastet', 'draft');
insert into menus (id, restaurant_id, status) values
 ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'published'),
 ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'draft'),
 ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'published');
insert into dishes (menu_id, name, price) values ('20000000-0000-0000-0000-000000000001', 'Cheeseburgare', 189),
 ('20000000-0000-0000-0000-000000000002', 'Hemlig rätt', 100), ('20000000-0000-0000-0000-000000000003', 'Opublicerad', 100);
insert into restaurant_members values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b');
-- besökare
set role anon;
select pg_temp.is((select count(*) from restaurants), 2, 'besökare ser bara publicerat');
select pg_temp.is((select count(*) from dishes), 1, 'besökare ser bara publicerade rätter');
select pg_temp.is((select count(*) from dish_catalog), 1, 'katalogen');
select pg_temp.is((select count(*) from search_dishes(array['burgare'])), 1, 'sökning');
select pg_temp.is((select count(*) from search_dishes(array['%'])), 0, 'jokertecken');
select pg_temp.fails($$update dishes set price = 1$$, 'besökare ändrar pris');
select pg_temp.fails($$select take_allowance('x', 1)$$, 'besökare rör kvoten');
select pg_temp.fails($$select * from menu_imports$$, 'besökare läser importer');
select pg_temp.fails($$select * from private.admin_codes$$, 'besökare läser koder');
reset role;
-- vanligt konto (c)
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c'; set role authenticated;
select pg_temp.is(pg_temp.changed($$update dishes set price = 1$$), 0, 'konto utan roll ändrar pris');
select pg_temp.fails($$insert into admins values ('00000000-0000-0000-0000-00000000000c')$$, 'göra sig själv till admin');
select pg_temp.fails($$insert into restaurant_members values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000c')$$, 'göra sig till medlem');
select pg_temp.is(redeem_admin_code('fel')::int, 0, 'fel kod');
insert into restaurant_claims (restaurant_id, contact) values ('10000000-0000-0000-0000-000000000002', 'Ägaren, 08-123');
select pg_temp.fails($$select decide_claim((select id from restaurant_claims), true)$$, 'godkänna sitt eget anspråk');
select pg_temp.fails($$insert into storage.objects (bucket_id, name) values ('images', '10000000-0000-0000-0000-000000000001/x.jpg')$$, 'ladda upp åt andra');
reset role;
-- ägare av Ett (b)
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b'; set role authenticated;
select pg_temp.is(pg_temp.changed($$update dishes set price = 195$$), 1, 'ägaren ändrar bara sin egen rätt');
select pg_temp.is(pg_temp.changed($$update restaurants set opening_hours = 'Mo-Su 11:00-22:00'$$), 1, 'ägaren ändrar bara sina tider');
select pg_temp.fails($$update restaurants set rating = 5, rating_source = 'x' where slug = 'ett'$$, 'ägaren sätter eget betyg');
select pg_temp.fails($$insert into dishes (menu_id, restaurant_id, name) values ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'smyg')$$, 'rätt i annans meny');
select pg_temp.fails($$update menus set restaurant_id = '10000000-0000-0000-0000-000000000002'$$, 'flytta meny');
insert into storage.objects (bucket_id, name) values ('images', '10000000-0000-0000-0000-000000000001/x.jpg');
insert into menu_imports (id, restaurant_id, method, source_url, status) values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'url', 'https://a.se', 'review');
select pg_temp.fails($$insert into menu_imports (restaurant_id, method) values ('10000000-0000-0000-0000-000000000002', 'url')$$, 'import åt annan');
select pg_temp.fails($$select publish_import('30000000-0000-0000-0000-000000000001', '[{"name":"X","price":-1}]', 'Meny')$$, 'negativt pris');
select publish_import('30000000-0000-0000-0000-000000000001', '[{"name":"Vegansk biff","price":210,"vegan":true,"category":"vegan"},{"name":"Utan pris"}]', 'Ny meny', '20000000-0000-0000-0000-000000000001') is not null as ok \gset
select pg_temp.fails($$select publish_import('30000000-0000-0000-0000-000000000001', '[{"name":"X"}]', 'Meny')$$, 'publicera två gånger');
reset role;
set role anon;
select pg_temp.is((select count(*) from dish_catalog), 2, 'nya menyn ersatte den gamla');
select pg_temp.is((select count(*) from dish_catalog where price is null and name = 'Utan pris'), 1, 'saknat pris är tomt');
select pg_temp.is((select count(*) from dish_catalog where vegetarian), 1, 'vegansk är vegetarisk');
select pg_temp.is((select count(*) from dish_catalog where verification = 'verified_by_restaurant'), 2, 'ägarens meny är verifierad');
reset role;
-- admin (a)
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a'; set role authenticated;
select pg_temp.is(redeem_admin_code('kod')::int, 1, 'rätt kod');
select pg_temp.is(redeem_admin_code('kod')::int, 0, 'koden gäller en gång');
select pg_temp.is((my_access()->>'admin')::boolean::int, 1, 'admin');
select pg_temp.is((select count(*) from restaurants), 3, 'admin ser utkast');
select decide_claim(id, true) from restaurant_claims \g /dev/null
reset role;
select pg_temp.is((select count(*) from restaurant_members), 2, 'godkänt anspråk ger medlemskap');
update menus set prices_verified_at = now() - interval '200 days' where status = 'published';
select pg_temp.is((select count(*) from dish_catalog where verification = 'outdated'), 2, 'gamla priser blir inaktuella');
-- utmärkelser: alla läser, bara admin skriver
insert into accolades (restaurant_id, label, year, weight, source_url) values ('10000000-0000-0000-0000-000000000001', 'Test', 2026, 5, 'https://example.com');
set role anon;
select pg_temp.is((select count(*) from accolades), 1, 'gäst läser utmärkelser');
select pg_temp.fails($$insert into accolades (restaurant_id, label, year, weight, source_url) values ('10000000-0000-0000-0000-000000000001', 'Egen', 2026, 5, 'https://example.com')$$, 'gäst ger utmärkelse');
reset role;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b'; set role authenticated;
select pg_temp.fails($$insert into accolades (restaurant_id, label, year, weight, source_url) values ('10000000-0000-0000-0000-000000000001', 'Egen', 2026, 5, 'https://example.com')$$, 'ägare ger sig själv utmärkelse');
select pg_temp.is(pg_temp.changed('update accolades set weight = 10'), 0, 'ägare ändrar utmärkelse');
reset role;
insert into venue_features (restaurant_id, kind, weight, source_name, source_url) values ('10000000-0000-0000-0000-000000000001', 'view', 5, 'Test', 'https://example.com');
set role anon;
select pg_temp.is((select count(*) from venue_features), 1, 'gäst läser platsuppgifter');
reset role;
set role authenticated;
select pg_temp.fails($$insert into venue_features (restaurant_id, kind, weight, source_name, source_url) values ('10000000-0000-0000-0000-000000000001', 'rooftop', 10, 'Egen', 'https://example.com')$$, 'ägare hittar på en utsikt');
select pg_temp.is(pg_temp.changed('update venue_features set weight = 10'), 0, 'ägare ändrar platsuppgift');
reset role;
-- menykontrollen: bara servern, med rätt nyckel
select pg_temp.fails($$select next_menu_check('fel')$$, 'fel nyckel');
set role anon; select pg_temp.fails($$select next_menu_check('fel')$$, 'gäst kör kontrollen'); select pg_temp.fails($$select * from price_changes$$, 'gäst läser prislogg'); reset role;
update menus set source_url = 'https://a.se/meny', checked_at = null where status = 'published';
select next_menu_check((select value from private.watch_key)) as job \gset
select save_menu_check((:'job'::jsonb->>'menu_id')::uuid, 'updated', 0, (select jsonb_agg(jsonb_build_object('id', d.id, 'from', d.price, 'to', 222)) from dishes d where d.menu_id = (:'job'::jsonb->>'menu_id')::uuid and d.price is not null), null, null) \g /dev/null
select pg_temp.is((select count(*) from dishes where price = 222), (select count(*) from price_changes), 'prisändring loggas');
select save_menu_check((:'job'::jsonb->>'menu_id')::uuid, 'changed', 5, '[]', '[{"name":"Ny"}]', 'Ny') \g /dev/null
select pg_temp.is((select count(*) from menus where verification = 'outdated' and check_result = 'changed'), 1, 'ändrad meny blir inaktuell');
select pg_temp.is((select count(*) from menu_imports where status = 'review' and warnings[1] like 'Restaurangen har%'), 1, 'ny meny väntar på granskning');
\echo Säkerhetstester: OK
