// Lokal provmiljö: riktig Postgres, PostgREST och Deno, med enkla ersättare för inloggning, fillagring och Claude.
// POSTGREST=/sökväg/till/postgrest node tests/stack.mjs   (KEY=1 slår på ersättaren för Claude)
import { spawn, spawnSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
const root = path.resolve(import.meta.dirname, '..'), [DB, REST, F1, F2, GATE] = [55432, 55433, 55434, 55435, 55430], secret = 'lokal-hemlighet-som-ar-minst-32-tecken'
const kids = [], dir = mkdtempSync(path.join(tmpdir(), 'table-')), pg = `/usr/lib/postgresql/${readdirSync('/usr/lib/postgresql').at(-1)}/bin`
const uid = process.getuid() === 0 ? Number(spawnSync('id', ['-u', 'postgres']).stdout) : undefined; if (uid) chownSync(dir, uid, -1)
const run = (c, a, o = {}) => { const r = spawnSync(c, a, { encoding: 'utf8', ...o }); if (r.status) throw new Error(c + a + r.stderr) }
run(`${pg}/initdb`, ['-D', `${dir}/db`, '-U', 'postgres', '-A', 'trust'], { uid })
kids.push(spawn(`${pg}/postgres`, ['-D', `${dir}/db`, '-p', DB, '-k', dir], { uid, stdio: 'ignore' }))
for (let i = 0; spawnSync('pg_isready', ['-h', '127.0.0.1', '-p', DB]).status; i++) { if (i > 100) throw new Error('Postgres startar inte'); await new Promise((r) => setTimeout(r, 100)) }
const files = ['tests/supabase-stub.sql', ...readdirSync(`${root}/supabase/migrations`).sort().map((f) => `supabase/migrations/${f}`), 'tests/fixtures.sql']
run('psql', ['-q', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', DB, '-U', 'postgres', '-o', '/dev/null', ...files.flatMap((f) => ['-f', path.join(root, f)])])
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url')
const jwt = (claims) => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ exp: 4e9, ...claims })}`; return `${h}.${createHmac('sha256', secret).update(h).digest('base64url')}` }
const anon = jwt({ role: 'anon' }), service = jwt({ role: 'service_role' }), base = `http://127.0.0.1:${GATE}`
kids.push(spawn(process.env.POSTGREST, [], { stdio: 'ignore', env: { PGRST_DB_URI: `postgres://postgres@127.0.0.1:${DB}/postgres`, PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: secret, PGRST_SERVER_PORT: String(REST), PGRST_DB_EXTRA_SEARCH_PATH: 'public,extensions' } }))
const { NO_PROXY, no_proxy, HTTPS_PROXY, https_proxy, ...clean } = process.env
for (const [name, port] of [['concierge', F1], ['menu-import', F2]]) kids.push(spawn(`${root}/node_modules/.bin/deno`, ['run', '-A', '--cached-only', `${name}/index.ts`], { cwd: `${root}/supabase/functions`, stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...clean, NO_COLOR: '1', HTTP_PROXY: base, http_proxy: base, NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`, SUPABASE_URL: base, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service, ANTHROPIC_BASE_URL: `${base}/claude`, ANTHROPIC_API_KEY: process.env.KEY ? 'lokal' : '' } }))

const users = { 'admin@example.com': '00000000-0000-0000-0000-00000000000a', 'gast@example.com': '00000000-0000-0000-0000-00000000000c' }, store = new Map(), MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.pdf': 'application/pdf', '.txt': 'text/plain' }
export const claudeCalls = []
function claude(body) { // Svarar som API:et: ett verktygsanrop först, sedan JSON. En av rätterna och ett av priserna är påhittade med flit.
  claudeCalls.push(body); const text = (t) => ({ content: [{ type: 'text', text: JSON.stringify(t) }], stop_reason: 'end_turn' })
  if (!body.tools) return text({ dishes: [{ section: 'Förrätter', category: 'starters', name: 'Toast Skagen', description: 'handskalade räkor', price: 195, price_note: null, ingredients: ['räkor'], allergens: null, vegetarian: null, vegan: null, portion: null, portion_grams: null }, { section: 'Förrätter', category: 'starters', name: 'Påhittad hummer', description: null, price: 999, price_note: null, ingredients: [], allergens: null, vegetarian: null, vegan: null, portion: null, portion_grams: null }] })
  const result = body.messages.at(-1).content?.[0]
  if (result?.type !== 'tool_result') return { content: [{ type: 'tool_use', id: 'toolu_1', name: 'search_dishes', input: { query: 'pasta', max_price: null, diet: null, restaurant: null } }], stop_reason: 'tool_use' }
  const d = JSON.parse(typeof result.content === 'string' ? result.content : result.content[0].text).dishes[0]
  return text({ text: `Testa ${d.name} för ${d.price} kr. Vinet kostar bara 77 kr.`, kind: 'dinner', party: 2, picks: [{ restaurant: d.restaurant, reasons: ['Bra pasta'], lines: [{ dish_id: d.dish_id, quantity: 2, note: null }, { dish_id: 'finns-inte', quantity: 1, note: null }] }], compare: [] })
}
const proxy = (req, res, port, url, headers = req.headers) => req.pipe(http.request({ host: '127.0.0.1', port, path: url, method: req.method, headers }, (r) => { res.writeHead(r.statusCode, { ...r.headers, 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }); r.pipe(res) }).on('error', () => { res.writeHead(502); res.end() }))
const site = (dirname, res, p) => { const f = path.join(root, dirname, p); if (!f.startsWith(path.join(root, dirname)) || !existsSync(f)) { res.writeHead(404); return res.end('saknas') } res.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f)) }
http.createServer(async (req, res) => {
  const u = new URL(req.url, base), json = (s, x) => { res.writeHead(s, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(x)) }
  if (u.hostname.endsWith('.example.com')) { if (u.pathname === '/flytt') { res.writeHead(302, { location: 'http://127.0.0.1/hemligt' }); return res.end() } return site(`tests/sites/${u.hostname}`, res, u.pathname === '/' ? '/index.html' : u.pathname) }
  if (req.method === 'OPTIONS') { res.writeHead(200, { 'access-control-allow-origin': '*', 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*', 'access-control-allow-methods': '*' }); return res.end() }
  const h = { ...req.headers, host: 'x' }; if (!/^Bearer .+\..+\./.test(h.authorization ?? '')) h.authorization = `Bearer ${anon}`
  if (u.pathname.startsWith('/rest/v1/')) return proxy(req, res, REST, req.url.replace('/rest/v1', ''), h)
  if (u.pathname.startsWith('/functions/v1/')) return proxy(req, res, u.pathname.endsWith('concierge') ? F1 : F2, '/')
  const chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks)
  const who = () => { try { return JSON.parse(Buffer.from((req.headers.authorization ?? '').split('.')[1], 'base64url')) } catch { return {} } }, user = (id) => ({ id, email: Object.keys(users).find((k) => users[k] === id), aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' })
  if (u.pathname === '/auth/v1/token') { const b = JSON.parse(body), id = users[b.email]; return id && b.password === 'hemligt123' ? json(200, { access_token: jwt({ sub: id, role: 'authenticated', aud: 'authenticated' }), token_type: 'bearer', expires_in: 3600, expires_at: 4e9, refresh_token: 'r', user: user(id) }) : json(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) }
  if (u.pathname === '/auth/v1/user') { const id = who().sub; return id ? json(200, user(id)) : json(401, { msg: 'nej' }) }
  if (u.pathname === '/auth/v1/logout') { res.writeHead(204, { 'access-control-allow-origin': '*' }); return res.end() }
  if (u.pathname.startsWith('/storage/v1/object/')) {
    const p = decodeURIComponent(u.pathname.slice(19)).replace(/^(public|authenticated|sign)\//, '')
    if (u.pathname.includes('/sign/')) return json(200, { signedURL: `/object/public/${p}` })
    if (req.method === 'GET') { const f = store.get(p); if (!f) return json(404, { message: 'saknas' }); res.writeHead(200, { 'content-type': f.type, 'access-control-allow-origin': '*' }); return res.end(f.body) }
    let data = body, type = req.headers['content-type']
    if (/multipart/.test(type)) { const form = await new Response(body, { headers: { 'content-type': type } }).formData(), f = [...form.values()].find((x) => typeof x !== 'string'); data = Buffer.from(await f.arrayBuffer()); type = f.type }
    store.set(p, { body: data, type }); return json(200, { Key: p, Id: randomUUID() })
  }
  if (u.pathname === '/claude/v1/messages') {
    const b = JSON.parse(body), m = { id: 'msg_1', type: 'message', role: 'assistant', model: b.model, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, ...claude(b) }
    if (!b.stream) return json(200, m)
    res.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (type, x) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`)
    ev('message_start', { message: { ...m, content: [], stop_reason: null } }); m.content.forEach((c, index) => { ev('content_block_start', { index, content_block: { ...c, text: '' } }); ev('content_block_delta', { index, delta: { type: 'text_delta', text: c.text } }); ev('content_block_stop', { index }) }); ev('message_delta', { delta: { stop_reason: m.stop_reason, stop_sequence: null }, usage: { output_tokens: 1 } }); ev('message_stop', {}); return res.end()
  }
  if (u.pathname === '/claude-calls') return json(200, claudeCalls)
  return site('dist-test', res, u.pathname === '/' ? '/index.html' : u.pathname)
}).listen(GATE, '127.0.0.1', async () => {
  for (const p of [REST, F1, F2]) for (let i = 0; i < 150; i++) { try { await fetch(`http://127.0.0.1:${p}/`); break } catch { await new Promise((r) => setTimeout(r, 100)) } }
  console.log('klar', base)
})
const stop = () => { kids.forEach((k) => k.kill('SIGKILL')); rmSync(dir, { recursive: true, force: true }); process.exit() }
process.on('SIGTERM', stop); process.on('SIGINT', stop)
