import { openDB, type DBSchema } from 'idb'

export const tables = [
  'projects',
  'cards',
  'prompts',
  'tips',
  'inbox',
  'activity',
  'projectTypes',
] as const
export type TableName = (typeof tables)[number]
export type Row = { id: string; createdAt?: number; updatedAt?: number }
export type Change = {
  table: TableName
  id: string
  time: number
  source: 'default' | 'legacy' | 'edit'
  value: Row | null
}
export type Batch = {
  format: 'atlas-sync-v1'
  changes: Change[]
  tipChanges?: Change[]
}

// Earlier clients acknowledge only the base changes. Track full receipts
// separately so an upgraded client also reads tips from those batches.
export const fullBatchReceipt = (id: string) => `tips:${id}`

type WorkspaceState = {
  entries: Record<TableName, Map<string, Change>>
  outbox: Map<string, Batch>
  received: Set<string>
  clock: number
  initialized?: boolean
  migrated?: boolean
}
interface CacheSchema extends DBSchema {
  workspaces: { key: string; value: WorkspaceState }
}

const priority = { default: 0, legacy: 1, edit: 2 }

export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        )
      : item,
  )
}

function wins(next: Change, previous?: Change) {
  if (!previous) return true
  const difference =
    priority[next.source] - priority[previous.source] ||
    next.time - previous.time
  if (difference) return difference > 0
  if (next.value === null || previous.value === null)
    return previous.value !== null
  return stableJson(next.value) > stableJson(previous.value)
}

function emptyState(): WorkspaceState {
  return {
    entries: {
      projects: new Map(),
      cards: new Map(),
      prompts: new Map(),
      tips: new Map(),
      inbox: new Map(),
      activity: new Map(),
      projectTypes: new Map(),
    },
    outbox: new Map(),
    received: new Set(),
    clock: 0,
  }
}

function randomId() {
  // PocketBase's default record IDs are 15 lowercase alphanumeric characters.
  return Array.from(crypto.getRandomValues(new Uint8Array(15)), (byte) =>
    (byte % 36).toString(36),
  ).join('')
}

function applyChange(state: WorkspaceState, change: Change) {
  if (change.source === 'edit') state.clock = Math.max(state.clock, change.time)
  const entries = state.entries[change.table]
  if (!wins(change, entries.get(change.id))) return false
  entries.set(change.id, change)
  return true
}

function enqueue(state: WorkspaceState, changes: Change[]) {
  // Batch by encoded size so ordinary edits fit in the PocketBase JSON field.
  const encoder = new TextEncoder()
  let group: Change[] = []
  let bytes = 0
  function save() {
    if (group.length) {
      // Older clients can still sync the base changes in this batch.
      const tipChanges = group.filter((change) => change.table === 'tips')
      state.outbox.set(randomId(), {
        format: 'atlas-sync-v1',
        changes: group.filter((change) => change.table !== 'tips'),
        ...(tipChanges.length && { tipChanges }),
      })
    }
    group = []
    bytes = 0
  }
  for (const change of changes) {
    const size = encoder.encode(JSON.stringify(change)).length + 1
    if (bytes + size > 96 * 1024) save()
    group.push(change)
    bytes += size
  }
  save()
}

let cache: ReturnType<typeof openDB<CacheSchema>> | undefined
const openCache = () =>
  (cache ??= openDB<CacheSchema>('atlas-pocketbase-cache', 1, {
    upgrade: (db) => {
      db.createObjectStore('workspaces')
    },
  }))

// Cached workspaces from earlier releases lack the tips map.
function withCurrentTables(state?: WorkspaceState): WorkspaceState {
  if (!state) return emptyState()
  state.entries.tips ??= new Map()
  return state
}

export class Workspace {
  constructor(readonly scope: string) {}

  async read() {
    return withCurrentTables(
      await (await openCache()).get('workspaces', this.scope),
    )
  }

  private async update<T>(action: (state: WorkspaceState) => T) {
    const tx = (await openCache()).transaction('workspaces', 'readwrite')
    try {
      const state = withCurrentTables(await tx.store.get(this.scope))
      const result = action(state)
      await tx.store.put(state, this.scope)
      await tx.done
      return result
    } catch (error) {
      try {
        tx.abort()
      } catch {
        /* IndexedDB may have already aborted. */
      }
      await tx.done.catch(() => {})
      throw error
    }
  }

  async edit<T>(
    action: (
      state: WorkspaceState,
      write: (table: TableName, id: string, value: Row | null) => void,
    ) => T,
  ) {
    return this.update((state) => {
      const time = Math.max(Date.now(), state.clock + 1)
      const changes = new Map<string, Change>()
      const result = action(state, (table, id, value) => {
        const change: Change = {
          table,
          id,
          time,
          source: 'edit',
          value: value && (JSON.parse(JSON.stringify(value)) as Row),
        }
        state.entries[table].set(id, change)
        changes.set(JSON.stringify([table, id]), change)
      })
      if (changes.size) {
        state.clock = time
        enqueue(state, [...changes.values()])
      }
      return result
    })
  }

  async receive(batches: { id: string; changes: Change[] }[]) {
    if (!batches.length) return false
    return this.update((state) => {
      let changed = false
      for (const { id, changes } of batches) {
        for (const change of changes)
          changed = applyChange(state, change) || changed
        state.received.add(id)
        state.received.add(fullBatchReceipt(id))
      }
      return changed
    })
  }

  async acknowledge(id: string) {
    await this.update((state) => {
      state.outbox.delete(id)
      state.received.add(id)
      state.received.add(fullBatchReceipt(id))
    })
  }

  async stage(legacy: Change[], migrate: boolean) {
    return this.update((state) => {
      const changes: Change[] = []
      if (migrate && !state.migrated) {
        for (const change of legacy) {
          const existing = state.entries[change.table].get(change.id)
          if (existing && stableJson(existing) === stableJson(change)) continue
          applyChange(state, change)
          changes.push(change)
        }
        state.migrated = true
      }
      if (!state.initialized && !state.entries.projectTypes.size) {
        const categories = [
          ['website', 'وب‌سایت'],
          ['app', 'اپلیکیشن'],
          ['business', 'خرید و فروش'],
          ['personal', 'شخصی'],
          ['other', 'سایر'],
        ]
        for (const [id, title] of categories) {
          const value = { id, title, createdAt: 0 }
          const change: Change = {
            table: 'projectTypes',
            id,
            time: 0,
            source: 'default',
            value,
          }
          applyChange(state, change)
          changes.push(change)
        }
      }
      state.initialized = true
      enqueue(state, changes)
      return changes.length
    })
  }
}
