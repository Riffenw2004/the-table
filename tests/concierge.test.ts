import { describe, expect, it } from 'vitest'
import { answerWithRules, type Catalog, NO_WISHES, understand } from '../supabase/functions/_shared/concierge.ts'
import { isVegan, isVegetarian, shownCategory } from '../supabase/functions/_shared/catalog.ts'
import type { CatalogDish, Restaurant } from '../supabase/functions/_shared/catalog.ts'

// Påhittad testdata. Finns bara här och laddas aldrig in i databasen.
const rest = (id: string, cuisines: string[], atmosphere: string[], more: Partial<Restaurant> = {}): Restaurant => ({ id, slug: id, name: `Test ${id}`, character: null, atmosphere, cuisines, price_level: null, address: null, district: null, lat: null, lng: null, opening_hours: 'Mo-Su 17:00-23:00', website: null, booking_url: null, rating: null, rating_source: null, ...more })
let n = 0
const dish = (r: string, category: CatalogDish['category'], name: string, price: number | null, more: Partial<CatalogDish> = {}): CatalogDish => ({ id: `d${++n}`, menu_id: r, restaurant_id: r, category, section: null, name, description: null, price, price_note: null, price_estimated: false, image_path: null, ingredients: [], allergens: null, vegetarian: null, vegan: null, portion: null, portion_grams: null, sort: n, menu_name: 'À la carte', source_url: null, content_updated_at: new Date().toISOString(), prices_verified_at: null, verification: 'imported_website', slug: r, restaurant_name: `Test ${r}`, address: null, district: null, lat: null, lng: null, rating: null, rating_source: null, ...more })
const cat: Catalog = {
  restaurants: [rest('roma', ['italian'], ['lively']), rest('milano', ['italian'], [], { opening_hours: 'Mo-Fr 17:00-23:00; Sa,Su off' }), rest('dyr', ['italian'], ['calm']), rest('biffen', ['american'], ['bar'], { opening_hours: null }), rest('tom', ['italian'], [])],
  dishes: [
    dish('roma', 'pasta', 'Rigatoni al ragù', 225), dish('roma', 'pasta', 'Cacio e pepe', 195, { vegetarian: true }), dish('roma', 'grill', 'Tagliata di manzo', 335), dish('roma', 'starters', 'Burrata', 145, { vegetarian: true }), dish('roma', 'desserts', 'Tiramisu', 95),
    dish('milano', 'pasta', 'Carbonara', 175), dish('milano', 'pasta', 'Pomodoro', 165, { vegetarian: true }),
    dish('dyr', 'pasta', 'Hummerpasta', 495), dish('dyr', 'vegetarian', 'Tryffelpasta', 455, { vegetarian: true }), dish('dyr', 'grill', 'Oxfilé', 595),
    dish('biffen', 'grill', 'Ryggbiff', 285, { verification: 'outdated' }), dish('biffen', 'burgers', 'Cheeseburgare', 189), dish('biffen', 'drinks', 'Negroni', 155), dish('biffen', 'burgers', 'Burgare utan pris', null),
  ],
}
const wed = new Date('2026-12-30T12:00:00Z')
const u = (m: string, before = null as any) => understand(m, before, cat.restaurants, wed)
const ask = (m: string, before = null as any) => answerWithRules(m, before, cat, null, wed)

describe('förstår önskemål', () => {
  it('exemplet från beställningen', () => expect(u('Vi är fyra personer som vill äta italienskt på lördag. Vi gillar pasta och kött, men en person är vegetarian. Max 350 kr per person. Vi vill gärna ha en restaurang med lite liv och rörelse.'))
    .toMatchObject({ intent: 'dinner', party: 4, per_person: 350, total: null, cuisines: ['italian'], concepts: ['meat', 'pasta'], vegetarians: 1, vegans: 0, atmosphere: ['lively'], day: 5 }))
  it('frågor om enskilda rätter', () => {
    expect(u('Vilken restaurang har bäst pasta under 200 kr?')).toMatchObject({ intent: 'dish', concepts: ['pasta'], max_dish: 200, per_person: null })
    expect(u('Var hittar jag en bra steak under 300 kr?')).toMatchObject({ intent: 'dish', concepts: ['steak'], max_dish: 300 })
    expect(u('Vilka restauranger har bra vegetariska alternativ?')).toMatchObject({ intent: 'dish', vegetarians: 1 })
  })
  it('totalbudget, värde, kött och drink', () => {
    expect(u('Kan du sätta ihop en middag för fyra personer för max 1 200 kr?')).toMatchObject({ intent: 'dinner', party: 4, total: 1200, per_person: null })
    expect(u('Vilken restaurang ger mest mat för pengarna?').intent).toBe('value')
    expect(u('Hitta en restaurang där jag kan äta riktigt bra kött och sedan ta en drink.')).toMatchObject({ concepts: ['meat'], intent: 'dinner', courses: ['drink', 'main'], atmosphere: ['bar'] })
  })
  it('minns tidigare önskemål', () => {
    const a = u('Vi är fyra personer, italienskt, max 350 kr per person'), b = u('En av oss är vegan', a)
    expect(b).toMatchObject({ party: 4, per_person: 350, cuisines: ['italian'], vegans: 1 }); expect(u('börja om', b)).toEqual(NO_WISHES)
  })
})

describe('svarar från menyerna', () => {
  it('sätter ihop en middag inom budget med vegetariskt', () => {
    const a = ask('Vi är fyra personer som vill äta italienskt på lördag. Vi gillar pasta och kött, men en person är vegetarian. Max 350 kr per person. Gärna liv och rörelse.')
    expect(a.picks.map((p) => p.slug)).toEqual(['roma']) // milano stängt på lördag, dyr för dyr, tom saknar meny
    const [p] = a.picks
    expect(p.lines.reduce((s, l) => s + l.quantity, 0)).toBe(4); expect(p.lines.find((l) => l.note === 'vegetarisk')?.name).toBe('Cacio e pepe')
    expect(p.total).toBe(p.lines.reduce((s, l) => s + l.quantity * l.price!, 0)); expect(p.per_person! <= 350).toBe(true)
    expect(p.lines.map((l) => l.name)).toContain('Tagliata di manzo')
  })
  it('rekommenderar aldrig något som saknas i databasen', () => {
    const real = new Map(cat.dishes.map((d) => [d.id, d]))
    for (const q of ['pasta under 200 kr', 'burgare', 'middag för sex personer max 1500 kr', 'vegetariskt', 'mest mat för pengarna', 'trerätters för två'])
      for (const p of ask(q).picks) for (const l of p.lines) expect(real.get(l.dish_id)).toMatchObject({ name: l.name, price: l.price, restaurant_id: p.restaurant_id })
  })
  it('pris som saknas räknas aldrig som billigt', () => expect(ask('burgare under 200 kr').picks[0].lines.map((l) => l.name)).toEqual(['Cheeseburgare']))
  it('varnar för inaktuell meny och okända tider', () => expect(ask('kött och en drink på fredag').picks.find((p) => p.slug === 'biffen')!.caveats).toHaveLength(2))
  it('säger när inget passar i stället för att bryta mot budget eller kost', () => {
    expect(ask('middag för två, max 90 kr per person').picks).toEqual([]); const a = ask('middag för två veganer'); expect(a.picks).toEqual([]); expect(a.text).toContain('Ingen meny')
  })
  it('en ny fråga om en rätt ärver inte förra sällskapet', () => { const a = ask('italienskt för fyra på lördag, en vegetarian'); expect(ask('Var finns en steak under 300 kr?', a.wishes).picks.map((p) => p.slug)).toEqual(['biffen']) })
  it('byter aldrig ut ett kök som saknas', () => { const a = ask('vi är två, koreanskt'); expect(a.picks).toEqual([]); expect(a.text).toContain('innehåller koreansk mat') })
  it('billigare och jämförelse bygger vidare på förra svaret', () => {
    const a = ask('italienskt för två på torsdag'), b = ask('något billigare', a.wishes)
    expect(b.picks.every((p) => p.per_person! < a.wishes.last.cheapest!)).toBe(true)
    const c = ask('Jämför menyerna på dessa', a.wishes); expect(c.comparison.length).toBe(a.picks.length); expect(c.comparison.find((r) => r.slug === 'milano')).toMatchObject({ main_median: 170, vegetarian: 1 })
  })
  it('tom databas ger inga påhitt', () => expect(answerWithRules('pasta', null, { restaurants: cat.restaurants, dishes: [] })).toMatchObject({ picks: [] }))
})

it('lunchrätter, barnportioner och snaps per cl föreslås inte till middag', () => {
  const menu: Catalog = { restaurants: [rest('krog', [], [])], dishes: [
    dish('krog', 'pizza', 'Lunchpizza', 145, { section: 'Lunch' }), dish('krog', 'burgers', 'Barnburgare', 89), dish('krog', 'pizza', 'Margherita', 165),
    dish('krog', 'drinks', 'Akvavit', 29, { price_note: 'per cl' }), dish('krog', 'drinks', 'Cola', 35, { section: 'Läsk & vatten' }), dish('krog', 'drinks', 'Negroni', 155)] }
  const names = answerWithRules('Middag för 2 personer med en drink', null, menu, null, wed).picks[0].lines.map((l) => l.name)
  expect(names).toEqual(['Margherita', 'Negroni'])
})

it('ostron räknas inte som huvudrätt, råbiff inte som steak och en pizza inte som pasta', () => {
  const menu: Catalog = { restaurants: [rest('hav', [], [])], dishes: [
    dish('hav', 'seafood', 'Ostron', 65, { section: 'Skaldjur' }), dish('hav', 'seafood', 'Halstrad gös', 395, { section: 'Varmrätter' }), dish('hav', 'mains', 'Råbiff', 185),
    dish('hav', 'grill', 'Ryggbiff', 295), dish('hav', 'pizza', 'Lunchpizza Cacio e pepe', 145)] }
  const q = (m: string) => answerWithRules(m, null, menu, null, wed)
  expect(q('Var hittar jag en bra steak under 300 kr?').picks[0].lines.map((l) => l.name)).toEqual(['Ryggbiff'])
  expect(q('Bäst pasta under 200 kr?').picks).toEqual([])
  expect(q('Vilken restaurang ger mest mat för pengarna?').picks[0].lines.some((l) => l.name === 'Ostron')).toBe(false)
})

it('restaurangnamn som är vanliga ord kapar inte frågan, och en krog utan meny sägs sakna meny', () => {
  const big: Catalog = { ...cat, restaurants: [...cat.restaurants, rest('a', [], [], { name: 'Pasta' }), rest('b', [], [], { name: 'Drinken' }), rest('c', [], [], { name: 'Lilla Hörnet' })] }
  expect(answerWithRules('Vilken restaurang har bäst pasta under 200 kr?', null, big, null, wed).picks.length).toBeGreaterThan(0)
  expect(answerWithRules('Jag vill ha kött och sedan drinken i baren', null, big, null, wed).wishes.restaurants).toEqual([])
  expect(answerWithRules('Vad finns på Lilla Hörnet?', null, big, null, wed).text).toContain('ingen meny för Lilla Hörnet')
})

it('lax med farsan i city: rätten släpps aldrig i tysthet', () => {
  const menu: Catalog = { restaurants: [rest('hav', [], []), rest('burg', [], [])], dishes: [dish('hav', 'mains', 'Lenrimmad fjordlax', 325), dish('burg', 'burgers', 'Hamburgare', 150), dish('hav', 'mains', 'Vitello piccata', 295)] }
  const first = answerWithRules('Är jävligt sugen på någon god lax jag & farsan ska äta. Vi är i Stockholm city nu', null, menu, null, wed)
  expect(first.wishes).toMatchObject({ party: 2, concepts: ['salmon'], near: 'city' })
  expect(first.picks[0].lines[0]).toMatchObject({ name: 'Lenrimmad fjordlax', quantity: 2 })
  const second = answerWithRules('Lax, vi är 2 personer & kosta max 200kr / person', null, menu, null, wed)
  expect(second.text).toContain('Ingen meny har lax för högst 200 kr'); expect(second.picks.map((p) => p.slug)).toEqual(['hav'])
  expect(answerWithRules('Jag vill äta piccata', null, menu, null, wed).picks[0].lines[0].name).toBe('Vitello piccata')
  expect(answerWithRules('Sugen på fondue', null, menu, null, wed).text).toContain('fondue')
})

describe('många menyer', () => {
  const base = cat.restaurants[0], place = (id: string) => ({ ...base, id, slug: id, name: `Krog ${id}`, cuisines: [], district: null })
  const menu = { restaurants: [place('s1'), place('s2')], dishes: [
    dish('s1', 'sushi', 'Lax Sushi', 18), dish('s1', 'sushi', 'Mellan sushi 11 bitar', 140), dish('s1', 'vegetarian', 'Lax poké bowl', 149), dish('s1', 'pizza', 'Capricciosa', 120, { description: 'skinka, svamp' }),
    dish('s2', 'pizza', 'Parma', 180, { description: 'lufttorkad skinka, ruccola' }), dish('s2', 'pizza', 'Margherita', 130), dish('s2', 'vegetarian', 'Svamprisotto', 190),
  ] }
  const q = (m: string) => answerWithRules(m, null, menu, null, wed)
  it('lösa sushibitar föreslås inte som måltid', () => expect(q('Var finns sushi?').picks[0].lines.map((l) => l.name)).toEqual(['Mellan sushi 11 bitar']))
  it('lax är aldrig vegetariskt', () => expect(q('Vilka restauranger har bra vegetariska alternativ?').picks.map((p) => p.slug)).toEqual(['s2']))
  it('tar hänsyn till vad rätten ska vara med', () => expect(q('pizza med lufttorkad skinka').picks[0].lines[0].name).toBe('Parma'))
  it('cocktails ger drycker, inte middag', () => expect(ask('var finns bra cocktails').picks.map((p) => p.lines.map((l) => l.name))).toEqual([['Negroni']]))
  it('stämning efter "med" är inte ett tillbehör', () => expect(u('restaurang med lite liv, vi gillar pasta').with ?? []).toEqual([]))
  it('samma kedja visas en gång', () => { const m = { restaurants: [place('s1'), { ...place('s2'), name: 'Krog s1' }], dishes: [dish('s1', 'pizza', 'Vesuvio', 120), dish('s2', 'pizza', 'Vesuvio', 120)] }; expect(answerWithRules('var finns pizza?', null, m, null, wed).picks).toHaveLength(1) })
  it('ankkött är aldrig veganskt', () => expect(isVegan({ name: 'Rostat ankkött', vegan: true, category: 'vegan' })).toBe(false))
  it('säger ifrån om allergener', () => expect(q('glutenfritt?').text).toContain('inte gissa'))
  it('säger var en rätt saknas även när bara ett urval är läst', () => expect(answerWithRules('sugen på ramen', null, { ...menu, dishes: [], names: [], menued: new Set(['s1', 's2']) }, null, wed).text).toContain('Ingen av de 2 menyer'))
})

it('en plats i stan går före lägsta pris, och en stadsdel går före platsen', () => {
  const at = (id: string, lat: number, lng: number) => rest(id, [], [], { lat, lng, district: id === 'nara' ? 'Vasastan' : 'Farsta' })
  const menu: Catalog = { restaurants: [at('nara', 59.3432, 18.0485), at('langt', 59.2425, 18.0932)], dishes: [dish('nara', 'mains', 'Kebabtallrik', 149), dish('langt', 'mains', 'Kebabtallrik', 90)] }
  const near = answerWithRules('billig kebab nära odenplan', null, menu, null, wed)
  expect(near.wishes.near).toBe('odenplan'); expect(near.picks[0].slug).toBe('nara'); expect(near.picks[0].reasons.join()).toContain('från Odenplan')
  expect(answerWithRules('kebab i Farsta', near.wishes, menu, null, wed).picks[0].slug).toBe('langt')
  expect(answerWithRules('kebab vid medis', null, menu, null, wed).wishes.near).toBe('medborgarplatsen')
})

it('kött eller fisk i beskrivningen gör att en rätt aldrig räknas som vegetarisk', () => {
  const veg = (name: string, description: string | null) => isVegetarian({ name, description, category: 'vegetarian', vegetarian: true, vegan: null })
  expect(veg('Capricciosa', 'Mozzarella, skinka, champinjoner')).toBe(false); expect(veg('Napolitana', 'sardeller, kapris och oliver')).toBe(false)
  expect(veg('Margherita', 'Tomat, mozzarella, basilika')).toBe(true); expect(veg('Gyoza', 'kyckling eller vegetarisk')).toBe(true); expect(veg('Vegobiff', 'med potatis')).toBe(true)
  expect(shownCategory({ name: 'Hawaii', description: 'Mozzarella, skinka, ananas', category: 'vegetarian' })).toBe('pizza')
})

describe('det bästa, enligt namngivna guider', () => {
  const award = (label: string, weight: number, kinds: string[] = []) => ({ label, year: 2026, kinds, weight, source_url: 'https://example.com' })
  const menu: Catalog = { restaurants: [rest('billig', [], []), rest('prisad', [], [], { accolades: [award('Plats 69', 8, ['steak', 'meat'])] }), rest('utanmeny', [], [], { accolades: [award('Topp 10', 10, ['steak', 'meat'])] }), rest('stjarna', [], [], { accolades: [award('Tre stjärnor', 10)] })],
    dishes: [dish('billig', 'grill', 'Entrecôte', 199), dish('prisad', 'grill', 'Entrecôte', 445), dish('prisad', 'grill', 'Ryggbiff', 290)] }
  const q = (m: string, before = null as any) => answerWithRules(m, before, menu, null, wed)
  it('när priset inte spelar roll väljs den högst rankade, även utan meny, men utan påhittade priser', () => {
    const a = q('Jag vill ha riktigt bra kött, priset spelar ingen roll')
    expect(a.picks.map((p) => p.slug).slice(0, 2)).toEqual(['utanmeny', 'prisad']); expect(a.picks[0]).toMatchObject({ lines: [], total: null }); expect(a.text).toContain('Topp 10 2026'); expect(a.picks.some((p) => p.slug === 'stjarna')).toBe(false)
  })
  it('med budget väljs den prisade som ryms i den', () => {
    const a = q('riktigt bra kött för 300kr/person'); expect(a.picks[0]).toMatchObject({ slug: 'prisad', per_person: 290 }); expect(a.notes.join()).toContain('utanmeny')
    expect(q('riktigt bra kött för 200 kr per person').picks[0].slug).toBe('billig')
  })
  it('billigt kött går på pris och släpper kvalitetskravet', () => { expect(q('billigt kött').picks[0].slug).toBe('billig'); expect(q('något billigare', q('riktigt bra kött för 300 kr per person').wishes).wishes.quality).toBeUndefined() })
  it('bästa restaurangen utan rätt', () => expect(q('Bästa restaurangen i stan, pris spelar ingen roll').picks[0].slug).toMatch(/utanmeny|stjarna/))
  it('Michelin ger bara restauranger ur Guide Michelin', () => {
    const m = { ...menu, restaurants: [...menu.restaurants, rest('guide', [], [], { accolades: [award('En stjärna i Guide Michelin', 8)] })] }
    expect(answerWithRules('Michelin, vi är två', null, m, null, wed).picks.map((p) => p.slug)).toEqual(['guide'])
  })
  it('en förrätt räknas inte som steak', () => { const m = { restaurants: menu.restaurants, dishes: [dish('prisad', 'starters', 'Biff tataki', 200), dish('billig', 'grill', 'Entrecôte', 199)] }; expect(answerWithRules('Var hittar jag en bra steak under 300 kr?', null, m, null, wed).picks.map((p) => p.slug)).toEqual(['billig']) })
  it('ordet vegetarian är en gäst, inte en maträtt', () => { const m = { ...cat, names: [{ name: 'Vegetarian', category: 'pizza' as const }] }; expect(answerWithRules('Middag för fyra, max 350 kr per person. En är vegetarian.', null, m, null, wed).wishes).toMatchObject({ concepts: [], vegetarians: 1 }) })
  it('"spelar ingen roll" är inte sushirullar', () => { const m = { ...menu, dishes: [...menu.dishes, dish('billig', 'sushi', 'California roll', 150)], names: [{ name: 'California roll', category: 'sushi' as const }] }
    const a = answerWithRules('Bästa restaurangen i stan, pris spelar ingen roll', null, m, null, wed); expect(a.wishes.concepts).toEqual([]); expect(a.picks[0].slug).toBe('stjarna') })
})

describe('vardagligt språk', () => {
  const places = cat.restaurants.map((r, i) => ({ ...r, district: ['Södermalm', 'Gamla stan', 'Vasastan'][i % 3] }))
  const say = (m: string, before = null as any) => understand(m, before, places, wed)
  it('förstår områden i folkmun', () => {
    expect(say('nåt gott o billigt på söder ikväll')).toMatchObject({ district: 'Södermalm', concepts: [], cheap: true })
    expect(say('vi är 8 pers och vill ha fin mat i gamla stan')).toMatchObject({ district: 'Gamla stan', concepts: [], party: 8, quality: true })
    expect(say('pasta i vasan').district).toBe('Vasastan')
  })
  it('söker aldrig efter det gästen säger nej till', () => {
    expect(say('fisk men inte sushi').concepts).not.toContain('sushi')
    expect(say('fisk men inte sushi').without).toContain('sushi')
    expect(say('inte pizza, nåt annat italienskt')).toMatchObject({ cuisines: ['italian'], concepts: [], without: ['pizza'] })
    expect(say('jag vill ha pizza', say('inte pizza')).concepts).toContain('pizza')
    expect(say('jag vill ha pizza', say('inte pizza')).without ?? []).not.toContain('pizza')
  })
  it('räknar gäng och trerättersmiddagar', () => {
    expect(say('vi är ett gäng på 6 som vill käka tacos, budget 200 spänn var')).toMatchObject({ party: 6, per_person: 200 })
    expect(say('två trerättersmiddagar för max 1000 kr')).toMatchObject({ party: 2, total: 1000, concepts: [] })
  })
  it('tar inte med ett kök gästen säger nej till', () => {
    expect(say('fisk men inte sushi').cuisines).not.toContain('sushi')
  })
  it('säger att uppgift om halal saknas', () => {
    expect(ask('halal kyckling').notes.join(' ')).toMatch(/ingen säker uppgift.*halal/)
  })
  it('föreslår varken mandlar som middag eller sushi till den som vill ha thai', () => {
    const own: Catalog = { restaurants: [rest('thai', ['thai'], []), rest('snack', [], [])], dishes: [
      dish('thai', 'mains', '30 bitar familjesushi', 160), dish('thai', 'mains', 'Pad thai med kyckling', 165), dish('thai', 'mains', 'Röd curry', 170),
      dish('snack', 'mains', 'Marconamandlar', 95), dish('snack', 'mains', 'Köttbullar', 145)] }
    const thai = answerWithRules('thaimat för 2, max 400 per person', null, own, null, wed)
    expect(thai.picks[0].lines.map((l) => l.name).join()).not.toMatch(/sushi/)
    expect(answerWithRules('nåt gott och billigt ikväll', null, own, null, wed).picks.flatMap((p) => p.lines.map((l) => l.name))).not.toContain('Marconamandlar')
  })
})

describe('platsen: utsikt, takbar och bara något att dricka', () => {
  const f = (kind: string, weight: number, note: string | null, seasonal = false) => ({ kind, weight, note, seasonal, source_name: 'Testguiden', source_url: 'https://example.com' })
  const spots: Catalog = { restaurants: [rest('tornet', [], [], { venue_features: [f('view', 10, 'Utsikt över hela stan'), f('rooftop', 8, 'Bar på taket')] }), rest('kajen', [], [], { district: 'Södermalm', venue_features: [f('view', 9, 'Utsikt över kajen'), f('waterfront', 8, 'Vid kajen')] }),
    rest('sommar', [], [], { venue_features: [f('view', 10, 'Utsikt över viken', true), f('outdoor', 9, 'Stor terrass', true)] }), rest('trottoar', ['italian'], [], { venue_features: [f('outdoor', 1, null)] }), rest('pizzan', ['pizza'], [])],
    dishes: [dish('pizzan', 'pizza', 'Hawaii', 215), dish('kajen', 'drinks', 'Negroni', 165, { section: 'Cocktails' }), dish('kajen', 'mains', 'Torsk', 295), dish('trottoar', 'pasta', 'Carbonara', 185), dish('trottoar', 'drinks', 'Läsk', 45)],
    names: [{ name: 'Fri mjukglassbuffé ingår till maten varje måndag', category: 'mains' }, { name: 'Något att dricka', category: 'mains' }] }
  const go = (m: string, before = null as any, now = wed) => answerWithRules(m, before, spots, null, now)
  const real = 'Vill ha en riktigt fin resturang med fin utsikt! Maten spelar inte jättestor roll utan vi vill ta något att dricka bara. Vi är 2 personer'
  it('gästens egen mening ger utsikt och dryck, aldrig pizza', () => {
    const a = go(real); expect(a.wishes).toMatchObject({ intent: 'place', drinks: 'any', features: ['view'], concepts: [], party: 2 })
    expect(a.picks.map((p) => p.slug).slice(0, 2).sort()).toEqual(['kajen', 'tornet']); expect(a.picks.some((p) => p.slug === 'pizzan')).toBe(false)
    expect(a.picks.find((p) => p.slug === 'kajen')!.lines.map((l) => l.name)).toEqual(['Negroni'])
    expect(a.picks.find((p) => p.slug === 'tornet')).toMatchObject({ lines: [], total: null }); expect(a.picks.find((p) => p.slug === 'tornet')!.caveats.join()).toContain('saknar')
  })
  it('säsongsöppet kommer sist på vintern och sägs rakt ut', () => {
    const a = go(real); expect(a.picks[2].slug).toBe('sommar'); expect(a.picks[2].caveats.join()).toContain('sommarsäsongen')
    expect(go('Var är bästa utsikten?', null, new Date('2026-07-10T12:00:00Z')).picks.map((p) => p.slug)).toContain('sommar'); expect(go('uteservering för drinkar', null, new Date('2026-07-10T12:00:00Z')).picks[0].slug).toBe('sommar')
  })
  it('olika sätt att fråga', () => {
    for (const [m, features] of [['Bästa takbaren i stan?', ['rooftop']], ['vart kan man sitta vid vattnet och ta en öl', ['waterfront']], ['uteservering för drinkar', ['outdoor']], ['takterrass på söder', ['rooftop']], ['sjuk utsikt', ['view']]] as const) expect(go(m).wishes, m).toMatchObject({ intent: 'place', features })
  })
  it('följdfråga behåller platsen, och mat med utsikt är fortfarande en middag', () => {
    const b = go('på Södermalm då?', go(real).wishes); expect(b.wishes).toMatchObject({ intent: 'place', features: ['view'] }); expect(b.picks.map((p) => p.slug)).toEqual(['kajen'])
    const c = go('Middag för två med utsikt, max 400 kr per person'); expect(c.wishes.intent).toBe('dinner'); expect(c.picks.map((p) => p.slug)).toEqual(['kajen']); expect(c.notes.join()).toContain('Test tornet')
    expect(go('pasta med uteservering').picks.map((p) => p.slug)).toEqual(['trottoar'])
  })
})

describe('drycker i röriga menyer', () => {
  const bar = { restaurants: [rest('baren', [], [], { venue_features: [{ kind: 'view', weight: 9, note: 'Utsikt', seasonal: false, source_name: 'T', source_url: 'https://example.com' }] })],
    dishes: [['Pepsi, Pepsi Max', 65, 'Vin Blanc'], ['Kronenburg blanc', 70, 'Vin Blanc'], ['Grappa Chardonnay 40%', 90, 'Vin Blanc'], ['2023 Chablis', 145, 'Vin Blanc'], ['Carlsberg Hoppy Lager 33 cl (0,0 %)', 69, 'Öl'], ['Carlsberg Hof', 79, 'Öl'], ['Aperol Spritz', 160, 'Cocktails'], ['VIRGIN GINGER', 95, 'Cocktails']].map(([n, p, s]) => dish('baren', 'drinks', n as string, p as number, { section: s as string })) }
  const names = (m: string) => answerWithRules(m, null, bar, null, wed).picks[0].lines.map((l) => l.name)
  it('vin är vin, öl är öl och läsk är inget förslag', () => {
    expect(names('ett glas vin med utsikt')).toEqual(['2023 Chablis']); expect(names('ta en öl med utsikt')).toEqual(['Kronenburg blanc', 'Carlsberg Hof'])
    expect(names('något att dricka med utsikt')).toEqual(['Aperol Spritz', '2023 Chablis', 'Kronenburg blanc', 'Carlsberg Hof'])
  })
  it('platsen är inget tillbehör på pizzan', () => expect(understand('pizza med uteservering', null, [], wed)).toMatchObject({ concepts: ['pizza'], with: [], features: ['outdoor'] }))
})
