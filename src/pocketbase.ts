import PocketBase, {
  BaseAuthStore,
  ClientResponseError,
  type RecordModel,
  type RecordListOptions,
} from 'pocketbase'
import { connectionScope, saveToken, type Connection } from './deviceSettings'
import { snapshotChanges } from './legacy'
import {
  fullBatchReceipt,
  stableJson,
  tables,
  Workspace,
  type Batch,
  type Change,
} from './workspace'

interface WorkspaceRecord extends RecordModel {
  owner: string
  data: unknown
}

function clientFor(url: string) {
  const client = new PocketBase(url, new BaseAuthStore())
  client.autoCancellation(false)
  client.beforeSend = (requestUrl, options) => ({
    url: requestUrl,
    options: {
      ...options,
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 15000)
        try {
          return await fetch(input, {
            ...init,
            signal: controller.signal,
            redirect: 'error',
          })
        } finally {
          clearTimeout(timeout)
        }
      },
    },
  })
  return client
}

export function restoreSession(connection: Connection, token: string) {
  const client = clientFor(connection.url)
  client.authStore.save(token, {
    id: connection.userId,
    email: connection.email,
    collectionId: '',
    collectionName: 'users',
  })
  return new PocketBaseSession(connection, client)
}

export async function signIn(connection: Connection, password: string) {
  const client = clientFor(connection.url)
  try {
    const { record } = await client
      .collection('users')
      .authWithPassword(connection.email, password)
    if (connection.userId && connection.userId !== record.id) {
      throw new Error('شناسهٔ کاربر با حساب واردشده مطابقت ندارد.')
    }
    return new PocketBaseSession({ ...connection, userId: record.id }, client)
  } catch (error) {
    if (
      error instanceof ClientResponseError &&
      [400, 401, 403, 404].includes(error.status)
    ) {
      throw new Error(
        'ورود انجام نشد. ایمیل و رمز کاربر مجموعهٔ users را بررسی کن.',
      )
    }
    throw error
  }
}

function isChange(value: unknown): value is Change {
  if (!value || typeof value !== 'object') return false
  const change = value as Change
  return (
    tables.includes(change.table) &&
    typeof change.id === 'string' &&
    Number.isFinite(change.time) &&
    ['edit', 'legacy', 'default'].includes(change.source) &&
    (change.value === null ||
      (typeof change.value === 'object' && change.value?.id === change.id))
  )
}

function readChanges(record: WorkspaceRecord): Change[] {
  const { data } = record
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('قالب یک رکورد در مجموعهٔ workspaces معتبر نیست.')
  }
  const payload = data as Record<string, unknown>
  if (payload.format === 'atlas-sync-v1') {
    const { changes, tipChanges = [] } = payload
    if (
      !Array.isArray(changes) ||
      !changes.every(isChange) ||
      !Array.isArray(tipChanges) ||
      !tipChanges.every((change) => isChange(change) && change.table === 'tips')
    ) {
      throw new Error('قالب تغییرات ذخیره‌شده در PocketBase معتبر نیست.')
    }
    return [...changes, ...tipChanges]
  }
  if (tables.some((table) => Array.isArray(payload[table])))
    return snapshotChanges(payload)
  throw new Error('قالب یک رکورد در مجموعهٔ workspaces با اطلس سازگار نیست.')
}

function workspaceError(error: unknown, action: 'list' | 'create') {
  if (!(error instanceof ClientResponseError)) return error
  if (
    error.status === 404 &&
    /missing collection context/i.test(error.response?.message ?? '')
  ) {
    return new Error(
      'ورود موفق بود، اما مجموعهٔ workspaces روی این سرویس پیدا نشد. در پنل مدیریت PocketBase یک مجموعهٔ Base با نام دقیق workspaces بساز یا الگوی راهنمای اطلس را وارد کن.',
    )
  }
  if (error.status === 403 || error.status === 404 || error.status === 400) {
    if (action === 'list') {
      return new Error(
        'خواندن مجموعهٔ workspaces انجام نشد. قانون List و فیلد owner را در پنل PocketBase بررسی کن.',
      )
    }
    const fields = error.response?.data ?? {}
    if (fields.owner)
      return new Error(
        'PocketBase فیلد owner را نپذیرفت. این فیلد باید یک Relation تک‌انتخابی به مجموعهٔ users باشد.',
      )
    if (fields.data || fields.id)
      return new Error(
        'PocketBase فیلد data یا id را نپذیرفت. نوع و سقف فیلد JSON و تنظیم پیش‌فرض id را بررسی کن.',
      )
    return new Error(
      'PocketBase اجازهٔ ساخت رکورد در workspaces را نداد. قانون Create باید به کاربر اجازهٔ ثبت رکورد با شناسهٔ خودش در owner بدهد.',
    )
  }
  return error
}

export class PocketBaseSession {
  readonly workspace: Workspace
  private refreshedAt = 0
  private persisted = false

  constructor(
    readonly connection: Connection,
    private readonly client: PocketBase,
  ) {
    this.workspace = new Workspace(connectionScope(connection))
  }

  get token() {
    return this.client.authStore.token
  }
  markPersisted() {
    this.persisted = true
  }

  private get records() {
    return this.client.collection<WorkspaceRecord>('workspaces')
  }

  private async refresh() {
    if (
      this.client.authStore.isValid &&
      Date.now() - this.refreshedAt < 30 * 60 * 1000
    )
      return
    if (!this.token)
      throw new Error('برای اتصال دوباره، رمز حساب PocketBase را وارد کن.')
    const { token, record } = await this.client
      .collection('users')
      .authRefresh()
      .catch((error) => {
        if (
          error instanceof ClientResponseError &&
          [400, 401, 403].includes(error.status)
        ) {
          throw new Error(
            'نشست PocketBase نیاز به تأیید دارد. از تنظیمات دوباره وارد شو.',
          )
        }
        throw error
      })
    if (record.id !== this.connection.userId)
      throw new Error('نشست به حساب دیگری تعلق دارد.')
    this.refreshedAt = Date.now()
    if (this.persisted) await saveToken(this.connection, token)
  }

  private list(limit: number, options: RecordListOptions) {
    return this.records.getList(1, limit, options).catch((error) => {
      throw workspaceError(error, 'list')
    })
  }

  async synchronize(legacy?: Change[], onReceived?: () => void) {
    await this.refresh()
    const changed = await this.pull()
    let state = await this.workspace.read()
    let staged = 0
    if (!state.initialized || (legacy !== undefined && !state.migrated)) {
      staged = await this.workspace.stage(legacy ?? [], legacy !== undefined)
      state = await this.workspace.read()
    }
    if (changed || staged) onReceived?.()
    for (const [id, data] of state.outbox) {
      await this.publish(id, data)
      await this.workspace.acknowledge(id)
    }
  }

  private async pull() {
    const owner = this.connection.userId
    const { received } = await this.workspace.read()
    const batches: { id: string; changes: Change[] }[] = []
    let after = ''
    while (true) {
      // Workspaces are immutable. Recheck IDs each time so concurrent inserts
      // before a previous cursor are found without downloading old JSON again.
      const filter = this.client.filter('owner = {:owner} && id > {:after}', {
        owner,
        after,
      })
      const { items } = await this.list(200, {
        sort: 'id',
        skipTotal: true,
        filter,
        fields: 'id,owner',
      })
      const missing = items.filter(
        (record) => !received.has(fullBatchReceipt(record.id)),
      )
      for (let offset = 0; offset < missing.length; offset += 40) {
        const requested = missing.slice(offset, offset + 40)
        const requestedIds = requested
          .map(({ id }) => this.client.filter('id = {:id}', { id }))
          .join(' || ')
        const page = await this.list(requested.length, {
          skipTotal: true,
          filter:
            this.client.filter('owner = {:owner}', { owner }) +
            ' && (' +
            requestedIds +
            ')',
          fields: 'id,owner,data',
        })
        for (const record of page.items) {
          if (record.owner !== owner)
            throw new Error('قوانین دسترسی مجموعهٔ workspaces را بررسی کن.')
          batches.push({ id: record.id, changes: readChanges(record) })
        }
      }
      if (items.length < 200) break
      after = items[items.length - 1].id
    }
    return this.workspace.receive(batches)
  }

  watch(onChange: () => void) {
    const subscription = this.records.subscribe('*', (event) => {
      if (
        event.action === 'create' &&
        event.record.owner === this.connection.userId
      )
        onChange()
    })
    void subscription.catch(() => {})
    return () => {
      void subscription.then((unsubscribe) => unsubscribe()).catch(() => {})
    }
  }

  private async publish(id: string, data: Batch) {
    const owner = this.connection.userId
    try {
      await this.records.create({ id, owner, data })
    } catch (error) {
      // A retry or another tab may have sent the same immutable batch already.
      if (
        !(error instanceof ClientResponseError) ||
        ![400, 409].includes(error.status)
      )
        throw workspaceError(error, 'create')
      const { items } = await this.records
        .getList(1, 1, {
          filter: this.client.filter('owner = {:owner} && id = {:id}', {
            owner,
            id,
          }),
        })
        .catch(() => {
          throw workspaceError(error, 'create')
        })
      if (
        items[0]?.owner !== owner ||
        stableJson(items[0].data) !== stableJson(data)
      )
        throw workspaceError(error, 'create')
      return
    }
    // A create rule can succeed even when a misconfigured list rule hides the new data.
    const { items } = await this.list(1, {
      filter: this.client.filter('owner = {:owner} && id = {:id}', {
        owner,
        id,
      }),
      fields: 'id,owner',
    })
    if (items[0]?.id !== id || items[0].owner !== owner) {
      throw new Error(
        'PocketBase رکورد را ذخیره کرد، اما فهرست آن را برنگرداند. قانون List را بررسی کن.',
      )
    }
  }
}

export function cloudConnectionError(error: unknown) {
  if (typeof navigator !== 'undefined' && !navigator.onLine)
    return 'دستگاه آفلاین است. با اتصال دوباره، همگام‌سازی ادامه پیدا می‌کند.'
  if (error instanceof ClientResponseError) {
    if (error.status === 401)
      return 'نشست PocketBase پایان یافته است. رمز حساب را دوباره وارد کن.'
    if (error.status === 413)
      return 'حجم رکورد بیش از حد مجاز سرور است. سقف حجم درخواست را بررسی کن.'
    return 'PocketBase پاسخ نداد. آدرس سرویس، اتصال اینترنت و تنظیمات CORS را بررسی کن.'
  }
  return error instanceof Error
    ? error.message
    : 'همگام‌سازی انجام نشد. دوباره تلاش کن.'
}
