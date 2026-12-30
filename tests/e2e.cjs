// Kör mot tests/stack.mjs: node tests/e2e.cjs [mapp för skärmbilder]
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path'), assert = require('assert')
const B = 'http://127.0.0.1:55430', out = process.argv[2] ?? 'shots', T = process.env.TESSDATA; fs.mkdirSync(out, { recursive: true })
const parts = {
  async guest(page, shot) {
    await page.goto(B); await page.getByRole('heading', { name: 'Vad är ni sugna på' }).waitFor(); await shot('hem')
    await page.getByLabel('Skriv till conciergen').fill('Vi är fyra personer som vill äta italienskt på lördag. Vi gillar pasta och kött, men en person är vegetarian. Max 350 kr per person. Gärna liv och rörelse.')
    await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Välj middagen' }).waitFor(); await shot('svar')
    assert.match(await page.locator('.card-menu').innerText(), /Cacio e pepe\s*vegetarisk/)
    await page.getByRole('button', { name: 'Välj middagen' }).click(); await page.getByLabel('Skriv till conciergen').fill('Var finns en steak under 300 kr?'); await page.keyboard.press('Enter')
    await page.getByRole('link', { name: 'Grill Prov' }).waitFor(); await page.waitForTimeout(500); await shot('svar2'); assert.match(await page.locator('.reply').last().innerText(), /Behöver verifieras/)
    await page.locator('.table-bar').click(); await page.getByRole('heading', { name: 'Ditt bord' }).waitFor(); await page.waitForTimeout(200); await shot('bord'); await page.getByRole('button', { name: 'Töm bordet' }).click()
    await page.getByRole('link', { name: 'Restauranger' }).click(); await page.locator('.places li').nth(2).waitFor(); await shot('restauranger', true)
    await page.getByRole('link', { name: /Trattoria Prov/ }).click(); await page.getByRole('heading', { name: 'Tiramisu' }).waitFor(); await shot('restaurang', true)
    await page.getByRole('button', { name: /Lägg Burrata/ }).click(); assert.match(await page.locator('.table-bar').innerText(), /1 val, 145 kr/)
    await page.goto(`${B}/#/r/utan-meny-prov`); await page.getByText('Ingen meny än').waitFor()
    await page.goto(`${B}/#/jamfor`); await page.getByRole('button', { name: 'Cheeseburgare' }).click(); await page.locator('.versus li').first().waitFor(); await shot('jamfor')
    assert.match(await page.locator('.versus li').first().innerText(), /Cheeseburgare[\s\S]*189 kr/); assert.match(await page.locator('.versus li').last().innerText(), /Pris saknas/)
  },
  async admin(page, shot) {
    page.on('dialog', (d) => d.accept())
    await page.goto(`${B}/#/admin`); await page.getByLabel('E-post').fill('gast@example.com'); await page.getByLabel('Lösenord').fill('fel-losen'); await page.getByRole('button', { name: 'Logga in' }).click(); await page.getByText('Fel e-postadress').waitFor()
    await page.getByLabel('Lösenord').fill('hemligt123'); await page.getByRole('button', { name: 'Logga in' }).click(); await page.getByText('Ange administratörskod').waitFor(); await page.getByRole('button', { name: 'Logga ut' }).click()
    await page.getByLabel('E-post').fill('admin@example.com'); await page.getByLabel('Lösenord').fill('hemligt123'); await page.getByRole('button', { name: 'Logga in' }).click()
    await page.getByRole('link', { name: 'Tomma Tallriken Prov' }).click(); await page.getByRole('heading', { name: 'Läs in en meny' }).waitFor(); await shot('admin', true)
    const url = page.getByLabel('Länk till menyn'), go = page.getByRole('button', { name: 'Hämta menyn' })
    for (const [u, text] of [['http://127.0.0.1/x', 'Adressen går inte att använda'], ['http://krogen.example.com/flytt', 'Adressen går inte att använda'], ['http://stangd.example.com/', 'tillåter inte att sidan läses'], ['http://krogen.example.com/borta', 'finns inte längre'], ['http://krogen.example.com/', 'ser ut som menyer']]) { await url.fill(u); await go.click(); await page.getByText(text).waitFor() }
    await page.getByRole('button', { name: 'Kvällsmeny' }).click(); await page.getByRole('heading', { name: 'Granska Tomma' }).waitFor(); await shot('granska', true)
    assert.equal(await page.getByLabel('Namn', { exact: true }).count(), 3); await page.getByLabel('Pris i kronor').nth(1).fill('189'); await page.getByLabel('Pris i kronor').nth(1).blur()
    await page.getByRole('button', { name: 'Publicera 3 rätter' }).click(); await page.getByText('Importerad från restaurangens webbplats').first().waitFor()
    await page.goto(`${B}/#/r/tom-prov`); await page.getByText('Svamprisotto').waitFor(); const text = await page.locator('.menu').innerText(); assert.match(text, /189 kr/); assert.match(text, /Vegetarisk/); assert.doesNotMatch(text, /fångst/)
    await page.goto(`${B}/#/admin`); await page.getByRole('link', { name: 'Tomma Tallriken Prov' }).click(); await page.getByRole('link', { name: 'À la carte' }).click(); await page.getByText('Menyns namn').waitFor()
    await page.getByLabel('Namn', { exact: true }).first().fill('Toast Skagen XL'); await page.getByRole('button', { name: /Spara 1/ }).click(); await page.getByText('Sparat.').waitFor()
    await page.locator('input[type=file]').first().setInputFiles(path.join(__dirname, 'meny.png')); await page.getByText('Bilden är uppladdad').waitFor(); await page.getByRole('button', { name: /Spara 1/ }).click(); await page.getByText('Sparat.').waitFor(); await shot('menyredigering', true)
    await page.goto(`${B}/#/r/tom-prov`); await page.getByText('Toast Skagen XL').waitFor(); await page.locator('.pictured img').waitFor(); assert.ok(await page.locator('.pictured img').evaluate((i) => i.decode().then(() => i.naturalWidth > 100)))
  },
  async files(page, shot) {
    page.on('dialog', (d) => d.accept())
    if (T) await page.route('https://cdn.jsdelivr.net/**', (r) => { const u = new URL(r.request().url()).pathname, f = u.includes('tesseract.js-data') ? `${T}/node_modules/${u.match(/@tesseract\.js-data\/\w+/)[0]}/${u.split('/').slice(-2).join('/')}` : path.join(__dirname, '../node_modules', u.replace('/npm/', '').replace(/@v?[\d.]+/, '')); return fs.existsSync(f) ? r.fulfill({ path: f, headers: { 'access-control-allow-origin': '*' } }) : (console.log('saknas', u), r.abort()) })
    await page.goto(`${B}/#/admin`); await page.getByLabel('E-post').fill('admin@example.com'); await page.getByLabel('Lösenord').fill('hemligt123'); await page.getByRole('button', { name: 'Logga in' }).click()
    const open = async (f) => { await page.goto(`${B}/#/admin`); await page.getByRole('link', { name: 'Grill Prov', exact: true }).last().click(); await page.locator('.methods input[type=file]').setInputFiles(path.join(__dirname, f)); await page.getByRole('heading', { name: 'Granska Grill' }).waitFor({ timeout: 45000 }); return page.getByLabel('Namn', { exact: true }).evaluateAll((x) => x.map((i) => i.value)) }
    const pdf = await open('sites/krogen.example.com/meny.pdf'); console.log('pdf', pdf)
    if (process.env.KEY) { assert.deepEqual(pdf, ['Toast Skagen', 'Påhittad hummer']); assert.match(await page.locator('.item').nth(1).innerText(), /Namnet finns inte[\s\S]*Priset finns inte/); return shot('granska-ai', true) }
    assert.deepEqual(pdf, ['Toast Skagen', 'Entrecôte'])
    if (T) { const png = await open('meny.png'); console.log('ocr', png); assert.ok(png.some((x) => /Toast Skagen/.test(x))); await shot('granska-ocr', true) }
  },
  async claude(page, shot) { // KEY=1: verktygsanropet används, påhittade rätter och belopp försvinner
    await page.goto(B); await page.getByLabel('Skriv till conciergen').fill('pasta för två'); await page.keyboard.press('Enter'); await page.locator('.card-menu').waitFor(); const text = await page.locator('.reply').innerText(); await shot('claude')
    assert.match(text, /Testa .+ för \d+ kr/); assert.doesNotMatch(text, /77 kr/); assert.doesNotMatch(text, /utan språkmodell/); assert.equal(await page.locator('.lines li').count(), 1)
    const calls = await (await fetch(`${B}/claude-calls`)).json(), last = calls.at(-1); assert.equal(last.model, 'claude-opus-5-6'); assert.ok(last.output_config.format && last.tools.length === 4)
  },
}
;(async () => {
  const browser = await chromium.launch(); let bad = 0
  await Promise.all((process.env.KEY ? ['files', 'claude'] : ['guest', 'admin', 'files']).map(async (name) => {
    const ctx = await browser.newContext({ ...devices['iPhone 14'], defaultBrowserType: undefined, locale: 'sv-SE' }), page = await ctx.newPage(), errors = []; page.setDefaultTimeout(12000)
    page.on('pageerror', (e) => errors.push(e.message)); const shot = (n, fullPage = false) => page.screenshot({ path: `${out}/${name}-${n}.png`, fullPage })
    try { await parts[name](page, shot); const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(wide <= 0, `sidan är ${wide}px för bred`); assert.deepEqual(errors, []); console.log('OK', name) } catch (e) { bad = 1; console.log('FEL', name, e.message.slice(0, 1200), errors); await shot('fel').catch(() => {}) }
  }))
  await browser.close(); process.exit(bad)
})()
