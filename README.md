# THE TABLE

Hjälper människor i Stockholm att bestämma vad de ska äta: restaurangprofiler med riktiga menyer, jämförelse av rätter och en concierge som bara rekommenderar rätter som finns i databasen.

## Så hänger det ihop

| Del | Var |
| --- | --- |
| Appen (React, Vite) | `src/`, publiceras till GitHub Pages av `.github/workflows/publish.yml` |
| Databas, behörigheter, fillagring (Supabase) | `supabase/migrations/`, grunddata i `supabase/seed.sql`, utsikter och takbarer med källor i `supabase/seed-venues.sql` |
| Concierge | `supabase/functions/concierge` |
| Menyimport (webb, PDF, bild, text) | `supabase/functions/menu-import` |
| Delad logik: tolkning, matchning, priser | `supabase/functions/_shared` (används av både appen och servern) |

**Import publicerar aldrig något.** Den skapar ett utkast. Namn och priser jämförs med källtexten, avvikelser flaggas, och en administratör granskar innan `publish_import()` lägger ut menyn.

**Conciergen hittar inte på.** Varje rätt den nämner slås upp i databasen, summor räknas på servern och meningar med belopp som inte finns i underlaget tas bort.

**Utan AI-nyckel** fungerar allt med regler: menytolkning, OCR i webbläsaren och conciergen. Med hemligheten `ANTHROPIC_API_KEY` i Supabase (Edge Functions → Secrets) används Claude i stället. Valfria inställningar: `THE_TABLE_AI_MODEL`, `THE_TABLE_AI_PER_VISITOR` (25 per dag), `THE_TABLE_AI_PER_DAY` (150).

## Köra och testa

```sh
npm install
npm run dev
npm test                 # tolkning, matchning, priser
scripts/test-db.sh       # behörigheter mot en lokal Postgres
scripts/e2e.sh           # hela flödet i webbläsare, kräver PostgREST (POSTGREST=/sökväg) och OCR-data (TESSDATA=/sökväg)
npm run check:functions
```

`.env` innehåller bara publika värden. Hemligheter ligger i Supabase.

## Publicera serverfunktionerna

Funktionerna i Supabase är en rad som importerar `supabase/functions/<namn>/index.ts` från en bestämd commit i det här repot. En ändring i koden når dem därför först när de publiceras om, antingen med en ny commit i raden eller med `supabase functions deploy`.

## Administratör

Skapa ett konto i appen under Admin och lös in en engångskod. Databasen lagrar bara kodens SHA-256 i `private.admin_codes`.

## Förberett men inte aktiverat

Restaurangägare: tabellerna `restaurant_members` och `restaurant_claims` samt behörigheterna finns och är testade, men det finns ingen sida där en ägare gör anspråk på sin restaurang.

## Källor

Grunduppgifter om restauranger: © [OpenStreetMap](https://www.openstreetmap.org/copyright)-bidragsgivare, ODbL 1.0.
