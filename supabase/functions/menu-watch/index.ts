// Kontrollerar en publicerad meny i taget mot restaurangens egen sida. Startas av databasens schema, inte av besökare.
import { decodePage, isPdf, menuLinks, pdfText, politeGet, publicUrl } from '../_shared/fetch.ts'
import { checkAgainstSource, type DraftDish, embeddedMenu, htmlToText, jsonLdMenu, parseMenuText } from '../_shared/menu.ts'
import { Problem, serve, serviceDb } from '../_shared/server.ts'
import { compareMenu, type Published, verdict } from '../_shared/watch.ts'

type Job = { menu_id: string; restaurant_id: string; source_url: string; website: string | null; baseline: number | null; dishes: Published[] }
async function read(url: string): Promise<{ text: string; fresh: DraftDish[]; pdf: boolean; html: string; url: URL }> {
  const page = await politeGet(publicUrl(url))
  if (isPdf(page.bytes)) { const text = await pdfText(page.bytes); return { text, fresh: parseMenuText(text), pdf: true, html: '', url: page.url } }
  if (/^image\//.test(page.type)) throw new Problem(422, 'url_is_image')
  const html = decodePage(page); let text = htmlToText(html), fresh = jsonLdMenu(html); if (!fresh.length) fresh = embeddedMenu(html)
  if (fresh.length) text += `\n${fresh.map((d) => `${d.name} ${d.description ?? ''} ${d.price ?? ''}`).join('\n')}`
  else { fresh = parseMenuText(text); if (fresh.length < 8) { text = htmlToText(html, true); fresh = parseMenuText(text) } }
  return { text, fresh, pdf: false, html, url: page.url }
}
/** En gammal PDF kan ligga kvar efter att restaurangen har bytt meny. Därför kontrolleras att de fortfarande länkar till den. */
async function stillLinked(pdf: string, website: string | null): Promise<boolean> {
  if (!website) return false
  const file = decodeURIComponent(new URL(pdf).pathname).split('/').pop()!.toLowerCase()
  const has = (html: string) => { let t = html; try { t = decodeURIComponent(html.replace(/%(?![\da-f]{2})/gi, '%25')) } catch { /* sidan används som den är */ } return t.toLowerCase().includes(file) }
  try {
    const page = await politeGet(publicUrl(website)), html = decodePage(page)
    if (has(html)) return true
    for (const l of menuLinks(html, page.url).filter((l) => !/\.pdf/i.test(l.url)).slice(0, 2)) if (has(decodePage(await politeGet(publicUrl(l.url))))) return true
  } catch (e) { if (!(e instanceof Problem)) throw e }
  return false
}

serve(async (_body, req) => {
  const db = serviceDb()
  const { data: job, error } = await db.rpc('next_menu_check', { p_key: req.headers.get('x-watch-key') ?? '' })
  if (error) { if (error.code === '42501') throw new Problem(403, 'not_allowed'); throw error }
  if (!job) return { result: 'nothing_to_check' }
  const { menu_id, source_url, website, baseline, dishes } = job as Job
  const save = async (p_result: string, more: Record<string, unknown> = {}) => {
    const { error: failed } = await db.rpc('save_menu_check', { p_menu: menu_id, p_result, p_lost: null, p_updates: [], p_draft: null, p_text: null, ...more })
    if (failed) throw failed
    return { menu_id, result: p_result }
  }
  let page
  try { page = await read(source_url) } catch (e) {
    if (!(e instanceof Problem)) throw e
    return await save(e.code === 'page_not_found' ? 'gone' : ['robots_disallow', 'site_refused'].includes(e.code) ? 'refused' : 'unreachable')
  }
  const c = compareMenu(dishes, page.text, page.fresh), lost = c.missing.length + c.unclear.length, result = verdict(c, dishes.length, baseline)
  if (result === 'changed') return await save('changed', { p_lost: lost, p_draft: page.fresh.length >= 5 ? checkAgainstSource(page.fresh.slice(0, 600), page.text) : null, p_text: page.text.slice(0, 200_000) })
  if (page.pdf && !(await stillLinked(source_url, website))) return await save('unlinked', { p_lost: baseline ?? lost })
  // Första gången sätts bara utgångsläget. Går det mesta inte att känna igen räknas priserna inte som kontrollerade.
  if (lost > dishes.length * 0.3) return await save('unclear', { p_lost: baseline ?? lost })
  return { ...(await save(result, { p_lost: baseline ?? lost, p_updates: c.updates })), confirmed: c.confirmed, updates: c.updates.length, lost }
})
