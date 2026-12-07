import { openDB } from 'idb'

export interface Connection {
  email: string
  url: string
  userId: string
}

const store = 'connection'
const database = () =>
  openDB('atlas-device-settings', 1, {
    upgrade: (db) => {
      db.createObjectStore(store)
    },
  })
const key = 'pocketbase'

export function normalizeSettings(
  email: string,
  url: string,
  userId = '',
): Connection {
  const identity = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity))
    throw new Error('ایمیل معتبر وارد کن.')
  const id = userId.trim()
  if (id && !/^[a-zA-Z0-9_-]+$/.test(id))
    throw new Error('شناسهٔ کاربر معتبر نیست.')
  let parsed: URL
  const invalid =
    'آدرس اصلی سرویس را با HTTPS وارد کن، مانند https://db.example.com.'
  try {
    parsed = new URL(url.trim())
  } catch {
    throw new Error(invalid)
  }
  const localhost = ['localhost', '127.0.0.1', '[::1]'].includes(
    parsed.hostname,
  )
  if (
    (parsed.protocol !== 'https:' &&
      !(localhost && parsed.protocol === 'http:')) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    parsed.pathname !== '/'
  ) {
    throw new Error(invalid)
  }
  return { email: identity, url: parsed.origin, userId: id }
}

export const connectionScope = ({ url, userId }: Connection) =>
  JSON.stringify([url, userId])
const tokenKey = (connection: Connection) =>
  `token:${connectionScope(connection)}`

export async function loadSettings(): Promise<{
  connection: Connection
  token: string
} | null> {
  const db = await database()
  try {
    const tx = db.transaction(store)
    const saved: Connection | undefined = await tx.store.get(key)
    if (!saved) return null
    const connection = normalizeSettings(saved.email, saved.url, saved.userId)
    const token = await tx.store.get(tokenKey(connection))
    await tx.done
    return { connection, token: typeof token === 'string' ? token : '' }
  } finally {
    db.close()
  }
}

export async function loadLegacyEmail(): Promise<string | undefined> {
  const db = await database()
  try {
    const previous = await db.get(store, 'current')
    return typeof previous?.email === 'string'
      ? previous.email.trim().toLowerCase()
      : undefined
  } finally {
    db.close()
  }
}

export async function saveSettings(connection: Connection, token: string) {
  const db = await database()
  try {
    const tx = db.transaction(store, 'readwrite')
    const previous: Connection | undefined = await tx.store.get(key)
    if (previous && connectionScope(previous) !== connectionScope(connection)) {
      await tx.store.delete(tokenKey(previous))
    }
    await tx.store.put(connection, key)
    await tx.store.put(token, tokenKey(connection))
    await tx.done
  } finally {
    db.close()
  }
}

export async function saveToken(connection: Connection, token: string) {
  const db = await database()
  try {
    const tx = db.transaction(store, 'readwrite')
    const current: Connection | undefined = await tx.store.get(key)
    if (current && connectionScope(current) === connectionScope(connection)) {
      await tx.store.put(token, tokenKey(connection))
    }
    await tx.done
  } finally {
    db.close()
  }
}
