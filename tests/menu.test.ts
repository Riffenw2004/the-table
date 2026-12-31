import { describe, expect, it } from 'vitest'
import { checkAgainstSource, embeddedMenu, htmlToText, jsonLdMenu, parseMenuText, readPrice, robotsAllows } from '../supabase/functions/_shared/menu.ts'
import { conceptFor, isWholeDish } from '../supabase/functions/_shared/catalog.ts'
import type { Category } from '../supabase/functions/_shared/menu.ts'
import { formatDay, isOpen, parseHours, servesDinner } from '../supabase/functions/_shared/hours.ts'

const MENU = `À LA CARTE
FÖRRÄTTER
Toast Skagen ........ 195 kr
handskalade räkor, löjrom, citron
Råbiff 185:-
Senapskräm, kapris. Innehåller: ägg, senap
VARMRÄTTER
Spaghetti carbonara – guanciale, pecorino, äggula 215
Entrecôte 250 g, bearnaise, pommes 345 kr
Svamprisotto (V)
Karljohan, parmesan
235
Dagens fisk
Fråga personalen
EFTERRÄTTER
Crème brûlée 115
DRYCK
Husets rödvin glas/flaska 125/545 kr
Riesling 2021
Öppettider 17-23
Boka bord på 08-123 456 78`

describe('menytolkning', () => {
  const d = parseMenuText(MENU), by = (n: string) => d.find((x) => x.name.startsWith(n))!
  it('hittar rätter, priser och rubriker', () => {
    expect(d.map((x) => [x.name, x.price, x.category])).toEqual([
      ['Toast Skagen', 195, 'starters'], ['Råbiff', 185, 'starters'], ['Spaghetti carbonara', 215, 'pasta'], ['Entrecôte 250 g, bearnaise, pommes', 345, 'mains'],
      ['Svamprisotto', 235, 'mains'], ['Crème brûlée', 115, 'desserts'], ['Husets rödvin glas/flaska', 125, 'drinks']])
  })
  it('läser beskrivning, kost, vikt och allergener bara när de står där', () => {
    expect(by('Toast').description).toBe('handskalade räkor, löjrom, citron')
    expect(by('Svamp')).toMatchObject({ vegetarian: true, vegan: null, description: 'Karljohan, parmesan' })
    expect(by('Entrecôte')).toMatchObject({ portion_grams: 250, vegetarian: null })
    expect(by('Råbiff').allergens).toEqual(['ägg', 'senap']); expect(by('Toast').allergens).toBeNull()
  })
  it('förstår när beskrivningen står efter priset', () => expect(parseMenuText('Pizza\nMargherita\n145 kr\nTomat, mozzarella\nDiavola\n165 kr\nSalami, chili\nMarinara\n135 kr\nTomat, vitlök').map((x) => [x.name, x.price, x.description]))
    .toEqual([['Margherita', 145, 'Tomat, mozzarella'], ['Diavola', 165, 'Salami, chili'], ['Marinara', 135, 'Tomat, vitlök']]))
  it('klarar det som riktiga menyer gjorde svårt', () => {
    const d = parseMenuText(`Meny 30/12
-Förrätter-
Toast Skagen med löjrom ½ 235 1/1 315
Störrom, baerii (It.)
30g 795:-
Desserter
Crème brûlée 130:-
Vegan & vegetarian
Stekt spätzle med rotselleri, tryffelgrädde, riven ost, brynt smör och salvia 315 315
Skaldjur
Hummer Kanada 1/2 450 :- 1/1 750:-
Kött
Hängmörad T-benstek för två personer
Serveras med bearnaise och pommes frites 1645
Råbiff på nötkött, lök, gruyère, friterat bröd och persilja 335:- med pommes frites +45:-
Vita viner
2025 Chablis, Bourgogne (Fr.) Gl 240:- 1/1 950:-`)
    expect(d.map((x) => [x.section, x.name, x.price, x.price_note])).toEqual([
      ['Förrätter', 'Toast Skagen med löjrom', 235, '½ 235 1/1 315'], ['Förrätter', 'Störrom, baerii (It.)', 795, null], ['Desserter', 'Crème brûlée', 130, null],
      ['Vegan & vegetarian', 'Stekt spätzle', 315, null], ['Skaldjur', 'Hummer Kanada', 450, '1/2 450 :- 1/1 750:-'], ['Kött', 'Hängmörad T-benstek för två personer', 1645, null],
      ['Kött', 'Råbiff på nötkött, lök, gruyère, friterat bröd och persilja', 335, '335:- med pommes frites +45:-'], ['Vita viner', '2025 Chablis, Bourgogne (Fr.)', 240, 'Gl 240:- 1/1 950:-']])
    expect(d[3]).toMatchObject({ vegetarian: true, vegan: null, category: 'vegetarian' }) // ost och smör: aldrig vegansk
  })
  it('gör aldrig ett tillägg till rättens pris och känner igen dubblerade priser', () => {
    expect(parseMenuText('Skaldjur\n1/1 hummer, 6 st havskräftor + 30g caviar +715:- Serveras med tillbehör').filter((d) => d.price === 715)).toEqual([])
    const t = 'Kött\nOxfilé tournedos med pepparsås 645 645\nHummer Kanada 1/2 450 :- 1/1 750:-'
    expect(checkAgainstSource(parseMenuText(t), t).flatMap((d) => d.issues)).not.toContain('Priset finns inte i källan')
  })
  it('klarar fler fel från verkliga restaurangsidor', () => {
    const d = parseMenuText(`FÖRRÄTTER / STARTERS
TOAST SKAGEN......................... 235 / stor 345
Parmesan cheese
råbiff 205, 1/1 295
Burgare
Vegan Vanilla Shake 85:-
Per 100 g 1160
kcal 277
Monday 11 - 14
Nybrogatan 15
Nduja / 195 kr
Dryck
2024 Petit Chablis, Laroche, France 185 / 875`)
    expect(d.map((x) => [x.section, x.name, x.price])).toEqual([['FÖRRÄTTER / STARTERS', 'Toast skagen', 235], ['FÖRRÄTTER / STARTERS', 'råbiff', 205],
      ['Burgare', 'Vegan Vanilla Shake', 85], ['Burgare', 'Nduja', 195], ['Dryck', '2024 Petit Chablis, Laroche, France', 185]])
  })
  it('flaggar namn som ser avklippta ut', () => {
    const t = 'Förrätter\nToast Skagen 195:-\nCarpaccio 185:-\n& Tahitivaniljglass 85:-'
    expect(checkAgainstSource(parseMenuText(t), t).map((d) => d.issues.length)).toEqual([0, 0, 1])
  })
  it('sparar båda priserna när menyn anger två', () => expect(by('Husets').price_note).toBe('125/545 kr'))
  it('tar inte årgångar eller telefonnummer för priser', () => { expect(readPrice('Riesling 2021')).toBeNull(); expect(readPrice('Tel 08')).toBeNull(); expect(readPrice('Côte de boeuf 1 295 kr')?.price).toBe(1295) })
  it('"kan fås vegansk" är inte en vegansk rätt', () => expect(parseMenuText('Tacos, kan fås vegansk 145 kr')[0].vegan).toBeNull())
})

describe('källkontroll', () => {
  const [ok] = parseMenuText('Råbiff 185 kr')
  it('godkänner det som står i källan och flaggar resten', () => {
    const [a, b, c] = checkAgainstSource([ok, { ...ok, name: 'Hummersoppa', price: 210 }, { ...ok, price: null }], MENU)
    expect(a.issues).toEqual([]); expect(b.issues).toEqual(['Namnet finns inte ordagrant i källan', 'Priset finns inte i källan']); expect(c.issues).toEqual(['Pris saknas'])
  })
  it('ber om granskning när källan är en bild', () => expect(checkAgainstSource([ok], null)[0].issues).toHaveLength(1))
})

describe('webb', () => {
  it('gör HTML till rader', () => expect(htmlToText('<style>x{}</style><h2>F&ouml;rr&auml;tter</h2><li>R&aring;biff<b> 185</b></li><script>1</script>')).toBe('Förrätter\nRåbiff 185'))
  it('läser schema.org-menyer', () => expect(jsonLdMenu(`<script type="application/ld+json">{"@type":"Restaurant","hasMenu":{"@type":"Menu","hasMenuSection":[{"@type":"MenuSection","name":"Pizza","hasMenuItem":[{"@type":"MenuItem","name":"Margherita","suitableForDiet":"https://schema.org/VegetarianDiet","offers":{"price":"145","priceCurrency":"SEK"}},{"@type":"MenuItem","name":"Euro","offers":{"price":"9","priceCurrency":"EUR"}}]}]}}</script>`)).toMatchObject([{ name: 'Margherita', price: 145, category: 'pizza', vegetarian: true }]))
  it('följer robots.txt', () => {
    const r = 'User-agent: *\nDisallow: /wp-admin/\nDisallow: /*.pdf$\nAllow: /wp-admin/ok\n\nUser-agent: badbot\nDisallow: /'
    expect(['/meny', '/wp-admin/x', '/wp-admin/ok', '/a.pdf', '/a.pdf?x'].map((p) => robotsAllows(r, p))).toEqual([true, false, true, false, true])
    expect(robotsAllows('User-agent: *\nDisallow: /', '/meny')).toBe(false)
  })
})

describe('öppettider', () => {
  it('klarar vanliga mönster', () => {
    const w = parseHours('Mo off; Tu-Th 11:30-14:00,17:00-23:00; Fr,Sa 12:00-01:00; PH off')!
    expect(w.map(formatDay)).toEqual(['Stängt', '11:30–14:00, 17:00–23:00', '11:30–14:00, 17:00–23:00', '11:30–14:00, 17:00–23:00', '12:00–01:00', '12:00–01:00', 'Uppgift saknas'])
    expect(isOpen(w, { day: 5, minute: 30 })).toBe(true); expect(isOpen(w, { day: 6, minute: 30 })).toBe(true); expect(isOpen(w, { day: 6, minute: 800 })).toBeNull()
    expect(servesDinner(w, 0)).toBe(false); expect(servesDinner(w, 1)).toBe(true)
    expect(formatDay(parseHours('Mo-Fr 11:00-14:00, Mo-Sa 17:00-24:00')![0])).toBe('11:00–14:00, 17:00–00:00')
  })
  it('gissar aldrig på okänd syntax', () => { expect(parseHours('Mo-Su 17:00+')).toBeNull(); expect(parseHours('')).toBeNull() })
})

it('en blandad rubrik gör inte fisken vegetarisk', () => {
  const dishes = parseMenuText('FISK & VEGETARISKT\nGrillad piggvar 545\nVEGETARISKT\nSvamprisotto 255')
  expect(dishes.map((d) => [d.category, !!d.vegetarian])).toEqual([['seafood', false], ['vegetarian', true]])
})

it('läser menyer där beskrivningen och priset står under namnet', () => {
  const text = ['Mix Grill', 'Adana Special', 'Lammfärsspett, stark paprika 199 kr', 'Urfaspett', 'Marinerade lammfiléer med olika kryddor, bulgur 199 kr', 'Çöp Şiş', '5 st små grillspett, hackat lammkött, sallad 269 kr', 'Lahmacun & Pide', 'Lahmacun', 'Tunt bröd, köttfärs, persilja 99 kr', 'Pide Döner', 'Dönerkebab, grönsaker, ost 184 kr', 'Pide Sucuk', 'Ost, fårost och kryddad turkisk sucuk 174 kr'].join('\n')
  expect(parseMenuText(text).map((d) => [d.name, d.price])).toEqual([['Adana Special', 199], ['Urfaspett', 199], ['Çöp Şiş', 269], ['Lahmacun', 99], ['Pide Döner', 184], ['Pide Sucuk', 174]])
})

describe('inbäddad meny', () => {
  const items = Array.from({ length: 8 }, (_, i) => ({ id: i, name: `Pizza ${i}`, description: 'tomat', price: 12000 + i * 100, options: [{ name: 'Extra ost', price: 1500 }] }))
  const page = (o: unknown) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { categories: [{ name: 'Pizza', products: o }] } })}</script>`
  it('läser namn, pris i öre och rubrik, inte tillval', () => { const d = embeddedMenu(page(items)); expect(d).toHaveLength(8); expect(d[1]).toMatchObject({ name: 'Pizza 1', price: 121, category: 'pizza', section: 'Pizza' }) })
  it('andra valutor används aldrig', () => expect(embeddedMenu(page(items.map((x) => ({ ...x, currency: 'EUR' }))))).toEqual([]))
})

describe('tillägg och hela portioner', () => {
  it('tar rättens pris, inte tillägget inom parentes', () => {
    expect(readPrice('Perfect to add chicken or shrimps (35kr) (V) 159')).toMatchObject({ price: 159, note: null })
    expect(readPrice('pancetta (35kr)(V) 174')?.price).toBe(174)
    expect(readPrice('Risotto med svamp (+45:-) 189 kr')?.price).toBe(189)
    expect(readPrice('Focaccia (49 kr)')?.price).toBe(49)
  })
  it('jämför bara hela portioner', () => {
    const pasta = conceptFor('pasta')!, burger = conceptFor('burgare')!
    const d = (name: string, price: number | null, category: Category = 'pasta', section: string | null = null) => ({ name, price, category, section })
    for (const x of [d('Glutenfri pasta', 25, 'sides'), d('Extra tillbehör', 25), d('Crunchy ravioli', 49, 'starters'), d('Barnpasta', 85, 'pasta', 'Barnmeny'), d('Pasta al limone', 39)]) expect(isWholeDish(x, pasta), x.name).toBe(false)
    for (const x of [d('Carbonara', 179), d('Pasta Bolognese', 99), d('Pasta i vitlökssås', 145), d('Dagens pasta', null)]) expect(isWholeDish(x, pasta), x.name).toBe(true)
    expect(isWholeDish(d('Hamburgare', 65, 'burgers'), burger)).toBe(true)
    expect(isWholeDish(d('Oreoburger', 69, 'desserts'), burger)).toBe(false)
    expect(isWholeDish(d('Hamburgerdressing', 20, 'sides'), burger)).toBe(false)
  })
})
