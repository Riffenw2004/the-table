import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CUISINES, cuisineLabel, distanceKm } from '../../supabase/functions/_shared/catalog.ts'
import { isOpen, parseHours, stockholmNow } from '../../supabase/functions/_shared/hours.ts'
import { fold } from '../../supabase/functions/_shared/menu.ts'
import { db, FULL, type FullRestaurant, locate, must, useLoad } from '../lib.ts'
import { Cover, Failed, Waiting } from '../ui.tsx'

export const openNow = (hours: string | null) => { const w = parseHours(hours); return w && isOpen(w, stockholmNow()) }
export function Restaurants() {
  const { data, error, reload } = useLoad(async () => must(await db.from('restaurants').select(FULL).eq('status', 'published').order('name')) as unknown as FullRestaurant[], [])
  const [q, setQ] = useState(''), [cuisine, setCuisine] = useState(''), [open, setOpen] = useState(false), [here, setHere] = useState<{ lat: number; lng: number } | null>(null), [hint, setHint] = useState('')
  const cuisines = useMemo(() => [...new Set(data?.flatMap((r) => r.cuisines))].sort((a, b) => cuisineLabel(a).localeCompare(cuisineLabel(b), 'sv')), [data])
  if (error) return <section className="page"><Failed error={error} retry={reload} /></section>
  if (!data) return <section className="page"><Waiting /></section>
  const menuOf = (r: FullRestaurant) => r.menus.some((m) => m.status === 'published')
  const shown = data.filter((r) => fold(`${r.name} ${r.district ?? ''} ${r.address ?? ''}`).includes(fold(q)) && (!cuisine || r.cuisines.includes(cuisine)) && (!open || openNow(r.opening_hours)))
    .sort((a, b) => here ? (distanceKm(here, a) ?? 1e9) - (distanceKm(here, b) ?? 1e9) : Number(menuOf(b)) - Number(menuOf(a)))
  return <section className="page">
    <h1>Restauranger</h1>
    <div className="filters">
      <input type="search" aria-label="Sök restaurang eller område" placeholder="Namn, gata eller område" value={q} onChange={(e) => setQ(e.target.value)} />
      <select aria-label="Kök" value={cuisine} onChange={(e) => setCuisine(e.target.value)}><option value="">Alla kök</option>{cuisines.map((c) => <option key={c} value={c}>{CUISINES[c] ? cuisineLabel(c) : c}</option>)}</select>
      <button className="toggle" aria-pressed={open} onClick={() => setOpen(!open)}>Öppet nu</button>
      <button className="toggle" aria-pressed={!!here} onClick={() => here ? setHere(null) : locate().then((p) => { setHere(p); setHint('') }, (e) => setHint(e.message))}>Närmast</button>
    </div>
    {hint && <p className="note">{hint}</p>}
    {!shown.length && <p className="empty">{data.length ? 'Ingen restaurang passar filtren.' : 'Inga restauranger är publicerade än.'}</p>}
    <ul className="places">{shown.map((r) => { const km = here && distanceKm(here, r), now = openNow(r.opening_hours)
      return <li key={r.id}><Link to={`/r/${r.slug}`}><Cover name={r.name} images={r.restaurant_images} /><div><h2>{r.name}</h2>
        <p>{[r.cuisines.map(cuisineLabel).join(', '), r.district, r.price_level && '$'.repeat(r.price_level), km != null && `${km.toFixed(1).replace('.', ',')} km`].filter(Boolean).join(' · ')}</p>
        <p className="quiet small">{menuOf(r) ? 'Meny med priser' : 'Meny saknas än'}{now !== null && (now ? ' · Öppet nu' : ' · Stängt nu')}</p></div></Link></li> })}</ul>
  </section>
}
