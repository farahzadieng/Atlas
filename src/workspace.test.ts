import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { openDB } from 'idb'
import { readLegacyWorkspace } from './legacy'
import { Workspace, type Change } from './workspace'

describe('PocketBase migration', () => {
  it('can receive and edit tips in a cache written before the tips table', async () => {
    const workspace = new Workspace(crypto.randomUUID())
    await workspace.stage([], false)
    const cache = await openDB('atlas-pocketbase-cache')
    try {
      const previous = await cache.get('workspaces', workspace.scope)
      delete previous.entries.tips
      await cache.put('workspaces', previous, workspace.scope)

      expect((await workspace.read()).entries.tips.size).toBe(0)
      const tip = {
        id: 'markdown-tip',
        title: 'نکته',
        markdownBody: '## Heading',
      }
      await workspace.receive([
        {
          id: 'remote-tip',
          changes: [
            { table: 'tips', id: tip.id, time: 1, source: 'edit', value: tip },
          ],
        },
      ])
      expect((await workspace.read()).entries.tips.get(tip.id)?.value).toEqual(
        tip,
      )
      await workspace.edit((_, write) => write('tips', tip.id, null))
      const state = await workspace.read()
      expect(state.entries.tips.get(tip.id)?.value).toBeNull()
      expect(
        [...state.outbox.values()].flatMap((batch) => batch.tipChanges ?? []),
      ).toContainEqual(
        expect.objectContaining({ table: 'tips', id: tip.id, value: null }),
      )
      expect(
        [...state.outbox.values()].flatMap((batch) => batch.changes),
      ).not.toContainEqual(expect.objectContaining({ table: 'tips' }))
      expect(state.entries.projectTypes.has('app')).toBe(true)
    } finally {
      cache.close()
    }
  })

  it('coalesces older and newer snapshots in either order and keeps new deletions', async () => {
    const row = (id: string, time: number): Change => ({
      table: 'projects',
      id,
      time,
      source: 'legacy',
      value: { id, updatedAt: time },
    })
    const older = [row('shared', 10), row('device-a', 10)]
    const newer = [row('shared', 20), row('device-b', 20)]
    for (const [first, second] of [
      [older, newer],
      [newer, older],
    ]) {
      const workspace = new Workspace(crypto.randomUUID())
      await workspace.receive([{ id: 'first', changes: first }])
      await workspace.stage(second, true)
      const state = await workspace.read()
      expect([...state.entries.projects.keys()].sort()).toEqual([
        'device-a',
        'device-b',
        'shared',
      ])
      expect(state.entries.projects.get('shared')?.time).toBe(20)
      await workspace.edit((_, write) => write('projects', 'shared', null))
      await workspace.receive([
        {
          id: 'late-device',
          changes: [row('shared', Date.now() + 100_000)],
        },
      ])
      expect(
        (await workspace.read()).entries.projects.get('shared')?.value,
      ).toBeNull()
      const stagedCount = (await workspace.read()).outbox.size
      await workspace.stage(second, true)
      expect((await workspace.read()).outbox.size).toBe(stagedCount)
    }
  })

  it('reads legacy data without creating the database or changing its records', async () => {
    expect(await readLegacyWorkspace()).toEqual([])
    expect(
      (await indexedDB.databases()).some((db) => db.name === 'atlas-local-v1'),
    ).toBe(false)
    const database = await openDB('atlas-local-v1', 30, {
      upgrade(db) {
        db.createObjectStore('$logins', { keyPath: 'claims.sub' }).put({
          claims: { sub: 'account', email: 'legacy@example.test' },
          userId: 'account',
          isLoggedIn: true,
        })
        db.createObjectStore('projects', { keyPath: 'id' }).put({
          id: 'old-project',
          status: 'archived',
          updatedAt: 20,
        })
        db.createObjectStore('cards', { keyPath: 'id' }).put({
          id: 'old-card',
          type: 'checklist',
          markdownBody: '- [x] A checked item',
        })
        db.createObjectStore('$inbox_mutations', { autoIncrement: true }).put({
          type: 'delete',
          keys: ['old-inbox'],
          ts: 30,
          userId: 'account',
        })
      },
    })
    try {
      const changes = await readLegacyWorkspace('legacy@example.test')
      expect(changes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            table: 'projects',
            value: expect.objectContaining({ status: 'rest', archivedAt: 20 }),
          }),
          expect.objectContaining({
            table: 'cards',
            value: expect.objectContaining({
              checklistItems: [
                { id: 'old-card-0', text: 'A checked item', done: true },
              ],
            }),
          }),
          expect.objectContaining({
            table: 'inbox',
            id: 'old-inbox',
            value: null,
          }),
        ]),
      )
      expect(await database.get('projects', 'old-project')).toMatchObject({
        status: 'archived',
      })
      expect(database.version).toBe(30)
    } finally {
      database.close()
    }
  })
})
