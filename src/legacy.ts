import { openDB } from 'idb'
import { tables, type Change, type Row, type TableName } from './workspace'

const legacyDatabase = 'atlas-local-v1'

interface LegacyRow extends Row {
  owner?: string
  realmId?: string
  status?: string
  archivedAt?: number
  type?: string
  markdownBody?: string
  checklistItems?: { id: string; text: string; done: boolean }[]
}

export function legacyChange(table: TableName, original: LegacyRow): Change {
  const value = { ...original }
  delete value.owner
  delete value.realmId
  const timestamp = Number(value.updatedAt || value.createdAt)
  const time = Number.isFinite(timestamp) ? timestamp : 0
  if (table === 'projects') {
    if (value.status === 'archived') value.archivedAt = time
    if (value.status === 'archived' || value.status === 'paused')
      value.status = 'rest'
  }
  if (
    table === 'cards' &&
    value.type === 'checklist' &&
    !value.checklistItems
  ) {
    const body: string[] = []
    value.checklistItems = []
    for (const [index, line] of (value.markdownBody ?? '')
      .split('\n')
      .entries()) {
      const item = line.match(/^\s*[-*+]\s+\[([ xX])\]\s*(.*)$/)
      if (item)
        value.checklistItems.push({
          id: `${value.id}-${index}`,
          text: item[2],
          done: item[1] !== ' ',
        })
      else body.push(line)
    }
    value.markdownBody = body.join('\n').trim()
  }
  return { table, id: value.id, time, source: 'legacy', value }
}

export function snapshotChanges(data: Record<string, unknown>) {
  return tables.flatMap((table) => {
    const rows = data[table]
    if (!Array.isArray(rows)) return []
    return rows
      .filter((row): row is LegacyRow => row && typeof row.id === 'string')
      .map((row) => legacyChange(table, row))
  })
}

export async function readLegacyWorkspace(email?: string): Promise<Change[]> {
  // Probe without creating or changing the old database, including on browsers without databases().
  let missing = false
  const db = await openDB(legacyDatabase, undefined, {
    upgrade: (_db, version, _next, tx) => {
      if (version === 0) {
        missing = true
        void tx.done.catch(() => {})
        tx.abort()
      }
    },
  }).catch((error: unknown) => {
    if (!missing) throw error
    return null
  })
  if (!db) return []
  try {
    const names = [...db.objectStoreNames]
    const reads = names.filter(
      (name) =>
        name === '$logins' ||
        tables.some(
          (table) => name === table || name === `$${table}_mutations`,
        ),
    )
    if (!reads.length) return []
    const tx = db.transaction(reads)
    const raw = await Promise.all(
      reads.map(
        async (name) => [name, await tx.objectStore(name).getAll()] as const,
      ),
    )
    await tx.done
    const stores = new Map<string, unknown[]>(raw)
    const accounts = (stores.get('$logins') ?? []) as {
      email?: string
      userId?: string
      claims?: { sub?: string; email?: string }
      isLoggedIn?: boolean
    }[]
    const active = accounts.find((account) => account.isLoggedIn)
    const matching = email
      ? accounts.find(
          (account) =>
            (account.email ?? account.claims?.email)?.toLowerCase() === email,
        )
      : undefined
    if (email && active && active !== matching) {
      throw new Error(
        'حساب داده‌های قدیمی با ایمیل ذخیره‌شده روی این دستگاه مطابقت ندارد.',
      )
    }
    const account = matching ?? active
    const userId = account?.userId ?? account?.claims?.sub
    return tables.flatMap((table) => {
      const rows = (stores.get(table) ?? []) as LegacyRow[]
      const local = rows.filter(
        (row) =>
          typeof row.id === 'string' &&
          (!userId ||
            !row.owner ||
            row.owner === userId ||
            row.realmId === userId),
      )
      const changes = new Map(
        local.map((row) => [row.id, legacyChange(table, row)]),
      )
      const mutations = (stores.get(`$${table}_mutations`) ?? []) as {
        type: string
        ts: number
        userId: string
        keys?: unknown[]
      }[]
      for (const mutation of mutations) {
        if (
          !userId ||
          mutation.userId !== userId ||
          !Number.isFinite(mutation.ts)
        )
          continue
        for (const id of mutation.keys ?? []) {
          if (typeof id !== 'string') continue
          const current = changes.get(id)
          if (mutation.type === 'delete' && !current?.value) {
            changes.set(id, {
              table,
              id,
              time: Math.max(mutation.ts, current?.time ?? 0),
              source: 'legacy',
              value: null,
            })
          } else if (
            mutation.type !== 'delete' &&
            current?.value &&
            mutation.ts > current.time
          ) {
            changes.set(id, { ...current, time: mutation.ts })
          }
        }
      }
      return [...changes.values()]
    })
  } finally {
    db.close()
  }
}
