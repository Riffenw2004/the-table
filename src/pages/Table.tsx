import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { kr } from '../../supabase/functions/_shared/catalog.ts'
import { changeQuantity, table } from '../lib.ts'
import { Sheet } from '../ui.tsx'

/** Raden längst ned och beställningslistan. */
export function TableBar() {
  const t = table.use(), [open, setOpen] = useState(false), [copied, setCopied] = useState(false), { pathname } = useLocation()
  if (!t || pathname.startsWith('/admin')) return null
  const known = t.lines.filter((l) => l.price !== null), sum = known.reduce((s, l) => s + l.price! * l.quantity, 0), count = t.lines.reduce((s, l) => s + l.quantity, 0), unknown = t.lines.length - known.length
  const text = `${t.name}\n${t.lines.map((l) => `${l.quantity} × ${l.name}${l.price === null ? '' : `, ${kr(l.price * l.quantity)}`}`).join('\n')}\nSumma ${kr(sum)}`
  return <>
    <button className="table-bar" onClick={() => setOpen(true)}><span>Ditt bord på {t.name}</span><span>{count} val, {kr(sum)}</span></button>
    {open && <Sheet title="Ditt bord" close={() => { setOpen(false); setCopied(false) }}>
      <p className="quiet"><Link to={`/r/${t.slug}`} onClick={() => setOpen(false)}>{t.name}</Link></p>
      <ul className="order">{t.lines.map((l) => <li key={l.id}>
        <span className="stepper"><button aria-label={`Ta bort en ${l.name}`} onClick={() => changeQuantity(l.id, -1)}>−</button><b>{l.quantity}</b><button aria-label={`Lägg till en ${l.name}`} onClick={() => changeQuantity(l.id, 1)}>+</button></span>
        <span className="grow">{l.name}</span><span className="price">{l.price === null ? 'Pris saknas' : `${l.estimated ? '≈ ' : ''}${kr(l.price * l.quantity)}`}</span></li>)}</ul>
      <div className="split"><label htmlFor="party">Vi är</label><span className="stepper"><button aria-label="Färre personer" disabled={t.party < 2} onClick={() => table.set({ ...t, party: t.party - 1 })}>−</button><b id="party">{t.party}</b><button aria-label="Fler personer" onClick={() => table.set({ ...t, party: t.party + 1 })}>+</button></span></div>
      <dl className="sum"><div><dt>Totalt</dt><dd>{kr(sum)}</dd></div><div><dt>Per person</dt><dd>{kr(sum / t.party)}</dd></div></dl>
      {unknown > 0 && <p className="note">{unknown} av rätterna saknar pris i menyn och är inte medräknade.</p>}
      <p className="quiet small">Listan är din egen. Inget skickas till restaurangen.</p>
      <div className="actions"><button className="gold-button" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => prompt('Kopiera listan:', text))}>{copied ? 'Kopierad' : 'Kopiera listan'}</button><button className="text-button" onClick={() => { table.set(null); setOpen(false) }}>Töm bordet</button></div>
    </Sheet>}
  </>
}
