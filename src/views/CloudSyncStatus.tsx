import { useEffect, useState, useSyncExternalStore } from 'react'
import { CircleAlert, CircleCheck, CloudOff, RefreshCw } from 'lucide-react'
import { getCloudSyncStatus, subscribeToCloudSyncStatus } from '../cloudSync'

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
}

export function CloudSyncStatus() {
  const [online, setOnline] = useState(() => navigator.onLine)
  const { syncing, lastConfirmed, failed } = useSyncExternalStore(
    subscribeToCloudSyncStatus,
    getCloudSyncStatus,
  )
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  const status = !online
    ? 'offline'
    : syncing
      ? 'syncing'
      : failed || !lastConfirmed
        ? 'unconfirmed'
        : 'synced'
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
