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
  accolades?: Accolade[]
  venue_features?: Feature[]
}
/** Utmärkelse från en namngiven guide. Tom kinds betyder att den gäller hela restaurangen. */
export interface Accolade { label: string; year: number; kinds: string[]; weight: number; source_url: string }

/** Något särskilt med platsen, till exempel utsikt, enligt en namngiven källa. Utan note finns uppgiften bara i kartdata. */
export interface Feature { kind: string; note: string | null; weight: number; seasonal: boolean; source_name: string; source_url: string }
export const FEATURES: Record<string, [string, RegExp]> = {
  view: ['Utsikt', /\butsikt|\bvyn?\b|\bvyer\b|panorama|skyline|\bview\b/], rooftop: ['Takbar', /\btakbar|takterrass|takrestaurang|\btakpark|roof ?top|sky ?bar|(uppe )?pa (ett |nagot )?tak(et)?\b/],
  waterfront: ['Vid vattnet', /(vid|intill|nara|pa) (vatten|vattnet|sjon|havet|kajen)\b|sjoutsikt|havsutsikt|sjonara|\bpa en brygga|\bbrygghang/], outdoor: ['Uteservering', /uteserver|uteplats|\bterrass|\bsitta ute|utomhus|\buteb(ar|arer)\b|\b(i|kvalls)sol(en)?\b/],
  garden: ['Trädgård och park', /\btradgard(en|ar)?\b|innergard|\bi (en |nagon )?park(en)?\b|gronska|lummig/], cocktails: ['Cocktails', /cocktail ?bar|(bra|god|goda|basta?|grym\w*|vassa|kreativa) (drink|cocktail)/],
  music: ['Livemusik och dj', /live ?musik|\bdj\b|\bdj:s\b|spelar live/],
}
export const SOURCED = 1 // vikt 1 är kartdata utan omdöme

export const CUISINES: Record<string, [string, RegExp]> = {
  italian: ['Italienskt', /\bitali|trattoria|osteria/], french: ['Franskt', /\bfransk|french|bistro\b|brasseri/], swedish: ['Svenskt', /\bsvensk|husman|swedish|nordisk/],
  japanese: ['Japanskt', /\bjapan|izakaya/], sushi: ['Sushi', /\bsushi/], indian: ['Indiskt', /\bindi(sk|an)/], thai: ['Thailändskt', /\bthai/], chinese: ['Kinesiskt', /\bkines|chinese/],
  korean: ['Koreanskt', /\bkorean/], vietnamese: ['Vietnamesiskt', /\bvietnam/], asian: ['Asiatiskt', /\basiat|asian/], mexican: ['Mexikanskt', /\bmexi/],
  spanish: ['Spanskt', /\bspansk|spanish|tapas/], greek: ['Grekiskt', /\bgrek|greek/], lebanese: ['Libanesiskt', /\blibanes|lebanese|meze/], middle_eastern: ['Mellanöstern', /mellanostern|middle.eastern/],
  turkish: ['Turkiskt', /\bturk/], american: ['Amerikanskt', /\bamerik|american/], steak_house: ['Steakhouse', /steak.?house|kottrestaurang/], burger: ['Burgare', /burgarrestaurang|hamburgerrestaurang/],
  pizza: ['Pizza', /\bpizzeria/], seafood: ['Fisk & skaldjur', /fiskrestaurang|skaldjursrestaurang/], vegetarian: ['Vegetariskt', /vegetarisk restaurang|gron restaurang/], international: ['Internationellt', /internationell/],
  kebab: ['Kebab & falafel', /kebabstalle|kebabhak/], ramen: ['Ramen', /ramenrestaurang|ramenstalle/], barbecue: ['Grill', /grillrestaurang|barbecue|\bbbq/], salad: ['Sallad', /salladsbar/], sandwich: ['Smörgåsar', /smorgasbar/],
  ethiopian: ['Etiopiskt', /\betiop|ethiopian/], persian: ['Persiskt', /\bpersisk|persian|iransk/], peruvian: ['Peruanskt', /\bperuan|peruvian/], german: ['Tyskt', /\btysk restaurang|tyskt kok/], pakistani: ['Pakistanskt', /\bpakistan/],
  african: ['Afrikanskt', /\bafrikansk|african/], latin_american: ['Latinamerikanskt', /latinamerik/], hawaiian: ['Poké', /\bpoke\b/], mediterranean: ['Medelhavskök', /medelhav|mediterran/],
}
export const cuisineLabel = (key: string) => CUISINES[key]?.[0] ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
export const ATMOSPHERES: Record<string, [string, RegExp]> = {
  lively: ['Livligt', /liv(lig|at)|rorelse|\bliv och|fest|stoj|buzz|stamning och folk/], romantic: ['Romantiskt', /romant|dejt|date/], calm: ['Lugnt', /\blugn|tyst|stillsam/],
  cozy: ['Mysigt', /mysig|ombonad|hemtrevlig/], elegant: ['Elegant', /elegant|lyx|exklusiv|fint? stalle|finmiddag/], casual: ['Avslappnat', /avslapp|enkel|casual|kvarterskrog/],
  bar: ['Bar', /\bdrink(ar|en)?\b|cocktail|\bbar(en)?\b/],
}

export interface Concept { key: string; label: string; strong: RegExp; weak?: RegExp; categories?: Category[]; terms: string[] }
const c = (key: string, label: string, strong: RegExp, terms: string[], categories?: Category[], weak?: RegExp): Concept => ({ key, label, strong, terms, categories, weak })
const MEAT = /entrecote|ryggbiff|oxfile|flank ?steak|flankstek|\bsteaks?\b|rib ?eye|sirloin|bavette|tagliata|tournedos|cote de boeuf|onglet|hanger|biff\b|flat ?iron|t-?bone|striploin|luma|strip steak|chateaubriand/
// Ordningen spelar roll: det mest specifika först.
export const CONCEPTS: [RegExp, Concept][] = [
  [/chees\w* ?burg|ostburg/, c('cheeseburger', 'Cheeseburgare', /chees\w* ?burg|ostburg/, ['cheeseburg', 'cheese burg', 'ostburg', 'burg'], undefined, /burg(are|er)/)],
  [/burgare|burger/, c('burger', 'Burgare', /burg(are|er)/, ['burgare', 'burger'], ['burgers'])],
  [/steak|rib ?eye|sirloin|flank|bavette|tournedos|\bbiff|entrecote|oxfile|ryggbiff/, c('steak', 'Steak', MEAT, ['steak', 'entrec', 'ryggbiff', 'oxfil', 'flank', 'rib eye', 'ribeye', 'sirloin', 'bavette', 'tagliata', 'biff', 'boeuf', 'chateaubriand', 'tournedos'])],
  [/\bkott(?!bull|fri)|\bmeat\b/, c('meat', 'Kött', new RegExp(MEAT.source + '|lamm|flask|\\bpork|\\bbeef|\\bkalv|\\bveal|schnitzel|\\bhjort|\\bren(filet|stek)?\\b|\\bvilt|brisket|hogrev|\\boxkind'), ['steak', 'entrec', 'biff', 'oxfil', 'flank', 'lamm', 'fläsk', 'pork', 'beef', 'kalv', 'veal', 'köttbull', 'schnitzel', 'hjort', 'högrev', 'oxkind'], ['grill'])],
  [/pasta|spagh?etti|carbonara|tagliatelle|gnocchi|lasagne/, c('pasta', 'Pasta', /pasta|spagh?etti|tagliatell|rigaton|penne|linguin|pappardell|gnocchi|raviol|tortellin|carbonara|lasagn|bucatin|orecchiett|cacio e pepe|bolognes|mafald|casarecc|paccheri|tagliolin/, ['pasta', 'spaghetti', 'tagliatell', 'rigaton', 'penne', 'linguin', 'pappardell', 'gnocchi', 'raviol', 'tortellin', 'carbonara', 'lasagn', 'bucatin', 'tagliolin', 'cacio'], ['pasta'])],
  [/pizz/, c('pizza', 'Pizza', /pizz|margh?erit|calzone|napoletan|capricciosa/, ['pizza', 'margherita', 'margarita', 'calzone', 'capricciosa'], ['pizza'])],
  [/sushi|nigiri|sashimi|\bmaki/, c('sushi', 'Sushi', /sushi|nigiri|sashimi|\bmaki|uramaki|chirashi|omakase/, ['sushi', 'nigiri', 'sashimi', 'maki', 'omakase'], ['sushi'])],
  [/kottbull|meatball/, c('meatballs', 'Köttbullar', /kottbull|meatball/, ['köttbull', 'meatball'])],
  [/rabiff|tartar/, c('tartare', 'Råbiff', /rabiff|tartar/, ['råbiff', 'tartar'])],
  [/skagen/, c('skagen', 'Toast Skagen', /skagen/, ['skagen'])],
  [/schnitzel|\bsnitsel/, c('schnitzel', 'Schnitzel', /schnitzel|snitsel/, ['schnitzel', 'snitsel'])],
  [/risotto/, c('risotto', 'Risotto', /risott/, ['risott'])], [/\btaco/, c('tacos', 'Tacos', /\btacos?\b(?! ?(sas|krydd|kott|pizza|sallad))/, ['taco'])], [/brunch/, c('brunch', 'Brunch', /brunch|shakshou?k|eggs? (benedict|royal|florentine)|agg benedict|french toast|pancakes|avocado toast|breakfast bowl/, ['brunch', 'shakshouka', 'shakshuka', 'benedict', 'french toast', 'pancakes', 'avocado toast', 'breakfast bowl'])], [/ramen/, c('ramen', 'Ramen', /ramen/, ['ramen'])],
  [/ostron|oyster/, c('oysters', 'Ostron', /ostron|oyster/, ['ostron', 'oyster'])], [/sallad|salad/, c('salad', 'Sallad', /sallad|salad|caesar/, ['sallad', 'salad', 'caesar'])],
  [/kyckling|chicken/, c('chicken', 'Kyckling', /kyckling|chicken|\bpollo|majskyckling/, ['kyckling', 'chicken', 'pollo'])], [/\blamm|\blamb/, c('lamb', 'Lamm', /lamm|\blamb/, ['lamm', 'lamb'])],
  [/lax|salmon/, c('salmon', 'Lax', /lax|salmon/, ['lax', 'salm'])],
  [/torsk|\bcod\b|codfish/, c('cod', 'Torsk', /torsk|\bcod\b|codfish/, ['torsk', 'cod'])],
  [/\broding|arctic char|salmerino/, c('char', 'Röding', /\broding|arctic char|salmerino/, ['röding', 'salmerino'])],
  [/tonfisk|\btuna|\btonno/, c('tuna', 'Tonfisk', /tonfisk|\btuna|\btonno/, ['tonfisk', 'tuna', 'tonno'])],
  [/\bsill|matjes|stromming|herring|\bs\.?o\.?s\b/, c('herring', 'Sill & strömming', /\bsill|matjes|stromming|herring|\bs\.?o\.?s\b/, ['sill', 'matjes', 'strömming', 'sos', 's.o.s'])],
  [/moules|mussl|mussel|vongole/, c('mussels', 'Musslor', /moules|mussl|mussel|vongole/, ['moules', 'mussl', 'mussel', 'vongole'])],
  [/hummer|lobster|aragosta/, c('lobster', 'Hummer', /hummer|lobster|aragosta/, ['hummer', 'lobster', 'aragosta'])],
  [/\brak(or|a|sallad)|scampi|shrimp|gamba|gamberi/, c('shrimp', 'Räkor', /\brak(or|a|sallad)|scampi|shrimp|gamba|gamberi/, ['räk', 'scampi', 'gamb'])],
  [/blackfisk|calamar|octopus/, c('calamari', 'Bläckfisk', /blackfisk|calamar|octopus/, ['bläckfisk', 'calamar'])],
  [/\bank(a|brost|lar)?\b|\bduck/, c('duck', 'Anka', /\bank(a|brost|lar)?\b|\bduck/, ['ank'])],
  [/\bhjort|\bren(inn|skav|filet|stek)|\balg|\bvilt|kronhjort/, c('game', 'Vilt', /\bhjort|\bren(inn|skav|filet|stek)|\balg|\bvilt|kronhjort/, ['hjort', 'ren', 'älg', 'vilt'])],
  [/kalvlever|calf.s liver/, c('liver', 'Kalvlever', /kalvlever|calf.s liver/, ['kalvlever'])],
  [/kroppkak/, c('dumplings', 'Kroppkakor', /kroppkak/, ['kroppkak'])],
  [/halloumi/, c('halloumi', 'Halloumi', /halloumi/, ['halloumi'])],
  [/kebab|doner/, c('kebab', 'Kebab', /kebab|doner/, ['kebab'])],
  [/dumpling|gyoza/, c('dumpling', 'Dumplings', /dumpling|gyoza/, ['dumpling', 'gyoza'])],
  [/\bcurry|tikka|masala|korma/, c('curry', 'Curry', /\bcurry|tikka|masala|korma/, ['curry', 'tikka', 'masala'])],
  [/tryffel(?!ar)|tartufo|truffle/, c('truffle', 'Tryffel', /tryffel(?!ar)|tartufo|truffle/, ['tryffel', 'tartufo', 'truffle'])],
  [/sopp(a|or)|\bsoup|zuppa/, c('soup', 'Soppa', /sopp(a|or)|\bsoup|zuppa/, ['sopp', 'soup'])],
  [/skaldjur|seafood|\braek|\brak(or|a)\b/, c('shellfish', 'Skaldjur', /skaldjur|\brak(or|a)?\b|hummer|lobster|krabb|crab|mussl|mussel|ostron|oyster|havskraft|scampi|shrimp|prawn/, ['skaldjur', 'räk', 'hummer', 'lobster', 'krabb', 'mussl', 'ostron', 'havskräft', 'scampi', 'shrimp', 'prawn'], ['seafood'])],
  [/\bfisk|\bfish/, c('fish', 'Fisk', /fisk|\bfish|\blax|salmon|torsk|\bcod\b|roding|\bgos\b|tonfisk|tuna|piggvar|halleflundra|sill|stromming|havsabborre/, ['fisk', 'fish', 'lax', 'salmon', 'torsk', 'cod', 'röding', 'gös', 'tonfisk', 'tuna', 'piggvar', 'hälleflundra', 'sill', 'strömming'], ['seafood'])],
]
const EVERYDAY = new Set(('vilka vilken vilket vilkas alternativ vegetariska vegetarisk veganska glutenfri glutenfritt glutenfria laktosfri laktosfritt laktosfria cocktail cocktails drinkar drinks romantisk romantiskt romantiska lugnt livligt mysigt avslappnat nagot saker sak samma tjejen killen frun sambon polare vanner '
  + 'god goda gott godaste bra bast basta stor stora liten lilla hel hela halv kvall ikvall idag imorgon lunch middag brunch frukost person personer kosta kostar max under over runt vill ska att har finns nagon nagot nagra sugen hungrig ata mat ratt ratter stockholm stan city '
  + 'pers rodvin rott vitt vitvin bubbel champagne allergisk allergi fredag lordag sondag mandag tisdag onsdag torsdag treratters treratter tvaratters tvarratters treratters avsmakning trevlig mysig fancy hitta hittar vart veta behover nagonstans restaurangen tips forslag dagens veckans meny menyn restaurang restauranger krog stalle husets klassisk klassiska svensk svenska fransk franska italiensk italienska asiatisk hemlagad hemgjord varm kall farsk grillad stekt tre fyra fem sex sju atta barn barnen tallrik tallrikar var vara mina mamma pappa farsan morsan forratt efterratt '
  + 'huvudratt vegansk veganskt vegan veganer vegetarisk vegetariskt vegetarian vegetarianer vegetariskan drink vin enkel enkelt snabb snabbt lite mycket mer mest gillar alskar tycker kanske garna gott riktigt jattegod alla andra annan annat billig billigt billigare dyr dyrt lyxig nara har dar den det dem ett inte utan med och eller for fran till som man kan jag mig oss ni nu sen sedan '
  + 'maten dricka dricker dryck dryckerna utsikt utsikten utsikter jattestor jattestort ingenting resturang resturanger platser platserna plats snygg snygga coolt cool haftig haftigt sjuk sjukt vatten vattnet '
  + 'basta bast bra finaste fantastisk fantastiska fantastiskt hyllad hyllade prisbelont prisbelonta michelin unna spelar spela ingen roll pris priset kostnad kostnaden budget budgeten kosta kostar oavsett stan stockholm restaurangen restaurangerna trerattersmiddag trerattersmiddagar tvarattersmiddag middagar saftig hungrig hungriga barnvanligt barnvanliga stalle latt typ kaka gang fyller fira firar halal kosher ute inne helst valfri valfria extra style served with and the special plate menu our från').split(' '))
export const isEveryday = (word: string) => EVERYDAY.has(word)
/** Ord ur frågan som kan vara namn på en rätt, som sökmönster för databasen (å, ä och ö matchar vad som helst). */
export const wordPatterns = (text: string) => [...new Set(fold(text).split(/[^a-z0-9]+/).filter((x) => x.length > 3 && !/^\d+$/.test(x) && !EVERYDAY.has(x)).map((x) => (x.length > 5 ? x.replace(/(arna|erna|orna|en|et|ar|er|or|n)$/, '') : x).replace(/[aoe]/g, '_')).filter((x) => x.replace(/_/g, '').length >= 2))].slice(0, 12)
/** Ord ur gästens mening som är namn på något i menyerna, t.ex. "piccata". Används när inget känt begrepp passar. */
export function dishWords(text: string, dishes: Pick<CatalogDish, 'name' | 'category'>[]): string[] {
  const names = dishes.filter((d) => d.category !== 'drinks').flatMap((d) => fold(d.name).split(/[^a-z0-9]+/)).filter((x) => x.length > 3)
  const stem = (x: string) => (x.length > 5 ? x.replace(/(arna|erna|orna|en|et|ar|er|or|n)$/, '') : x)
  // Hela ord, eller slutet på en sammansättning: "piccata" hittar "kalvpiccata", men "pers" hittar aldrig "persika".
  const known = new Set(names.map(stem))
  return [...new Set(fold(text).split(/[^a-z0-9]+/).filter((x) => x.length > 3 && !/^\d+$/.test(x) && !EVERYDAY.has(x)).map(stem).filter((x) => x.length > 3 && known.has(x) || (x.length > 4 && names.some((n) => stem(n).endsWith(x)))))].slice(0, 2)
}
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
  if ((concept.key === 'fish' || concept.key === 'seafood') && !concept.strong.test(name) && /ostron|oyster|ostrich|antipast|caviar|kaviar/.test(name)) return 1
  // "Biff balti" är en gryta, "Grillad biff" en steak.
  if (concept.key === 'steak' && /\bbiff\b/.test(name) && !/grill|rydberg|rabiff|stekt|planka|steak/.test(name) && !MEAT.test(name.replace(/\bbiff\b/g, ''))) return 2
  if (/\b(sauce|dressing|dipp?|sas|majo|majonnas|aioli)$/.test(name) && !/ med /.test(name)) return 1
  if (concept.key === 'meat' && /kottbull|meatball|rabiff|tartar/.test(name)) return 2
  if (concept.strong.test(name)) return ['sides', 'desserts'].includes(dish.category) ? 1 : 3
  if (concept.categories?.includes(dish.category) || concept.weak?.test(name)) return 2
  return dish.description && concept.strong.test(fold(dish.description)) ? 1 : 0
}
const HAS_MEAT = /kyckling(?!fri)|chicken|\blax\b|laxfile|\brakor|scampi|tonfisk|\bbiff\b|oxfile|\blamm|flaskfile|bacon|skinka|salami|kebab(?!krydd)|\bank(a|kott|brost)?\b|flask|\bnot(kott|fars)|\bkott(?!fri)|kalv|entrecote|ryggbiff|chorizo|\brak(a|or)?\b|hummer|\bbeef\b|\bpork\b|\bduck\b|\blamb\b|prawn|shrimp|salmon|\btuna\b/, VEGGIE = /veg|vaxt|plant|beyond|impossible|tofu|oumph|soja|quorn|halloumi|falafel|seitan/
/** Fler ord för kött och fisk som brukar stå i beskrivningen. */
const MORE_MEAT = /prosciutto|parma\b|bresaola|salsiccia|pancetta|sardell|ansjovis|anjovis|pepperonikorv|gyros|\bfisk(?!fri)|sikrom|lojrom|musslor|calamari|blackfisk|krabb|\bbeef|\bveal\b|mussels|anchov|\bnduja|guanciale|mortadella|kottfars/
const CHOICE = /(eller|or|\/|,|:) ?veg|veg\w* ?(eller|or|\/)|vegansk|\bvegan\b|soja|quorn|tofu|plant|vaxt|anamma|fejk|alternativ|\butan (kott|fisk)/
/** Menyns märkning gäller, men aldrig när rätten själv heter eller beskrivs med kött eller fisk. */
export const plainMeat = (d: { name?: string; description?: string | null }) => {
  const name = fold(d.name ?? ''), about = fold(d.description ?? '')
  if (VEGGIE.test(name)) return false
  return HAS_MEAT.test(name) || MORE_MEAT.test(name) || ((HAS_MEAT.test(about) || MORE_MEAT.test(about)) && !CHOICE.test(about))
}
/** Avdelningen rätten visas under. "Vegetariskt" med kött i beskrivningen är en rubrik som lästes fel. */
export const shownCategory = (d: Pick<CatalogDish, 'category' | 'name' | 'description'>): Category => {
  if ((d.category !== 'vegetarian' && d.category !== 'vegan') || !plainMeat(d)) return d.category
  const s = fold(`${d.name} ${d.description ?? ''}`)
  return /\bpasta|spaghetti|penne|tagliatelle|lasagne|rigatoni|pastarullar/.test(s) ? 'pasta' : /mozz?arella|tomatsas/.test(s) ? 'pizza' : /sushi|nigiri|maki/.test(s) ? 'sushi' : 'mains'
}
export const isVegetarian = (d: Pick<CatalogDish, 'vegetarian' | 'vegan' | 'category'> & { name?: string; description?: string | null }) => !plainMeat(d) && (d.vegetarian === true || d.vegan === true || d.category === 'vegetarian' || d.category === 'vegan')
export const isVegan = (d: Pick<CatalogDish, 'vegan' | 'category'> & { name?: string; description?: string | null }) => !plainMeat(d) && (d.vegan === true || d.category === 'vegan')
export const MAIN_CATEGORIES: Category[] = ['mains', 'pasta', 'pizza', 'grill', 'seafood', 'sushi', 'burgers', 'vegetarian', 'vegan']
const ADD_ON = /^(extra|valfri\w*|byt)\b|\btillbehor\b|\btillagg\b|tillkommer|pizza ?sall?ad|^delad pizza|^glutenfri\w*( (pasta|botten|deg|pizza\w*))?$|\bglutenfri\w* (botten|pizzabotten|deg)\b/
const SIDE = /(sas|sauce|dressing|dipp?|majo|majonnas|mayo|aioli|bearnaise|smor|chutney|raita|tzatziki|naan|\bnan|roti|paratha|parantha|chapati|papadam|pommes( frites)?|fries|klyftpotatis|potatis|\bris|\brice|brod|bread|coleslaw|cole slaw|kimchi|edamame|oliver|olives)$/
/** Tillbehör och tillägg: "Extra kyckling", "Glutenfri botten", "Bearnaisesås 35 kr". Aldrig en egen rätt. */
export const isExtra = (d: { name: string; price: number | null }) => { const n = fold(d.name).trim(); return ADD_ON.test(n) || ((d.price ?? 99) < 70 && SIDE.test(n) && !/ (med|with) /.test(n)) }
const CHILD = /\bbarn(?!s\b)|\bbambin[oi]\b|\bkid(s|z)?\b/
/** Under de här priserna är det en smårätt, en bit eller ett tillägg, inte en hel portion att jämföra med. */
const PORTION_FROM: Record<string, number> = { pasta: 75, pizza: 75, steak: 100, burger: 55, cheeseburger: 55, ramen: 75, meatballs: 75, schnitzel: 75, risotto: 75, sushi: 50 }
/** En hel portion för en vuxen, så att jämförelser gäller samma sak. */
export const isWholeDish = (d: Pick<CatalogDish, 'name' | 'price' | 'category' | 'section'>, concept?: Concept) => {
  const from = concept ? PORTION_FROM[concept.key] : undefined
  return !isExtra(d) && !CHILD.test(fold(`${d.name} ${d.section ?? ''}`)) && !(from && (d.category === 'sides' || d.category === 'desserts' || (d.price !== null && d.price < (d.category === 'starters' || d.category === 'snacks' ? Math.max(from, 75) : from))))
}
/** Huvudrätt: rätt kategori, men inte ostron, löjrom eller annat som menyn själv listar som förrätt eller tillbehör. */
export const isMain = (d: Pick<CatalogDish, 'category' | 'section'> & { name?: string; price?: number | null }) => MAIN_CATEGORIES.includes(d.category)
  && !(d.name && isExtra({ name: d.name, price: d.price ?? null })) && (d.price ?? 99) >= 50
  && !/forratt|starter|antipast|smaratt|smaserv|gourmandis|ostrich|\blojrom|caviar|kaviar|cavial|\bostron|^(ra ?)?skaldjur$|\bra(w|h)? ?bar\b/.test(fold(d.section ?? ''))
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number | null; lng: number | null }): number | null {
  if (b.lat === null || b.lng === null) return null
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(x))
}
export const kr = (n: number) => `${Math.round(n).toLocaleString('sv-SE').replace(/[\u00a0\u202f]/g, ' ')} kr`
export const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null }
