import { db } from './db'
import { withTimeout } from './appUpdate'

let requests = { pending: 0, lastFailure: 0 }
const subscribers = new Set<() => void>()

export const getCloudSyncRequests = () => requests

export function subscribeToCloudSyncRequests(listener: () => void) {
  subscribers.add(listener)
  return () => {
    subscribers.delete(listener)
  }
}

function updateRequests(pending: number, lastFailure = requests.lastFailure) {
  requests = { pending, lastFailure }
  subscribers.forEach((listener) => listener())
}

export async function requestCloudSync(purpose: 'push' | 'pull') {
  updateRequests(requests.pending + 1)
  try {
    await withTimeout(db.cloud.sync({ purpose, wait: true }))
  } catch (error) {
    updateRequests(requests.pending, Date.now())
    throw error
  } finally {
    updateRequests(requests.pending - 1)
  }
}

export function cloudConnectionError(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  const license =
    db.cloud.syncState.value.license ??
    db.cloud.currentUser.value.license?.status
  if (license === 'expired' || /license expired/i.test(message)) {
    return 'مجوز Dexie Cloud منقضی شده است. وضعیت حساب را در Dexie Cloud Manager بررسی کن.'
  }
  if (license === 'deactivated') {
    return 'مجوز Dexie Cloud غیرفعال است. وضعیت حساب را در Dexie Cloud Manager بررسی کن.'
  }
  if (!navigator.onLine) return 'دستگاه آفلاین است. اتصال اینترنت را بررسی کن.'
  if (/refresh token (?:missing|has expired)|\b401\b/i.test(message)) {
    return 'اعتبار نشست Dexie Cloud تأیید نشد. حساب به ورود دوباره نیاز دارد.'
  }
  if (/\b403\b/.test(message)) {
    return 'Dexie Cloud درخواست را رد کرد (۴۰۳). مجوز حساب را بررسی کن.'
  }
  return 'اتصال به Dexie Cloud هنوز تأیید نشده است. دوباره تلاش کن.'
}
