import { requestCloudSync } from './cloudSync'

export async function syncCardChanges(
  notify: (message: string, warning?: boolean) => void,
  localMessage: string,
) {
  try {
    // The push promise waits for Dexie Cloud's pending mutations to clear.
    await requestCloudSync('push')
  } catch {
    notify(
      `${localMessage} همگام‌سازی با Dexie Cloud هنوز تأیید نشده است.`,
      true,
    )
    return
  }
  notify(`${localMessage} همگام‌سازی با Dexie Cloud انجام شد.`)
}
