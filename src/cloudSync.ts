import { notifyRecords, subscribeToRecords } from './db'
import { type PocketBaseSession } from './pocketbase'

export { cloudConnectionError } from './pocketbase'

let status = { syncing: false, lastConfirmed: 0, failed: false }
let active: { sync: () => Promise<void> } | undefined
const listeners = new Set<() => void>()

export const getCloudSyncStatus = () => status
export function subscribeToCloudSyncStatus(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function updateStatus(next: typeof status) {
  status = next
  listeners.forEach((listener) => listener())
}

export function startCloudSync(session: PocketBaseSession) {
  let stopped = false
  let requested = false
  let running: Promise<void> | undefined
  let editTimer: number | undefined
  const run = async () => {
    updateStatus({ ...status, syncing: true, failed: false })
    try {
      while (requested && !stopped) {
        requested = false
        await session.synchronize(undefined, () =>
          notifyRecords(session.workspace),
        )
      }
      if (!stopped)
        updateStatus({
          syncing: false,
          lastConfirmed: Date.now(),
          failed: false,
        })
    } catch (error) {
      if (!stopped) updateStatus({ ...status, syncing: false, failed: true })
      throw error
    } finally {
      running = undefined
    }
  }
  const controller = {
    sync() {
      requested = true
      return (running ??= run())
    },
  }
  active = controller
  updateStatus({ syncing: false, lastConfirmed: 0, failed: false })
  function check() {
    if (navigator.onLine && !stopped) void controller.sync().catch(() => {})
  }
  const unsubscribe = subscribeToRecords((localEdit) => {
    if (!localEdit) return
    window.clearTimeout(editTimer)
    editTimer = window.setTimeout(check, 350)
  })
  let stopWatching: (() => void) | undefined
  let remoteTimer: number | undefined
  const startup = window.setTimeout(() => {
    check()
    stopWatching = session.watch(() => {
      window.clearTimeout(remoteTimer)
      remoteTimer = window.setTimeout(check, 500)
    })
  })
  const interval = window.setInterval(check, 30_000)
  window.addEventListener('focus', check)
  window.addEventListener('online', check)
  return () => {
    stopped = true
    if (active === controller) active = undefined
    unsubscribe()
    stopWatching?.()
    window.clearTimeout(startup)
    window.clearTimeout(remoteTimer)
    window.clearTimeout(editTimer)
    window.clearInterval(interval)
    window.removeEventListener('focus', check)
    window.removeEventListener('online', check)
  }
}

export function requestCloudSync() {
  return (
    active?.sync() ?? Promise.reject(new Error('ابتدا به PocketBase وارد شو.'))
  )
}
