import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CUISINES, cuisineLabel, distanceKm, FEATURES } from '../../supabase/functions/_shared/catalog.ts'
import { isOpen, parseHours, stockholmNow } from '../../supabase/functions/_shared/hours.ts'
import { fold } from '../../supabase/functions/_shared/menu.ts'
import { allRows, db, type FullRestaurant, locate, useLoad } from '../lib.ts'
import { Cover, Failed, Waiting } from '../ui.tsx'

export const openNow = (hours: string | null) => { const w = parseHours(hours); return w && isOpen(w, stockholmNow()) }
const PAGE = 48
export function Restaurants() {
  const { data, error, reload } = useLoad(() => allRows<FullRestaurant>((a, b) => db.from('restaurants').select('id, slug, name, cuisines, district, address, price_level, lat, lng, opening_hours, accolades(label, year, weight), venue_features(kind, note, weight, seasonal, source_name), restaurant_images(id, path, alt, credit, sort), menus(status)').eq('status', 'published').order('name').order('id').range(a, b)), [])
  const [q, setQ] = useState(''), [cuisine, setCuisine] = useState(''), [open, setOpen] = useState(false), [withMenu, setWithMenu] = useState(false), [awarded, setAwarded] = useState(false), [count, setCount] = useState(PAGE), [here, setHere] = useState<{ lat: number; lng: number } | null>(null), [hint, setHint] = useState('')
  // Valet ligger i adressen, så att startsidan kan länka till till exempel utsikterna.
  const [params, setParams] = useSearchParams(), place = params.get('plats') ?? '', setPlace = (k: string) => { setParams(k ? { plats: k } : {}, { replace: true }); setCount(PAGE) }
  const cuisines = useMemo(() => [...new Set(data?.flatMap((r) => r.cuisines))].sort((a, b) => cuisineLabel(a).localeCompare(cuisineLabel(b), 'sv')), [data])
  if (error) return <section className="page"><Failed error={error} retry={reload} /></section>
  if (!data) return <section className="page"><Waiting /></section>
  const honor = (r: FullRestaurant) => Math.max(0, ...(r.accolades ?? []).map((a) => a.weight))
  const spot = (r: FullRestaurant) => r.venue_features?.find((f) => f.kind === place)
  const menuOf = (r: FullRestaurant) => r.menus.some((m) => m.status === 'published')
  const shown = data.filter((r) => fold(`${r.name} ${r.district ?? ''} ${r.address ?? ''} ${r.cuisines.map(cuisineLabel).join(' ')}`).includes(fold(q)) && (!withMenu || menuOf(r)) && (!awarded || !!r.accolades?.length) && (!place || !!spot(r)) && (!cuisine || r.cuisines.includes(cuisine)) && (!open || openNow(r.opening_hours)))
    .sort((a, b) => place && !here && spot(a)!.weight !== spot(b)!.weight ? spot(b)!.weight - spot(a)!.weight : awarded && !here ? honor(b) - honor(a) : here ? (distanceKm(here, a) ?? 1e9) - (distanceKm(here, b) ?? 1e9) : Number(menuOf(b)) - Number(menuOf(a)))
  return <section className="page wide">
    <h1>Restauranger</h1>
    <div className="filters">
      <input type="search" aria-label="Sök restaurang eller område" placeholder="Namn, kök eller område" value={q} onChange={(e) => setQ(e.target.value)} />
      <select aria-label="Kök" value={cuisine} onChange={(e) => setCuisine(e.target.value)}><option value="">Alla kök</option>{cuisines.map((c) => <option key={c} value={c}>{CUISINES[c] ? cuisineLabel(c) : c}</option>)}</select>
      <select aria-label="Plats" value={place} onChange={(e) => setPlace(e.target.value)}><option value="">Alla platser</option>{Object.entries(FEATURES).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}</select>
      <button className="toggle" aria-pressed={withMenu} onClick={() => setWithMenu(!withMenu)}>Med meny</button>
      <button className="toggle" aria-pressed={awarded} onClick={() => setAwarded(!awarded)}>Prisade</button>
      <button className="toggle" aria-pressed={open} onClick={() => setOpen(!open)}>Öppet nu</button>
      <button className="toggle" aria-pressed={!!here} onClick={() => here ? setHere(null) : locate().then((p) => { setHere(p); setHint('') }, (e) => setHint(e.message))}>Närmast</button>
    </div>
    {place && <p className="quiet small" style={{ marginTop: 14 }}>De som guiderna lyfter fram kommer först.{place === 'outdoor' && ' Övriga uteserveringar kommer från OpenStreetMap.'}</p>}
    {hint && <p className="note">{hint}</p>}
    {!shown.length && <p className="empty">{data.length ? 'Ingen restaurang passar filtren.' : 'Inga restauranger är publicerade än.'}</p>}
    {shown.length > 0 && <p className="quiet small" style={{ marginTop: 18 }}>{shown.length.toLocaleString('sv-SE')} {shown.length === 1 ? 'restaurang' : 'restauranger'}</p>}
    <ul className="places">{shown.slice(0, count).map((r) => { const km = here && distanceKm(here, r), now = openNow(r.opening_hours)
      return <li key={r.id}><Link to={`/r/${r.slug}`}><Cover name={r.name} images={r.restaurant_images} cuisines={r.cuisines} /><div><h2>{r.name}</h2>
        <p>{[r.cuisines.map(cuisineLabel).join(', '), r.district, r.price_level && '$'.repeat(r.price_level), km != null && `${km.toFixed(1).replace('.', ',')} km`].filter(Boolean).join(' · ')}</p>
        {place && spot(r)?.note && <p className="small award">{spot(r)!.note}{spot(r)!.seasonal && '. Bara sommar'}</p>}
        {!place && honor(r) > 0 && <p className="small award">{r.accolades!.find((a) => a.weight === honor(r))!.label}</p>}
        <p className="quiet small">{menuOf(r) ? <span className="has">Meny med priser</span> : 'Meny saknas än'}{now !== null && (now ? ' · Öppet nu' : ' · Stängt nu')}</p></div></Link></li> })}</ul>
    {shown.length > count && <p style={{ textAlign: 'center', marginTop: 34 }}><button className="line-button" onClick={() => setCount(count + PAGE)}>Visa fler</button></p>}
  </section>
}
