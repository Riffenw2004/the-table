import { type FormEvent, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ATMOSPHERES, CUISINES, VERIFICATION } from '../../supabase/functions/_shared/catalog.ts'
import { parseHours } from '../../supabase/functions/_shared/hours.ts'
import { AppError, callFunction, date, db, FULL, type FullRestaurant, imageUrl, must, toAppError, useLoad } from '../lib.ts'
import { Failed, Waiting } from '../ui.tsx'

/** Förminskar bilden i webbläsaren så att sidorna laddar snabbt. */
export async function uploadImage(restaurantId: string, file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new AppError('unsupported_image') }), scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) })
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new AppError('unsupported_image'))), 'image/jpeg', 0.84))
  const path = `${restaurantId}/${crypto.randomUUID()}.jpg`
  must(await db.storage.from('images').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }))
  return path
}

export function EditRestaurant({ admin }: { admin: boolean }) {
  const { id } = useParams(), go = useNavigate(), [message, setMessage] = useState('')
  const { data: r, error, reload } = useLoad(async () => must(await db.from('restaurants').select(FULL).eq('id', id!).single()) as unknown as FullRestaurant, [id])
  if (error) return <Failed error={error} retry={reload} />
  if (!r) return <Waiting>Hämtar restaurangen</Waiting>
  const run = async (work: () => Promise<unknown>, done = '') => { setMessage(''); try { await work(); setMessage(done); reload() } catch (e) { setMessage(toAppError(e).message) } }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget), s = (k: string) => String(f.get(k) ?? '').trim() || null, n = (k: string) => { const v = s(k); return v === null ? null : Number(v.replace(',', '.')) }
    const hours = s('opening_hours')
    if (hours && !parseHours(hours) && !confirm('Öppettiderna går inte att tolka och visas som ren text. Spara ändå?')) return
    if (n('rating') !== null && !s('rating_source')) { setMessage('Ange var betyget kommer ifrån.'); return }
    const patch: Record<string, unknown> = { name: s('name'), character: s('character'), address: s('address'), district: s('district'), lat: n('lat'), lng: n('lng'), price_level: n('price_level'), opening_hours: hours, phone: s('phone'), website: s('website'), booking_url: s('booking_url'), cuisines: f.getAll('cuisines'), atmosphere: f.getAll('atmosphere') }
    if (admin) Object.assign(patch, { rating: n('rating'), rating_count: n('rating_count'), rating_source: s('rating_source'), status: s('status') })
    run(async () => must(await db.from('restaurants').update(patch).eq('id', r!.id).select('id').single()), 'Sparat.')
  }
  const field = (name: keyof FullRestaurant, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label>{label}<input name={name} defaultValue={String(r[name] ?? '')} {...more} /></label>
  const active = r.menus.filter((m) => m.status !== 'archived')
  return <>
    <h1>{r.name}</h1>{message && <p className="note" role="status">{message}</p>}
    <p><Link to={`/r/${r.slug}`}>Visa i appen</Link></p>
    <h2>Menyer</h2>
    <ul className="rows">{active.map((m) => <li key={m.id}><Link to={`/admin/meny/${m.id}`}>{m.name}</Link>{m.status === 'draft' && <span className="mark">Utkast</span>}<span className="quiet">{VERIFICATION[m.current_verification]}, ändrad {date(m.content_updated_at)}</span></li>)}</ul>
    <button className="line-button" onClick={() => run(async () => go(`/admin/meny/${(must(await db.from('menus').insert({ restaurant_id: r.id }).select('id').single()) as { id: string }).id}`))}>Skapa tom meny</button>
    <h2>Läs in en meny</h2>
    <ImportMenu restaurant={r} />
    <h2>Bilder</h2>
    <p className="quiet small">Ladda bara upp bilder ni har rätt att använda. Den första blir omslag.</p>
    <ul className="rows">{[...r.restaurant_images].sort((a, b) => a.sort - b.sort).map((i, k) => <li key={i.id}><img src={imageUrl(i.path)} alt={i.alt ?? ''} style={{ width: 110, aspectRatio: '3/2', objectFit: 'cover' }} />
      {k > 0 && <button className="text-button" onClick={() => run(async () => must(await db.from('restaurant_images').update({ sort: Math.min(...r.restaurant_images.map((x) => x.sort)) - 1 }).eq('id', i.id).select('id')))}>Gör till omslag</button>}
      <button className="text-button" onClick={() => confirm('Ta bort bilden?') && run(async () => { must(await db.from('restaurant_images').delete().eq('id', i.id).select('id')); await db.storage.from('images').remove([i.path]) })}>Ta bort</button></li>)}</ul>
    <label className="line-button">Lägg till bild<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => { const path = await uploadImage(r.id, f); must(await db.from('restaurant_images').insert({ restaurant_id: r.id, path, alt: r.name, sort: r.restaurant_images.length }).select('id')) }, 'Bilden är uppladdad.') }} /></label>
    <h2>Uppgifter</h2>
    <form key={r.id} className="form" onSubmit={save}>
      {field('name', 'Namn', { required: true, maxLength: 120 })}{field('address', 'Adress')}{field('district', 'Område')}
      <label>Prisnivå<select name="price_level" defaultValue={r.price_level ?? ''}><option value="">Uppgift saknas</option><option value="1">$ Billigt</option><option value="2">$$ Mellan</option><option value="3">$$$ Dyrare</option><option value="4">$$$$ Exklusivt</option></select></label>
      {field('phone', 'Telefon', { type: 'tel' })}{field('website', 'Webbplats', { type: 'url' })}{field('booking_url', 'Bokningslänk', { type: 'url' })}{field('opening_hours', 'Öppettider', { placeholder: 'Mo-Th 17:00-23:00; Fr-Sa 17:00-01:00; Su off' })}
      {field('lat', 'Latitud', { inputMode: 'decimal' })}{field('lng', 'Longitud', { inputMode: 'decimal' })}
      {admin && <>{field('rating', 'Betyg (0–5)', { inputMode: 'decimal' })}{field('rating_count', 'Antal omdömen', { inputMode: 'numeric' })}{field('rating_source', 'Betygets källa')}<label>Synlighet<select name="status" defaultValue={r.status}><option value="draft">Utkast</option><option value="published">Publicerad</option><option value="archived">Arkiverad</option></select></label></>}
      <label className="wide">Restaurangens karaktär<textarea name="character" rows={3} maxLength={1200} defaultValue={r.character ?? ''} /></label>
      <fieldset className="wide" style={{ border: 0, padding: 0 }}><legend className="quiet">Kök</legend><div className="checks">{[...new Set([...Object.keys(CUISINES), ...r.cuisines])].map((c) => <label key={c} className="check"><input type="checkbox" name="cuisines" value={c} defaultChecked={r.cuisines.includes(c)} />{CUISINES[c]?.[0] ?? c}</label>)}</div></fieldset>
      <fieldset className="wide" style={{ border: 0, padding: 0 }}><legend className="quiet">Atmosfär</legend><div className="checks">{Object.entries(ATMOSPHERES).map(([k, [label]]) => <label key={k} className="check"><input type="checkbox" name="atmosphere" value={k} defaultChecked={r.atmosphere.includes(k)} />{label}</label>)}</div></fieldset>
      <button className="gold-button">Spara uppgifter</button>
    </form>
    {admin && <button className="text-button" style={{ marginTop: 30 }} onClick={() => prompt(`Tar bort ${r.name} med alla menyer. Skriv namnet för att bekräfta.`) === r.name && run(async () => { must(await db.from('restaurants').delete().eq('id', r.id).select('id')); go('/admin') })}>Ta bort restaurangen</button>}
  </>
}

function ImportMenu({ restaurant: r }: { restaurant: FullRestaurant }) {
  const go = useNavigate(), [busy, setBusy] = useState(''), [error, setError] = useState(''), [links, setLinks] = useState<{ url: string; label: string }[]>([]), [url, setUrl] = useState(r.website ?? '')
  const send = (body: object) => callFunction<{ import_id: string }>('menu-import', { restaurant_id: r.id, ...body })
  async function run(label: string, work: () => Promise<{ import_id: string }>) {
    setBusy(label); setError(''); setLinks([])
    try { go(`/admin/granska/${(await work()).import_id}`) } catch (e) { const x = toAppError(e); setError(x.message); setLinks(x.data?.links ?? []) }
    setBusy('')
  }
  const fromUrl = (u: string) => { setUrl(u); run('Läser webbplatsen', () => send({ action: 'url', url: u })) }
  const fromFile = (file: File) => run('Laddar upp', async () => {
    if (file.size > 15 * 1024 * 1024) throw new AppError('too_large')
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name), ext = pdf ? 'pdf' : ({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } as Record<string, string>)[file.type] ?? 'jpg'
    let body: Blob = file, type = pdf ? 'application/pdf' : file.type
    if (!pdf && !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) { // HEIC från iPhone m.m.
      const b = await createImageBitmap(file).catch(() => { throw new AppError('unsupported_image') }), c = Object.assign(document.createElement('canvas'), { width: b.width, height: b.height })
      c.getContext('2d')!.drawImage(b, 0, 0); body = await new Promise<Blob>((ok) => c.toBlob((x) => ok(x!), 'image/jpeg', 0.92)); type = 'image/jpeg'
    }
    const path = `${r.id}/${crypto.randomUUID()}.${ext}`
    must(await db.storage.from('menu-files').upload(path, body, { contentType: type }))
    setBusy('Läser menyn')
    try { return await send({ action: 'file', path }) } catch (e) {
      if (toAppError(e).code !== 'needs_ocr' && (e as AppError).code !== 'needs_ocr') throw e
      // Ingen AI-nyckel på servern: läs texten med OCR här i webbläsaren.
      setBusy('Läser texten i bilden, det kan ta en minut')
      const { createWorker } = await import('tesseract.js'), worker = await createWorker(['swe', 'eng'])
      try { const { data } = await worker.recognize(body); return await send({ action: 'file', path, ocr_text: data.text }) } finally { await worker.terminate() }
    }
  })
  if (busy) return <Waiting>{busy}</Waiting>
  return <>
    {error && <p className="note" role="alert">{error}</p>}
    {links.length > 0 && <><p>De här länkarna på sidan ser ut som menyer:</p><ul className="rows">{links.map((l) => <li key={l.url}><button className="text-button" onClick={() => fromUrl(l.url)}>{l.label}</button><span className="quiet small" style={{ overflowWrap: 'anywhere' }}>{l.url}</span></li>)}</ul></>}
    <p className="quiet" style={{ marginBottom: 16 }}>Du granskar alltid resultatet innan något publiceras.</p>
    <div className="methods">
      <form onSubmit={(e) => { e.preventDefault(); fromUrl(url) }}><h3>Från webbplats</h3><input aria-label="Länk till menyn" placeholder="https://restaurang.se/meny" value={url} onChange={(e) => setUrl(e.target.value)} required /><button className="gold-button">Hämta menyn</button></form>
      <div><h3>Från PDF eller bild</h3><p className="quiet small">PDF, JPG, PNG, WebP, GIF eller HEIC, högst 15 MB.</p><label className="gold-button">Välj fil<input type="file" accept="application/pdf,image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) fromFile(f) }} /></label></div>
      <form onSubmit={(e) => { e.preventDefault(); const text = String(new FormData(e.currentTarget).get('text')); run('Läser menyn', () => send({ action: 'text', text })) }}><h3>Från text</h3><textarea name="text" aria-label="Menytext" rows={3} placeholder="Klistra in menyn" required minLength={3} /><button className="gold-button">Läs texten</button></form>
    </div>
  </>
}
