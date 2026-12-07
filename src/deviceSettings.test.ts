import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  loadSettings,
  normalizeSettings,
  saveSettings,
  saveToken,
} from './deviceSettings'

describe('device-local PocketBase connection', () => {
  it('normalizes and persists the connection and session', async () => {
    expect(await loadSettings()).toBeNull()
    const connection = normalizeSettings(
      '  User@Example.com ',
      ' https://db.example.com/ ',
      'user123',
    )
    await saveSettings(connection, 'session-token')
    expect(await loadSettings()).toEqual({
      connection: {
        email: 'user@example.com',
        url: 'https://db.example.com',
        userId: 'user123',
      },
      token: 'session-token',
    })
    await saveToken(connection, 'refreshed-token')
    expect((await loadSettings())?.token).toBe('refreshed-token')
    const other = normalizeSettings(
      'second@example.com',
      'https://other.example.com',
      'second',
    )
    await saveSettings(other, 'second-token')
    await saveToken(connection, 'expired-token')
    expect(await loadSettings()).toEqual({
      connection: other,
      token: 'second-token',
    })
  })

  it.each([
    'http://db.example.com',
    'https://db.example.com/path',
    'https://name:password@db.example.com',
    'https://db.example.com?foo=bar',
  ])('rejects invalid database origin %s', (url) => {
    expect(() => normalizeSettings('user@example.com', url)).toThrow()
  })

  it('rejects an invalid email', () => {
    expect(() =>
      normalizeSettings('invalid', 'https://db.example.com'),
    ).toThrow()
  })
})
