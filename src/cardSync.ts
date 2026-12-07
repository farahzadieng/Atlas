import { withTimeout } from './appUpdate'
import { requestCloudSync } from './cloudSync'

export async function syncCardChanges(
  notify: (message: string, warning?: boolean) => void,
  localMessage: string,
) {
  try {
    await withTimeout(requestCloudSync())
    notify(`${localMessage} همگام‌سازی با PocketBase انجام شد.`)
  } catch {
    notify(
      `${localMessage} همگام‌سازی با PocketBase هنوز تأیید نشده است.`,
      true,
    )
  }
}
