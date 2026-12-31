import { type FormEvent, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { type CatalogDish, conceptFor, distanceKm, isWholeDish, kr, matchScore } from '../../supabase/functions/_shared/catalog.ts'
import { db, imageUrl, locate, must, useLoad } from '../lib.ts'
import { Failed, Marks, Price, Provenance, Waiting } from '../ui.tsx'

const SORTS = { match: 'Bästa matchning', price: 'Lägsta pris', rating: 'Högsta betyg', near: 'Närmast' }
type Sort = keyof typeof SORTS
export function Compare() {
  const [params, setParams] = useSearchParams(), q = params.get('q') ?? '', [text, setText] = useState(q), [sort, setSort] = useState<Sort>('match'), [here, setHere] = useState<{ lat: number; lng: number } | null>(null), [hint, setHint] = useState(''), [count, setCount] = useState(40)
  const { data, error, reload } = useLoad(async () => {
    const concept = conceptFor(q); if (!concept) return null
    const rows = must(await db.rpc('search_dishes', { p_terms: concept.terms, p_limit: 600, p_categories: concept.categories ?? [] })) as unknown as CatalogDish[]
    const hits = rows.map((d) => ({ d, score: matchScore(d, concept) })).filter((x) => x.score > 0), whole = hits.filter((x) => isWholeDish(x.d, concept))
    // Söker någon på just ett tillbehör, t.ex. "pommes", visas träffarna ändå.
    return whole.length ? { hits: whole, left: hits.length - whole.length } : { hits, left: 0 }
  }, [q])
  const search = (s: string) => { setCount(40); setText(s); setParams(s.trim() ? { q: s.trim() } : {}) }
  const pick = (s: Sort) => { if (s === 'near' && !here) return locate().then((p) => { setHere(p); setSort('near'); setHint('') }, (e) => setHint(e.message)); setSort(s); setHint('') }
  const km = (d: CatalogDish) => (here && distanceKm(here, d)) ?? null, price = (d: CatalogDish) => d.price ?? 1e9
  const rows = data?.hits.toSorted((a, b) => (sort === 'price' ? 0 : sort === 'rating' ? (b.d.rating ?? -1) - (a.d.rating ?? -1) : sort === 'near' ? (km(a.d) ?? 1e9) - (km(b.d) ?? 1e9) : b.score - a.score) || price(a.d) - price(b.d))
  const prices = (data?.hits ?? []).map((x) => x.d.price).filter((p): p is number => p !== null).sort((a, b) => a - b), spread = prices.length > 7 ? [0.25, 0.5, 0.75].map((q) => prices[Math.floor(prices.length * q)]) : null
  return <section className="page">
    <h1>Jämför en rätt</h1>
    <form className="ask slim" onSubmit={(e: FormEvent) => { e.preventDefault(); search(text) }}><input type="search" aria-label="Vilken rätt vill du jämföra?" placeholder="Cheeseburgare" value={text} onChange={(e) => setText(e.target.value)} /><button className="gold-button">Jämför</button></form>
    <div className="filters chips">{['Cheeseburgare', 'Pasta', 'Pizza', 'Steak', 'Sushi', 'Ramen', 'Råbiff', 'Köttbullar'].map((x) => <button key={x} className="toggle" aria-pressed={q === x} onClick={() => search(x)}>{x}</button>)}</div>
    {error && <Failed error={error} retry={reload} />}
    {q && !data && !error && <Waiting>Läser menyerna</Waiting>}
    {rows && (rows.length ? <>
      <div className="result-head"><p>{rows.length} {rows.length === 1 ? 'rätt' : 'rätter'} på {new Set(rows.map((x) => x.d.restaurant_id)).size === 1 ? '1 restaurang' : `${new Set(rows.map((x) => x.d.restaurant_id)).size} restauranger`}</p><label>Sortera <select value={sort} onChange={(e) => pick(e.target.value as Sort)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
      {spread && <dl className="spread"><div><dt>Mittpris</dt><dd>{kr(spread[1])}</dd></div><div><dt>Hälften kostar</dt><dd>{Math.round(spread[0])}–{kr(spread[2])}</dd></div></dl>}
      {data!.left > 0 && <p className="note">{data!.left === 1 ? '1 smårätt eller tillbehör räknas' : `${data!.left} smårätter, barnportioner och tillbehör räknas`} inte med.</p>}
      {hint && <p className="note">{hint}</p>}
      {sort === 'rating' && rows.every((x) => x.d.rating === null) && <p className="note">Inget betyg är inlagt för de här restaurangerna, så listan är sorterad efter pris.</p>}
      <ul className="versus">{rows.slice(0, count).map(({ d }) => <li key={d.id}>{d.image_path && <img src={imageUrl(d.image_path)} alt={d.name} loading="lazy" />}<div>
        <div className="dish-line"><h2>{d.name}</h2><i /><Price value={d.price} note={d.price_note} estimated={d.price_estimated} /></div>
        {d.description && <p>{d.description}</p>}
        <p className="details"><Marks {...d} />{d.price !== null && d.portion_grams && !d.price_note && <span>{d.portion_grams} g, {kr((d.price / d.portion_grams) * 100)} per 100 g</span>}</p>
        <p><Link to={`/r/${d.slug}`}>{d.restaurant_name}</Link><span className="quiet"> {[d.address ?? d.district, d.rating && `betyg ${String(d.rating).replace('.', ',')}`, km(d) !== null && `${km(d)!.toFixed(1).replace('.', ',')} km`].filter(Boolean).join(', ')}</span></p>
        <Provenance verification={d.verification} updated={d.prices_verified_at ?? d.content_updated_at} /></div></li>)}</ul>
      {rows.length > count && <p style={{ textAlign: 'center', marginTop: 30 }}><button className="line-button" onClick={() => setCount(count + 40)}>Visa fler</button></p>}</>
      : <p className="empty">Ingen publicerad meny innehåller ”{q}”.</p>)}
    {!q && <p className="quiet">Se vad samma rätt kostar på olika restauranger.</p>}
  </section>
}
