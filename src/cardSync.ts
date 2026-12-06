import { db } from './db'
import { withTimeout } from './appUpdate'

export async function syncCardChanges(
  notify: (message: string, warning?: boolean) => void,
  localMessage: string,
) {
  try {
    // The push promise waits for Dexie Cloud's pending mutations to clear.
    await withTimeout(db.cloud.sync({ purpose: 'push', wait: true }))
  } catch {
    notify(
      `${localMessage} همگام‌سازی با Dexie Cloud هنوز تأیید نشده است.`,
      true,
    )
    return
  }
  notify(`${localMessage} همگام‌سازی با Dexie Cloud انجام شد.`)
}
