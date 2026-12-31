import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ATMOSPHERES, cuisineLabel, FEATURES, shownCategory } from '../../supabase/functions/_shared/catalog.ts'
import { DAY_NAMES, formatDay, parseHours, stockholmNow } from '../../supabase/functions/_shared/hours.ts'
import { CATEGORIES, CATEGORY_KEYS } from '../../supabase/functions/_shared/menu.ts'
import { addToTable, db, type Dish, FULL, type FullRestaurant, imageUrl, must, table, useLoad } from '../lib.ts'
import { Cover, Failed, Marks, Price, Provenance, Waiting } from '../ui.tsx'
import { openNow } from './Restaurants.tsx'

export function RestaurantPage() {
  const { slug } = useParams(), [chosen, setChosen] = useState<string | null>(null)
  const { data, error, reload } = useLoad(async () => {
    const r = (await db.from('restaurants').select(FULL).eq('slug', slug!).maybeSingle())
    if (r.error) must(r); if (!r.data) return null
    const restaurant = r.data as unknown as FullRestaurant, menus = restaurant.menus.filter((m) => m.status === 'published')
    const dishes = menus.length ? must(await db.from('dishes').select('*').in('menu_id', menus.map((m) => m.id)).order('sort')) as unknown as Dish[] : []
    return { restaurant, menus, dishes }
  }, [slug])
  if (error) return <section className="page"><Failed error={error} retry={reload} /></section>
  if (data === undefined) return <section className="page"><Waiting /></section>
  if (!data) return <section className="page"><h1>Restaurangen finns inte här</h1></section>
  const { restaurant: r, menus, dishes } = data, menu = menus.find((m) => m.id === chosen) ?? menus[0]
  const week = parseHours(r.opening_hours), today = stockholmNow().day, now = openNow(r.opening_hours)
  const map = r.address || r.lat !== null ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.address ? `${r.name} ${r.address} Stockholm` : `${r.lat},${r.lng}`)}` : null
  return <article className="restaurant">
    <header className="hero"><Cover name={r.name} images={r.restaurant_images} cuisines={r.cuisines} big /><div>
      <h1>{r.name}</h1>
      <p>{[r.cuisines.map(cuisineLabel).join(', '), r.district, r.price_level ? '$'.repeat(r.price_level) : null].filter(Boolean).join(' · ')}</p>
      {!!r.accolades?.length && <ul className="awards">{[...r.accolades].sort((a, b) => b.weight - a.weight).map((a) => <li key={a.label}><a href={a.source_url} target="_blank" rel="noreferrer">{a.label} {a.year}</a></li>)}</ul>}
      {!!r.venue_features?.length && <ul className="setting">{[...r.venue_features].sort((a, b) => b.weight - a.weight).map((f) => <li key={f.kind}><b>{FEATURES[f.kind]?.[0] ?? f.kind}</b>{f.note && ` ${f.note}.`}{f.seasonal && ' Bara öppet på sommaren.'} <a href={f.source_url} target="_blank" rel="noreferrer">{f.source_name}</a></li>)}</ul>}
      {r.rating !== null && <p className="quiet">Betyg {String(r.rating).replace('.', ',')} av 5{r.rating_count ? ` (${r.rating_count})` : ''}, enligt {r.rating_source}</p>}
    </div></header>
    <div className="facts">
      {r.character && <p className="character">{r.character}</p>}
      {r.atmosphere.length > 0 && <p>{r.atmosphere.map((a) => ATMOSPHERES[a]?.[0] ?? a).join(', ')}</p>}
      <dl>
        <div><dt>Adress</dt><dd>{map ? <a href={map} target="_blank" rel="noreferrer">{r.address ?? 'Visa på kartan'}</a> : 'Uppgift saknas'}</dd></div>
        <div><dt>Öppettider</dt><dd>{week ? <details><summary>{now === null ? 'Se tider' : now ? 'Öppet nu' : 'Stängt nu'}, i dag {formatDay(week[today])}</summary><table><tbody>{week.map((s, i) => <tr key={i} className={i === today ? 'today' : ''}><th>{DAY_NAMES[i]}</th><td>{formatDay(s)}</td></tr>)}</tbody></table></details> : r.opening_hours ?? 'Uppgift saknas'}</dd></div>
        <div><dt>Omdömen</dt><dd><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name} ${r.address ?? r.district ?? ''} Stockholm`)}`} target="_blank" rel="noreferrer">Läs på Google</a></dd></div>
        {r.phone && <div><dt>Telefon</dt><dd><a href={`tel:${r.phone.replace(/[^+\d]/g, '')}`}>{r.phone}</a></dd></div>}
      </dl>
      <div className="actions">{r.booking_url && <a className="gold-button" href={r.booking_url} target="_blank" rel="noreferrer">Boka bord</a>}{r.website && <a className="line-button" href={r.website} target="_blank" rel="noreferrer">Restaurangens webbplats</a>}</div>
    </div>
    {r.restaurant_images.length > 1 && <div className="gallery">{r.restaurant_images.slice(1).map((i) => <img key={i.id} src={imageUrl(i.path)} alt={i.alt ?? r.name} loading="lazy" />)}</div>}
    {menus.length > 1 && <div className="tabs" role="group" aria-label="Menyer">{menus.map((m) => <button key={m.id} className="toggle" aria-pressed={m === menu} onClick={() => setChosen(m.id)}>{m.name}</button>)}</div>}
    {menu ? <MenuView key={menu.id} name={menu.name} dishes={dishes.filter((d) => d.menu_id === menu.id)} hasDrinks={dishes.some((d) => d.category === 'drinks' && ALCOHOL.test(`${d.name} ${d.section ?? ''}`))} restaurant={r} footer={<Provenance verification={menu.current_verification} updated={menu.content_updated_at} source={menu.source_url} />} verified={menu.prices_verified_at} outdated={menu.current_verification === 'outdated'} />
      : <div className="empty"><h2>Ingen meny än</h2><p>Vi har inte läst in någon meny för {r.name} och visar därför inga rätter eller priser.</p></div>}
  </article>
}

const ALCOHOL = /vin|wine|öl|beer|cocktail|drink|spritz|champagne|bubb|ipa|lager/i
function MenuView({ name, dishes, hasDrinks, restaurant, footer, verified, outdated }: { name: string; dishes: Dish[]; hasDrinks: boolean; restaurant: FullRestaurant; footer: React.ReactNode; verified: string | null; outdated: boolean }) {
  const groups = useMemo(() => CATEGORY_KEYS.map((c) => [c, dishes.filter((d) => shownCategory(d) === c)] as const).filter(([, d]) => d.length), [dishes])
  const t = table.use()
  return <section className="menu" aria-label={name}>
    <h2 className="menu-title">{name}</h2>
    {footer}{verified && <p className="quiet small center">Priserna jämförda med källan {new Date(verified).toLocaleDateString('sv-SE')}</p>}
    {outdated && <p className="note center">Menyn är inaktuell: restaurangen har ändrat den, eller så är priserna inte kontrollerade på över ett halvår.</p>}
    {groups.length > 2 && <nav className="jump" aria-label="Menyns delar">{groups.map(([c]) => <button key={c} onClick={() => document.getElementById(`m-${c}`)?.scrollIntoView({ behavior: 'smooth' })}>{CATEGORIES[c]}</button>)}</nav>}
    {groups.map(([c, list]) => <section key={c} id={`m-${c}`} className="course"><h3>{CATEGORIES[c]}</h3>
      <ul>{list.map((d) => { const n = t?.lines.find((l) => l.id === d.id)?.quantity ?? 0
        return <li key={d.id} className={d.image_path ? 'dish pictured' : 'dish'}>
          {d.image_path && <img src={imageUrl(d.image_path)} alt={d.name} loading="lazy" />}
          <div className="dish-line"><h4>{d.name}</h4><i /><Price value={d.price} note={d.price_note} estimated={d.price_estimated} /><button className="add" aria-label={`Lägg ${d.name} på ditt bord${n ? `, ${n} valda` : ''}`} onClick={() => addToTable({ slug: restaurant.slug, name: restaurant.name }, d)}>{n || '+'}</button></div>
          {d.description && <p>{d.description}</p>}
          {(d.vegetarian || d.price_note || d.portion || d.allergens || (!d.description && d.ingredients.length > 0)) && <p className="details"><Marks {...d} />{!d.description && d.ingredients.length > 0 && <span>{d.ingredients.join(', ')}</span>}{d.price_note && <span>{d.price_note}</span>}{d.portion && <span>{d.portion}</span>}{d.allergens && <span>Allergener: {d.allergens.join(', ') || 'inga angivna'}</span>}</p>}
        </li> })}</ul></section>)}
    {!hasDrinks && <p className="quiet small center">Alla drycker finns inte med här. Fråga restaurangen om vin, öl och drinkar.</p>}
    <p className="quiet small center">Uppgifter om allergener visas bara när menyn anger dem. Fråga alltid restaurangen.</p>
  </section>
}
