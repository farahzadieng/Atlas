import { Workspace, type Change, type Row, type TableName } from './workspace'

export type ProjectStatus = 'active' | 'rest' | 'suspended' | 'completed'
export type ProjectType = string
export type CardType = 'task' | 'log' | 'note' | 'checklist' | 'decision'
export type TaskStatus = 'todo' | 'doing' | 'done'
export type Priority = 'low' | 'medium' | 'high'
export type InboxKind = 'idea' | 'task' | 'note'
export interface Project {
  id: string
  title: string
  description: string
  type: ProjectType
  status: ProjectStatus
  archivedAt?: number
  createdAt: number
  updatedAt: number
}
export interface ChecklistItem {
  id: string
  text: string
  done: boolean
}
export interface ProjectCategory {
  id: string
  title: string
  createdAt: number
}
export interface Card {
  id: string
  projectId: string
  type: CardType
  title: string
  markdownBody: string
  checklistItems?: ChecklistItem[]
  progress?: number
  eventDate?: string
  dueAt?: string
  taskStatus?: TaskStatus
  priority?: Priority
  isMainTask: boolean
  isPinned: boolean
  createdAt: number
  updatedAt: number
  completedAt?: number
}
export interface Prompt {
  id: string
  title: string
  description: string
  body: string
  tags: string[]
  isFavorite: boolean
  projectId?: string
  createdAt: number
  updatedAt: number
}
export interface Tip {
  id: string
  title: string
  markdownBody: string
  createdAt: number
  updatedAt: number
}
export interface InboxItem {
  id: string
  content: string
  kind: InboxKind
  projectId?: string
  createdAt: number
  updatedAt: number
}
export interface Activity {
  id: string
  projectId: string
  cardId?: string
  kind: string
  message: string
  createdAt: number
}
export const uid = () => crypto.randomUUID()
export const today = () => {
  const d = new Date()
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function saveDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export async function exportBackup() {
  const records = await readRecords()
  saveDownload(
    new Blob(
      [
        JSON.stringify(
          {
            format: 'atlas-backup',
            version: 4,
            exportedAt: new Date().toISOString(),
            ...records,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    ),
    `atlas-backup-${today()}.json`,
  )
}
export async function importBackup(file: File) {
  if (file.size > 20 * 1024 * 1024)
    throw Error('حجم فایل بیشتر از ۲۰ مگابایت است.')
  const raw: unknown = JSON.parse(await file.text())
  if (!raw || typeof raw !== 'object') throw Error('فایل نامعتبر است.')
  const v = raw as Record<string, unknown>
  if (v.format !== 'atlas-backup' || ![1, 2, 3, 4].includes(Number(v.version)))
    throw Error('فرمت بکاپ معتبر نیست.')
  const tables = [
    'projects',
    'inbox',
    ...(Number(v.version) >= 2 ? ['cards', 'prompts', 'activity'] : []),
    ...(Number(v.version) >= 3 ? ['projectTypes'] : []),
    ...(Number(v.version) >= 4 ? ['tips'] : []),
  ] as const
  for (const key of tables) {
    if (!Array.isArray(v[key]) || (v[key] as unknown[]).length > 100000)
      throw Error(`اطلاعات ${key} نامعتبر است.`)
    for (const record of v[key] as unknown[]) {
      if (
        !record ||
        typeof record !== 'object' ||
        typeof (record as { id?: unknown }).id !== 'string'
      )
        throw Error(`شناسه نامعتبر در ${key}`)
    }
  }
  const projects = (
    v.projects as Array<
      Omit<Project, 'status'> & {
        status: ProjectStatus | 'paused' | 'archived'
      }
    >
  ).map((p) => ({
    ...p,
    status:
      p.status === 'paused' || p.status === 'archived'
        ? ('rest' as const)
        : p.status,
    archivedAt:
      p.status === 'archived' ? p.updatedAt || Date.now() : p.archivedAt,
  })) satisfies Project[]
  const inbox = v.inbox as InboxItem[]
  const cards = (v.cards ?? []) as Card[]
  const prompts = (v.prompts ?? []) as Prompt[]
  const activity = (v.activity ?? []) as Activity[]
  const projectTypes = (v.projectTypes ?? []) as ProjectCategory[]
  const tips = Number(v.version) >= 4 ? (v.tips as Tip[]) : []
  if (
    projects.some(
      (p) =>
        !p.title ||
        !['active', 'rest', 'suspended', 'completed'].includes(p.status),
    ) ||
    cards.some(
      (c) => !c.projectId || !c.type || typeof c.markdownBody !== 'string',
    ) ||
    prompts.some((p) => !p.title || !Array.isArray(p.tags)) ||
    tips.some(
      (tip) =>
        !tip.id ||
        typeof tip.title !== 'string' ||
        !tip.title.trim() ||
        typeof tip.markdownBody !== 'string' ||
        !tip.markdownBody.trim() ||
        !Number.isFinite(tip.createdAt) ||
        !Number.isFinite(tip.updatedAt),
    )
  )
    throw Error('اطلاعات اصلی فایل ناقص است.')
  await db.transaction((tx) => {
    tx.projectTypes.bulkPut(projectTypes)
    tx.projects.bulkPut(projects)
    tx.inbox.bulkPut(inbox)
    tx.cards.bulkPut(cards)
    tx.prompts.bulkPut(prompts)
    tx.tips.bulkPut(tips)
    tx.activity.bulkPut(activity)
  })
  return {
    projects: projects.length,
    cards: cards.length,
    prompts: prompts.length,
    tips: tips.length,
    inbox: inbox.length,
  }
}
export function activityEntry(
  projectId: string,
  kind: string,
  message: string,
  cardId?: string,
): Activity {
  return { id: uid(), projectId, kind, message, cardId, createdAt: Date.now() }
}
export function icsForCard(card: Card, project: string) {
  if (!card.dueAt) throw Error('ابتدا موعد کارت را تعیین کن.')
  const esc = (s: string) =>
    s
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;')
  const date = card.dueAt.replace(/-/g, '')
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
  const event = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Atlas//Personal Knowledge Manager//FA',
    'BEGIN:VEVENT',
    `UID:${card.id}@atlas.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${date}`,
    `DTEND;VALUE=DATE:${nextDate(card.dueAt)}`,
    `SUMMARY:${esc(card.title)}`,
    `DESCRIPTION:${esc(project + '\n' + card.markdownBody)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  saveDownload(
    new Blob([event], { type: 'text/calendar;charset=utf-8' }),
    `atlas-${card.id}.ics`,
  )
}
function nextDate(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1))
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '')
}

type AtlasRows = {
  projects: Project
  cards: Card
  prompts: Prompt
  tips: Tip
  inbox: InboxItem
  activity: Activity
  projectTypes: ProjectCategory
}
type Entries = Awaited<ReturnType<Workspace['read']>>['entries']
type Write = (table: TableName, id: string, value: Row | null) => void

let workspace: Workspace
let channel: BroadcastChannel | undefined
const listeners = new Set<(localEdit: boolean) => void>()

export function selectWorkspace(next: Workspace) {
  workspace = next
  channel?.close()
  if (
    typeof window !== 'undefined' &&
    typeof BroadcastChannel !== 'undefined'
  ) {
    channel = new BroadcastChannel(`atlas-workspace:${next.scope}`)
    channel.onmessage = (event) => {
      if (workspace === next)
        listeners.forEach((listener) => listener(event.data === 'edit'))
    }
  }
}

export function subscribeToRecords(listener: (localEdit: boolean) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function notifyRecords(target: Workspace, localEdit = false) {
  if (workspace !== target) return
  listeners.forEach((listener) => listener(localEdit))
  channel?.postMessage(localEdit ? 'edit' : 'pull')
}

function liveRows<K extends TableName>(entries: Entries, name: K) {
  const values: AtlasRows[K][] = []
  for (const change of entries[name].values()) {
    if (!change.value) continue
    const row = change.value as AtlasRows[K]
    if (
      (name === 'cards' || name === 'activity') &&
      'projectId' in row &&
      entries.projects.get(row.projectId as string)?.value === null
    )
      continue
    values.push(row)
  }
  return values
}

function transactionTable<K extends TableName>(
  name: K,
  entries: Map<string, Change>,
  write: Write,
) {
  const get = (id: string) =>
    (entries.get(id)?.value ?? undefined) as AtlasRows[K] | undefined
  const put = (row: AtlasRows[K]) => {
    write(name, row.id, row)
  }
  return {
    get,
    put,
    add(row: AtlasRows[K]) {
      if (get(row.id)) throw new Error('Record already exists')
      put(row)
    },
    update(id: string, changes: Partial<AtlasRows[K]>) {
      const current = get(id)
      if (!current) return 0
      put({ ...current, ...changes, id })
      return 1
    },
    delete(id: string) {
      if (get(id)) write(name, id, null)
    },
    bulkPut(rows: AtlasRows[K][]) {
      rows.forEach(put)
    },
    deleteByProject(projectId: string) {
      for (const { id, value } of entries.values()) {
        if (value && 'projectId' in value && value.projectId === projectId)
          write(name, id, null)
      }
    },
  }
}

function transactionTables(entries: Entries, write: Write) {
  return {
    projects: transactionTable('projects', entries.projects, write),
    cards: transactionTable('cards', entries.cards, write),
    prompts: transactionTable('prompts', entries.prompts, write),
    tips: transactionTable('tips', entries.tips, write),
    inbox: transactionTable('inbox', entries.inbox, write),
    activity: transactionTable('activity', entries.activity, write),
    projectTypes: transactionTable('projectTypes', entries.projectTypes, write),
  }
}

async function transaction<T>(
  action: (tx: ReturnType<typeof transactionTables>) => T,
) {
  const target = workspace
  let edited = false
  const result = await target.edit((state, write) =>
    action(
      transactionTables(state.entries, (table, id, value) => {
        edited = true
        write(table, id, value)
      }),
    ),
  )
  if (edited) notifyRecords(target, true)
  return result
}

function table<K extends TableName>(name: K) {
  return {
    async get(id: string) {
      return (
        ((await workspace.read()).entries[name].get(id)?.value as
          AtlasRows[K] | null) ?? undefined
      )
    },
    put: (row: AtlasRows[K]) =>
      transaction((tx) => (tx[name].put as (value: AtlasRows[K]) => void)(row)),
    add: (row: AtlasRows[K]) =>
      transaction((tx) => (tx[name].add as (value: AtlasRows[K]) => void)(row)),
    update: (id: string, changes: Partial<AtlasRows[K]>) =>
      transaction((tx) => tx[name].update(id, changes)),
    delete: (id: string) => transaction((tx) => tx[name].delete(id)),
  }
}

export const db = {
  transaction,
  projects: table('projects'),
  cards: table('cards'),
  prompts: table('prompts'),
  tips: table('tips'),
  inbox: table('inbox'),
  activity: table('activity'),
  projectTypes: table('projectTypes'),
}

export async function readRecords() {
  const { entries } = await workspace.read()
  return {
    projects: liveRows(entries, 'projects'),
    cards: liveRows(entries, 'cards'),
    prompts: liveRows(entries, 'prompts'),
    tips: liveRows(entries, 'tips'),
    inbox: liveRows(entries, 'inbox'),
    activity: liveRows(entries, 'activity'),
    projectTypes: liveRows(entries, 'projectTypes'),
  }
}
