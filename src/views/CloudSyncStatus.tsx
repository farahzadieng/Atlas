import { useEffect, useState, useSyncExternalStore } from 'react'
import { useObservable } from 'dexie-react-hooks'
import { CircleAlert, CircleCheck, CloudOff, RefreshCw } from 'lucide-react'
import { cloudUrl } from '../atlasConfig'
import {
  getCloudSyncRequests,
  requestCloudSync,
  subscribeToCloudSyncRequests,
} from '../cloudSync'
import { db } from '../db'

const checkInterval = 2 * 60 * 1000
const syncTime = new Intl.DateTimeFormat('fa-IR', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const states = {
  synced: { label: 'همگام‌سازی شد', Icon: CircleCheck },
  syncing: { label: 'در حال همگام‌سازی', Icon: RefreshCw },
  unconfirmed: { label: 'همگام‌سازی تأیید نشد', Icon: CircleAlert },
  offline: { label: 'آفلاین', Icon: CloudOff },
  expired: { label: 'مجوز دکسی منقضی شده', Icon: CircleAlert },
  deactivated: { label: 'مجوز دکسی غیرفعال است', Icon: CircleAlert },
}

function readLastConfirmation(key: string) {
  try {
    const time = Number(localStorage.getItem(key))
    return time > 0 && Number.isFinite(new Date(time).getTime()) ? time : 0
  } catch {
    return 0
  }
}

export function CloudSyncStatus() {
  const userId = db.cloud.currentUserId
  const cacheKey = `atlas-last-cloud-confirmation:${cloudUrl}:${userId}`
  const [lastConfirmed, setLastConfirmed] = useState(() =>
    readLastConfirmation(cacheKey),
  )
  const [online, setOnline] = useState(() => navigator.onLine)
  const syncState = useObservable(db.cloud.syncState)
  const persisted = useObservable(db.cloud.persistedSyncState)
  const { pending, lastFailure } = useSyncExternalStore(
    subscribeToCloudSyncRequests,
    getCloudSyncRequests,
  )

  useEffect(() => {
    // The local database can still hold state from a previous connection.
    const startupTimestamp =
      db.cloud.persistedSyncState.value?.timestamp?.getTime()
    // Dexie updates its persisted timestamp on failed attempts too.
    const subscription = db.cloud.persistedSyncState.subscribe((state) => {
      if (
        !state?.initiallySynced ||
        state.error ||
        !state.realms.includes(userId)
      ) {
        return
      }
      const time = state.timestamp?.getTime()
      if (!time || time === startupTimestamp) return
      setLastConfirmed((previous) => Math.max(previous, time))
      try {
        if (time > readLastConfirmation(cacheKey)) {
          localStorage.setItem(cacheKey, String(time))
        }
      } catch {
        // The confirmation is still available for the rest of this session.
      }
    })
    return () => subscription.unsubscribe()
  }, [cacheKey, userId])

  useEffect(() => {
    let checking = false
    async function check() {
      if (checking || !navigator.onLine) return
      checking = true
      try {
        // A pull also submits pending changes and checks the server when idle.
        await requestCloudSync('pull')
      } catch {
        // The header reads the request state and Dexie's background sync state.
      } finally {
        checking = false
      }
    }

    function onOnline() {
      setOnline(true)
      void check()
    }
    function onOffline() {
      setOnline(false)
    }
    const startup = window.setTimeout(check)
    const interval = window.setInterval(check, checkInterval)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.clearTimeout(startup)
      window.clearInterval(interval)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  const phase = syncState?.phase
  let status: keyof typeof states = 'syncing'
  if (!online) status = 'offline'
  else if (pending) status = 'syncing'
  else if (syncState?.license === 'expired') status = 'expired'
  else if (syncState?.license === 'deactivated') status = 'deactivated'
  else if (phase === 'offline') status = 'offline'
  else if (lastFailure > lastConfirmed) status = 'unconfirmed'
  else if (phase === 'pushing' || phase === 'pulling') status = 'syncing'
  else if (phase === 'error' || persisted?.error) {
    status = 'unconfirmed'
  } else if (phase === 'in-sync' && lastConfirmed) status = 'synced'

  const { label, Icon } = states[status]
  return (
    <div className="cloud-sync-status" data-status={status}>
      <span className="cloud-sync-label" role="status">
        <Icon size={16} aria-hidden="true" />
        {label}
      </span>
      {lastConfirmed > 0 && (
        <small>
          آخرین تأیید{' '}
          <time dateTime={new Date(lastConfirmed).toISOString()}>
            {syncTime.format(lastConfirmed)}
          </time>
        </small>
      )}
    </div>
  )
}
