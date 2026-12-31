import type { KVNamespace } from '@cloudflare/workers-types'

interface Env {
  SYNC_KV: KVNamespace
}

interface Context {
  request: Request
  env: Env
  params: Record<string, string | string[]>
}

const ROOM = /^[A-Za-z0-9_-]{43}$/
const DEVICE = /^[A-Za-z0-9]{1,64}$/
const HEADERS = { 'cache-control': 'no-store', 'content-type': 'application/json' }
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS })
const keyFor = (room: string, device: string) => `room:${room}:device:${device}`

export const onRequestPut = async ({ request, env, params }: Context): Promise<Response> => {
  if (!env.SYNC_KV) return json({ error: 'Sync storage is not configured.' }, 503)
  const device = String(params.device ?? '')
  if (!DEVICE.test(device)) return json({ error: 'Invalid device.' }, 400)
  let body: { room?: string; blob?: string; label?: string; savedAt?: number }
  try { body = await request.json() as typeof body }
  catch { return json({ error: 'Invalid request.' }, 400) }
  if (!body.room || !ROOM.test(body.room) || typeof body.blob !== 'string' || body.blob.length > 1_000_000) {
    return json({ error: 'Invalid sync payload.' }, 400)
  }
  const label = typeof body.label === 'string' ? body.label.slice(0, 60) : undefined
  const savedAt = typeof body.savedAt === 'number' ? body.savedAt : Date.now()
  await env.SYNC_KV.put(keyFor(body.room, device), JSON.stringify({ blob: body.blob, label, savedAt }))
  return json({ ok: true })
}

export const onRequestDelete = async ({ request, env, params }: Context): Promise<Response> => {
  if (!env.SYNC_KV) return json({ error: 'Sync storage is not configured.' }, 503)
  const device = String(params.device ?? '')
  const room = new URL(request.url).searchParams.get('room') ?? ''
  if (!DEVICE.test(device) || !ROOM.test(room)) return json({ error: 'Invalid request.' }, 400)
  await env.SYNC_KV.delete(keyFor(room, device))
  return json({ ok: true })
}
