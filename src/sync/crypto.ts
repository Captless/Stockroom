const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const GROUPS = 1
const GROUP_LENGTH = 4
const CODE_LENGTH = GROUPS * GROUP_LENGTH
const VALID_LENGTHS = [4, 8, 16, 24]

export function generateSyncCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  const groups: string[] = []
  for (let i = 0; i < GROUPS; i++) {
    let group = ''
    for (let j = 0; j < GROUP_LENGTH; j++) group += ALPHABET[bytes[i * GROUP_LENGTH + j] & 31]
    groups.push(group)
  }
  return groups.join('-')
}

export function normalizeSyncCode(input: string): string {
  const clean = input.toUpperCase().replace(/[^0-9A-Z]/g, '')
  const groups: string[] = []
  for (let i = 0; i < clean.length; i += GROUP_LENGTH) groups.push(clean.slice(i, i + GROUP_LENGTH))
  return groups.join('-')
}

export function isValidSyncCode(input: string): boolean {
  const clean = input.toUpperCase().replace(/[^0-9A-Z]/g, '')
  return VALID_LENGTHS.includes(clean.length) && [...clean].every(c => ALPHABET.includes(c))
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return toBase64Url(new Uint8Array(digest))
}

export interface SyncSecrets {
  roomId: string
  key: CryptoKey
}

export async function deriveSyncSecrets(input: string): Promise<SyncSecrets> {
  if (!isValidSyncCode(input)) throw new Error('Invalid sync code…')
  const code = normalizeSyncCode(input).replace(/-/g, '')
  const roomId = await sha256(`solidtipid:room:${code}`)
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: new TextEncoder().encode(`solidtipid:key:${roomId}`), iterations: 600_000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  return { roomId, key }
}

export async function encryptSnapshot(key: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = new TextEncoder().encode(JSON.stringify(value))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain)
  const combined = new Uint8Array(iv.length + cipher.byteLength)
  combined.set(iv)
  combined.set(new Uint8Array(cipher), iv.length)
  return toBase64Url(combined)
}

export async function decryptSnapshot<T>(key: CryptoKey, encoded: string): Promise<T> {
  const combined = fromBase64Url(encoded)
  if (combined.length <= 12) throw new Error('Invalid sync blob…')
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: combined.slice(0, 12) },
    key,
    combined.slice(12),
  )
  return JSON.parse(new TextDecoder().decode(plain)) as T
}
