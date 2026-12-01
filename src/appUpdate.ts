const initialController = navigator.serviceWorker?.controller

export function withTimeout<T>(operation: Promise<T>): Promise<T> {
  let timeout: number
  return Promise.race([
    operation,
    new Promise<never>((_, reject) => {
      timeout = window.setTimeout(
        () => reject(new Error('Update timed out')),
        15000,
      )
    }),
  ]).finally(() => window.clearTimeout(timeout))
}

export async function checkForAppUpdate(): Promise<
  'updated' | 'current' | 'unavailable'
> {
  const serviceWorker = navigator.serviceWorker
  if (import.meta.env.DEV || !serviceWorker) return 'unavailable'

  const registration = await serviceWorker.getRegistration()
  if (!registration) return 'unavailable'

  const previousWorker = initialController ?? registration.active
  await withTimeout(registration.update())

  const worker =
    registration.installing ?? registration.waiting ?? registration.active
  if (!worker || worker === previousWorker) return 'current'

  await new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      window.clearTimeout(timeout)
      serviceWorker.removeEventListener('controllerchange', onChange)
      worker.removeEventListener('statechange', onChange)
      if (error) reject(error)
      else resolve()
    }

    const onChange = () => {
      if (worker.state === 'redundant')
        finish(new Error('Update installation failed'))
      else if (
        serviceWorker.controller === worker &&
        worker.state === 'activated'
      )
        finish()
    }

    const timeout = window.setTimeout(
      () => finish(new Error('Update activation timed out')),
      15000,
    )
    serviceWorker.addEventListener('controllerchange', onChange)
    worker.addEventListener('statechange', onChange)
    onChange()
  })

  return previousWorker ? 'updated' : 'current'
}
