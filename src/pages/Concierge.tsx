import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FEATURES, kr } from '../../supabase/functions/_shared/catalog.ts'
import type { Answer, Pick } from '../../supabase/functions/_shared/concierge.ts'
import { callFunction, chat, table, toAppError } from '../lib.ts'
import { Dish, type Kind, LaidTable } from '../art.tsx'
import { Price, Provenance } from '../ui.tsx'

const IDEAS = ['Något att dricka med riktigt fin utsikt.', 'Middag för fyra, max 350 kr per person. En är vegetarian.', 'Var hittar jag en bra steak under 300 kr?', 'Vilken restaurang har bäst pasta under 200 kr?', 'Riktigt bra kött, priset spelar ingen roll.', 'Riktigt bra kött för 500 kr per person.']
const CRAVINGS: [string, Kind][] = [['Sushi', 'sushi'], ['Pizza', 'pizza'], ['Pasta', 'pasta'], ['Burgare', 'burger'], ['Steak', 'steak'], ['Ramen', 'ramen'], ['Kebab', 'kebab'], ['Tacos', 'taco'], ['Curry', 'curry'], ['Sallad', 'greens']]
type Turn = { role: 'user'; content: string } | { role: 'assistant'; content: string; answer: Answer }

export function Concierge() {
  const { turns, wishes } = chat.use() as { turns: Turn[]; wishes: unknown }
  const [text, setText] = useState(''), [pending, setPending] = useState<string | null>(null), [error, setError] = useState(''), latest = useRef<HTMLDivElement>(null)
  useEffect(() => { if (pending || turns.length) latest.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [pending, turns.length])
  async function ask(message: string) {
    message = message.trim(); if (!message || pending) return
    setPending(message); setText(''); setError('')
    try {
      const answer = await callFunction<Answer>('concierge', { message, wishes, history: turns.slice(-12).map(({ role, content }) => ({ role, content })) })
      // Modellen får veta vad den visade, inte bara vad den skrev.
      const shown = answer.picks.map((p) => `${p.name}: ${p.lines.map((l) => `${l.quantity} × ${l.name}${l.price ? ` ${kr(l.price)}` : ''}`).join(', ')}`).join('\n')
      chat.set({ turns: [...turns, { role: 'user', content: message }, { role: 'assistant', content: `${answer.text}${shown ? `\n${shown}` : ''}`.slice(0, 3900), answer }], wishes: answer.wishes })
    } catch (e) { setError(toAppError(e).message); setText(message) }
    setPending(null)
  }
  const form = <form className="ask" onSubmit={(e: FormEvent) => { e.preventDefault(); ask(text) }}>
    <textarea aria-label="Skriv till conciergen" value={text} rows={turns.length ? 1 : 2} maxLength={1000} placeholder={turns.length ? 'Fortsätt samtalet' : 'Vi är två, sugna på pasta, högst 300 kr var'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text) } }} />
    <button className="gold-button" disabled={!text.trim() || !!pending}>Fråga</button>
  </form>
  if (!turns.length && !pending) return <><LaidTable /><section className="welcome">
    <h1>Vad är ni sugna på i&nbsp;kväll?</h1>
    <p>Berätta hur många ni är och vad det får kosta. Conciergen läser menyerna och föreslår vad ni ska beställa.</p>
    {form}{error && <p className="note" role="alert">{error}</p>}
    <h2>Jämför priser på en rätt</h2>
    <ul className="cravings">{CRAVINGS.map(([name, kind]) => <li key={name}><Link to={`/jamfor?q=${name}`}><Dish kind={kind} /><span>{name}</span></Link></li>)}</ul>
    <h2>Välj ställe efter platsen</h2>
    <ul className="settings">{Object.entries(FEATURES).map(([k, [label]]) => <li key={k}><Link to={`/restauranger?plats=${k}`}>{label}</Link></li>)}</ul>
    <h2>Eller börja med en fråga</h2>
    <ul className="ideas">{IDEAS.map((i) => <li key={i}><button onClick={() => ask(i)}>{i}</button></li>)}</ul>
  </section></>
  return <section className="talk">
    <button className="text-button restart" onClick={() => { chat.set({ turns: [], wishes: null }); setError('') }}>Börja om</button>
    {turns.map((t, i) => t.role === 'user' ? <p key={i} className="said" ref={i === turns.length - 2 && !pending ? latest as any : undefined}>{t.content}</p> : <Reply key={i} answer={t.answer} />)}
    {pending && <div ref={latest}><p className="said">{pending}</p><p className="waiting" role="status">Läser menyerna</p></div>}
    <div className="dock">{error && <p className="note" role="alert">{error}</p>}{form}</div>
  </section>
}

function Reply({ answer: a }: { answer: Answer }) {
  return <div className="reply">
    <p className="answer">{a.text}</p>
    {a.notes.map((n) => <p key={n} className="note">{n}</p>)}
    {a.comparison.length > 0 && <div className="scroll"><table><thead><tr><th>Restaurang</th><th>Huvudrätter</th><th>Mittpris</th><th>Vegetariskt</th></tr></thead>
      <tbody>{a.comparison.map((r) => <tr key={r.slug}><td><Link to={`/r/${r.slug}`}>{r.name}</Link></td><td>{r.main_from === null ? 'Priser saknas' : `${Math.round(r.main_from)}–${kr(r.main_to!)}`}</td><td>{r.main_median === null ? '–' : kr(r.main_median)}</td><td>{r.vegetarian ? `${r.vegetarian} märkta` : 'Inget märkt'}</td></tr>)}</tbody></table></div>}
    {a.picks.map((p) => <Suggestion key={p.restaurant_id} pick={p} />)}
    {a.picks.length > 0 && a.engine === 'rules' && <p className="quiet small">Framräknat direkt ur menyerna, utan språkmodell.</p>}
  </div>
}

function Suggestion({ pick: p }: { pick: Pick }) {
  const t = table.use(), taken = t?.slug === p.slug && p.lines.every((l) => t.lines.some((x) => x.id === l.dish_id))
  const take = () => { if (!t || t.slug === p.slug || confirm(`Ditt bord har rätter från ${t.name}. Byt till ${p.name}?`)) table.set({ slug: p.slug, name: p.name, party: p.party, lines: p.lines.reduce<any[]>((all, l) => { const have = all.find((x) => x.id === l.dish_id); if (have) have.quantity += l.quantity; else all.push({ id: l.dish_id, name: l.name, price: l.price, estimated: l.estimated, quantity: l.quantity }); return all }, []) }) }
  return <article className="card-menu">
    <h3><Link to={`/r/${p.slug}`}>{p.name}</Link></h3>
    {p.reasons.length > 0 && <p className="quiet">{p.reasons.join('. ')}.</p>}
    {p.lines.length > 0 && <ul className="lines">{p.lines.map((l, i) => <li key={i}><span className="dish-name">{p.kind === 'dinner' && l.quantity > 1 ? `${l.quantity} × ` : ''}{l.name}{l.note && <span className="mark">{l.note}</span>}</span><i /><Price value={l.price === null ? null : l.price * (p.kind === 'dinner' ? l.quantity : 1)} estimated={l.estimated} /></li>)}</ul>}
    {p.total !== null && <p className="total"><span>{p.party > 1 ? `${kr(p.per_person!)} per person` : 'Summa'}</span><b>{kr(p.total)}</b></p>}
    {p.caveats.map((c) => <p key={c} className="note">{c}</p>)}
    {p.lines.length > 0 && <Provenance verification={p.verification} updated={p.updated} source={p.source_url} />}
    <div className="actions">{p.kind === 'dinner' && <button className="gold-button" onClick={take} disabled={taken}>{taken ? 'På ditt bord' : 'Välj middagen'}</button>}<Link className="line-button" to={`/r/${p.slug}`}>{p.lines.length ? 'Se hela menyn' : 'Visa restaurangen'}</Link></div>
  </article>
}
