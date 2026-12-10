import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./cloudSync', () => ({ requestCloudSync: vi.fn() }))

import { db, importBackup, readRecords, selectWorkspace } from './db'
import { requestCloudSync } from './cloudSync'
import { syncCardChanges } from './cardSync'
import { Workspace } from './workspace'

const sync = vi.mocked(requestCloudSync)

beforeEach(() => {
  selectWorkspace(new Workspace(crypto.randomUUID()))
})

function backup(data: object) {
  return new File([JSON.stringify(data)], 'atlas-backup.json')
}

describe('backup import', () => {
  it('restores tips without changing their Markdown whitespace', async () => {
    const tip = {
      id: 'tip',
      title: 'فرمان Git',
      markdownBody: '  ```sh\n  git status\n  ```\n',
      createdAt: 1,
      updatedAt: 2,
    }
    const payload = {
      format: 'atlas-backup',
      version: 4,
      projects: [],
      cards: [],
      prompts: [],
      inbox: [],
      activity: [],
      projectTypes: [],
      tips: [tip],
    }
    expect(await importBackup(backup(payload))).toMatchObject({ tips: 1 })
    expect((await readRecords()).tips).toEqual([tip])
    await expect(
      importBackup(
        backup({
          ...payload,
          tips: [{ ...tip, markdownBody: 42 }],
        }),
      ),
    ).rejects.toThrow()
    expect(await db.tips.get(tip.id)).toEqual(tip)
  })

  it('merges v1 projects and normalizes legacy archive status', async () => {
    await db.projects.put({
      id: 'keep',
      title: 'Existing',
      description: '',
      type: 'personal',
      status: 'active',
      createdAt: 1,
      updatedAt: 1,
    })
    const result = await importBackup(
      backup({
        format: 'atlas-backup',
        version: 1,
        inbox: [],
        projects: [
          {
            id: 'legacy',
            title: 'Legacy',
            description: '',
            type: 'personal',
            status: 'archived',
            createdAt: 1,
            updatedAt: 42,
          },
        ],
      }),
    )
    expect(result.projects).toBe(1)
    expect(await db.projects.get('legacy')).toMatchObject({
      status: 'rest',
      archivedAt: 42,
    })
    expect(await db.projects.get('keep')).toBeDefined()
  })

  it('rejects malformed records before writing to IndexedDB', async () => {
    await expect(
      importBackup(
        backup({
          format: 'atlas-backup',
          version: 3,
          projects: [{ id: 'do-not-import' }],
          cards: [{ id: 7 }],
          prompts: [],
          inbox: [],
          activity: [],
          projectTypes: [],
        }),
      ),
    ).rejects.toThrow(/cards/)
    expect(await db.projects.get('do-not-import')).toBeUndefined()
  })
})

describe('card sync notifications', () => {
  afterEach(() => {
    sync.mockReset()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('starts a push immediately and waits for confirmation before notifying', async () => {
    vi.stubGlobal('window', globalThis)
    let confirm!: () => void
    sync.mockReturnValue(new Promise<void>((resolve) => (confirm = resolve)))
    const notify = vi.fn()
    const pending = syncCardChanges(notify, 'کارت به‌روزرسانی شد.')

    expect(sync).toHaveBeenCalledOnce()
    expect(notify).not.toHaveBeenCalled()
    confirm()
    await pending

    expect(notify).toHaveBeenCalledExactlyOnceWith(
      'کارت به‌روزرسانی شد. همگام‌سازی با PocketBase انجام شد.',
    )
  })

  it('reports the local save if the cloud rejects the push', async () => {
    vi.stubGlobal('window', globalThis)
    sync.mockRejectedValue(new Error('Offline'))
    const notify = vi.fn()

    await syncCardChanges(notify, 'کارت ذخیره شد.')

    expect(notify).toHaveBeenCalledExactlyOnceWith(
      'کارت ذخیره شد. همگام‌سازی با PocketBase هنوز تأیید نشده است.',
      true,
    )
  })

  it('reports an unconfirmed sync when the cloud does not respond', async () => {
    vi.stubGlobal('window', globalThis)
    vi.useFakeTimers()
    sync.mockReturnValue(new Promise(() => {}))
    const notify = vi.fn()
    const pending = syncCardChanges(notify, 'کارت حذف شد.')

    await vi.advanceTimersByTimeAsync(15000)
    await pending

    expect(notify).toHaveBeenCalledExactlyOnceWith(
      'کارت حذف شد. همگام‌سازی با PocketBase هنوز تأیید نشده است.',
      true,
    )
  })
})
