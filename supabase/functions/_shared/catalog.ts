// Gemensamma typer och matchning av rätter mot det någon letar efter.
import { fold, type Category } from './menu.ts'

export type Verification = 'verified_by_restaurant' | 'imported_website' | 'uploaded_by_user' | 'needs_verification' | 'outdated'
export const VERIFICATION: Record<Verification, string> = {
  verified_by_restaurant: 'Verifierad av restaurangen', imported_website: 'Importerad från restaurangens webbplats',
  uploaded_by_user: 'Uppladdad av användare', needs_verification: 'Behöver verifieras', outdated: 'Inaktuell',
}
export interface CatalogDish {
  id: string; menu_id: string; restaurant_id: string; category: Category; section: string | null; name: string; description: string | null
  price: number | null; price_note: string | null; price_estimated: boolean; image_path: string | null
  ingredients: string[]; allergens: string[] | null; vegetarian: boolean | null; vegan: boolean | null
  portion: string | null; portion_grams: number | null; sort: number
  menu_name: string; source_url: string | null; content_updated_at: string; prices_verified_at: string | null; verification: Verification
  slug: string; restaurant_name: string; address: string | null; district: string | null; lat: number | null; lng: number | null
  rating: number | null; rating_source: string | null
}
export interface Restaurant {
  id: string; slug: string; name: string; character: string | null; atmosphere: string[]; cuisines: string[]; price_level: number | null
  address: string | null; district: string | null; lat: number | null; lng: number | null; opening_hours: string | null
  website: string | null; booking_url: string | null; rating: number | null; rating_source: string | null
}

export const CUISINES: Record<string, [string, RegExp]> = {
  italian: ['Italienskt', /\bitali|trattoria|osteria/], french: ['Franskt', /\bfransk|french|bistro\b|brasseri/], swedish: ['Svenskt', /\bsvensk|husman|swedish|nordisk/],
  japanese: ['Japanskt', /\bjapan|izakaya/], sushi: ['Sushi', /\bsushi/], indian: ['Indiskt', /\bindi(sk|an)/], thai: ['Thailändskt', /\bthai/], chinese: ['Kinesiskt', /\bkines|chinese/],
  korean: ['Koreanskt', /\bkorean/], vietnamese: ['Vietnamesiskt', /\bvietnam/], asian: ['Asiatiskt', /\basiat|asian/], mexican: ['Mexikanskt', /\bmexi/],
  spanish: ['Spanskt', /\bspansk|spanish|tapas/], greek: ['Grekiskt', /\bgrek|greek/], lebanese: ['Libanesiskt', /\blibanes|lebanese|meze/], middle_eastern: ['Mellanöstern', /mellanostern|middle.eastern/],
  turkish: ['Turkiskt', /\bturk/], american: ['Amerikanskt', /\bamerik|american/], steak_house: ['Steakhouse', /steak.?house|kottrestaurang/], burger: ['Burgare', /burgarrestaurang|hamburgerrestaurang/],
  pizza: ['Pizza', /\bpizzeria/], seafood: ['Fisk & skaldjur', /fiskrestaurang|skaldjursrestaurang/], vegetarian: ['Vegetariskt', /vegetarisk restaurang|gron restaurang/], international: ['Internationellt', /internationell/],
}
export const cuisineLabel = (key: string) => CUISINES[key]?.[0] ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
export const ATMOSPHERES: Record<string, [string, RegExp]> = {
  lively: ['Livligt', /liv(lig|at)|rorelse|\bliv och|fest|stoj|buzz|stamning och folk/], romantic: ['Romantiskt', /romant|dejt|date/], calm: ['Lugnt', /\blugn|tyst|stillsam/],
  cozy: ['Mysigt', /mysig|ombonad|hemtrevlig/], elegant: ['Elegant', /elegant|lyx|exklusiv|fint? stalle|finmiddag/], casual: ['Avslappnat', /avslapp|enkel|casual|kvarterskrog/],
  bar: ['Bar', /\bdrink(ar|en)?\b|cocktail|\bbar(en)?\b/], outdoor: ['Uteservering', /uteserver|terrass|sitta ute/],
}

export interface Concept { key: string; label: string; strong: RegExp; weak?: RegExp; categories?: Category[]; terms: string[] }
const c = (key: string, label: string, strong: RegExp, terms: string[], categories?: Category[], weak?: RegExp): Concept => ({ key, label, strong, terms, categories, weak })
const MEAT = /entrecote|ryggbiff|oxfile|flank ?steak|flankstek|\bsteaks?\b|rib ?eye|sirloin|bavette|tagliata|tournedos|cote de boeuf|onglet|hanger|biff\b|flat ?iron|t-?bone|striploin|luma|strip steak|chateaubriand/
// Ordningen spelar roll: det mest specifika först.
export const CONCEPTS: [RegExp, Concept][] = [
  [/chees\w* ?burg|ostburg/, c('cheeseburger', 'Cheeseburgare', /chees\w* ?burg|ostburg/, ['cheeseburg', 'cheese burg', 'ostburg', 'burg'], undefined, /burg(are|er)/)],
  [/burgare|burger/, c('burger', 'Burgare', /burg(are|er)/, ['burgare', 'burger'], ['burgers'])],
  [/steak|\bbiff|entrecote|oxfile|ryggbiff/, c('steak', 'Steak', MEAT, ['steak', 'entrec', 'ryggbiff', 'oxfil', 'flank', 'rib eye', 'ribeye', 'sirloin', 'bavette', 'tagliata', 'biff', 'boeuf', 'chateaubriand', 'tournedos'])],
  [/\bkott(?!bull|fri)|\bmeat\b/, c('meat', 'Kött', new RegExp(MEAT.source + '|lamm|flask|\\bpork|\\bbeef|\\bkalv|\\bveal|schnitzel|\\bhjort|\\bren(filet|stek)?\\b|\\bvilt|brisket|hogrev|\\boxkind'), ['steak', 'entrec', 'biff', 'oxfil', 'flank', 'lamm', 'fläsk', 'pork', 'beef', 'kalv', 'veal', 'köttbull', 'schnitzel', 'hjort', 'högrev', 'oxkind'], ['grill'])],
  [/pasta|spagh?etti|carbonara|tagliatelle|gnocchi|lasagne/, c('pasta', 'Pasta', /pasta|spagh?etti|tagliatell|rigaton|penne|linguin|pappardell|gnocchi|raviol|tortellin|carbonara|lasagn|bucatin|orecchiett|cacio e pepe|bolognes|mafald|casarecc|paccheri|tagliolin/, ['pasta', 'spaghetti', 'tagliatell', 'rigaton', 'penne', 'linguin', 'pappardell', 'gnocchi', 'raviol', 'tortellin', 'carbonara', 'lasagn', 'bucatin', 'tagliolin', 'cacio'], ['pasta'])],
  [/pizz/, c('pizza', 'Pizza', /pizz|margh?erit|calzone|napoletan|capricciosa/, ['pizza', 'margherita', 'margarita', 'calzone', 'capricciosa'], ['pizza'])],
  [/sushi|nigiri|sashimi|\bmaki/, c('sushi', 'Sushi', /sushi|nigiri|sashimi|\bmaki|uramaki|chirashi/, ['sushi', 'nigiri', 'sashimi', 'maki'], ['sushi'])],
  [/kottbull|meatball/, c('meatballs', 'Köttbullar', /kottbull|meatball/, ['köttbull', 'meatball'])],
  [/rabiff|tartar/, c('tartare', 'Råbiff', /rabiff|tartar/, ['råbiff', 'tartar'])],
  [/skagen/, c('skagen', 'Toast Skagen', /skagen/, ['skagen'])],
  [/schnitzel|\bsnitsel/, c('schnitzel', 'Schnitzel', /schnitzel|snitsel/, ['schnitzel', 'snitsel'])],
  [/risotto/, c('risotto', 'Risotto', /risott/, ['risott'])], [/\btaco/, c('tacos', 'Tacos', /\btaco/, ['taco'])], [/ramen/, c('ramen', 'Ramen', /ramen/, ['ramen'])],
  [/ostron|oyster/, c('oysters', 'Ostron', /ostron|oyster/, ['ostron', 'oyster'])], [/sallad|salad/, c('salad', 'Sallad', /sallad|salad|caesar/, ['sallad', 'salad', 'caesar'])],
  [/kyckling|chicken/, c('chicken', 'Kyckling', /kyckling|chicken|\bpollo|majskyckling/, ['kyckling', 'chicken', 'pollo'])], [/\blamm|\blamb/, c('lamb', 'Lamm', /lamm|\blamb/, ['lamm', 'lamb'])],
  [/skaldjur|seafood|\braek|\brak(or|a)\b/, c('shellfish', 'Skaldjur', /skaldjur|\brak(or|a)?\b|hummer|lobster|krabb|crab|mussl|mussel|ostron|oyster|havskraft|scampi|shrimp|prawn/, ['skaldjur', 'räk', 'hummer', 'lobster', 'krabb', 'mussl', 'ostron', 'havskräft', 'scampi', 'shrimp', 'prawn'], ['seafood'])],
  [/\bfisk|\bfish/, c('fish', 'Fisk', /fisk|\bfish|\blax|salmon|torsk|\bcod\b|roding|\bgos\b|tonfisk|tuna|piggvar|halleflundra|sill|stromming|havsabborre/, ['fisk', 'fish', 'lax', 'salmon', 'torsk', 'cod', 'röding', 'gös', 'tonfisk', 'tuna', 'piggvar', 'hälleflundra', 'sill', 'strömming'], ['seafood'])],
]
export function findConcepts(text: string): Concept[] {
  let left = fold(text); const out: Concept[] = []
  for (const [re, concept] of CONCEPTS) if (re.test(left)) { out.push(concept); left = left.replace(new RegExp(re.source, 'g'), ' ') }
  return out
}
/** Fritextsökning: kända rätter får sina synonymer, andra ord söks som de är. */
export function conceptFor(query: string): Concept | null {
  const known = findConcepts(query)[0]
  if (known) return known
  const q = query.trim(); if (q.length < 2) return null
  const words = fold(q).split(' ').filter((w) => w.length > 2)
  const re = new RegExp((words.length ? words : [fold(q)]).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*'))
  return { key: fold(q), label: q[0].toUpperCase() + q.slice(1), strong: re, terms: [q, ...q.split(/\s+/).filter((w) => w.length > 3)] }
}
/** 3 = rätten heter så, 2 = närliggande rätt eller rätt kategori, 1 = nämns i beskrivningen, 0 = ingen träff. */
export function matchScore(dish: Pick<CatalogDish, 'name' | 'description' | 'category'>, concept: Concept): number {
  if (dish.category === 'drinks') return 0
  const name = fold(dish.name)
  // Råbiff är inte en steak, och en pizza som heter "Cacio e pepe" är inte pasta.
  if ((concept.key === 'steak' && /rabiff|tartar/.test(name)) || (concept.key === 'pasta' && dish.category === 'pizza')) return 0
  if (concept.key === 'meat' && /kottbull|meatball|rabiff|tartar/.test(name)) return 2
  if (concept.strong.test(name)) return ['sides', 'desserts'].includes(dish.category) ? 1 : 3
  if (concept.categories?.includes(dish.category) || concept.weak?.test(name)) return 2
  return dish.description && concept.strong.test(fold(dish.description)) ? 1 : 0
}
export const isVegetarian = (d: Pick<CatalogDish, 'vegetarian' | 'vegan' | 'category'>) => d.vegetarian === true || d.vegan === true || d.category === 'vegetarian' || d.category === 'vegan'
export const isVegan = (d: Pick<CatalogDish, 'vegan' | 'category'>) => d.vegan === true || d.category === 'vegan'
export const MAIN_CATEGORIES: Category[] = ['mains', 'pasta', 'pizza', 'grill', 'seafood', 'sushi', 'burgers', 'vegetarian', 'vegan']
/** Huvudrätt: rätt kategori, men inte ostron, löjrom eller annat som menyn själv listar som förrätt eller tillbehör. */
export const isMain = (d: Pick<CatalogDish, 'category' | 'section'>) => MAIN_CATEGORIES.includes(d.category)
  && !/forratt|starter|antipast|smaratt|smaserv|gourmandis|ostrich|\blojrom|caviar|kaviar|cavial|\bostron|^(ra ?)?skaldjur$|\bra(w|h)? ?bar\b/.test(fold(d.section ?? ''))
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number | null; lng: number | null }): number | null {
  if (b.lat === null || b.lng === null) return null
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(x))
}
export const kr = (n: number) => `${Math.round(n).toLocaleString('sv-SE').replace(/[\u00a0\u202f]/g, ' ')} kr`
export const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null }
