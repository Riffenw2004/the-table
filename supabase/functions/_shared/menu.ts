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
export function readPrice(raw: string): PriceHit | null {
  // "Lägg till kyckling (35kr) (V) 159": tillägget inom parentes är inte rättens pris när priset står efter.
  const line = raw.replace(/\(\s*\+?\s*\d{1,3}\s*(?:kr|:-|:–|sek)\s*\)(?=\s*(?:\([^)\d]*\)\s*)*\d{2,4}\s*(?:kr|:-|:–)?\s*$)/i, ' ')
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
  // Står beskrivningen och priset på samma rad under namnet, vinner den metod som prövar hela uppställningen.
  const whole = parseLayouts(text)
  if (whole && whole.confidence >= 1.5 && whole.dishes.length >= 6 && whole.layout === 'name/desc$') return whole.dishes
  const lines = text.replace(/&nbsp;?/g, ' ').replace(/&amp;?/g, '&').split(/\r?\n/).map((l) => l.replace(/[\u00ad\u200b-\u200d\ufeff]/g, '').replace(/[\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim()).filter((l) => l && l.length < 500)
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

/** Hur en meny är uppställd. "$" är priset, "/" radbrytning. */
export type Layout = 'name$/desc' | 'name/desc$' | 'name/desc/$' | 'name/$/desc' | '$/name/desc'
const NUMBERED = /^(?:(?:[Nn]r\.? ?)?[A-Za-z]{0,2}\d{1,3}\s?[.):]\s*(?=\p{L})|\d{1,3}\s+(?=\p{Lu}{2}))/u
/** Positivt: raden läses som ett rättnamn. Negativt: som en beskrivning. */
export function nameLikeness(line: string): number {
  const bare = line.replace(NUMBERED, ''), commas = (bare.match(/,/g) ?? []).length, words = bare.split(' ').length
  return (NUMBERED.test(line) ? 2.5 : 0) + (isShout(bare) && bare.length > 3 ? 1.5 : 0) + (words <= 4 ? 1 : words <= 7 ? 0 : -1) - Math.min(commas, 3) * 1.2 - (/^\p{Ll}/u.test(bare) ? 1.5 : 0) - (/[.!]$/.test(bare) ? 1 : 0)
    - (/^(serveras|served|med|with|innehåller|topped|välj|inkl)\b/i.test(bare) ? 2 : 0) - (/^\(.*\)$/.test(bare) ? 2 : 0)
}
interface Raw { name: string; desc: string[]; hit: PriceHit; section: string | null; sectionCategory: Category | null }
/**
 * Prövar alla uppställningar på hela menyn och väljer den där namnen mest liknar namn och beskrivningarna beskrivningar.
 * confidence är avståndet till näst bästa uppställning per rätt; under ungefär 0,5 är valet osäkert.
 * forced: uppställningen är redan känd, t.ex. för att en människa läst källan.
 */
export function parseLayouts(text: string, forced?: Layout): { layout: Layout; confidence: number; dishes: DraftDish[] } | null {
  const lines = text.replace(/&nbsp;?/g, ' ').replace(/&amp;?/g, '&').split(/\r?\n/).map((l) => l.replace(/[\u00ad\u200b-\u200d\ufeff]/g, '').replace(/[.…]{4,}|(?:\. ){3,}/g, ' ').replace(/\s+/g, ' ').trim()).filter((l) => l && l.length < 500 && !/^(?:pris|price|★ ?\S+|populär|nyhet|favorit|ny!?)\s*:?$/i.test(l))
  const blocks: Block[] = [{ section: null, sectionCategory: null, tokens: [] }]
  for (const line of lines) {
    const here = blocks.at(-1)!
    if (skip(line)) { if (here.tokens.length) blocks.push({ ...here, tokens: [] }); continue }
    const hit = readPrice(line)
    if (!hit && line.length <= 40 && !/[,.]/.test(line.replace(/\.$/, '')) && !NUMBERED.test(line) && headingCategory(line) && looksLikeHeading(line)) { blocks.push({ section: line.replace(/^[\s–—*-]+|[\s–—*.:-]+$/g, ''), sectionCategory: headingCategory(line), tokens: [] }); continue }
    here.tokens.push({ text: hit ? hit.rest.replace(/^(?:sek|kr|pris|från|price)\.?:?$/i, '') : line, hit })
  }
  const whole = readBlocks(blocks, forced); if (whole) return whole
  // Sidan blandar två uppställningar, t.ex. mat med beskrivning och dryck på en rad: läs varje sort för sig.
  const share = (b: Block) => { const h = b.tokens.filter((x) => x.hit); return h.filter((x) => x.text.length > 1).length / Math.max(h.length, 1) }
  const parts = [blocks.filter((b) => share(b) >= 0.5), blocks.filter((b) => share(b) < 0.5)].map((x) => readBlocks(x)).filter((x) => x !== null).sort((a, b) => b.dishes.length - a.dishes.length)
  if (!parts.length) return null
  const sure = parts.filter((x, i) => i === 0 || x.confidence >= 0.6)
  return { layout: sure[0].layout, confidence: sure[0].confidence, dishes: sure.flatMap((x) => x.dishes) }
}

type Block = { section: string | null; sectionCategory: Category | null; tokens: { text: string; hit: PriceHit | null }[] }

/** Hör ett ensamt pris till raderna före (+) eller efter (−)? Avgörs av var priserna står intill rubriker och i sidans början och slut. */
function priceSide(blocks: Block[]): number {
  let after = 0, before = 0
  const pair = (a?: string, b?: string) => a !== undefined && b !== undefined && nameLikeness(a) - nameLikeness(b) > 1.5
  const used = blocks.filter((b) => b.tokens.some((x) => x.hit))
  used.forEach((b, i) => {
    const first = b.tokens.findIndex((x) => x.hit), last = b.tokens.findLastIndex((x) => x.hit)
    if (first === 0 && b.section) before++
    if (last === b.tokens.length - 1 && i < used.length - 1) after++
    if (first >= 2 && pair(b.tokens[first - 2].text, b.tokens[first - 1].text)) after++
    if (pair(b.tokens[last + 1]?.text, b.tokens[last + 2]?.text)) before++
  })
  return after + before ? ((after - before) / (after + before)) * Math.min(1, (after + before) / 2) : 0
}

function readBlocks(blocks: Block[], forced?: Layout): { layout: Layout; confidence: number; dishes: DraftDish[] } | null {
  const priced = blocks.flatMap((b) => b.tokens.filter((x) => x.hit)); if (priced.length < 3) return null
  const inline = priced.filter((x) => x.text.length > 1).length >= priced.length * 0.7, bare = priced.filter((x) => x.text.length > 1).length <= priced.length * 0.3
  if (!inline && !bare && !forced) return null
  const layouts: Layout[] = inline ? ['name$/desc', 'name/desc$'] : ['name/desc/$', 'name/$/desc', '$/name/desc']
  const side = bare ? priceSide(blocks) : 0
  // Texten mellan två priser delas upp olika beroende på uppställning. "loose" är rader som inte hör till någon rätt.
  const read = (layout: Layout) => {
    const dishes: Raw[] = []; let loose = 0
    for (const b of blocks) {
      let { section, sectionCategory } = b
      const at = b.tokens.flatMap((x, i) => (x.hit ? [i] : [])); if (!at.length) continue
      const head = b.tokens.slice(0, at[0]).map((x) => x.text), gaps = at.map((i, k) => b.tokens.slice(i + 1, at[k + 1] ?? b.tokens.length).map((x) => x.text))
      const push = (name: string, desc: string[], i: number) => dishes.push({ name, desc: desc.filter(Boolean), hit: b.tokens[at[i]].hit!, section, sectionCategory })
      // Före en rätt kan en egen rubrik stå, t.ex. "Lahmacun & Pide": två namnlika rader i följd.
      const lead = (g: string[]) => { while (g.length > 1 && nameLikeness(g[0]) > 0.5 && nameLikeness(g[1]) > 0.5 && !NUMBERED.test(g[0])) { section = g[0]; sectionCategory = headingCategory(g[0]) ?? sectionCategory; g = g.slice(1) } return g }
      if (layout === 'name$/desc') { loose += head.length; at.forEach((i, k) => push(b.tokens[i].text, gaps[k], k)) }
      else if (layout === 'name/desc$') { loose += gaps.at(-1)!.length; at.forEach((i, k) => { const g = lead(k ? gaps[k - 1] : head); push(g[0] ?? '', [...g.slice(1), b.tokens[i].text], k) }) }
      else if (layout === 'name/desc/$') { loose += gaps.at(-1)!.length; at.forEach((_, k) => { const g = lead(k ? gaps[k - 1] : head); push(g[0] ?? '', g.slice(1), k) }) }
      else if (layout === '$/name/desc') { loose += head.length; at.forEach((_, k) => push(gaps[k][0] ?? '', gaps[k].slice(1), k)) }
      else { loose += Math.max(0, head.length - 1); at.forEach((_, k) => push((k ? gaps[k - 1] : head).at(-1) ?? '', k === at.length - 1 ? gaps[k] : gaps[k].slice(0, -1), k)) }
    }
    const worth = dishes.reduce((sum, d) => sum + (d.name ? Math.max(-3, Math.min(3, nameLikeness(d.name))) : -4) - (d.desc.length ? Math.max(-3, Math.min(3, nameLikeness(d.desc[0]))) * 0.8 : 0) - Math.max(0, d.desc.length - 3), 0)
    return { layout, dishes, score: (worth - loose * 0.7) / dishes.length + (layout === 'name/desc/$' ? side : layout === '$/name/desc' ? -side : 0) }
  }
  const ranked = layouts.map(read).sort((a, b) => b.score - a.score), best = forced ? read(forced) : ranked[0]
  const plain = inline && !blocks.some((b) => b.tokens.some((x) => !x.hit)) // bara "namn pris", inget att välja på
  const dishes = best.dishes.flatMap((d): DraftDish[] => {
    const all = `${d.name} ${d.desc.join(' ')}`, name = d.name.replace(NUMBERED, '').replace(/\s*\((v\+?|ve|vg|veg\.?|l|g|gf|lf|n)(,\s*\w{1,2})*\)/gi, '').replace(/^[\s/•·*–—-]+|[\s./…·|–—:,-]+$/g, '').trim()
    if (name.length < 2 || !/\p{L}{2}/u.test(name)) return []
    let [title, description] = [name, d.desc.join(' ')]
    if (!description) { const cut = name.match(/^(.{3,60}?)(?:\s+[–—|-]\s+|:\s+)(.{8,})$/); if (cut) [, title, description] = cut }
    if (isShout(title) && title.length > 3) title = title[0] + title.slice(1).toLowerCase()
    const portion = all.match(/\b(\d{2,4})\s?(?:g|gr|gram)\b/i), drink = VINTAGE.test(name) || (DRINK.test(all) && (!d.sectionCategory || d.sectionCategory === 'mains'))
    const diet = dietOf(all)
    return [{ category: drink ? 'drinks' : categorize(title, d.section, d.sectionCategory), section: d.section, name: title.slice(0, 200), description: description || null, price: d.hit.price, price_note: d.hit.note, ingredients: [], allergens: readAllergens(all),
      vegetarian: diet.vegetarian ?? (['vegetarian', 'vegan'].includes(d.sectionCategory ?? '') || null), vegan: diet.vegan ?? (d.sectionCategory === 'vegan' || null), portion: portion?.[0] ?? null, portion_grams: portion ? Number(portion[1]) : null, issues: [] }]
  })
  return { layout: best.layout, confidence: plain || forced ? 3 : best.score - ranked[1].score, dishes }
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
/** whole: ta även med formulär, sidhuvud och sidfot. Beställningssidor lägger ofta hela menyn i ett formulär. */
export function htmlToText(html: string, whole = false): string {
  return decodeEntities(html.replace(/<!--[\s\S]*?-->/g, '').replace(whole ? /<(script|style|svg)\b[\s\S]*?<\/\1>/gi : /<(script|style|noscript|svg|template|nav|footer|form)\b[\s\S]*?<\/\1>/gi, '\n')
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

/** Menyer som sidan bär med sig som JSON och ritar upp i webbläsaren. Bara objekt som själva har både namn och pris läses. */
export function embeddedMenu(html: string): DraftDish[] {
  const out: DraftDish[] = [], seen = new Set<string>(), NAME = ['name', 'title', 'productName', 'itemName'], PRICE = ['price', 'unitPrice', 'basePrice', 'formattedPrice', 'priceText', 'amount']
  let foreign = false
  const str = (v: any): string | null => (typeof v === 'string' && v.trim() ? v : v && typeof v === 'object' ? str(v.sv ?? v['sv-SE'] ?? v.sv_SE ?? v.text ?? null) : null)
  const clean = (v: any) => { const s = str(v); return s ? decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : null }
  const amount = (v: any): number | null => {
    if (typeof v === 'number') return v > 0 ? v : null
    if (typeof v === 'string') { if (/[€$£]|eur|usd/i.test(v)) foreign = true; const m = v.replace(/\s/g, '').match(/^(?:SEK|kr)?(\d{1,5})(?:[.,](\d{1,2}))?(?:kr|SEK|:-|:–)?$/i); return m ? Number(`${m[1]}.${m[2] ?? 0}`) || null : null }
    if (v && typeof v === 'object' && !Array.isArray(v)) { const cur = v.currency ?? v.currencyCode; if (typeof cur === 'string' && cur !== 'SEK') foreign = true; return amount(v.amount ?? v.value ?? v.price ?? null) }
    return null
  }
  const walk = (node: any, section: string | null, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 40 || out.length > 800) return
    if (Array.isArray(node)) return node.forEach((n) => walk(n, section, depth + 1))
    const name = clean(NAME.map((k) => node[k]).find((v) => str(v))), price = PRICE.map((k) => amount(node[k])).find((p) => p !== null) ?? null
    if (typeof node.currency === 'string' && /^[A-Z]{3}$/.test(node.currency) && node.currency !== 'SEK') foreign = true
    if (name && price !== null && name.length > 1 && name.length < 120) {
      const key = `${name}|${price}|${section}`
      if (!seen.has(key)) {
        seen.add(key); const description = clean(node.description ?? node.desc ?? node.ingredients ?? null), diet = dietOf(`${name} ${description ?? ''}`)
        out.push({ category: categorize(name, section, section ? headingCategory(section) : null), section, name, description: description?.slice(0, 500) ?? null, price, price_note: null, ingredients: [], allergens: null, ...diet, portion: null, portion_grams: null, issues: [] })
      }
      return // tillval och storlekar under rätten är inte egna rätter
    }
    const here = name && name.length < 60 && Object.values(node).some(Array.isArray) ? name : section
    for (const v of Object.values(node)) walk(v, here, depth + 1)
  }
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/ld\+json/i.test(m[1]) || m[2].length < 200) continue
    let body = m[2].trim()
    // Next.js strömmar data som strängar: self.__next_f.push([1,"..."])
    const flight = body.match(/^self\.__next_f\.push\(\[\d+,("[\s\S]*")\]\)$/)
    if (flight) { try { body = JSON.parse(flight[1]) } catch { continue } const at = body.search(/[[{]/); body = at < 0 ? '' : body.slice(at) }
    else body = body.replace(/^(?:var |let |const )?[\w.$[\]"']+\s*=\s*/, '').replace(/;\s*$/, '')
    if (/^[[{]/.test(body)) { try { walk(JSON.parse(body), null, 0) } catch { /* inte ren JSON */ } }
  }
  if (foreign) return []
  // Vissa system anger öre.
  const prices = out.map((d) => d.price!).sort((a, b) => a - b), mid = prices[prices.length >> 1] ?? 0
  if (mid >= 2000 && prices.every((p) => p % 100 === 0)) for (const d of out) d.price = d.price! / 100
  return out.length >= 6 ? out : []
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
