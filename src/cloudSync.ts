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
