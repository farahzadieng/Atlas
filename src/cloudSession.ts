import { allowedEmail } from './atlasConfig'
import { db } from './db'

let renewal: Promise<void> | undefined

export async function renewCloudSession() {
  if (renewal) return renewal

  const user = db.cloud.currentUser.value
  const hint = {
    atlasRenewSession: true,
    grant_type: 'otp' as const,
    intent: 'login' as const,
    email: allowedEmail,
    userId: user.userId,
  }
  renewal = db.cloud.login(hint)

  try {
    await renewal
  } finally {
    renewal = undefined
  }
}
