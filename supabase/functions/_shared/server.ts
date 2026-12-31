// Det som bara servern behöver: HTTP, Supabase-klienter och Claude.
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'

export const MODEL = Deno.env.get('THE_TABLE_AI_MODEL') || 'claude-opus-5-6'
/** Vid ett säkerhetsavslag låter API:et en annan modell svara i samma anrop. */
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const }

export class Problem extends Error { constructor(public status: number, public code: string, public extra: Record<string, unknown> = {}) { super(code) } }
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }

export const serve = (handle: (body: any, req: Request) => Promise<unknown>) => Deno.serve(async (req) => {
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: CORS })
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  try {
    if (Number(req.headers.get('content-length') ?? 0) > 1_000_000) throw new Problem(413, 'too_large')
    const body = await req.json().catch(() => { throw new Problem(400, 'bad_request') })
    return reply(200, await handle(body, req))
  } catch (e) {
    if (e instanceof Problem) return reply(e.status, { error: e.code, ...e.extra })
    console.error(e)
    return reply(500, { error: 'unexpected' })
  }
})

const env = (name: string) => Deno.env.get(name) ?? ''
const options = { auth: { persistSession: false, autoRefreshToken: false } }
/** Läser som en besökare: ser bara det som är publicerat. */
export const visitorDb = () => createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), options)
/** Läser och skriver som den inloggade, så att databasens behörigheter gäller även här. */
export const userDb = (req: Request) => createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { ...options, global: { headers: { Authorization: req.headers.get('authorization') ?? '' } } })
/** Går förbi behörigheterna. Bara för serverns egna uppgifter. */
export const serviceDb = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), options)

export async function allowed(bucket: string, limit: number): Promise<boolean> {
  const { data, error } = await serviceDb().rpc('take_allowance', { p_bucket: bucket, p_limit: limit })
  if (error) throw error
  return data === true
}
export async function visitorKey(req: Request): Promise<string> {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${new Date().toISOString().slice(0, 10)}|${env('SUPABASE_URL')}|${ip}`))
  return [...new Uint8Array(hash)].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('')
}
export function claude(timeout: number): Anthropic | null {
  const apiKey = env('ANTHROPIC_API_KEY')
  return apiKey ? new Anthropic({ apiKey, timeout, maxRetries: 1 }) : null
}
export function aiProblem(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'ai_key_rejected'
  if (e instanceof Anthropic.RateLimitError) return 'ai_busy'
  if (e instanceof Anthropic.BadRequestError) return 'ai_rejected_input'
  if (e instanceof Anthropic.APIConnectionError) return 'ai_unreachable'
  return 'ai_failed'
}
