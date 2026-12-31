import { createClient } from '@supabase/supabase-js'
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { CatalogDish, Restaurant, Verification } from '../supabase/functions/_shared/catalog.ts'
import type { DraftDish } from '../supabase/functions/_shared/menu.ts'

const url = import.meta.env.VITE_SUPABASE_URL as string
export const db = createClient(url, import.meta.env.VITE_SUPABASE_KEY as string)

export interface RestaurantImage { id: string; path: string; alt: string | null; credit: string | null; sort: number }
export interface Menu { id: string; restaurant_id: string; name: string; status: 'draft' | 'published' | 'archived'; source: string; source_url: string | null; verification: Verification; current_verification: Verification; content_updated_at: string; prices_verified_at: string | null }
export interface FullRestaurant extends Restaurant { phone: string | null; rating_count: number | null; data_source: string | null; status: 'draft' | 'published' | 'archived'; restaurant_images: RestaurantImage[]; menus: Menu[] }
export type Dish = Omit<CatalogDish, 'menu_name' | 'source_url' | 'content_updated_at' | 'prices_verified_at' | 'verification' | 'slug' | 'restaurant_name' | 'address' | 'district' | 'lat' | 'lng' | 'rating' | 'rating_source'> & { image_credit: string | null }
export interface MenuImport { id: string; restaurant_id: string; method: string; source_url: string | null; source_file: string | null; extractor: 'claude' | 'rules' | null; raw_text: string | null; items: DraftDish[]; warnings: string[]; status: string; error: string | null; created_at: string }
export const FULL = '*, accolades(label, year, kinds, weight, source_url), venue_features(kind, note, weight, seasonal, source_name, source_url), restaurant_images(*), menus(*, current_verification)'

export const imageUrl = (path: string) => (/^https:/.test(path) ? path : db.storage.from('images').getPublicUrl(path).data.publicUrl)
export const date = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' })

const ERRORS: Record<string, string> = {
  offline: 'Ingen kontakt med servern. Kontrollera uppkopplingen och försök igen.', too_many_questions: 'Du har ställt många frågor i dag. Prova igen i morgon.',
  not_signed_in: 'Logga in igen.', not_allowed: 'Ditt konto får inte ändra den här restaurangen.', too_many_imports: 'Dagens gräns för importer är nådd.',
  bad_url: 'Adressen går inte att använda. Klistra in en vanlig webbadress till menyn.', robots_disallow: 'Webbplatsen tillåter inte att sidan läses automatiskt. Ladda upp menyn som PDF eller bild, eller be restaurangen om den.',
  site_unreachable: 'Webbplatsen svarar inte.', site_refused: 'Webbplatsen släpper inte in automatiska besök. Ladda upp menyn som PDF eller bild i stället.', page_not_found: 'Sidan finns inte längre.', site_error: 'Webbplatsen svarade med ett fel.', too_many_redirects: 'Adressen skickar runt i cirklar.',
  too_large: 'Filen är för stor. Gränsen är 15 MB.', url_is_image: 'Länken går till en bild. Spara bilden och ladda upp den i stället.', no_menu_found: 'Hittade inga rätter där. Prova en länk som går direkt till menyn, eller ladda upp den.',
  pdf_has_no_text: 'PDF:en är inskannad och saknar text. Ladda upp den som bild (JPG eller PNG) i stället.', pdf_unreadable: 'PDF:en går inte att öppna.', unsupported_image: 'Bildformatet stöds inte. Använd JPG, PNG, WebP eller GIF.', file_not_found: 'Filen kom inte fram. Ladda upp den igen.',
  ai_key_rejected: 'AI-nyckeln godtas inte. Kontrollera ANTHROPIC_API_KEY i Supabase.', ai_busy: 'AI-tjänsten är upptagen. Försök igen om en stund.', ai_rejected_input: 'AI-tjänsten kunde inte läsa filen.', ai_unreachable: 'AI-tjänsten går inte att nå.', ai_failed: 'AI-läsningen misslyckades. Försök igen.',
  no_dishes: 'Minst en rätt måste vara med.', import_not_reviewable: 'Den här importen är redan hanterad.', protected_field: 'Det fältet får bara THE TABLE ändra.', too_many_attempts: 'För många försök i dag.',
  invalid_credentials: 'Fel e-postadress eller lösenord.', email_not_confirmed: 'Bekräfta adressen via länken i mejlet först.', user_already_exists: 'Det finns redan ett konto med den adressen.', weak_password: 'Välj ett längre lösenord, minst 8 tecken.', over_email_send_rate_limit: 'För många mejl har skickats. Vänta en timme och försök igen.',
}
export class AppError extends Error { constructor(public code: string, public data: any = {}) { super(ERRORS[code] ?? 'Något gick fel. Försök igen.') } }
export function toAppError(e: any): AppError {
  if (e instanceof AppError) return e
  const text = String(e?.message ?? '')
  return new AppError(e?.code in ERRORS ? e.code : Object.keys(ERRORS).find((k) => text.includes(k)) ?? (/fetch|network|load failed/i.test(text) ? 'offline' : e?.code === '42501' ? 'not_allowed' : 'unexpected'), e)
}
export function must<T>(r: { data: T; error: unknown }): NonNullable<T> { if (r.error) throw toAppError(r.error); return r.data as NonNullable<T> }
/** Servern lämnar högst 1 000 rader åt gången, så långa listor hämtas i omgångar. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = []
  for (;;) { const part = must(await page(rows.length, rows.length + 999)) as T[]; rows.push(...part); if (part.length < 1000) return rows }
}
export async function callFunction<T>(name: string, body: unknown): Promise<T> {
  const { data, error } = await db.functions.invoke(name, { body: body as Record<string, unknown> })
  if (!error) return data as T
  const detail = error.context instanceof Response ? await error.context.json().catch(() => null) : null
  throw new AppError(detail?.error ?? (error.context instanceof Response ? 'unexpected' : 'offline'), detail ?? {})
}

/** Laddar data med tillstånd för väntan och fel. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, set] = useState<{ data?: T; error?: AppError }>({}), [turn, again] = useState(0)
  useEffect(() => { let live = true; set((s) => (turn ? s : {})); load().then((data) => live && set({ data }), (e) => live && set({ error: toAppError(e) })); return () => { live = false } }, [...deps, turn])
  return { ...state, reload: () => again((n) => n + 1) }
}

function stored<T>(key: string, initial: T, area: Storage) {
  let value = initial
  try { value = JSON.parse(area.getItem(key) ?? 'null') ?? initial } catch { /* privat läge */ }
  const listeners = new Set<() => void>()
  const set = (next: T) => { value = next; try { area.setItem(key, JSON.stringify(next)) } catch { /* privat läge */ } listeners.forEach((l) => l()) }
  return { get: () => value, set, use: () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => value) }
}
export interface TableLine { id: string; name: string; price: number | null; estimated: boolean; quantity: number }
export interface Table { slug: string; name: string; party: number; lines: TableLine[] }
/** ”Ditt bord”: det gästen valt att beställa, en restaurang i taget. */
export const table = stored<Table | null>('table', null, localStorage)
export const chat = stored<{ turns: any[]; wishes: any }>('concierge', { turns: [], wishes: null }, sessionStorage)

export function addToTable(r: { slug: string; name: string }, d: { id: string; name: string; price: number | null; price_estimated: boolean }) {
  const now = table.get()
  if (now && now.slug !== r.slug && !confirm(`Ditt bord har rätter från ${now.name}. Börja om med ${r.name}?`)) return
  const t = now?.slug === r.slug ? now : { ...r, party: now?.party ?? 2, lines: [] }
  const have = t.lines.find((l) => l.id === d.id)
  table.set({ ...t, lines: have ? t.lines.map((l) => (l === have ? { ...l, quantity: l.quantity + 1 } : l)) : [...t.lines, { id: d.id, name: d.name, price: d.price, estimated: d.price_estimated, quantity: 1 }] })
}
export function changeQuantity(id: string, by: number) {
  const t = table.get(); if (!t) return
  const lines = t.lines.map((l) => (l.id === id ? { ...l, quantity: l.quantity + by } : l)).filter((l) => l.quantity > 0)
  table.set(lines.length ? { ...t, lines } : null)
}
export const locate = () => new Promise<{ lat: number; lng: number }>((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), () => no(new Error('Platsen är inte tillgänglig. Tillåt platsåtkomst i webbläsaren.')), { maximumAge: 300000, timeout: 10000 }) : no(new Error('Webbläsaren kan inte ange din plats.')))
