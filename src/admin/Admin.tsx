import type { Session } from '@supabase/supabase-js'
import { type FormEvent, useEffect, useState } from 'react'
import { Link, Route, Routes, useNavigate } from 'react-router-dom'
import { VERIFICATION } from '../../supabase/functions/_shared/catalog.ts'
import { fold } from '../../supabase/functions/_shared/menu.ts'
import { allRows, db, FULL, type FullRestaurant, must, toAppError, useLoad } from '../lib.ts'
import { Failed, Waiting } from '../ui.tsx'
import { EditRestaurant } from './Edit.tsx'
import { MenuEditor } from './MenuEditor.tsx'
import { Review } from './Review.tsx'

export default function Admin() {
  const [session, setSession] = useState<Session | null | undefined>()
  useEffect(() => { db.auth.getSession().then(({ data }) => setSession(data.session)); const { data } = db.auth.onAuthStateChange((_, s) => setSession((old) => (old?.user.id === s?.user.id && old !== undefined ? old : s))); return () => data.subscription.unsubscribe() }, [])
  if (session === undefined) return <section className="admin"><Waiting>Öppnar</Waiting></section>
  return session ? <Access key={session.user.id} session={session} /> : <SignIn />
}

function SignIn() {
  const [fresh, setFresh] = useState(false), [message, setMessage] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage('')
    const f = new FormData(e.currentTarget), email = String(f.get('email')), password = String(f.get('password'))
    try {
      if (fresh) { const { session } = must(await db.auth.signUp({ email, password })); if (!session) { setFresh(false); setMessage('Kontot är skapat. Öppna länken i mejlet för att bekräfta adressen, även om sidan den leder till inte laddar. Logga sedan in här.') } }
      else { const { error } = await db.auth.signInWithPassword({ email, password }); if (error) throw error }
    } catch (x) { setMessage(toAppError(x).message) }
    setBusy(false)
  }
  return <section className="admin"><h1>{fresh ? 'Skapa konto' : 'Logga in'}</h1><p className="quiet" style={{ marginBottom: 20 }}>För den som sköter restauranger och menyer.</p>
    <form className="form narrow" onSubmit={submit}><label>E-post<input name="email" type="email" autoComplete="email" required /></label><label>Lösenord<input name="password" type="password" minLength={8} autoComplete={fresh ? 'new-password' : 'current-password'} required /></label>
      {message && <p className="note" role="status">{message}</p>}<button className="gold-button" disabled={busy}>{fresh ? 'Skapa konto' : 'Logga in'}</button></form>
    <button className="text-button" onClick={() => { setFresh(!fresh); setMessage('') }}>{fresh ? 'Jag har redan ett konto' : 'Skapa konto'}</button></section>
}

function Access({ session }: { session: Session }) {
  const { data, error, reload } = useLoad(async () => must(await db.rpc('my_access')) as { admin: boolean; restaurants: string[] }, []), [code, setCode] = useState(''), [message, setMessage] = useState('')
  if (error) return <section className="admin"><Failed error={error} retry={reload} /></section>
  if (!data) return <section className="admin"><Waiting>Öppnar</Waiting></section>
  const bar = <div className="bar"><span>{session.user.email}</span><Link to="/admin">Restauranger</Link><Link to="/">Till appen</Link><button className="text-button" style={{ padding: 0 }} onClick={() => db.auth.signOut()}>Logga ut</button></div>
  if (!data.admin && !data.restaurants.length) return <section className="admin">{bar}<h1>Ange administratörskod</h1><p className="quiet">Kontot har inga restauranger att sköta. Har du fått en kod gör den kontot till administratör. Koden gäller en gång.</p>
    <form className="form narrow" style={{ marginTop: 18 }} onSubmit={async (e) => { e.preventDefault(); try { must(await db.rpc('redeem_admin_code', { p_code: code })) ? reload() : setMessage('Koden stämmer inte.') } catch (x) { setMessage(toAppError(x).message) } }}>
      <label>Kod<input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" autoComplete="off" required /></label>{message && <p className="note" role="alert">{message}</p>}<button className="gold-button">Aktivera</button></form></section>
  return <section className="admin">{bar}<Routes>
    <Route index element={<List admin={data.admin} mine={data.restaurants} />} />
    <Route path="r/:id" element={<EditRestaurant admin={data.admin} />} />
    <Route path="meny/:id" element={<MenuEditor />} />
    <Route path="granska/:id" element={<Review />} />
  </Routes></section>
}

function List({ admin, mine }: { admin: boolean; mine: string[] }) {
  const go = useNavigate(), [q, setQ] = useState(''), [message, setMessage] = useState('')
  const { data, error, reload } = useLoad(async () => {
    const [r, i] = await Promise.all([allRows<FullRestaurant>((a, b) => (admin ? db.from('restaurants').select(FULL) : db.from('restaurants').select(FULL).in('id', mine)).order('name').order('id').range(a, b)), db.from('menu_imports').select('id, restaurant_id, method, source_url, created_at, items').eq('status', 'review').order('created_at', { ascending: false })])
    return { restaurants: r, waiting: must(i) as { id: string; restaurant_id: string; items: unknown[] }[] }
  }, [])
  if (error) return <Failed error={error} retry={reload} />
  if (!data) return <Waiting>Hämtar restauranger</Waiting>
  async function create() {
    const name = prompt('Restaurangens namn')?.trim(); if (!name) return
    const base = fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'restaurang', slug = data!.restaurants.some((r) => r.slug === base) ? `${base}-${Date.now().toString(36)}` : base
    try { go(`r/${(must(await db.from('restaurants').insert({ name, slug }).select('id').single()) as { id: string }).id}`) } catch (e) { setMessage(toAppError(e).message) }
  }
  const nameOf = (id: string) => data.restaurants.find((r) => r.id === id)?.name
  return <>
    <h1>Restauranger</h1>{message && <p className="note" role="alert">{message}</p>}
    {data.waiting.length > 0 && <><h2>Väntar på granskning</h2><ul className="rows">{data.waiting.map((i) => <li key={i.id}><Link to={`granska/${i.id}`}>{nameOf(i.restaurant_id)}</Link><span className="quiet">{i.items.length} rätter</span></li>)}</ul><h2>Alla restauranger</h2></>}
    <div className="filters"><input type="search" aria-label="Sök restaurang" placeholder="Sök" value={q} onChange={(e) => setQ(e.target.value)} />{admin && <button className="gold-button" onClick={create}>Lägg till restaurang</button>}</div>
    <ul className="rows">{data.restaurants.filter((r) => fold(r.name).includes(fold(q))).map((r) => { const m = r.menus.filter((x) => x.status === 'published')
      return <li key={r.id}><Link to={`r/${r.id}`}>{r.name}</Link>{r.status !== 'published' && <span className="mark">Utkast</span>}<span className="quiet">{m.length ? m.map((x) => `${x.name}: ${VERIFICATION[x.current_verification].toLowerCase()}`).join(', ') : 'Meny saknas'}</span></li> })}</ul>
  </>
}
