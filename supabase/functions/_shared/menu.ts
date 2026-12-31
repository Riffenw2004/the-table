// Menydomänen: kategorier, tolkning av menytext och kontroll mot källan. Används av både appen och servern.

export const CATEGORIES = {
  snacks: 'Snacks & tilltugg', starters: 'Förrätter', mains: 'Huvudrätter', pasta: 'Pasta', pizza: 'Pizza',
  grill: 'Kött & grill', seafood: 'Fisk & skaldjur', sushi: 'Sushi', burgers: 'Burgare', vegetarian: 'Vegetariskt',
  vegan: 'Veganskt', sides: 'Tillbehör', set_menus: 'Menyer', desserts: 'Efterrätter', drinks: 'Dryck', other: 'Övrigt',
} as const
export type Category = keyof typeof CATEGORIES
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[]

export interface DraftDish {
  category: Category; section: string | null; name: string; description: string | null
  price: number | null; price_note: string | null; ingredients: string[]; allergens: string[] | null
  vegetarian: boolean | null; vegan: boolean | null; portion: string | null; portion_grams: number | null
  /** Vad granskaren behöver titta på. Tom lista = namn och pris återfanns i källan. */
  issues: string[]
}

export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`´]/g, "'").replace(/\s+/g, ' ').trim()

const HEADINGS: [RegExp, Category][] = [
  [/\b(wines?|vin(er)?)\b/, 'drinks'],
  [/\b(tillbehor|sides?|side dishes|contorni|saser)\b/, 'sides'],
  [/\b(snacks?|tilltugg|aptitretare|barsnacks|apero|smått)\b/, 'snacks'],
  [/\b(forratt(er)?|starters?|appetizers?|antipast[io]|entrees froides|hors d'oeuvres?|smaratter|sma ratter|mellanratter)\b/, 'starters'],
  [/\b(pasta|pastor|primi)\b/, 'pasta'], [/\b(pizz[ae]r?|pizzor)\b/, 'pizza'],
  [/\b(sushi|sashimi|maki|nigiri)\b/, 'sushi'], [/\b(burgare|hamburgare|burgers)\b/, 'burgers'],
  // "Vegan & vegetarian" säger bara att rätten är vegetarisk.
  [/\b(vegetarisk[at]?|vegetarian|vego|gront|verdure)\b/, 'vegetarian'], [/\b(vegansk[at]?|vegan)\b/, 'vegan'],
  [/\b(grill(at|en|ed)?|kott(ratter)?|meat|steaks|fran grillen|charkbricka)\b/, 'grill'],
  [/\b(fisk(ratter)?|skaldjur|seafood|fish|ostron|oysters?|kaviar|caviar|rahbar|raw bar)\b/, 'seafood'],
  [/\b(efterratt(er)?|dessert(s|er)?|dolci|sott|sweets?|glass|ostar|cheeses)\b|^ost\b/, 'desserts'],
  [/\b(dryck(er)?|drinks?|vin(er)?|wines?|vitt|rott|rose|ol|beers?|cocktails?|mousserande|champagne(?!-)|alkoholfritt|kaffe|coffee|avec|drinkar|bubbel|beverages?)\b/, 'drinks'],
  [/\b(avsmakningsmeny|\d-?ratters|set menus?|menyer|tasting menu|sallskapsmeny)\b/, 'set_menus'],
  [/\b(varmratt(er)?|huvudratt(er)?|mains|main courses?|secondi|klassiker|classics|varmt|husman(skost)?|sallader|salads|brunch|a la carte)\b|^(sallad|salad|main)$/, 'mains'],
]
const FILLER = /^(&|\/|\||-|–|och|and|the|our|vara|vart|fran|med|with|pa|av|i|a|la|carte|du|jour|dagens|to|for|att|dela)$/
/** En rubrik består nästan bara av rubrikord. "Parmesan cheese" och "Vegan Vanilla Shake" är rätter, inte rubriker. */
const looksLikeHeading = (line: string) => !/["“”«»(]|\d+ ?(g|gr|cl|kg)\b/i.test(line)
  && fold(line).split(/[\s/]+/).filter((w) => w && !FILLER.test(w) && !HEADINGS.some(([re]) => re.test(w))).length <= (/^\p{Ll}/u.test(line) ? 0 : 1)
const DIET: Category[] = ['vegetarian', 'vegan']
/** "Fisk & vegetariskt" gör inte fisken vegetarisk: en blandad rubrik räknas som den andra delen. */
export const headingCategory = (text: string): Category | null => {
  const hits = HEADINGS.filter(([re]) => re.test(fold(text))).map(([, c]) => c)
  return DIET.includes(hits[0]) ? hits.find((c) => c === 'seafood' || c === 'grill') ?? hits[0] : hits[0] ?? null
}

const NUM = String.raw`\d{1,2}[ .\u00a0]\d{3}|\d{2,5}`
const UNIT = String.raw`(?:kr\b|kronor\b|sek\b|:-|:–|;-|,-)`
const PRICE_WITH_UNIT = new RegExp(String.raw`(?:\bsek\s*)?(?<![\d,/])(${NUM})(?:[,.]00)?\s*${UNIT}`, 'gi')
const PRICE_AT_END = new RegExp(String.raw`(?:^|[\s.…·|–—-])((?:${NUM})(?:\s*[/|]\s*(?:${NUM}))*)\s*(?:${UNIT})?\s*$`, 'i')
/** "½ 235 1/1 315", "15g/595 30g/975", "1/2 450:- 1/1 750:-": storlek och pris i par, sist på raden. */
const SIZED = /(?:(?:½|\b1\/[12]|\b\d+ ?(?:g|cl|st))\s*\/?\s*\d{2,5}\s*(?::-|kr\b)?[\s,/]*){2,}$/i
const PER_WEIGHT = /(?:\/|per |pr )\s*(?:hg|100 ?g|kg|st\b|person|pers\b|pp\b)/i
const toNumber = (s: string) => Number(s.replace(/[ .\u00a0]/g, ''))

interface PriceHit { price: number | null; note: string | null; rest: string }
/** Hittar priset i en rad. Två priser (liten/stor) ger lägsta priset och en anteckning med båda. */
export function readPrice(line: string): PriceHit | null {
  const sized = line.match(SIZED)
  if (sized) {
    const values = [...sized[0].matchAll(/(?:½|1\/[12]|\d+ ?(?:g|cl|st))\s*\/?\s*(\d{2,5})/gi)].map((m) => Number(m[1])).filter((v) => v >= 10 && v < 20000)
    if (values.length > 1) return { price: Math.min(...values), note: sized[0].trim().replace(/[,/]$/, ''), rest: line.slice(0, sized.index).trim() }
  }
  // Vinlistor: "2022 Vernaccia, Toscana 195 650 940" är glas, karaff och flaska.
  const wine = line.match(/^((?:(?:19|20)\d\d|NV)\s\p{L}.*?)\s+(\d{2,4}(?:\s+\d{2,5}){1,3})$/u)
  if (wine) return { price: Math.min(...wine[2].split(/\s+/).map(Number)), note: wine[2], rest: wine[1].replace(/[\s,]+$/, '') }
  const withUnit = [...line.matchAll(PRICE_WITH_UNIT)]
  // Enda priset är ett tillägg ("+ 715:-"): rättens eget pris står inte här.
  if (withUnit.length && /\+\s*$/.test(line.slice(0, withUnit[0].index))) return null
  let values: number[], from: number
  const end = line.match(PRICE_AT_END)
  if (end) {
    values = end[1].split(/[/|]/).map((v) => toNumber(v.trim())); from = end.index! + end[0].indexOf(end[1])
    const earlier = withUnit.filter((m) => m.index! < from)
    if (earlier.length) { values = [...earlier.map((m) => toNumber(m[1])), ...values]; from = earlier[0].index! }
  } else if (withUnit.length) { values = withUnit.map((m) => toNumber(m[1])); from = withUnit[0].index! } else return null
  // "335:- med pommes +45:-": det efter plustecknet är ett tillägg, inte rättens pris.
  const plus = line.indexOf('+', from) > 0 && withUnit.length > 1 && withUnit[0].index! < line.indexOf('+', from)
  if (plus) values = values.slice(0, 1)
  values = values.filter((v) => v >= 10 && v < 20000)
  if (!values.length) return null
  const bare = !withUnit.length
  if (bare && values.some((v) => (v >= 1900 && v <= 2099))) return null // årtal, t.ex. en vinårgång
  if (bare && (Math.min(...values) < 20 || /\d\s*[-–]\s*\d{1,2}([.:]\d\d)?\s*$/.test(line))) return null // klockslag, gatunummer, antal
  if (bare && values.length === 2 && values.every((v) => v <= 31)) return null // datum, t.ex. 30/12
  const tail = line.slice(from).trim(), rest = line.slice(0, from).replace(/[\s.…·|–—:-]+$/, '').replace(new RegExp(`\\s+${values[0]}$`), '').trim() // samma pris två gånger
  // "TOAST SKAGEN .... 235 / stor 345", "råbiff 205, 1/1 295", "30 gr 395 / 60 gr 775": två storlekar.
  const two = values.length === 1 ? rest.match(/^(.*?)[\s.…]*?\b(\d{2,4})(?:\s*:-)?\s*[,/]\s*(?:stor|hel|liten|halv|1\/[12]|½|\d+ ?(?:g|gr|cl|st))$/i) : null
  if (two && +two[2] >= 20) return { price: Math.min(+two[2], values[0]), note: line.slice(two[1].length).replace(/^[\s.…]+/, '').replace(/\s+/g, ' '), rest: two[1].replace(/[\s.…·|–—:-]+$/, '').trim() }
  const noteworthy = plus || values.length > 1 || PER_WEIGHT.test(tail)
  return { price: Math.min(...values), note: noteworthy ? tail.replace(/\s+/g, ' ') : null, rest }
}

const VEGAN = /(\(v\+\)|\(ve\)|\(vg\)|\bvegansk\w*|\bvegan\b)/i, VEGETARIAN = /(\(v\)|\(veg\.?\)|\bvegetarisk\w*|\bvegetarian\b)/i
const CAN_BE = /(kan (fås|göras|serveras)|går att få|finns (även )?som|can be|available as|option|alternativ)[^.]*(vegan|vegetari)/i
const ALLERGENS: [string, RegExp][] = [
  ['gluten', /gluten/i], ['laktos', /laktos/i], ['mjölk', /mjölk(protein)?/i], ['ägg', /ägg/i], ['nötter', /nötter/i],
  ['skaldjur', /skaldjur|kräftdjur/i], ['fisk', /fisk/i], ['soja', /soja/i], ['sesam', /sesam/i], ['selleri', /selleri/i], ['senap', /senap/i], ['jordnötter', /jordnöt/i]]
/** Allergener läses bara när menyn uttryckligen skriver "innehåller" eller "allergener". */
export function readAllergens(text: string): string[] | null {
  const m = text.match(/(?:allergener?|innehåller|contains)\s*:?\s*([^.]+)/i)
  if (!m) return null
  const found = ALLERGENS.filter(([, re]) => re.test(m[1])).map(([n]) => n)
  return found.length ? found : null
}

export function dietOf(text: string): { vegetarian: boolean | null; vegan: boolean | null } {
  if (CAN_BE.test(text)) return { vegetarian: null, vegan: null }
  if (VEGAN.test(text)) return { vegetarian: true, vegan: true }
  return VEGETARIAN.test(text) ? { vegetarian: true, vegan: null } : { vegetarian: null, vegan: null }
}

const DISH_HINTS: [RegExp, Category][] = [
  [/\b(spaghetti|tagliatelle|rigatoni|penne|linguine|pappardelle|gnocchi|ravioli|tortellini|carbonara|lasagne|bucatini|orecchiette|pasta)\b/, 'pasta'],
  [/\b(pizza|margherita|calzone)\b/, 'pizza'], [/(burgare|burger)\b/, 'burgers'], [/\b(nigiri|sashimi|maki)\b/, 'sushi'],
]
const VINTAGE = /^(?:(?:19|20)\d\d|NV)\s\p{L}/u, DRINK = /\b(?:spritz|negroni|bellini|mimosa|gin (?:&|och|and) tonic|prosecco|ipa|lager)\b|\d ?cl\b.*%/iu
/** Placerar rätten: menyns rubrik styr, men en pasta under "Varmrätter" hamnar under Pasta. */
export function categorize(name: string, section: string | null, sectionCategory: Category | null): Category {
  if (sectionCategory && sectionCategory !== 'mains') return sectionCategory
  return DISH_HINTS.find(([re]) => re.test(fold(name)))?.[1] ?? sectionCategory ?? (section ? 'other' : 'mains')
}

const NOISE = /(cookie|öppettid|opening hours|boka bord|book a table|följ oss|follow us|instagram|facebook|©|copyright|integritetspolicy|privacy|nyhetsbrev|newsletter|högrisklivsmedel|kontakt|e-post|@|www\.|https?:|organisationsn|kåpavgift|\btel\b|telefon)/i
const isShout = (s: string) => /\p{L}/u.test(s) && s === s.toUpperCase()

/** Näringstabeller ("Per 100 g 1160 kJ") är inte rätter. */
const NUTRITION = /^per (100 ?g|portion)|\bk(cal|j)\b/i
const skip = (line: string) => NOISE.test(line) || (NUTRITION.test(line) && line.search(PRICE_WITH_UNIT) < 0)

/** Regelbaserad tolkning av menytext. Tar bara med det som står där; osäkra rader hoppas över eller flaggas. */
export function parseMenuText(text: string): DraftDish[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[\u00ad\u200b-\u200d\ufeff]/g, '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim()).filter((l) => l && l.length < 500)
  const dishes: DraftDish[] = []
  let section: string | null = null, sectionCategory: Category | null = null, pending: string[] = [], last = null as DraftDish | null
  const add = (name: string, description: string, hit: PriceHit): DraftDish | null => {
    // "Namn – beskrivning" eller "Namn, tillbehör ..." på samma rad.
    if (!description) {
      const long = name.length > 60 ? name.match(/^([^,]{3,40}?)\s+(med\s.+,.+)$/) ?? name.match(/^([^,]{3,60}),\s+(.+)$/) : null
      const cut = name.match(/^(.{3,60}?)(?:\s+[–—|-]\s+|[:;]\s+)(.{8,})$/) ?? long
      if (cut) [, name, description] = cut
    }
    const glass = name.match(/^(.{4,}?)\s+(gl|glas|\d+ ?cl)\.?$/i) // "Chablis 15cl 240:-"
    if (glass) { name = glass[1]; if (hit.note) hit.note = `${glass[2]} ${hit.note}` }
    const all = `${name} ${description}`
    const clean = name.replace(/\s*\((v\+?|ve|vg|veg\.?)\)/gi, '').replace(/^[\s/•·*–—-]+|[\s./…·|–—:,-]+$/g, '').trim()
    if (clean.length < 2 || !/\p{L}{2}/u.test(clean)) return last
    const portion = all.match(/\b(\d{2,4})\s?(?:g|gr|gram)\b/i)
    const dish: DraftDish = { category: VINTAGE.test(clean) || (DRINK.test(all) && (!sectionCategory || sectionCategory === 'mains')) ? 'drinks' : categorize(clean, section, sectionCategory), section, name: isShout(clean) && clean.length > 3 ? clean[0] + clean.slice(1).toLowerCase() : clean,
      description: description || null, price: hit.price, price_note: hit.note, ingredients: [], allergens: readAllergens(all), ...dietOf(all),
      portion: portion?.[0] ?? glass?.[2] ?? null, portion_grams: portion ? Number(portion[1]) : null, issues: [] }
    if (sectionCategory === 'vegan') dish.vegan = dish.vegetarian = true
    if (sectionCategory === 'vegetarian') dish.vegetarian = true
    dishes.push(dish)
    return dish
  }
  const isHeading = (line: string) => line.length <= 40 && !/[,.]/.test(line.replace(/\.$/, '')) && !!headingCategory(line) && looksLikeHeading(line) && (line.split(' ').length <= 4 || isShout(line))
  // Var står beskrivningen när priset har en egen rad? "Namn, pris, beskrivning" känns igen på att första rätten
  // efter en rubrik har en rad före priset medan de följande har två eller fler.
  const first: number[] = [], later: number[] = []
  let gap = 0, fresh = true
  for (const line of lines) {
    if (isHeading(line) || skip(line)) { gap = 0; fresh = true; continue }
    const hit = readPrice(line)
    if (hit && !hit.rest) { (fresh ? first : later).push(gap); fresh = false }
    gap = hit ? 0 : gap + 1
  }
  const share = (xs: number[], ok: (n: number) => boolean) => (xs.length ? xs.filter(ok).length / xs.length : 0)
  const describedAfter = share(first, (n) => n === 1) > 0.5 && share(later, (n) => n >= 2) > 0.5
  const nextIsBare = lines.map(() => false)
  for (let i = lines.length - 1, bare = false; i >= 0; i--) { nextIsBare[i] = bare; const hit = readPrice(lines[i]); if (hit) bare = !hit.rest; else if (isHeading(lines[i]) || skip(lines[i])) bare = false }

  const shouty = lines.filter(isShout).length > lines.length * 0.2
  // Rader som "Serveras med ... 395:-" eller "30g 795:-" har pris men inget namn: namnet står på raden ovanför.
  const nameless = /^(\(|serveras |served |\d+ ?(g|cl|st)$)/i
  let attached = null as DraftDish | null
  for (const [at, line] of lines.entries()) {
    if (skip(line)) { pending = []; last = null; continue }
    const hit = readPrice(line)
    if (hit) {
      if (hit.rest && nameless.test(hit.rest) && (pending.length || attached?.description)) {
        const name = pending.length ? pending.at(-1)! : attached!.description!
        if (!pending.length) attached!.description = null
        const size = /^\d+ ?(g|cl|st)$/i.test(hit.rest)
        const made = add(name, size ? '' : hit.rest.replace(/^\(|\)$/g, ''), hit); if (made && size) made.portion ??= hit.rest
        last = made; attached = null; pending = []; continue
      }
      attached = null
      if (hit.rest) { last = add(hit.rest, '', hit); pending = [] }
      else if (pending.length) { const [name, ...rest] = pending.slice(-3); last = add(name, rest.join(' '), hit); pending = []; if (!describedAfter) last = null }
      continue
    }
    if (isHeading(line)) { section = line.replace(/^[\s–—*-]+|[\s–—*.:-]+$/g, ''); sectionCategory = headingCategory(line); pending = []; last = null; continue }
    if (isShout(line) && !shouty && line.split(' ').length <= 3 && !/[,&]/.test(line)) { pending = [line]; last = null; continue } // troligen en rubrik vi inte känner igen
    if (last && !last.description && !pending.length && (describedAfter || !nextIsBare[at])) { // beskrivningen står under rätten
      last.description = line; attached = last
      const diet = dietOf(line); last.vegetarian ??= diet.vegetarian; last.vegan ??= diet.vegan; last.allergens ??= readAllergens(line)
      last = null; continue
    }
    pending.push(line); if (pending.length > 3) pending.shift()
    last = null
  }
  return dishes
}

/** Jämför varje rätt med källtexten. Det som inte går att hitta där flaggas, så att inget påhittat publiceras obemärkt. */
export function checkAgainstSource(dishes: DraftDish[], source: string | null): DraftDish[] {
  const seen = new Set<string>()
  const text = source ? fold(source).replace(/[^\p{L}\p{N}]+/gu, ' ') : null
  const numbers = new Set([...((source ?? '').match(/\d+/g) ?? []), ...((source ?? '').replace(/(\d)[ .\u00a0](\d{3})\b/g, '$1$2').match(/\d+/g) ?? [])])
  const lowercase = dishes.filter((d) => /^\p{Ll}/u.test(d.name)).length > dishes.length / 2 // hela menyn skrivs med gemener
  const prices = dishes.filter((d) => d.price && d.category !== 'drinks').map((d) => d.price!).sort((a, b) => a - b), high = Math.max(500, 3 * (prices[prices.length >> 1] ?? 500))
  return dishes.map((d) => {
    const issues: string[] = []
    if (text === null) issues.push('Läst från bild: jämför med originalet')
    else {
      const words = fold(d.name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
      if (!text.includes(words)) issues.push('Namnet finns inte ordagrant i källan')
      if (d.price !== null && !numbers.has(String(Math.floor(d.price)))) issues.push('Priset finns inte i källan')
      if (d.description) {
        const w = fold(d.description).replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter((x) => x.length > 3)
        if (w.length && w.filter((x) => text.includes(x)).length / w.length < 0.8) issues.push('Beskrivningen avviker från källan')
      }
    }
    if ((!lowercase && /^\p{Ll}/u.test(d.name)) || /^[^\p{L}\d½"“”'’¡¿]|^\d+([-/]\d+)? ?(st|kg|g|gr|cl|pers|bit(ar)?)(\b|\d)|\b\d{2,4}\s*[,/]|\.{3}|[&,(]$/iu.test(d.name)) issues.push('Namnet ser ofullständigt ut')
    if (d.price === null) issues.push('Pris saknas')
    else if (d.price > Math.min(high, 1500) && !['drinks', 'set_menus'].includes(d.category)) issues.push('Ovanligt högt pris')
    if (['desserts', 'sides', 'snacks'].includes(d.category) && (d.price ?? 0) > 220) issues.push('Kategorin kan vara fel')
    if (d.price_note) issues.push('Flera priser eller pris per enhet')
    const key = `${fold(d.name)}|${d.price}`
    if (seen.has(key)) issues.push('Dubblett')
    seen.add(key)
    return { ...d, issues }
  })
}

const BLOCK = 'p|div|li|ul|ol|tr|td|th|table|h[1-6]|section|article|header|footer|br|hr|dt|dd|dl|figure|figcaption|main|nav'
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aring: 'å', auml: 'ä', ouml: 'ö', Aring: 'Å', Auml: 'Ä', Ouml: 'Ö', eacute: 'é', egrave: 'è', ndash: '–', mdash: '—', rsquo: '’', hellip: '…' }
export const decodeEntities = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e: string) => {
  if (e[0] !== '#') return ENTITIES[e] ?? all
  const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
})
export function htmlToText(html: string): string {
  return decodeEntities(html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg|template|nav|footer|form)\b[\s\S]*?<\/\1>/gi, '\n')
    .replace(/[\r\n]+/g, ' ').replace(new RegExp(`</?(?:${BLOCK})\\b[^>]*>`, 'gi'), '\n').replace(/<[^>]+>/g, ''))
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')
}

/** Schema.org-menyer (JSON-LD) är restaurangens egen strukturerade data och behöver inte tolkas. */
export function jsonLdMenu(html: string): DraftDish[] {
  const out: DraftDish[] = []
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : v ? [v] : [])
  const item = (i: any, section: string | null) => {
    const offer = list(i.offers)[0], raw = offer?.price ?? offer?.priceSpecification?.price
    const price = raw === undefined ? null : Number(String(raw).replace(',', '.'))
    const name = decodeEntities(String(i.name ?? '')).trim()
    if (!name || (offer?.priceCurrency && offer.priceCurrency !== 'SEK')) return
    const diets = list(i.suitableForDiet).join(' ')
    const vegan = /Vegan/.test(diets) || null
    out.push({ category: categorize(name, section, section ? headingCategory(section) : null), section, name,
      description: i.description ? decodeEntities(String(i.description)).trim() : null, price: price && price > 0 ? price : null, price_note: null,
      ingredients: [], allergens: null, vegan, vegetarian: vegan || /Vegetarian/.test(diets) || null, portion: null, portion_grams: null, issues: [] })
  }
  const walk = (node: any, section: string | null) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach((n) => walk(n, section))
    const type = list(node['@type']).join()
    if (/MenuItem/.test(type)) return item(node, section)
    const here = /MenuSection/.test(type) && node.name ? String(node.name) : section
    for (const k of ['@graph', 'hasMenu', 'menu', 'hasMenuSection', 'hasMenuItem']) walk(node[k], here)
  }
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1]), null) } catch { /* trasig JSON-LD ignoreras */ }
  }
  return out
}

/** Regler för User-agent: * (och vår egen agent) i robots.txt. Längsta matchande regel vinner. */
export function robotsAllows(robots: string, path: string, agent = 'thetablebot'): boolean {
  const groups: { agents: string[]; rules: [boolean, string][] }[] = []
  let current: (typeof groups)[number] | null = null, open = false
  for (const raw of robots.split(/\r?\n/)) {
    const m = raw.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/)
    if (!m) continue
    const key = m[1].toLowerCase()
    if (key === 'user-agent') { if (!open) groups.push(current = { agents: [], rules: [] }); current!.agents.push(m[2].toLowerCase()); open = true }
    else if (current && (key === 'allow' || key === 'disallow')) { open = false; if (m[2]) current.rules.push([key === 'allow', m[2]]) }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.includes(a)))
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules)
  let best = -1, ok = true
  for (const [allow, pattern] of rules) {
    const re = new RegExp('^' + pattern.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$'))
    if (re.test(path) && (pattern.length > best || (pattern.length === best && allow))) { best = pattern.length; ok = allow }
  }
  return ok
}
