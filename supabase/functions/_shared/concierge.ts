// Conciergens räknande del: förstår önskemål, söker i menyerna, sätter ihop middagar och räknar priser.
// Den fungerar på egen hand utan AI-nyckel och är samtidigt verktygslådan som Claude använder.
import { fold, type Category } from './menu.ts'
import { DAY_NAMES, parseHours, servesDinner, stockholmNow } from './hours.ts'
import { type Accolade, ATMOSPHERES, type CatalogDish, type Concept, CONCEPTS, CUISINES, type Feature, FEATURES, conceptFor, cuisineLabel, dishWords, distanceKm, isEveryday, findConcepts, isVegan, isMain, isVegetarian, isWholeDish, kr, matchScore, median, type Restaurant, VERIFICATION, type Verification } from './catalog.ts'

export type Course = 'starter' | 'main' | 'dessert' | 'drink'
export type Intent = 'dinner' | 'dish' | 'compare' | 'value' | 'place'
export type DrinkKind = 'cocktail' | 'wine' | 'beer' | 'any'
export interface Wishes {
  intent: Intent; party: number | null; per_person: number | null; total: number | null; max_dish: number | null
  cuisines: string[]; concepts: string[]; vegetarians: number; vegans: number; atmosphere: string[]; district: string | null
  day: number | null; courses: Course[]; allergies: string[]; restaurants: string[]; exclude: string[]
  near?: string | null
  /** Det rätten ska vara "med", t.ex. lufttorkad skinka på pizzan. */
  with?: string[]
  /** Rätter gästen har sagt nej till. */
  without?: string[]
  /** Frågan gäller bara dryck, inte en middag. */
  drinks?: DrinkKind | null
  /** Det gästen vill att platsen ska ha: utsikt, takbar, uteservering. */
  features?: string[]
  /** Gästen vill ha det bästa: utmärkelser går före lågt pris. */
  quality?: boolean
  /** Gästen frågar uttryckligen efter Guide Michelin. */
  michelin?: boolean
  /** Gästen vill äta billigt men har inte sagt någon summa. */
  cheap?: boolean
  last: { ids: string[]; cheapest: number | null }
}
export const NO_WISHES: Wishes = { intent: 'dinner', party: null, per_person: null, total: null, max_dish: null, cuisines: [], concepts: [], vegetarians: 0, vegans: 0,
  atmosphere: [], district: null, day: null, courses: [], allergies: [], restaurants: [], exclude: [], last: { ids: [], cheapest: null } }

export interface Line { dish_id: string; name: string; price: number | null; estimated: boolean; quantity: number; note: string | null }
export interface Pick { restaurant_id: string; slug: string; name: string; reasons: string[]; caveats: string[]; lines: Line[]
  kind: 'dinner' | 'options'; party: number; total: number | null; per_person: number | null; verification: Verification; updated: string; source_url: string | null }
export interface CompareRow { slug: string; name: string; dishes: number; main_median: number | null; main_from: number | null; main_to: number | null; vegetarian: number; cuisines: string[] }
export interface Answer { text: string; picks: Pick[]; comparison: CompareRow[]; notes: string[]; wishes: Wishes; engine: 'claude' | 'rules' }
/** dishes kan vara ett urval. menued = alla restauranger som har en meny, names = rättnamn som liknar ord i frågan. */
export interface Catalog { restaurants: Restaurant[]; dishes: CatalogDish[]; menued?: Set<string>; names?: { name: string; category: Category }[] }
const menuedIn = (c: Catalog) => c.menued ?? new Set(c.dishes.map((d) => d.restaurant_id))

const WORDS = ['noll', 'en', 'tva', 'tre', 'fyra', 'fem', 'sex', 'sju', 'atta', 'nio', 'tio', 'elva', 'tolv']
const COUNT = `(\\d{1,2}|${WORDS.slice(1).join('|')}|ett)`
/** Platser som gäster brukar nämna. Koordinater från OpenStreetMap. */
const PLACES: Record<string, [string, number, number]> = {
  city: ['Sergels torg', 59.33258, 18.0649], odenplan: ['Odenplan', 59.343, 18.0479], 'sankt eriksplan': ['Sankt Eriksplan', 59.3405, 18.0372], stureplan: ['Stureplan', 59.3364, 18.0725],
  medborgarplatsen: ['Medborgarplatsen', 59.3152, 18.0732], slussen: ['Slussen', 59.3193, 18.0722], skanstull: ['Skanstull', 59.3087, 18.076], mariatorget: ['Mariatorget', 59.3171, 18.0605],
  hornstull: ['Hornstull', 59.3164, 18.0367], zinkensdamm: ['Zinkensdamm', 59.3178, 18.0492], fridhemsplan: ['Fridhemsplan', 59.3329, 18.0311], radhuset: ['Rådhuset', 59.3302, 18.0443],
  hotorget: ['Hötorget', 59.3358, 18.0633], radmansgatan: ['Rådmansgatan', 59.3403, 18.0591], karlaplan: ['Karlaplan', 59.3398, 18.0923], ostermalmstorg: ['Östermalmstorg', 59.3355, 18.0777],
  gullmarsplan: ['Gullmarsplan', 59.2995, 18.0806], kungstradgarden: ['Kungsträdgården', 59.3317, 18.0713], nytorget: ['Nytorget', 59.3123, 18.0834], 'norra bantorget': ['Norra Bantorget', 59.335, 18.0544],
  brommaplan: ['Brommaplan', 59.3383, 17.9397], telefonplan: ['Telefonplan', 59.2984, 17.9982], skarholmen: ['Skärholmen', 59.2769, 17.9068], alvik: ['Alvik', 59.3334, 17.9823], kista: ['Kista', 59.4031, 17.9424],
  vallingby: ['Vällingby', 59.366, 17.8716], 'farsta centrum': ['Farsta centrum', 59.2425, 18.0932], ropsten: ['Ropsten', 59.3574, 18.1024], 'tekniska hogskolan': ['Tekniska högskolan', 59.3458, 18.0709],
  globen: ['Globen', 59.2936, 18.0832], arstaberg: ['Årstaberg', 59.2996, 18.0281], thorildsplan: ['Thorildsplan', 59.3314, 18.0143], skarmarbrink: ['Skärmarbrink', 59.2956, 18.0899], hogdalen: ['Högdalen', 59.2638, 18.0431], bagarmossen: ['Bagarmossen', 59.2762, 18.1313],
}
const NICKNAMES: [RegExp, string][] = [[/\bcity\b|\bcentralt\b|\bcentralen\b|\bsergels\b|\binne i stan\b/, 'city'], [/\bmedis\b/, 'medborgarplatsen'], [/\b(?:s:?t|st\.) eriksplan\b/, 'sankt eriksplan'], [/\bkungstradgard\w*|\bkungsan\b/, 'kungstradgarden'], [/\bavicii arena\b/, 'globen'], [/\bkth\b/, 'tekniska hogskolan'], [/\bhornstulls\b/, 'hornstull']]
const placeAt = (key?: string | null) => { const x = key ? PLACES[key] : undefined; return x ? { from: x[0], lat: x[1], lng: x[2] } : null }
const placeIn = (t: string) => Object.keys(PLACES).find((k) => new RegExp(`\\b${k}\\b`).test(t)) ?? NICKNAMES.find(([re]) => re.test(t))?.[1] ?? null
/** Så långt räknas som "nära" när gästen nämner en plats. */
const NEAR_KM = 1.5
const CITY = placeAt('city')!
const count = (s: string) => (/^\d/.test(s) ? Number(s) : s === 'ett' ? 1 : WORDS.indexOf(s))
const AMOUNT = String.raw`(\d{1,2} \d{3}|\d{2,5})(?: ?(?:kr|kronor|sek|:-|spann))?`

/** Läser ett meddelande och lägger det ovanpå det vi redan vet från samtalet. */
export function understand(message: string, before: Wishes | null, restaurants: Restaurant[], now = new Date(), dishes: { name: string; category: Category; restaurant_id?: string }[] = [], menued?: Set<string>): Wishes {
  message = message.replace(/\bres+t(?:a|au|u)rang/gi, 'restaurang').replace(/\bnåt\b/gi, 'något').replace(/\bnån\b/gi, 'någon').replace(/\bnåra\b/gi, 'några').replace(/(^|[\s,.])söder(?=$|[\s,.?!])/gi, '$1Södermalm').replace(/(^|[\s,.])(vasan|vasastaden)(?=$|[\s,.?!])/gi, '$1Vasastan')
  const t = fold(message), withMenu = menued ?? new Set(dishes.flatMap((d) => (d.restaurant_id ? [d.restaurant_id] : [])))
  const w: Wishes = before && !/\b(borja om|glom allt|nytt samtal)\b/.test(t) ? structuredClone(before) : structuredClone(NO_WISHES)
  // En fristående fråga om en rätt ("var finns en steak under 300 kr?") ärver inte den förra middagens sällskap och kök.
  if (before && /^(vilk(en|a|et)|var|finns|vem)\b/.test(t) && findConcepts(message).length && !/\b(dessa|dem|de har|de dar|oss|vi)\b/.test(t)) Object.assign(w, structuredClone(NO_WISHES), { allergies: before.allergies, last: before.last })
  w.exclude = []
  const districts = [...new Set(restaurants.map((r) => r.district).filter((d): d is string => !!d))].sort((a, b) => b.length - a.length)
  const area = districts.find((d) => new RegExp(`\\b${fold(d)}(s|en)?\\b`).test(t)), place = placeIn(t)
  // "inte pizza", "fisk men inte sushi": det gästen säger nej till ska aldrig bli en sökning. Områdets namn är inte heller en rätt.
  const refused = [...t.matchAll(/\b(?:inte|ej|slippa?|forutom|utom)\s+(?:(?:gillar|ata|ha|vill|nagon|nagot|mer|en|ett|just|for)\s+)*([a-z]+(?: (?:eller|och) [a-z]+)?)/g)].filter((m) => findConcepts(m[1]).length)
  let asked = t; for (const m of refused) asked = asked.replace(m[0], ' ')
  for (const x of [area && fold(area), place, place && fold(PLACES[place][0])]) if (x) asked = asked.replaceAll(x, ' ')
  const no = refused.flatMap((m) => findConcepts(m[1]).map((x) => x.key))
  if (no.length) { w.without = [...new Set([...(w.without ?? []), ...no])]; w.concepts = w.concepts.filter((k) => !no.includes(k)) }
  const party = t.match(new RegExp(`\\bgang (?:pa|om) ${COUNT}\\b`)) ?? t.match(new RegExp(`\\b${COUNT} (?:(?:tre|tva) ?ratters)?middagar\\b`)) ?? t.match(new RegExp(`\\b${COUNT} (?:personer|pers|vuxna|gaster|kompisar|stycken|st)\\b`)) ?? t.match(new RegExp(`\\bvi (?:ar|blir) ${COUNT}\\b`)) ?? t.match(new RegExp(`\\bfor ${COUNT}(?=$|[ ,.?!])(?! ?(?:kr|kronor|spann))`))
  if (party && count(party[1]) > 0) w.party = count(party[1])
  else if (/\b(dejt|romantisk middag|min (?:fru|man|sambo|flickvan|pojkvan|partner))\b/.test(t)) w.party ??= 2
  else {
    // "jag och farsan" är två, "jag, mamma och pappa" är tre.
    const kin = t.match(/\b(farsan|pappa|farfar|morfar|morsan|mamma|farmor|mormor|brorsan|bror|syrran|syster|frun|mannen|sambon|tjejen|killen|polare|polaren|kompis|kompisen|van|kollega|dotter|son|sonen|dottern)\b/g)
    if (kin && /\b(jag|mig|min|mitt)\b/.test(t)) w.party = 1 + new Set(kin).size
  }

  for (const [key, re, all] of [['vegans', /\bvegan(?:er|skt|ska?)?\b/, /\b(alla|vi) ar vegan/], ['vegetarians', /\bvegetarian(?:er|en)?\b|\bvegetarisk\w*|\bvego\b/, /\b(alla|vi) ar vegetarian/]] as const) {
    if (!re.test(t)) continue
    const m = t.match(new RegExp(`\\b${COUNT}(?: person(?:er)?| av oss)?(?: som)?(?: ar| ater)? ${key === 'vegans' ? 'vegan' : 'vege?tar|\\b' + COUNT + ' vego'}`))
    w[key] = all.test(t) ? (w.party ?? 1) : Math.max(1, m ? count(m[1]) : 1)
  }

  const cuisines = Object.entries(CUISINES).filter(([, [, re]]) => re.test(asked)).map(([k]) => k)
  let concepts = findConcepts(asked).map((x) => x.key).filter((k) => !w.without?.includes(k) || !no.length)
  if (concepts.length && w.without) w.without = w.without.filter((k) => !concepts.includes(k))
  // "Sushi" och "ramen" söks i menyerna, inte i kartdatans kökstyp som ofta saknas.
  if (cuisines.length) w.cuisines = cuisines.filter((x) => !concepts.includes(x))
  if (!concepts.length && !cuisines.length) concepts = dishWords(asked.replace(new RegExp(restaurants.filter((r) => withMenu.has(r.id)).map((r) => fold(r.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '$^', 'gi'), ' '), dishes)
  if (concepts.length) w.concepts = /\b(ocksa|aven|och sa|dessutom)\b/.test(t) && before ? [...new Set([...w.concepts, ...concepts])] : concepts
  // "pizza med lufttorkad skinka", men inte "en restaurang med liv och rörelse".
  const joined = fold(message).match(/([a-z]+) med ([^.,!?]{3,60})/)
  const wanted = joined && concepts.length && findConcepts(joined[1]).length ? joined[2].split(/[^a-z0-9]+/).filter((x) => x.length > 3 && !isEveryday(x) && !Object.values(FEATURES).some(([, re]) => re.test(x)) && !/^(vanner|kompis\w*|familj\w*|barn\w*|\d+)$/.test(x) && !concepts.some((k) => k.includes(x))) : undefined
  if (concepts.length) w.with = wanted?.slice(0, 3)
  const vibe = Object.entries(ATMOSPHERES).filter(([, [, re]]) => re.test(t)).map(([k]) => k)
  if (vibe.length) w.atmosphere = vibe
  const named = Object.entries(FEATURES).filter(([, [, re]]) => re.test(t)).map(([k]) => k), wantsPlace = named.length > 0
  if (wantsPlace) w.features = /\b(ocksa|aven|dessutom)\b/.test(t) ? [...new Set([...(w.features ?? []), ...named])] : named
  w.district = area ?? (/\b(var som helst|hela stan)\b/.test(t) ? null : w.district)
  if (place && !area) { w.near = place; w.district = null }
  else if (area || /\b(var som helst|hela stan)\b/.test(t)) w.near = null
  const day = DAY_NAMES.findIndex((d) => t.includes(fold(d)))
  if (day >= 0) w.day = day
  else if (/\b(ikvall|i kvall|idag|i dag|nu|just nu)\b/.test(t)) w.day = stockholmNow(now).day
  else if (/\b(imorgon|i morgon)\b/.test(t)) w.day = (stockholmNow(now).day + 1) % 7

  const courses = new Set<Course>()
  if (/tre ?ratters|3-?ratters/.test(t)) for (const x of ['starter', 'main', 'dessert'] as Course[]) courses.add(x)
  if (/tva ?ratters|2-?ratters/.test(t)) { courses.add('starter'); courses.add('main') }
  if (/forratt|starter/.test(t)) courses.add('starter')
  if (/efterratt|dessert|\bnagot sott/.test(t)) courses.add('dessert')
  if (/\bdrink|cocktail|\bvin\b|\bol\b(?! ?karta)/.test(t)) courses.add('drink')
  const drinksBefore = w.drinks; delete w.drinks
  // "Maten spelar ingen roll, vi vill bara ta något att dricka": då är det dryck som gäller, även om ordet mat nämns.
  const noFood = /\bmaten? (spelar|ar) (inte|inge[nt]|mindre)|\bstrunta i mat|\b(inte|ej) (ata|mat)\b|\bbara\b[^.!?]{0,25}\b(dricka|drink|drinkar|ol|vin|glas)\b|\bdricka bara\b|\bnagot att dricka\b(?![^.!?]*\bata\b)/.test(t)
  const foodWords = /\b(ata|ater|mat|matratt|middag|lunch|brunch|kott|ratt|ratter)\b/.test(t)
  const glass = /\b(ta|dricka|drick) (ett|en|nagra|nagot)? ?(glas|drink|drinkar|ol|vin|bubbel)|\bnagot att dricka|\b(vin|ol|cocktail|drink)?bar(er|en)?\b|\bafter ?work\b|\baw\b/.test(t)
  const kind: DrinkKind = /cocktail|\bdrink/.test(t) ? 'cocktail' : /\bvin(et)?\b|\bvinbar|bubbel|champagne/.test(t) ? 'wine' : /\bol(en)?\b/.test(t) ? 'beer' : 'any'
  if (!concepts.length && !cuisines.length && (noFood || (!foodWords && !courses.size && glass && (wantsPlace || !party)) || (wantsPlace && !foodWords && courses.size === 1 && courses.has('drink')))) { w.drinks = kind; w.courses = []; courses.clear() }
  else if (drinksBefore && w.features?.length && !foodWords && !courses.size && !concepts.length && !cuisines.length) w.drinks = drinksBefore
  if (!w.drinks && courses.size === 1 && courses.has('drink') && !concepts.length && !party && !/\b(ata|mat|matratt|middag|lunch|kott|ratt|ratter)\b/.test(t)) { w.drinks = /\bvin/.test(t) ? 'wine' : /\bol\b/.test(t) ? 'beer' : 'cocktail'; w.courses = []; courses.clear() }
  if (courses.size) { courses.add('main'); w.courses = [...courses] }
  w.allergies = [...new Set([...w.allergies, ...(/allerg|intoleran|fri(tt|a)?\b|tal inte/.test(t) ? ['gluten', 'laktos', 'nöt', 'ägg', 'skaldjur', 'fisk', 'soja', 'sesam', 'mjölk'].filter((a) => new RegExp(`${fold(a)}\\w*[ -]?(allerg|intoleran|fri(tt|a)?\\b)|(allerg|intoleran|tal inte)\\w*[^.]*${fold(a)}`).test(t)) : [])])]

  // Krogar som heter "Kött", "Lördag" eller "Vegan" får inte kapa vanliga ord: ett ensamt namn räknas bara om det skrivs med stor bokstav inne i meningen.
  const deliberate = (name: string) => /\s/.test(name.trim()) || new RegExp(`[^\\s.!?]\\s+${name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(message) || fold(message).replace(/[?.!]/g, '').trim() === fold(name)
  const common = (name: string) => findConcepts(name).some((x) => x.strong.test(fold(name)) && !/\s/.test(name.trim())) || Object.values(CUISINES).some(([label]) => fold(label) === fold(name)) || DAY_NAMES.some((d) => fold(d) === fold(name))
  const mentioned = restaurants.filter((r) => fold(r.name).length > 2 && (withMenu.has(r.id) || deliberate(r.name)) && !common(r.name) && new RegExp(`(^|[^a-z0-9])${fold(r.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?($|[^a-z0-9])`).test(t)).map((r) => r.id)
  if (mentioned.length) w.restaurants = mentioned
  else if (/\b(dessa|de har|de dar|dem)\b/.test(t) && w.last.ids.length) w.restaurants = w.last.ids
  else if (before && (cuisines.length || concepts.length || /\b(annan|andra|annat|istallet|i stallet)\b/.test(t))) w.restaurants = []

  if (/\bjamfor|skillnad|\bvs\b/.test(t)) w.intent = 'compare'
  else if (/mest mat|for pengarna|prisvar|valuta|billigast/.test(t)) w.intent = 'value'
  else if (w.drinks) w.intent = w.features?.length || w.drinks === 'any' ? 'place' : 'dish'
  else if (w.features?.length && !foodWords && !party && !courses.size && !concepts.length && !cuisines.length && !w.vegetarians && !w.vegans && (wantsPlace ? !before || !before.concepts.length : before?.intent === 'place')) w.intent = 'place'
  else if (/\b(middag|satt ihop|komponera|vi ar|vi vill|personer|boka)\b/.test(t) || party || courses.size) w.intent = 'dinner'
  else if (before?.intent === 'place' || w.intent === 'place') w.intent = concepts.length ? 'dish' : 'dinner'
  else if (concepts.length || w.vegetarians || w.vegans) { if (!before || before.intent !== 'dinner' || /\b(vilken|vilka|var|bast)\b/.test(t)) w.intent = 'dish' }

  // Ordningstal räknas inte som belopp; årtal och klockslag filtreras bort.
  const money = [...t.matchAll(new RegExp(`${AMOUNT}(?= ?(per person|/ ?person|/ ?pers|var\\b|a person|per skalle|per pers|per ratt|totalt|tillsammans|sammanlagt|for alla)?)`, 'g'))]
    .filter((m) => /kr|kronor|sek|:-|spann/.test(m[0]) || m[2] || new RegExp(`(max|under|hogst|budget\\w*( pa| ar)?|cirka|ca|runt) ?(pa )?${m[1]}`).test(t))
  for (const m of money) {
    const v = Number(m[1].replace(' ', '')), how = m[2] ?? ''
    if (/ratt/.test(how)) w.max_dish = v
    else if (/person|pers|var|skalle/.test(how)) { w.per_person = v; w.total = null }
    else if (how) { w.total = v; w.per_person = null }
    else if (w.intent === 'dish' || w.intent === 'value') w.max_dish = v
    else if ((w.party ?? 1) > 1 && v >= 500) { w.total = v; w.per_person = null }
    else { w.per_person = v; w.total = null }
  }
  if (w.per_person && w.intent === 'dish' && !w.max_dish && /per person|\/ ?pers|per pers|per skalle/.test(t)) w.intent = 'dinner'
  if (FREE.test(t)) { w.per_person = null; w.total = null; w.max_dish = null; w.quality = true }
  else if (BEST.test(t)) w.quality = true
  if (/\bmichelin/.test(t)) w.michelin = true
  if (w.quality && (FREE.test(t) || BEST.test(t))) delete w.cheap
  if (/\bbillig|prisvar|for pengarna/.test(t)) { delete w.quality; if (!/\bmichelin/.test(t)) delete w.michelin }
  if (/\bbillig(t|a|ast|aste)?\b|prisvar/.test(t)) w.cheap = true
  if (/\bbilligare\b/.test(t) && !money.length && w.last.cheapest) { w.per_person = Math.max(50, Math.floor(w.last.cheapest) - 1); w.total = null; w.max_dish = w.intent === 'dish' ? w.per_person : w.max_dish }
  if (/\b(nagot annat|andra forslag|andra restauranger|fler forslag|annan restaurang)\b/.test(t)) w.exclude = w.last.ids
  return w
}

export const conceptsByKey = (keys: string[]): Concept[] => keys.map((k) => CONCEPTS.find(([, c]) => c.key === k)?.[1] ?? conceptFor(k)).filter((x): x is Concept => !!x)
export const perPersonLimit = (w: Wishes) => w.per_person ?? (w.total !== null ? w.total / (w.party ?? 1) : null)
const priced = (d: CatalogDish): d is CatalogDish & { price: number } => d.price !== null
const line = (d: CatalogDish, quantity: number, note: string | null): Line => ({ dish_id: d.id, name: d.name, price: d.price, estimated: d.price_estimated, quantity, note })

const LUNCH = /\blunch/, KIDS = /\bbarn(?!s\b)|\bbambin[oi]\b|\bkids?\b/
export const isLunch = (d: CatalogDish) => LUNCH.test(fold(`${d.section ?? ''} ${d.name}`))
/** Hör rätten hemma i en middag för vuxna? Lunchpriser, barnportioner, sprit per centiliter, kaffe och läsk räknas inte som förslag. */
const forDinner = (d: CatalogDish) => !isLunch(d) && !KIDS.test(fold(d.name))
  && !(d.category === 'drinks' && (/(?:per|\/) ?cl\b|^1 ?cl\b/.test(fold(d.price_note ?? '')) || /\b(whisky|whiskey|rom|rum|cognac|avec|sprit|kaffe|coffee|lask|vatten|soda|brannvin|snaps|ovrig dryck)\b/.test(fold(d.section ?? ''))))

/** Sätter ihop en middag av rätter som finns i menyn. Null om menyn inte räcker till för sällskapet eller budgeten. */
export function composeDinner(menu: CatalogDish[], w: Wishes): { lines: Line[]; total: number; covered: Set<string> } | null {
  const party = Math.max(1, w.party ?? 1, w.vegetarians + w.vegans), limit = w.total ?? (w.per_person !== null ? w.per_person * party : Infinity)
  const cocktail = (d: CatalogDish) => d.category !== 'drinks' || (!/alkoholfri|bricka/.test(fold(d.name)) && /cocktail|drink|aperiti|spritz|gin & tonic/.test(fold(d.section ?? '')) || /negroni|martini|spritz|gin tonic/.test(fold(d.name)))
  const hasCocktails = w.atmosphere.includes('bar') && menu.some((d) => d.category === 'drinks' && d.price !== null && cocktail(d))
  const pool = menu.filter(priced).filter((d) => !hasCocktails || cocktail(d)).filter(forDinner).filter((d) => w.max_dish === null || d.price <= w.max_dish)
  const mains = pool.filter((d) => isMain(d) && d.price >= (limit / party >= 250 && (limit < Infinity || w.quality) ? 110 : w.cheap && limit === Infinity ? 85 : 60) && !small(d) && !/mandlar|almonds|\boliv(er|es)\b|\bkid(s|z)?\b/.test(fold(d.name))).sort((a, b) => a.price - b.price)
  if (!mains.length) return null
  const concepts = conceptsByKey(w.concepts), covered = new Set<string>(), chosen: { d: CatalogDish & { price: number }; note: string | null }[] = []
  const guests: ('vegan' | 'vegetarian' | null)[] = [...Array(w.vegans).fill('vegan'), ...Array(w.vegetarians).fill('vegetarian')]
  while (guests.length < party) guests.push(null)
  const share = limit / party
  const extras = w.courses.filter((x) => x !== 'main').map((x) => ({ starter: ['starters', 'snacks'], dessert: ['desserts'], drink: ['drinks'], main: [] as string[] }[x]))
  const cheapestExtras = extras.reduce((s, cats) => s + Math.min(...pool.filter((d) => cats.includes(d.category)).map((d) => d.price), Infinity), 0)
  if (cheapestExtras === Infinity) return null // en önskad del av middagen saknas i menyn
  let turn = 0
  for (const diet of guests) {
    const ok = mains.filter((d) => (diet === 'vegan' ? isVegan(d) : diet === 'vegetarian' ? isVegetarian(d) : true))
    if (!ok.length) return null
    const affordable = ok.filter((d) => d.price + cheapestExtras <= share), from = affordable.length ? affordable : ok.slice(0, 1)
    const want = diet ? null : concepts.length ? concepts[turn++ % concepts.length] : null
    const used = (d: CatalogDish) => chosen.filter((x) => x.d.id === d.id).length
    const rank = (d: CatalogDish & { price: number }) => (want ? matchScore(d, want) * 10 : 0) - used(d) * 6 + (limit === Infinity ? (w.quality ? Math.min(d.price, 600) / 600 : 0) : d.price / Math.max(share, 1))
    const best = from.reduce((a, b) => (rank(b) > rank(a) ? b : a))
    for (const x of concepts) if (matchScore(best, x) >= 2) covered.add(x.key)
    chosen.push({ d: best, note: diet === 'vegan' ? 'vegansk' : diet === 'vegetarian' ? 'vegetarisk' : null })
  }
  let total = chosen.reduce((s, x) => s + x.d.price, 0)
  for (const cats of extras) for (let i = 0; i < party; i++) {
    const options = pool.filter((d) => cats.includes(d.category) && (guests[i] === 'vegan' ? isVegan(d) || cats[0] === 'drinks' : guests[i] === 'vegetarian' ? isVegetarian(d) || ['drinks', 'desserts'].includes(cats[0]) : true)).sort((a, b) => a.price - b.price)
    if (!options.length) return null
    const left = limit - total, fits = options.filter((d) => d.price <= left / Math.max(1, party - i))
    const d = fits.length ? fits[Math.min(fits.length - 1, i % Math.max(1, fits.length))] : options[0]
    chosen.push({ d, note: guests[i] && cats[0] === 'starters' ? (guests[i] === 'vegan' ? 'vegansk' : 'vegetarisk') : null }); total += d.price
  }
  if (total > limit + 0.5) return null
  const lines = new Map<string, Line>()
  for (const { d, note } of chosen) { const key = d.id + (note ?? ''), have = lines.get(key); if (have) have.quantity++; else lines.set(key, line(d, 1, note)) }
  return { lines: [...lines.values()], total, covered }
}

const byRestaurant = (dishes: CatalogDish[]) => { const m = new Map<string, CatalogDish[]>(); for (const d of dishes) (m.get(d.restaurant_id) ?? m.set(d.restaurant_id, []).get(d.restaurant_id)!).push(d); return m }
const WORST: Verification[] = ['verified_by_restaurant', 'imported_website', 'uploaded_by_user', 'needs_verification', 'outdated']
export function freshness(menu: CatalogDish[]): { verification: Verification; updated: string; source_url: string | null } {
  const worst = menu.reduce((a, b) => (WORST.indexOf(b.verification) > WORST.indexOf(a.verification) ? b : a))
  return { verification: worst.verification, updated: worst.prices_verified_at ?? worst.content_updated_at, source_url: worst.source_url }
}
export function caveatsFor(r: Restaurant, menu: CatalogDish[], w: Wishes): string[] {
  const out: string[] = [], v = freshness(menu).verification
  if (v === 'outdated' || v === 'needs_verification') out.push(`Menyn är markerad ”${VERIFICATION[v]}”: priserna kan ha ändrats.`)
  else if (v === 'uploaded_by_user') out.push('Menyn är uppladdad av en användare och inte bekräftad av restaurangen.')
  if (menu.some((d) => d.price_estimated)) out.push('Priser märkta ≈ är uppskattade.')
  if (w.day !== null) { const week = parseHours(r.opening_hours); if (!week?.[w.day]) out.push(`Öppettider saknas: kontrollera att det är öppet på ${DAY_NAMES[w.day]}.`) }
  if (w.atmosphere.length && !r.atmosphere.length) out.push('Vi saknar uppgifter om stämningen här.')
  return out
}

const DRINKS: Record<DrinkKind, [string, RegExp]> = {
  cocktail: ['cocktails', /cocktail|\bdrink(s|ar)?\b|aperiti|spritz|negroni|martini|margarita|mojito|\bsour\b|old fashioned|gin.{0,5}tonic/],
  wine: ['vin', /\bvin(er)?\b|\bwine|rott|vitt|rose|mousserande|champagne|cava|prosecco|riesling|chardonnay|pinot|chianti|rioja/],
  any: ['drycker', /cocktail|\bdrink(s|ar)?\b|aperiti|spritz|negroni|martini|margarita|\bvin(er)?\b|\bwine|rott|vitt|mousserande|cava|prosecco|\bol\b|\bfatol|\bbeer|lager|\bipa\b|pilsner/],
  beer: ['öl', /\b(fat|flask)?ol\b|\bbeer|lager|\bipa\b|\bale\b|pilsner|stout|\bapa\b/],
}
// Rubrikerna i inlästa menyer hamnar ibland fel ("Pepsi" under vitt vin), så dryckens eget namn går före rubriken.
const SOFT = /alkoholfri|mocktail|\bvirgin\b|\blask\b|\bflaska\b|\bpepsi|\bcola\b|\bsprite\b|\bfanta\b|juice|vatten|ramlosa|\bloka\b|\blattol|\b0[.,]\d ?%|kaffe|espresso(?! martini)|\bte\b|smakis|trocadero/
const BEER = /\bbirra\b|\bbeer|lager|\bipa\b|\bapa\b|\bale\b|pilsner|stout|\b(fat|flask|mellan|stark)?ol\b|carlsberg|heineken|kronenb|menabrea|mariestad|guinness|cid(er|re)|\bhof\b|peroni|moretti|corona/
const SPIRIT = /\bgrappa|whisk|\bvodka$|\bgin$|\bcognac|calvados|\brom$|\brum$|\bamaro|\bavec|snaps|akvavit|tequila$|ballantine|jameson|bacardi/
function isDrink(d: CatalogDish, kind: DrinkKind): boolean {
  const name = fold(d.name), section = fold(d.section ?? '')
  if (SOFT.test(name) || /alkoholfri(?!tt ?\/)|mocktail/.test(section) || SPIRIT.test(name.replace(/ [\d.,]+ ?(%|cl).*$/, ''))) return false
  if (BEER.test(name) && !/cocktail|martini|spritz|sour/.test(name)) return kind === 'beer' || kind === 'any'
  return DRINKS[kind][1].test(name) || (kind !== 'beer' && DRINKS[kind][1].test(section))
}
const SHARED = /tapas|\bmeze|pintxo|raciones|smaratter|small plates/
const sharesPlates = (r: Restaurant, menu: CatalogDish[], mid: number) => SHARED.test(fold(r.name)) || (mid < 130 && r.cuisines.some((c) => c === 'spanish' || c === 'greek'))
  || menu.filter((d) => SHARED.test(fold(d.section ?? ''))).length >= menu.length * 0.2
const small = (d: CatalogDish) => !forDinner(d) || (d.price ?? 99) < 60
const withBonus = (d: CatalogDish, w: Wishes) => { if (!w.with?.length) return 0; const text = fold(`${d.name} ${d.description ?? ''}`); return (w.with.filter((x) => text.includes(x)).length / w.with.length) * 2 }

const FREE = /\b(pris(et)?|kostnad(en)?|budget(en)?|pengar(na)?)\b[^.!?]{0,12}\bspelar?\b[^.!?]{0,14}\broll\b|spelar ingen roll vad det kostar|oavsett pris|far kosta vad det|kosta vad det vill/
const BEST = /riktigt (bra|god|gott|goda|fin|fint)|\bbasta?\b|\bfinaste\b|\bgrym(t|ma)?\b|\bhyllad|\bprisbelont|\bprisad|\bmichelin|\bfine ?dining|\blyx|\bunna (oss|mig)|\bvarldsklass|\bfin mat|\bfyller \d|\bfirar?\b|\bhogsta kvalitet|\bbra (kott|sushi|pizza|burgare|steak|fisk)/
/** Hur väl platsen har det gästen frågar efter. Källans omdöme väger, och den som saknar något av det hamnar efter. */
export function featuresFor(r: Restaurant, w: Wishes): { hits: Feature[]; points: number } {
  const wanted = w.features ?? [], hits = wanted.flatMap((k) => r.venue_features?.find((f) => f.kind === k) ?? [])
  return { hits, points: hits.reduce((s, f) => s + f.weight, 0) - (wanted.length - hits.length) * 6 }
}
const sentence = (f: Feature) => (f.note ? `${f.note} (${f.source_name})` : `${FEATURES[f.kind]?.[0] ?? f.kind} enligt ${f.source_name}`)
/** Uteserveringar och takbarer som stänger för säsongen är inget att föreslå i januari utan att säga det. */
const offSeason = (now: Date) => { const m = Number(now.toLocaleDateString('en-US', { month: 'numeric', timeZone: 'Europe/Stockholm' })); return m < 5 || m > 9 }
const SEASONAL = 'Har bara öppet under sommarsäsongen, så räkna inte med att det är öppet nu.'
/** Ställen som väljs för platsens skull. Drycker med priser visas när menyn har dem, annars sägs det. */
export function rankPlaces(catalog: Catalog, w: Wishes, at?: { lat: number; lng: number } | null, limit = 3, now = new Date()): Pick[] {
  const here = placeAt(w.near) ?? at ?? null, menus = byRestaurant(catalog.dishes), cold = offSeason(now), [what] = DRINKS[w.drinks ?? 'any'], max = w.max_dish ?? perPersonLimit(w), seen = new Set<string>()
  return catalog.restaurants.flatMap((r) => {
    if (w.exclude.includes(r.id) || (w.district && r.district !== w.district) || (w.restaurants.length && !w.restaurants.includes(r.id))) return []
    const km = here ? distanceKm(here, r) : null; if (w.near && (km ?? 99) > NEAR_KM) return []
    const { hits, points } = featuresFor(r, w), week = parseHours(r.opening_hours)
    if (w.features?.length ? !hits.length : !r.venue_features?.some((f) => f.kind === 'cocktails')) return []
    if (w.day !== null && week && servesDinner(week, w.day) === false) return []
    const menu = menus.get(r.id) ?? [], closed = cold && (r.venue_features ?? []).some((f) => f.seasonal)
    const list = !w.drinks ? [] : menu.filter((d) => d.category === 'drinks' && forDinner(d) && priced(d) && d.price! >= (w.drinks === 'cocktail' ? 90 : w.drinks === 'wine' ? 60 : 45) && d.price! <= (max ?? 250) && isDrink(d, w.drinks!)).sort((a, b) => a.price! - b.price!)
    const lines = w.drinks !== 'any' ? list.slice(0, 4) : (['cocktail', 'wine', 'beer'] as DrinkKind[]).flatMap((k) => list.filter((d) => isDrink(d, k) && (k !== 'cocktail' || d.price! >= 100)).slice(0, 2)).filter((d, i, all) => all.indexOf(d) === i).slice(0, 4)
    const caveats = [closed ? SEASONAL : null, w.drinks && !lines.length ? `Vi saknar ${what} med priser här. Se restaurangens webbplats.` : null, lines.length ? caveatsFor(r, menu, { ...w, atmosphere: [], day: null })[0] : null,
      w.day !== null && !week?.[w.day] ? `Öppettider saknas: kontrollera att det är öppet på ${DAY_NAMES[w.day]}.` : null].filter((x): x is string => !!x)
    const reasons = (hits.length ? hits : r.venue_features!.filter((f) => f.kind === 'cocktails')).map(sentence)
    if (km !== null) reasons.push(`${km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace('.', ',')} km`} ${here && 'from' in here ? `från ${here.from}` : 'bort'}`)
    const base = hits.length ? points : r.venue_features!.find((f) => f.kind === 'cocktails')!.weight
    // Det gästen kommer för går först; att vi har priserna avgör mellan ställen som är nästan lika bra.
    const score = base + (lines.length ? 1.5 : 0) - (closed ? 12 : 0) - Math.min(km ?? 0, 10) * 0.3
    return [{ score, pick: { restaurant_id: r.id, slug: r.slug, name: r.name, reasons, caveats, lines: lines.map((d) => line(d, 1, null)), kind: 'options' as const, party: Math.max(1, w.party ?? 1), total: null, per_person: null,
      ...(menu.length ? freshness(menu) : { verification: 'needs_verification' as const, updated: '', source_url: null }) } }]
  }).sort((a, b) => b.score - a.score || a.pick.name.localeCompare(b.pick.name)).filter(({ pick }) => { const k = fold(pick.name); return !seen.has(k) && !!seen.add(k) }).slice(0, limit).map((x) => x.pick)
}
/** Restaurangens starkaste utmärkelse för det gästen är sugen på. En som gäller just rätten väger tyngre än en allmän. */
export function awardFor(r: Restaurant, w: Wishes): { award: Accolade; points: number } | null {
  const wants = [...w.concepts, ...w.cuisines]
  const all = (r.accolades ?? []).filter((a) => !w.michelin || /michelin/i.test(a.label)).filter((a) => !a.kinds.length || !wants.length || a.kinds.some((k) => wants.includes(k)))
    .map((award) => ({ award, points: award.weight * (wants.length ? (award.kinds.length ? 1 : 0.4) : award.kinds.length ? 0.7 : 1) }))
  return all.length ? all.reduce((a, b) => (b.points > a.points ? b : a)) : null
}
const awardText = (a: Accolade) => `${a.label} ${a.year}`
/** Prisade restauranger som passar men vars meny vi saknar. De visas utan rätter och priser. */
function awardedWithoutMenu(catalog: Catalog, w: Wishes, at?: { lat: number; lng: number } | null): Pick[] {
  if (w.restaurants.length || w.vegetarians || w.vegans || w.drinks) return []
  const menus = menuedIn(catalog), here = placeAt(w.near) ?? at ?? null, seen = new Set<string>()
  return catalog.restaurants.flatMap((r) => { const x = menus.has(r.id) || w.exclude.includes(r.id) ? null : awardFor(r, w); return x ? [{ r, ...x }] : [] })
    .filter(({ r, award, points }) => points >= 4 && (!w.concepts.length || award.kinds.some((k) => w.concepts.includes(k))) && (!w.cuisines.length || w.cuisines.some((c) => r.cuisines.includes(c) || award.kinds.includes(c)))
      && (!w.district || r.district === w.district) && (!w.near || (distanceKm(here!, r) ?? 99) <= NEAR_KM) && !(w.day !== null && servesDinner(parseHours(r.opening_hours) ?? [], w.day) === false && parseHours(r.opening_hours)))
    .sort((a, b) => b.points - a.points).filter(({ r }) => { const k = fold(r.name); return !seen.has(k) && !!seen.add(k) })
    .map(({ r, award }) => ({ restaurant_id: r.id, slug: r.slug, name: r.name, reasons: [awardText(award)], caveats: ['Vi saknar menyn med priser här, så jag kan inte säga vad det kostar. Se restaurangens webbplats.'], lines: [], kind: 'options', party: Math.max(1, w.party ?? 1), total: null, per_person: null, verification: 'needs_verification', updated: '', source_url: null }))
}
const SUSHI = /sushi|\bmaki|nigiri|sashimi|\bpoke|\b\d+ (bitar|pieces|pcs)\b/
export function rank(catalog: Catalog, w: Wishes, at?: { lat: number; lng: number } | null, limit = 3, now = new Date()): Pick[] {
  const here: { lat: number; lng: number; from?: string } | null = placeAt(w.near) ?? at ?? null
  const menus = byRestaurant(catalog.dishes), concepts = conceptsByKey(w.concepts), without = conceptsByKey(w.without ?? []), party = Math.max(1, w.party ?? 1, w.vegetarians + w.vegans)
  const results: { pick: Pick; score: number }[] = [], exact = new Set<string>(), close = new Set<string>()
  for (const r of catalog.restaurants) {
    // Thaikrogar med sushi på menyn ska inte föreslå sushi till den som vill äta thai.
    const noSushi = w.cuisines.length > 0 && !concepts.length && !w.cuisines.some((x) => /sushi|japanese|asian/.test(x))
    const menu = without.length || noSushi ? menus.get(r.id)?.filter((d) => !without.some((x) => matchScore(d, x) >= 2) && !(noSushi && SUSHI.test(fold(`${d.section ?? ''} ${d.name}`)))) : menus.get(r.id)
    if (!menu?.length || w.exclude.includes(r.id) || (w.restaurants.length && !w.restaurants.includes(r.id))) continue
    if (w.cuisines.length && !w.cuisines.some((x) => r.cuisines.includes(x))) continue
    if (w.district && r.district !== w.district) continue
    const week = parseHours(r.opening_hours)
    if (w.day !== null && week && servesDinner(week, w.day) === false) continue
    const place = w.features?.length ? featuresFor(r, w) : null
    if (place && !place.hits.length) continue
    let score = (r.rating ?? 0) * 0.6 - WORST.indexOf(freshness(menu).verification) * 0.4
    const reasons: string[] = place?.hits.map(sentence) ?? []
    if (place) score += place.points * 1.5
    const honor = awardFor(r, w)
    if (w.michelin && !honor && !w.restaurants.length) continue
    if (honor) { if (w.quality) score += honor.points * 3; reasons.push(awardText(honor.award)) }
    const vibes = w.atmosphere.filter((a) => r.atmosphere.includes(a))
    score += vibes.length * 3
    if (vibes.length) reasons.push(`Stämning: ${vibes.map((v) => ATMOSPHERES[v][0].toLowerCase()).join(', ')}`)
    if (w.cuisines.length) reasons.push(w.cuisines.filter((x) => r.cuisines.includes(x)).map(cuisineLabel).join(', '))
    const km = here ? distanceKm(here, r) : null
    if (km !== null && km <= NEAR_KM) close.add(r.id)
    if (km !== null) { score -= Math.min(km, 10) * 0.3; reasons.push(`${km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace('.', ',')} km`} ${here!.from ? `från ${here!.from}` : 'bort'}`) }
    if (r.rating) reasons.push(`Betyg ${String(r.rating).replace('.', ',')} (${r.rating_source})`)
    const veg = menu.filter((d) => isMain(d) && isVegetarian(d))
    const base = { restaurant_id: r.id, slug: r.slug, name: r.name, caveats: [...(place && offSeason(now) && r.venue_features?.some((f) => f.seasonal) ? [SEASONAL] : []), ...caveatsFor(r, menu, w)], party, ...freshness(menu) }

    if (w.drinks) {
      const [what] = DRINKS[w.drinks], floor = w.drinks === 'cocktail' ? 90 : w.drinks === 'wine' ? 60 : 30
      const list = menu.filter((d) => d.category === 'drinks' && forDinner(d) && priced(d) && d.price >= floor && d.price <= (w.max_dish ?? perPersonLimit(w) ?? 250) && isDrink(d, w.drinks!)).sort((a, b) => a.price! - b.price!)
      if (!list.length) continue
      results.push({ score: score + Math.min(list.length, 12) * 0.5, pick: { ...base, kind: 'options', reasons: [...reasons, `${list.length} ${what} i menyn`], lines: list.slice(0, 4).map((d) => line(d, 1, null)), total: null, per_person: null } })
      continue
    }
    if (w.intent === 'dish' || w.intent === 'value') {
      const vegOnly = w.vegans > 0 ? isVegan : w.vegetarians > 0 ? isVegetarian : null
      const hits = menu.filter((d) => w.intent !== 'value' || (forDinner(d) && (d.price ?? 0) >= 70)).filter((d) => isMain(d) || concepts.length).map((d) => ({ d, s: concepts.length ? Math.max(...concepts.map((x) => (isWholeDish(d, x) ? matchScore(d, x) : 0))) : 2 }))
        // Den som vill ha en köttbit menar inte råbiff eller tataki som förrätt.
        .filter(({ d }) => !['starters', 'snacks', 'sides'].includes(d.category) || !w.concepts.some((k) => k === 'steak' || k === 'meat'))
        .filter(({ d, s }) => s >= 2 && (!vegOnly || vegOnly(d)) && (w.max_dish === null || (d.price !== null && d.price <= w.max_dish)))
        .map((h) => ({ ...h, s: h.s + withBonus(h.d, w) }))
        // Lunchpriser, barnportioner, lösa bitar och tillbehör kommer sist, även när de är billigast.
        .sort((a, b) => Number(small(a.d)) - Number(small(b.d)) || b.s - a.s || (w.quality && w.max_dish === null ? Math.min(b.d.price ?? 0, 700) - Math.min(a.d.price ?? 0, 700) : (a.d.price ?? 1e9) - (b.d.price ?? 1e9)))
      if (!hits.length) continue
      const full = w.with?.length ? hits.filter((h) => withBonus(h.d, w) === 2) : []
      if (full.length) { hits.splice(0, hits.length, ...full); exact.add(r.id) }
      if (!concepts.length) { const mains = hits.filter((h) => isMain(h.d) && !/starter|forratt|tapas|snacks/.test(fold(h.d.section ?? '')) && (h.d.price ?? 0) >= 90); if (mains.length) hits.splice(0, hits.length, ...mains) }
      if (!small(hits[0].d)) { const meals = hits.filter((h) => !((h.d.price ?? 99) < 60)); if (meals.length) hits.splice(0, hits.length, ...meals) }
      const prices = hits.map((h) => h.d.price).filter((p): p is number => p !== null), mid = median(prices)
      if (w.intent === 'value') {
        // Tapas och meze: man behöver flera rätter, så priset per rätt säger inget om vad middagen kostar.
        if (mid === null || (!concepts.length && sharesPlates(r, menu, mid))) continue
        score = -mid / 25 + (concepts.length ? hits[0].s : 0)
        reasons.push(`Mittpriset för ${concepts[0]?.label.toLowerCase() ?? 'en huvudrätt'} är ${kr(mid)}`)
        const byWeight = hits.filter((h) => h.d.portion_grams && h.d.price)
        if (byWeight.length) reasons.push(`Portionsvikt anges för ${byWeight.length} av ${hits.length} rätter`)
      } else {
        score += hits[0].s * 3 + Math.min(hits.length, 5) * 0.5 - (w.cheap ? (hits[0].d.price ?? 400) / 20 : 0)
        const what = concepts[0]?.label.toLowerCase().concat(exact.has(r.id) ? ` med ${w.with!.join(' ')}` : '') ?? (w.vegans ? 'veganska rätter' : 'vegetariska rätter')
        reasons.push(`${hits.length} ${hits.length === 1 ? 'träff' : 'träffar'} på ${what}${w.max_dish ? ` till högst ${kr(w.max_dish)}` : ''}`)
      }
      results.push({ score, pick: { ...base, kind: 'options', reasons, lines: hits.slice(0, 4).map((h) => line(h.d, 1, [isVegan(h.d) ? 'vegansk' : isVegetarian(h.d) ? 'vegetarisk' : null, isLunch(h.d) ? 'endast lunch' : null].filter(Boolean).join(', ') || null)), total: null, per_person: null } })
      continue
    }
    const dinner = composeDinner(menu, w)
    if (!dinner) continue
    if (w.atmosphere.includes('bar') && w.courses.includes('drink') && !dinner.lines.some((l) => { const d = menu.find((x) => x.id === l.dish_id); return d?.category === 'drinks' && l.price! >= 90 })) score -= 5 // bara öl eller sprit per centiliter
    score += concepts.length ? (dinner.covered.size / concepts.length) * 6 : 0
    // Den som avsätter 500 kr vill sällan ha en middag för 120.
    const share = perPersonLimit(w); if (share && !w.cheap) score -= Math.max(0, 0.6 - dinner.total / party / share) * 8
    // "Billigt" ska märkas, och den som vill ha riktigt fin mat ska inte få det billigaste stället.
    if (w.cheap) score -= dinner.total / party / 20
    else if (w.quality && !share) score += Math.min(dinner.total / party, 330) / 60
    if (concepts.length && !dinner.covered.size) continue
    const names = concepts.filter((x) => dinner.covered.has(x.key)).map((x) => x.label.toLowerCase())
    if (names.length) reasons.push(`Har ${names.join(' och ')}`)
    if (w.vegetarians || w.vegans) { reasons.push(`${veg.length} ${veg.length === 1 ? 'huvudrätt märkt som vegetarisk' : 'huvudrätter märkta som vegetariska'}`); score += Math.min(veg.length, 4) * 0.4 }
    results.push({ score, pick: { ...base, kind: 'dinner', reasons, lines: dinner.lines, total: dinner.total, per_person: dinner.total / party } })
  }
  // Samma kedja eller samma meny visas en gång, och den som har precis det gästen beskrev går först.
  const seen = new Set<string>()
  return results.sort((a, b) => Number(close.has(b.pick.restaurant_id)) - Number(close.has(a.pick.restaurant_id)) || Number(exact.has(b.pick.restaurant_id)) - Number(exact.has(a.pick.restaurant_id)) || b.score - a.score || a.pick.name.localeCompare(b.pick.name)).filter(({ pick }) => {
    const keys = [fold(pick.name), pick.lines.map((l) => `${fold(l.name)}${l.price}`).sort().join('|')], repeat = !w.restaurants.length && keys.some((k) => seen.has(k))
    keys.forEach((k) => seen.add(k)); return !repeat
  }).slice(0, limit).map((x) => x.pick)
}

export function compareMenus(catalog: Catalog, ids: string[]): CompareRow[] {
  const menus = byRestaurant(catalog.dishes)
  return ids.flatMap((id) => {
    const r = catalog.restaurants.find((x) => x.id === id), menu = menus.get(id)
    if (!r || !menu) return []
    const mains = menu.filter((d) => isMain(d)), prices = mains.map((d) => d.price).filter((p): p is number => p !== null)
    return [{ slug: r.slug, name: r.name, dishes: menu.length, main_median: median(prices), main_from: prices.length ? Math.min(...prices) : null, main_to: prices.length ? Math.max(...prices) : null,
      vegetarian: menu.filter((d) => d.category !== 'drinks' && isVegetarian(d)).length, cuisines: r.cuisines.map(cuisineLabel) }]
  })
}

export function describe(w: Wishes): string {
  const parts: string[] = [], limit = perPersonLimit(w)
  if (w.party) parts.push(`${w.party} ${w.party === 1 ? 'person' : 'personer'}`)
  if (w.cuisines.some((x) => !w.concepts.includes(x))) parts.push(w.cuisines.filter((x) => !w.concepts.includes(x)).map((x) => cuisineLabel(x).toLowerCase()).join(' eller '))
  if (w.concepts.length) parts.push(conceptsByKey(w.concepts).map((x) => x.label.toLowerCase()).join(' och ') + (w.with?.length ? ` med ${w.with.join(' ')}` : ''))
  if (w.drinks) parts.push(DRINKS[w.drinks][0])
  if (w.intent !== 'dinner' && (w.vegetarians || w.vegans)) parts.push(w.vegans ? 'veganskt' : 'vegetariskt')
  else if (w.vegetarians) parts.push(`${w.vegetarians} vegetarian${w.vegetarians > 1 ? 'er' : ''}`)
  if (w.vegans && w.intent === 'dinner') parts.push(`${w.vegans} vegan${w.vegans > 1 ? 'er' : ''}`)
  if (w.max_dish) parts.push(`högst ${kr(w.max_dish)} per rätt`)
  if (limit && w.intent === 'dinner') parts.push(w.total ? `högst ${kr(w.total)} totalt` : `högst ${kr(limit)} per person`)
  if (w.atmosphere.length) parts.push(w.atmosphere.map((x) => ATMOSPHERES[x][0].toLowerCase()).join(', '))
  if (w.features?.length) parts.push(w.features.map((x) => (FEATURES[x]?.[0] ?? x).toLowerCase()).join(' och '))
  if (w.district) parts.push(w.district)
  if (w.quality && !parts.length) parts.push('hög kvalitet')
  if (w.near) parts.push(w.near === 'city' ? 'nära city' : `nära ${placeAt(w.near)?.from ?? w.near}`)
  if (w.day !== null) parts.push(DAY_NAMES[w.day])
  return parts.join(', ')
}

export const remember = (w: Wishes, picks: Pick[]): Wishes => {
  const costs = picks.flatMap((p) => (p.per_person !== null ? [p.per_person] : p.lines.map((l) => l.price).filter((x): x is number => x !== null)))
  return { ...w, exclude: [], last: picks.length ? { ids: picks.map((p) => p.restaurant_id), cheapest: costs.length ? Math.min(...costs) : null } : w.last }
}

/** Det databasen behöver för att välja vilka menyer som ska läsas för de här önskemålen. */
export function searchFor(w: Wishes, here?: { lat: number; lng: number } | null) {
  const known = new Set(CONCEPTS.map(([, x]) => x.key)), at = placeAt(w.near) ?? here ?? null, concepts = conceptsByKey(w.concepts)
  return {
    // Egna sökord är sparade utan å, ä och ö: låt de bokstäverna matcha vad som helst.
    p_terms: concepts.flatMap((x) => (known.has(x.key) ? x.terms : [x.key.replace(/[aoe]/g, '_')])), p_categories: [...new Set(concepts.flatMap((x) => x.categories ?? []))],
    p_with: (w.with ?? []).map((x) => x.replace(/[aoe]/g, '_')), p_bar: !!w.drinks || w.atmosphere.includes('bar') || w.courses.includes('drink'),
    p_features: w.features ?? [], p_cuisines: w.cuisines, p_exclude: w.exclude, p_district: w.district, p_vegetarian: w.vegetarians > 0, p_vegan: w.vegans > 0,
    p_max: w.max_dish ?? perPersonLimit(w), p_value: w.intent === 'value' || !!w.cheap, p_lat: at?.lat ?? null, p_lng: at?.lng ?? null,
  }
}
/** Så många drycker per restaurang som svaret behöver. */
export const drinksFor = (w: Wishes) => (w.drinks ? 90 : w.intent === 'compare' ? 0 : w.courses.includes('drink') || w.atmosphere.includes('bar') ? 25 : 0)

/** Svarar helt utifrån databasen, utan språkmodell. */
/** Ordet efter "sugen på", "vill ha" eller "vill äta", om det inte är ett vardagsord som "mat" eller "middag". */
function cravingIn(message: string): string | null {
  const words = message.match(/[\p{L}\d'-]+/gu) ?? [], start = fold(words.join(' ')).match(/^(.*?)\b(sugen pa|sugna pa|vill (?:garna )?(?:ha|ata)|hitta|finns)\b/)
  if (!start) return null
  const from = start[0].split(' ').length
  for (const word of words.slice(from, from + 5)) {
    const f = fold(word)
    if (/^(for|till|pa|i|med|som|dar|och|max|under|hogst|nara|vid|en person)$/.test(f)) return null
    if (f.length > 3 && !isEveryday(f) && !/^(kott|dessert|restaurang\w*|stalle\w*|vegetarisk\w*|vegansk\w*|trivsam\w*|romantisk\w*|livlig\w*|lugn\w*|uteserv\w*|avslappna\w*|elegant\w*|barn\w*|drycke?r?|cocktail\w*|vin\w*)$/.test(f)) return word
  }
  return null
}
export function answerWithRules(message: string, before: Wishes | null, catalog: Catalog, here?: { lat: number; lng: number } | null, now = new Date()): Answer {
  const w = understand(message, before, catalog.restaurants, now, catalog.names ?? catalog.dishes, menuedIn(catalog)), notes: string[] = []
  const faith = fold(message).match(/\b(halal|kosher)/)?.[1]
  if (faith) notes.push(`Vi har ingen säker uppgift om vilka restauranger som serverar ${faith}. Fråga restaurangen innan ni bokar.`)
  const done = (text: string, picks: Pick[] = [], comparison: CompareRow[] = []): Answer => ({ text, picks, comparison, notes, wishes: remember(w, picks), engine: 'rules' })
  if (/^(stort )?(tack|tackar|toppen|perfekt|super|grymt|ok|okej)( sa mycket| for hjalpen)?[ !.]*$/.test(fold(message).trim())) return done('Varsågod. Säg till om du vill ha fler förslag.')
  if (!menuedIn(catalog).size) return done('Det finns inga publicerade menyer i THE TABLE än, så jag kan inte rekommendera något. Jag gissar aldrig på rätter eller priser.')
  if (w.allergies.length) notes.push(`Du nämnde ${w.allergies.map((a) => (a === 'nöt' ? 'nötter' : a)).join(', ')}. Menyerna anger sällan alla allergener, så fråga alltid restaurangen innan ni beställer.`)
  if (w.intent === 'compare') {
    const rows = compareMenus(catalog, w.restaurants)
    if (rows.length < 2) return done('Skriv namnen på minst två restauranger som har en meny hos oss, till exempel ”Jämför menyerna på …”.')
    const cheap = rows.filter((r) => r.main_median !== null).sort((a, b) => a.main_median! - b.main_median!)[0], veg = [...rows].sort((a, b) => b.vegetarian - a.vegetarian)[0]
    w.last = { ids: w.restaurants, cheapest: null }
    return done([cheap && `${cheap.name} har lägst mittpris på huvudrätterna, ${kr(cheap.main_median!)}.`, veg.vegetarian ? `${veg.name} har flest rätter märkta som vegetariska (${veg.vegetarian}).` : 'Ingen av menyerna märker ut vegetariska rätter.'].filter(Boolean).join(' '), [], rows)
  }
  if (w.restaurants.length && !w.restaurants.some((id) => menuedIn(catalog).has(id))) {
    const names = [...new Set(catalog.restaurants.filter((r) => w.restaurants.includes(r.id)).map((r) => r.name))]
    w.restaurants = []
    return done(`Vi har ingen meny för ${names.slice(0, 3).join(', ')} än, så jag kan inte säga något om rätter eller priser där. Du hittar kontaktuppgifter under Restauranger.`)
  }
  if (w.intent === 'place') {
    let places = rankPlaces(catalog, w, here, 3, now), asked = describe(w)
    if (!places.length && !w.exclude.length && (w.district || w.near)) { places = rankPlaces(catalog, { ...w, district: null, near: null }, here, 3, now); if (places.length) notes.push(`Vi känner inte till något sådant ställe ${w.district ? `i ${w.district}` : `nära ${placeAt(w.near)?.from ?? 'platsen'}`}, så jag sökte i hela Stockholm.`) }
    // Bra cocktails finns även på ställen som ingen guide har skrivit om: fyll på ur menyerna.
    if (places.length < 3 && w.drinks && (w.features ?? ['cocktails']).every((k) => k === 'cocktails')) places = [...places, ...rank(catalog, { ...w, intent: 'dish', features: [], drinks: w.drinks === 'any' ? 'cocktail' : w.drinks }, here, 6, now).filter((p) => !places.some((x) => x.restaurant_id === p.restaurant_id))].slice(0, 3)
    if (!places.length) return done(w.exclude.length ? `Jag känner inte till fler ställen som passar (${asked}).` : `Vi har inga uppgifter om ställen med det här: ${asked}.`)
    const [first, ...rest] = places, found = featuresFor(catalog.restaurants.find((r) => r.id === first.restaurant_id)!, w).hits
    const missing = (w.features ?? []).filter((k) => !found.some((f) => f.kind === k)).map((k) => FEATURES[k][0].toLowerCase())
    if (missing.length) notes.push(`Vi har ingen uppgift om ${missing.join(' eller ')} på ${first.name}.`)
    const why = first.reasons[0].replace(/ \([^)]*\)$/, '')
    return done(`${w.drinks ? `För något att dricka${w.features?.length ? ` med ${w.features.map((k) => ({ view: 'utsikt', rooftop: 'takläge', waterfront: 'vattnet intill', outdoor: 'uteservering', garden: 'grönska', cocktails: 'riktigt bra cocktails', music: 'musik' }[k] ?? k)).join(' och ')}` : ''} väljer jag ${first.name}` : `Jag väljer ${first.name}`}: ${why[0].toLowerCase() + why.slice(1)}.${rest.length ? ` ${rest.map((p) => p.name).join(' och ')} är också bra val.` : ''}`, places)
  }
  // Säg ifrån när gästen nämner en rätt som inte finns, i stället för att föreslå något annat.
  const unknown = !w.concepts.length && !w.cuisines.length && !w.vegetarians && !w.vegans && !w.features?.length ? cravingIn(message) : null
  if (unknown) return done(`Jag hittar inget med ”${unknown}” i menyerna vi har. Är du sugen på något annat?`)
  let known = describe(w)
  if (!known && w.allergies.length) return done('Det kan jag inte svara säkert på: få menyer märker ut allergener, och jag vill inte gissa. Säg vad du är sugen på så visar jag rätter, och fråga sedan restaurangen.')
  if (!known && !w.restaurants.length && w.intent !== 'value') return done('Berätta lite mer: vad är ni sugna på, hur många är ni och vad får det kosta per person?')
  let picks = rank(catalog, w, here, 3, now)
  if (w.quality && !w.features?.length) {
    const missing = awardedWithoutMenu(catalog, w, here), points = (p: Pick) => { const r = catalog.restaurants.find((x) => x.id === p.restaurant_id), x = r && awardFor(r, w); return x ? x.points : 0 }
    const budget = perPersonLimit(w) ?? w.max_dish
    if (missing.length && budget) notes.push(`${missing[0].name} är också värd att känna till (${missing[0].reasons[0]}), men vi saknar priserna där och kan inte lova att det ryms i budgeten.`)
    else if (missing.length) {
      // Minst ett förslag ska ha riktiga rätter och priser, om något sådant passar.
      const all = [...missing, ...picks].sort((a, b) => points(b) - points(a)), three = all.slice(0, 3)
      if (picks.length && !three.some((p) => p.lines.length)) three[2] = picks[0]
      picks = three
    }
    const best = picks[0]
    if (best && points(best) && w.concepts.length && !awardFor(catalog.restaurants.find((r) => r.id === best.restaurant_id)!, w)!.award.kinds.length) notes.push(`Utmärkelsen gäller hela restaurangen, inte just ${conceptsByKey(w.concepts).map((x) => x.label.toLowerCase()).join(' och ')}.`)
    if (best && points(best)) return done(`${best.name} är mitt första val${w.concepts.length ? ` för ${conceptsByKey(w.concepts).map((x) => x.label.toLowerCase()).join(' och ')}` : ''}: ${best.reasons.find((x) => catalog.restaurants.find((r) => r.id === best.restaurant_id)?.accolades?.some((a) => awardText(a) === x))}.${best.per_person !== null ? ` Det blir ${kr(best.per_person)} per person.` : ''}${budget ? ` Budgeten är ${w.max_dish ? `högst ${kr(w.max_dish)} per rätt` : `högst ${kr(budget)} per person`}.` : ''}`, picks)
    if (picks.length) notes.push('Ingen av de här har en utmärkelse i de guider vi använder. Jag har gått på meny och pris.')
  }
  if (!picks.length && w.exclude.length) return done(`Jag hittar inga fler restauranger som passar (${known}).`)
  if (!picks.length && w.concepts.length && (perPersonLimit(w) || w.max_dish)) {
    // Rätten finns, men inte för pengarna: visa vad den faktiskt kostar hellre än något annat.
    const over = rank(catalog, { ...w, intent: 'dish', per_person: null, total: null, max_dish: null }, here, 100)
      .map((p) => ({ ...p, lines: [...p.lines].sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9)) })).filter((p) => p.lines[0].price !== null).sort((a, b) => a.lines[0].price! - b.lines[0].price!)
    if (over.length) {
      const what = conceptsByKey(w.concepts).map((x) => x.label.toLowerCase()).join(' eller '), max = w.max_dish ?? perPersonLimit(w)!, first = over[0].lines[0]
      if (first.price! > max) return done(`Ingen meny har ${what} för högst ${kr(max)}. Billigast är ${first.name} på ${over[0].name} för ${kr(first.price!)}.`, over.slice(0, 3))
    }
  }
  if (!picks.length && w.concepts.length + w.cuisines.length > 0 && !rank(catalog, { ...NO_WISHES, intent: 'dish', concepts: w.concepts, cuisines: w.cuisines }, here).length) {
    // Rätten eller köket finns inte i någon meny. Säg det, och peka på krogar av rätt sort utan att lova något om deras meny.
    const what = [...conceptsByKey(w.concepts).map((x) => x.label.toLowerCase()), ...(w.concepts.length ? [] : w.cuisines.map((c) => `${cuisineLabel(c).toLowerCase().replace(/skt$/, 'sk')} mat`))].join(' eller ')
    const center = placeAt(w.near) ?? here ?? CITY, menus = menuedIn(catalog), kinds = [...w.concepts, ...w.cuisines, ...w.concepts.flatMap((k) => (k === 'sushi' ? ['japanese'] : []))]
    const maybe = catalog.restaurants.filter((r) => !menus.has(r.id) && r.cuisines.some((c) => kinds.includes(c)) && (!w.district || r.district === w.district)).sort((a, b) => (distanceKm(center, a) ?? 1e9) - (distanceKm(center, b) ?? 1e9)).slice(0, 3)
    return done(`Ingen av de ${menus.size} menyer vi har innehåller ${what}.${maybe.length ? ` ${maybe.map((r) => r.name).join(', ')} har det köket enligt kartdata, men deras menyer och priser saknas hos oss.` : ''}`)
  }
  if (!picks.length) {
    // Bara stadsdelen får släppas, och då sägs det. Rätt, kök, kost och budget byts aldrig ut mot något annat.
    if (w.district) { const patch = { ...w, district: null }; picks = rank(catalog, patch, here); if (picks.length) { known = describe(patch); notes.push(`Ingen meny i ${w.district} passade, så jag sökte i hela Stockholm.`) } }
    if (!picks.length) return done(`Ingen meny vi har uppfyller det här: ${known}. Prova en högre budget eller ett annat kök.${w.vegetarians || w.vegans ? ' Jag räknar bara rätter som menyn själv märker som vegetariska eller veganska.' : ''}`)
  }
  // Mat och utsikt: ställen som har platsen men vars meny vi saknar nämns utan priser.
  if (w.features?.length && !w.concepts.length && !w.cuisines.length && !w.vegetarians && !w.vegans) { const more = rankPlaces(catalog, { ...w, drinks: null }, here, 6, now).filter((p) => !menuedIn(catalog).has(p.restaurant_id)).slice(0, 2); if (more.length) notes.push(`${more.map((p) => p.name).join(' och ')} har också ${w.features.map((k) => (FEATURES[k]?.[0] ?? k).toLowerCase()).join(' och ')}, men vi saknar menyn där.`) }
  const top = picks[0]
  if (w.intent === 'value') { notes.push('Jag jämför priser. De flesta menyer anger inte portionsstorlek, så mängden mat går inte att jämföra säkert.'); return done(`Lägst prisnivå har ${top.name}.${known ? ` Sökt på: ${known}.` : ''}`, picks) }
  if (w.intent === 'dish') return done(`${top.name} passar bäst${known ? ` för ${known}` : ''}. ”Bäst” betyder här närmast det du beskrev och lägst pris; smaken kan jag inte bedöma.${w.with?.length && !top.reasons.some((x) => x.includes(' med ')) ? ` Ingen av rätterna nämner ${w.with.join(' ')}.` : ''}`, picks)
  if (!w.courses.includes('drink')) notes.push('Dryck är inte inräknad.')
  return done(`Jag föreslår ${top.name}: ${kr(top.per_person!)} per person${top.party > 1 ? `, ${kr(top.total!)} totalt` : ''}.${known ? ` Jag utgick från: ${known}.` : ''}`, picks)
}
