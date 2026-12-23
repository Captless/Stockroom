import type { KVNamespace } from '@cloudflare/workers-types'

interface Env {
  SYNC_KV: KVNamespace
}

interface Context {
  request: Request
  env: Env
}

const ROOM = /^[A-Za-z0-9_-]{43}$/
const HEADERS = { 'cache-control': 'no-store', 'content-type': 'application/json' }
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS })

export const onRequestGet = async ({ request, env }: Context): Promise<Response> => {
  if (!env.SYNC_KV) return json({ error: 'Sync storage is not configured.' }, 503)
  const room = new URL(request.url).searchParams.get('room') ?? ''
  if (!ROOM.test(room)) return json({ error: 'Invalid sync room.' }, 400)

  const listed = await env.SYNC_KV.list({ prefix: `room:${room}:device:` })
  const blobs = await Promise.all(listed.keys.map(async key => {
    const blob = await env.SYNC_KV.get(key.name)
    if (!blob) return null
    return { deviceId: key.name.slice(key.name.lastIndexOf(':') + 1), blob }
  }))
  return json({ blobs: blobs.filter(blob => blob !== null) })
}
