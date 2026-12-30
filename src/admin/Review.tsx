import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { DraftDish } from '../../supabase/functions/_shared/menu.ts'
import { db, type Menu, type MenuImport, must, toAppError, useLoad } from '../lib.ts'
import { Failed, Waiting } from '../ui.tsx'
import { EMPTY, ItemFields } from './ItemFields.tsx'

type Row = DraftDish & { keep: boolean; key: number }
export function Review() {
  const { id } = useParams(), go = useNavigate(), [rows, setRows] = useState<Row[]>([]), [name, setName] = useState('À la carte'), [replaces, setReplaces] = useState(''), [message, setMessage] = useState(''), [only, setOnly] = useState(false)
  const { data, error, reload } = useLoad(async () => {
    const i = must(await db.from('menu_imports').select('*').eq('id', id!).single()) as MenuImport
    const menus = must(await db.from('menus').select('*').eq('restaurant_id', i.restaurant_id).eq('status', 'published')) as Menu[], r = must(await db.from('restaurants').select('name').eq('id', i.restaurant_id).single()) as { name: string }
    const file = i.source_file ? (await db.storage.from('menu-files').createSignedUrl(i.source_file, 3600)).data?.signedUrl : null
    return { i, menus, name: r.name, original: file ?? i.source_url }
  }, [id])
  useEffect(() => { if (data) { setRows(data.i.items.map((d, key) => ({ ...d, key, keep: !d.issues.includes('Dubblett') }))); setReplaces(data.menus[0]?.id ?? ''); if (data.menus[0]) setName(data.menus[0].name) } }, [data])
  if (error) return <Failed error={error} retry={reload} />
  if (!data) return <Waiting>Hämtar utkastet</Waiting>
  if (data.i.status !== 'review') return <><h1>{data.name}</h1><p>Den här importen är redan hanterad.</p></>
  const kept = rows.filter((r) => r.keep && r.name.trim()), flagged = rows.filter((r) => r.issues.length)
  const change = (key: number, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  async function finish(work: () => Promise<unknown>, to: string) { setMessage(''); try { await work(); go(to) } catch (e) { setMessage(toAppError(e).message) } }
  const publish = () => {
    const open = kept.filter((r) => r.issues.some((x) => /källan|bild/.test(x))).length
    if (open && !confirm(`${open} rader kunde inte kontrolleras mot källan. Har du jämfört dem med originalet?`)) return
    finish(async () => must(await db.rpc('publish_import', { p_import: data.i.id, p_menu_name: name.trim() || 'À la carte', p_replaces: replaces || null, p_items: kept.map(({ keep, key, issues, ...d }) => d) })), `/admin/r/${data.i.restaurant_id}`)
  }
  return <>
    <h1>Granska {data.name}</h1>
    <p className="quiet">{rows.length} rätter lästa {data.i.extractor === 'claude' ? 'med AI' : 'med regler, utan AI'}. {flagged.length ? `${flagged.length} behöver din blick.` : 'Alla namn och priser finns i källan.'} {data.original && <a href={data.original} target="_blank" rel="noreferrer">Öppna originalet</a>}</p>
    {data.i.warnings.map((w) => <p key={w} className="note">{w}</p>)}
    {data.i.raw_text && <details style={{ marginTop: 14 }}><summary>Visa texten som lästes</summary><pre className="source">{data.i.raw_text}</pre></details>}
    {flagged.length > 0 && <label className="check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />Visa bara rader att kontrollera</label>}
    <div className="review" style={{ gap: 0, marginTop: 14 }}>{rows.map((r, n) => (!only || r.issues.length > 0) && <div key={r.key} className={r.keep ? 'item' : 'item off'}>
      {r.section !== rows[n - 1]?.section && <h2 style={{ margin: 0 }}>{r.section ?? 'Utan rubrik'}</h2>}
      <ItemFields value={r} change={(p) => change(r.key, p)} />
      <div className="checks"><label className="check"><input type="checkbox" checked={r.keep} onChange={(e) => change(r.key, { keep: e.target.checked })} />Ta med</label>{r.issues.map((x) => <span key={x} className="note">{x}</span>)}</div>
    </div>)}</div>
    <button className="line-button" onClick={() => setRows([...rows, { ...EMPTY, issues: [], keep: true, key: Date.now() }])}>Lägg till rätt</button>
    <div className="sticky-actions"><input aria-label="Menyns namn" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      {data.menus.length > 0 && <select aria-label="Ersätter" style={{ width: 'auto' }} value={replaces} onChange={(e) => setReplaces(e.target.value)}>{data.menus.map((m) => <option key={m.id} value={m.id}>Ersätter {m.name}</option>)}<option value="">Ny meny bredvid</option></select>}
      <button className="gold-button" disabled={!kept.length} onClick={publish}>Publicera {kept.length} rätter</button>
      <button className="text-button" onClick={() => confirm('Kasta utkastet?') && finish(async () => must(await db.from('menu_imports').update({ status: 'discarded' }).eq('id', data.i.id).select('id')), `/admin/r/${data.i.restaurant_id}`)}>Kasta</button>{message && <p className="note" role="alert">{message}</p>}</div>
  </>
}
