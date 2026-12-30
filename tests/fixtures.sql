-- Påhittade testkrogar. Laddas bara i den lokala provmiljön.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'admin@example.com'), ('00000000-0000-0000-0000-00000000000c', 'gast@example.com');
insert into admins values ('00000000-0000-0000-0000-00000000000a');
insert into restaurants (id, slug, name, cuisines, atmosphere, district, address, lat, lng, price_level, opening_hours, website, status, character) values
 ('10000000-0000-0000-0000-000000000001', 'trattoria-prov', 'Trattoria Prov', '{italian}', '{lively}', 'Vasastan', 'Provgatan 1', 59.341, 18.05, 2, 'Mo-Su 17:00-23:00', 'http://krogen.example.com/', 'published', 'Testdata: livlig kvarterskrog.'),
 ('10000000-0000-0000-0000-000000000002', 'grill-prov', 'Grill Prov', '{american}', '{}', 'Södermalm', 'Provgatan 2', 59.315, 18.07, 3, null, null, 'published', null),
 ('10000000-0000-0000-0000-000000000003', 'tom-prov', 'Tomma Tallriken Prov', '{french}', '{}', null, null, null, null, null, null, null, 'published', null),
 ('10000000-0000-0000-0000-000000000004', 'utan-meny-prov', 'Utan Meny Prov', '{french}', '{}', null, null, null, null, null, null, null, 'published', null);
insert into menus (id, restaurant_id, status, source, source_url, verification, content_updated_at, prices_verified_at) values
 ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'published', 'website', 'http://krogen.example.com/', 'imported_website', now(), now()),
 ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'published', 'manual', null, 'needs_verification', now(), null);
insert into dishes (menu_id, category, name, description, price, price_note, vegetarian, portion_grams, sort) values
 ('20000000-0000-0000-0000-000000000001', 'starters', 'Burrata', 'tomat, basilika', 145, null, true, null, 1), ('20000000-0000-0000-0000-000000000001', 'pasta', 'Rigatoni al ragù', 'långkok på högrev, parmesan', 225, null, null, null, 2),
 ('20000000-0000-0000-0000-000000000001', 'pasta', 'Cacio e pepe', 'pecorino, svartpeppar', 195, null, true, null, 3), ('20000000-0000-0000-0000-000000000001', 'grill', 'Tagliata di manzo', 'rucola, lagrad balsamico och en ovanligt lång beskrivning som bryter raden', 335, null, null, null, 4),
 ('20000000-0000-0000-0000-000000000001', 'desserts', 'Tiramisu', null, 95, null, null, null, 5), ('20000000-0000-0000-0000-000000000001', 'drinks', 'Husets rödvin', null, 125, '125 / 545 kr', null, null, 6),
 ('20000000-0000-0000-0000-000000000002', 'grill', 'Ryggbiff', 'bearnaise, pommes', 285, null, null, 250, 1), ('20000000-0000-0000-0000-000000000002', 'burgers', 'Cheeseburgare', 'cheddar, picklad lök', 189, null, null, null, 2), ('20000000-0000-0000-0000-000000000002', 'burgers', 'Dagens burgare', null, null, null, null, null, 3);
