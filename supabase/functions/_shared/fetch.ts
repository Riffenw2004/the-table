// Hämtar sidor och PDF:er från restaurangernas egna webbplatser. Följer robots.txt och går aldrig till interna adresser.
import { extractText, getDocumentProxy } from 'unpdf'
import { decodeEntities, htmlToText, robotsAllows } from './menu.ts'
import { Problem } from './server.ts'

const AGENT = 'TheTableBot/1.0 (restaurant menu reader)'
const MAX_PAGE = 8_000_000

/** Bara publika webbadresser. Interna namn, IP-adresser och egna portar nekas, även efter omdirigering. */
export function publicUrl(input: string, base?: string): URL {
  let u: URL
  try { u = new URL(/^[\w-]+(\.[\w-]+)+(\/|$)/.test(input) && !base ? `https://${input}` : input, base) } catch { throw new Problem(400, 'bad_url') }
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || !/\.[a-z]{2,}$/i.test(u.hostname) || /(^|\.)(localhost|local|internal|intranet|lan|home|corp)$/i.test(u.hostname) || /\.supabase\.(co|in|com)$/i.test(u.hostname)) throw new Problem(400, 'bad_url')
  return u
}
async function get(url: URL): Promise<{ url: URL; type: string; bytes: Uint8Array }> {
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': AGENT, Accept: 'text/html,application/pdf,*/*;q=0.5', 'Accept-Language': 'sv,en;q=0.7' }, signal: AbortSignal.timeout(20_000) })
      .catch((e) => { console.error(e); throw new Problem(502, 'site_unreachable') })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { await res.body?.cancel(); url = publicUrl(res.headers.get('location')!, url.href); continue }
    if (!res.ok) { await res.body?.cancel(); throw new Problem(502, res.status === 404 ? 'page_not_found' : [401, 403, 429].includes(res.status) ? 'site_refused' : 'site_error', { status_code: res.status }) }
    const chunks: Uint8Array[] = []; let size = 0
    for await (const c of res.body ?? []) { size += c.length; if (size > MAX_PAGE) throw new Problem(413, 'too_large'); chunks.push(c) }
    const bytes = new Uint8Array(size); let at = 0
    for (const c of chunks) { bytes.set(c, at); at += c.length }
    return { url, type: res.headers.get('content-type') ?? '', bytes }
  }
  throw new Problem(502, 'too_many_redirects')
}
const robotsCache = new Map<string, string>()
export async function politeGet(url: URL) {
  if (!robotsCache.has(url.origin)) robotsCache.set(url.origin, await get(new URL('/robots.txt', url)).then((r) => (/html/.test(r.type) ? '' : new TextDecoder().decode(r.bytes))).catch((e) => { if (e instanceof Problem && ['page_not_found'].includes(e.code)) return ''; if (e instanceof Problem && e.code === 'site_unreachable') throw e; return e.extra?.status_code >= 500 ? 'User-agent: *\nDisallow: /' : '' }))
  if (!robotsAllows(robotsCache.get(url.origin)!, url.pathname + url.search)) throw new Problem(403, 'robots_disallow')
  return await get(url)
}
export const isPdf = (b: Uint8Array) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46
export async function pdfText(bytes: Uint8Array): Promise<string> {
  try { return (await extractText(await getDocumentProxy(bytes.slice()), { mergePages: false })).text.join('\n') } catch (e) { console.error(e); throw new Problem(422, 'pdf_unreadable') }
}
/** Tjänster som inte tillåter automatisk läsning eller inte är restaurangens egna sidor. */
const NOT_OURS = /(^|\.)(foodora|wolt|ubereats|facebook|instagram|google|goo|tripadvisor|thefork|bokabord|tiktok|linkedin|youtube|apple|webflow|elyrasystems)\./
/** Länkar som ser ut att gå till en meny, bäst först. */
export function menuLinks(html: string, base: URL, kind: 'food' | 'drinks' = 'food'): { url: string; label: string }[] {
  const found = new Map<string, { url: string; label: string; score: number }>()
  const frames = [...html.matchAll(/<iframe\b[^>]*?src\s*=\s*["']([^"'#]+)[^>]*>/gi)].map((m) => [m[0], m[1], 'meny (inbäddad)'])
  for (const m of [...html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)[^>]*>([\s\S]*?)<\/a>/gi), ...(kind === 'food' ? frames : [])]) {
    let u: URL; try { u = publicUrl(decodeEntities(m[1]), base.href) } catch { continue }
    const label = htmlToText(m[2]).replace(/\s+/g, ' ').slice(0, 80), text = `${label} ${decodeURIComponent(u.pathname.replace(/%(?![\da-f]{2})/gi, ''))}`.toLowerCase()
    const pdf = /\.pdf$/i.test(u.pathname)
    const site = (h: string) => h.split('.').slice(-2).join('.'), away = site(u.hostname) !== site(base.hostname)
    if (away && (NOT_OURS.test(u.hostname) || (!pdf && !/meny|menu|best[äa]ll|order|hämta|takeaway|take away/.test(`${text} ${u.hostname}`)))) continue
    const order = kind === 'food' && /best[äa]ll|order|takeaway|take away|avhämtning/.test(`${text} ${away ? u.hostname : ''}`) ? 2 : 0
    const score = order + (kind === 'drinks' ? (/dryck|\bvin(er|lista|meny)?\b|wine|drink|\bol(lista|meny)?\b|öl(lista|meny)?|beer|cocktail|whisk|\bbar(meny|menu|lista)?\b/.test(text) ? 3 + (/meny|menu|list|pdf/.test(text) ? 1 : 0) + (pdf ? 1 : 0) - (/provning|tasting|event|paket|jobb/.test(text) ? 3 : 0) : 0) : (/meny|menu|carte/.test(text) ? 3 : 0) + (/carte|kväll|middag|dinner|\bmat\b|food/.test(text) ? 2 : 0) + (pdf ? 1 : 0) - (/lunch|jul|grupp|group|catering|barn|dryck|vin|wine|drink|allerg/.test(text) ? 2 : 0))
    if (score > 0 && u.href !== base.href && score > (found.get(u.href)?.score ?? 0)) found.set(u.href, { url: u.href, label: label || u.pathname, score })
  }
  return [...found.values()].sort((a, b) => b.score - a.score).slice(0, 8).map(({ url, label }) => ({ url, label }))
}
/** Sidans HTML med rätt teckenkodning. */
export function decodePage(page: { type: string; bytes: Uint8Array }): string {
  const charset = page.type.match(/charset=["']?([\w-]+)/i)?.[1] ?? new TextDecoder('latin1').decode(page.bytes.subarray(0, 4000)).match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8'
  const html = new TextDecoder(/^(utf-?8|iso-8859-1|windows-1252|latin1)$/i.test(charset) ? charset : 'utf-8').decode(page.bytes)
  return /utf-?8/i.test(charset) && (html.match(/\uFFFD/g)?.length ?? 0) > 5 ? new TextDecoder('windows-1252').decode(page.bytes) : html
}
