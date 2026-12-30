import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { VERIFICATION, type Verification } from '../../supabase/functions/_shared/catalog.ts'
import { date, db, type Dish, imageUrl, type Menu, must, toAppError, useLoad } from '../lib.ts'
import { Failed, Waiting } from '../ui.tsx'
import { uploadImage } from './Edit.tsx'
import { EMPTY, type Fields, ItemFields } from './ItemFields.tsx'

type Row = Dish & { changed?: boolean }
export function MenuEditor() {
  const { id } = useParams(), [rows, setRows] = useState<Row[]>([]), [message, setMessage] = useState('')
  const { data, error, reload } = useLoad(async () => {
    const [m, d] = await Promise.all([db.from('menus').select('*, current_verification').eq('id', id!).single(), db.from('dishes').select('*').eq('menu_id', id!).order('sort')])
    return { menu: must(m) as unknown as Menu, dishes: must(d) as unknown as Dish[] }
  }, [id])
  useEffect(() => { // En omladdning får inte skriva över det som ännu inte är sparat.
    if (data) setRows((old) => data.dishes.map((d) => old.find((o) => o.id === d.id && o.changed) ?? d)) }, [data])
  if (error) return <Failed error={error} retry={reload} />
  if (!data) return <Waiting>Hämtar menyn</Waiting>
  const { menu } = data, changed = rows.filter((r) => r.changed)
  const run = async (work: () => Promise<unknown>, done = '', fresh = true) => { setMessage(''); try { await work(); setMessage(done); if (fresh) reload() } catch (e) { setMessage(toAppError(e).message) } }
  const update = (patch: Partial<Menu>, done: string) => run(async () => must(await db.from('menus').update(patch).eq('id', menu.id).select('id').single()), done)
  const change = (rid: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.id === rid ? { ...r, ...patch, changed: true } : r)))
  const save = () => {
    if (changed.some((r) => !r.name.trim())) return setMessage('Alla rätter måste ha ett namn.')
    return run(async () => { for (const { changed: _, id: rid, menu_id: _m, restaurant_id: _r, ...r } of changed) must(await db.from('dishes').update(r).eq('id', rid).select('id').single()); setRows((all) => all.map((r) => (changed.includes(r) ? { ...r, changed: false } : r))) }, 'Sparat.')
  }
  const guard = (work: () => void) => changed.length ? setMessage('Spara ändringarna först.') : work()
  const add = () => guard(() => run(async () => must(await db.from('dishes').insert({ ...EMPTY, name: 'Ny rätt', menu_id: menu.id, restaurant_id: menu.restaurant_id, sort: Math.max(0, ...rows.map((r) => r.sort)) + 1 }).select('id'))))
  return <>
    <p><Link to={`/admin/r/${menu.restaurant_id}`}>Tillbaka till restaurangen</Link></p>
    <h1>{menu.name}</h1>
    <p className="quiet">Ändrad {date(menu.content_updated_at)}. {menu.prices_verified_at ? `Priser kontrollerade ${date(menu.prices_verified_at)}.` : 'Priserna är inte kontrollerade.'} {menu.source_url && <a href={menu.source_url} target="_blank" rel="noreferrer">Källa</a>}</p>
    {menu.current_verification === 'outdated' && menu.verification !== 'outdated' && <p className="note">Visas som inaktuell eftersom priserna inte har kontrollerats på 180 dagar.</p>}
    <div className="form" style={{ margin: '18px 0' }}>
      <label>Menyns namn<input defaultValue={menu.name} key={menu.name} onBlur={(e) => e.target.value.trim() && e.target.value !== menu.name && update({ name: e.target.value.trim() }, 'Namnet är sparat.')} /></label>
      <label>Status<select value={menu.verification} onChange={(e) => update({ verification: e.target.value as Verification }, 'Statusen är sparad.')}>{Object.entries(VERIFICATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Synlighet<select value={menu.status} onChange={(e) => update({ status: e.target.value as Menu['status'] }, 'Synligheten är sparad.')}><option value="draft">Utkast</option><option value="published">Publicerad</option><option value="archived">Arkiverad</option></select></label>
      <button className="line-button" style={{ alignSelf: 'end' }} onClick={() => update({ prices_verified_at: new Date().toISOString() }, 'Priserna är markerade som kontrollerade i dag.')}>Priserna stämmer i dag</button>
    </div>
    <div className="review" style={{ gap: 0 }}>{rows.map((r) => <div key={r.id} className="item">
      <ItemFields value={r as Fields} change={(p) => change(r.id, p)} />
      <div className="checks">
        {r.image_path && <img src={imageUrl(r.image_path)} alt="" style={{ width: 66, height: 44, objectFit: 'cover' }} />}
        <label className="text-button" style={{ cursor: 'pointer' }}>{r.image_path ? 'Byt bild' : 'Lägg till bild'}<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => change(r.id, { image_path: await uploadImage(menu.restaurant_id, f) }), 'Bilden är uppladdad. Spara för att visa den.', false) }} /></label>
        <label className="check"><input type="checkbox" checked={r.price_estimated} onChange={(e) => change(r.id, { price_estimated: e.target.checked })} />Uppskattat pris</label>
        <button className="text-button" onClick={() => guard(() => { if (confirm(`Ta bort ${r.name}?`)) run(async () => must(await db.from('dishes').delete().eq('id', r.id).select('id'))) })}>Ta bort</button></div>
    </div>)}</div>
    <div className="sticky-actions"><button className="gold-button" disabled={!changed.length} onClick={save}>{changed.length ? `Spara ${changed.length} ändringar` : 'Allt är sparat'}</button><button className="line-button" onClick={add}>Lägg till rätt</button>{message && <p className="note" role="status">{message}</p>}</div>
  </>
}
