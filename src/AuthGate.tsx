import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ClipboardEvent,
} from 'react'
import { selectWorkspace } from './db'
import { parseConnectionPaste, type ConnectionField } from './connectionPaste'
import {
  loadLegacyEmail,
  loadSettings,
  normalizeSettings,
  saveSettings,
} from './deviceSettings'
import { readLegacyWorkspace } from './legacy'
import {
  cloudConnectionError,
  restoreSession,
  signIn,
  type PocketBaseSession,
} from './pocketbase'
import { startCloudSync } from './cloudSync'

const App = lazy(() => import('./App'))

function WorkspaceApp({
  session,
  editConnection,
}: {
  session: PocketBaseSession
  editConnection: () => void
}) {
  useEffect(() => {
    if (navigator.storage?.persist)
      void navigator.storage.persist().catch(() => {})
    return startCloudSync(session)
  }, [session])
  return (
    <Suspense
      fallback={
        <main className="atlas-auth-screen" dir="rtl">
          <p role="status">در حال بارگذاری اطلس…</p>
        </main>
      }
    >
      <App connection={session.connection} editConnection={editConnection} />
    </Suspense>
  )
}

export default function AuthGate() {
  const [session, setSession] = useState<PocketBaseSession>()
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [storageError, setStorageError] = useState(false)
  const [legacyEmail, setLegacyEmail] = useState<string>()
  const [isUpgrade, setIsUpgrade] = useState(false)
  const [email, setEmail] = useState('')
  const [url, setUrl] = useState('')
  const [userId, setUserId] = useState('')
  const [password, setPassword] = useState('')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const pending = useRef(false)

  function setConnection(next: PocketBaseSession) {
    next.markPersisted()
    selectWorkspace(next.workspace)
    setSession(next)
  }

  useEffect(() => {
    let current = true
    if (!document.documentElement.dataset.theme) {
      let mode: string | null = null
      try {
        mode = localStorage.getItem('atlas-theme-mode')
      } catch {
        /* Use the system theme if storage is unavailable. */
      }
      document.documentElement.dataset.theme =
        mode === 'dark' || mode === 'light'
          ? mode
          : window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
    }
    async function initialize() {
      const saved = await loadSettings()
      if (saved) {
        if (current)
          setConnection(restoreSession(saved.connection, saved.token))
        return
      }
      const previousEmail = await loadLegacyEmail()
      const changes = await readLegacyWorkspace(previousEmail)
      if (!current) return
      setIsUpgrade(Boolean(previousEmail || changes.length))
      setLegacyEmail(previousEmail)
      setEmail(previousEmail ?? '')
    }
    void initialize()
      .catch((error) => {
        if (current) {
          setStorageError(true)
          setError(cloudConnectionError(error))
        }
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [])

  function editConnection() {
    if (!session) return
    const { connection } = session
    setEmail(connection.email)
    setUrl(connection.url)
    setUserId(connection.userId)
    setPassword('')
    setError('')
    setEditing(true)
  }

  function paste(
    field: ConnectionField,
    event: ClipboardEvent<HTMLInputElement>,
  ) {
    const values = parseConnectionPaste(
      field,
      event.clipboardData.getData('text/plain'),
    )
    if (!values) return
    event.preventDefault()
    if (values.url !== undefined) setUrl(values.url)
    if (values.email !== undefined) setEmail(values.email)
    if (values.userId !== undefined) setUserId(values.userId)
    if (values.password !== undefined) setPassword(values.password)
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    pending.current = true
    setProgress('در حال بررسی حساب PocketBase…')
    setError('')
    try {
      const connection = normalizeSettings(email, url, userId)
      const next = await signIn(connection, password)
      setProgress(
        isUpgrade
          ? 'در حال ادغام و انتقال داده‌های این دستگاه…'
          : 'در حال دریافت داده‌ها از PocketBase…',
      )
      const legacy = isUpgrade
        ? await readLegacyWorkspace(legacyEmail)
        : undefined
      await next.synchronize(legacy)
      await saveSettings(next.connection, next.token)
      setConnection(next)
      setIsUpgrade(false)
      setEditing(false)
      setPassword('')
    } catch (error) {
      setError(cloudConnectionError(error))
    } finally {
      setProgress('')
      pending.current = false
    }
  }

  if (session && !editing)
    return <WorkspaceApp session={session} editConnection={editConnection} />
  const content = (
    <>
      <img
        className="atlas-auth-logo"
        src="/icon-192.png"
        width={50}
        height={50}
        alt=""
      />
      <h1 id="atlas-setup-title">
        {loading
          ? 'اطلس'
          : storageError
            ? 'خطای خواندن داده‌ها'
            : editing
              ? 'اتصال به PocketBase'
              : isUpgrade
                ? 'انتقال داده‌ها به PocketBase'
                : 'راه‌اندازی اطلس'}
      </h1>
      {loading ? (
        <p role="status">در حال بررسی داده‌های این دستگاه…</p>
      ) : storageError ? (
        <button
          type="button"
          className="soft-button"
          onClick={() => window.location.reload()}
        >
          تلاش دوباره
        </button>
      ) : (
        <>
          {isUpgrade && (
            <p>
              اطلس داده‌های ذخیره‌شده در این مرورگر را با داده‌های حساب
              PocketBase ادغام می‌کند. این مرحله را روی همهٔ دستگاه‌ها، با همان
              آدرس و حساب، انجام بده.
            </p>
          )}
          {editing && (
            <p>
              برای ورود دوباره رمز را وارد کن. برای اتصال به حسابی دیگر، آدرس و
              ایمیل را تغییر بده و شناسهٔ اختیاری را پاک یا جایگزین کن.
            </p>
          )}
          {!editing && (
            <details className="atlas-setup-guide" open={!isUpgrade}>
              <summary>راهنمای راه‌اندازی PocketBase</summary>
              <ol>
                <li>PocketBase را روی سروری با HTTPS راه‌اندازی کن.</li>
                <li>
                  در مجموعهٔ <bdi>users</bdi> یک کاربر با ایمیل و رمز بساز.
                </li>
                <li>
                  مجموعهٔ <bdi>workspaces</bdi> را با فیلدهای <bdi>owner</bdi> و{' '}
                  <bdi>data</bdi> بساز و دسترسی را به مالک محدود کن.
                </li>
              </ol>
              <p>
                <a
                  href="https://github.com/farahzadieng/Atlas/blob/main/README_AUTH_SETUP.md"
                  target="_blank"
                  rel="noreferrer"
                >
                  مراحل کامل و قوانین دسترسی
                </a>
              </p>
              <p>
                برای دریافت دیتابیس رایگان می‌توانی به{' '}
                <a href="mailto:farahzadi@outlook.com">
                  <bdi>farahzadi@outlook.com</bdi>
                </a>{' '}
                ایمیل بزنی.
              </p>
            </details>
          )}
          <form
            onSubmit={(event) => void submit(event)}
            className="atlas-setup-form"
            aria-busy={Boolean(progress)}
          >
            <label>
              آدرس API
              <input
                type="url"
                required
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                onPaste={(event) => paste('url', event)}
                placeholder="https://db.example.com"
                autoComplete="url"
                spellCheck={false}
                disabled={Boolean(progress)}
              />
            </label>
            <label>
              ایمیل حساب
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onPaste={(event) => paste('email', event)}
                autoComplete="username"
                disabled={Boolean(progress)}
              />
            </label>
            <label>
              شناسهٔ کاربر (اختیاری)
              <input
                type="text"
                value={userId}
                onChange={(event) => setUserId(event.target.value)}
                onPaste={(event) => paste('userId', event)}
                autoComplete="off"
                spellCheck={false}
                disabled={Boolean(progress)}
              />
            </label>
            <label>
              رمز کاربر
              <input
                type="password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onPaste={(event) => paste('password', event)}
                autoComplete="current-password"
                disabled={Boolean(progress)}
              />
            </label>
            <button
              type="submit"
              className="primary"
              disabled={Boolean(progress)}
            >
              {isUpgrade ? 'اتصال و انتقال داده‌ها' : 'اتصال به PocketBase'}
            </button>
            {editing && (
              <button
                type="button"
                className="soft-button"
                disabled={Boolean(progress)}
                onClick={() => {
                  setPassword('')
                  setEditing(false)
                }}
              >
                بازگشت به اطلس
              </button>
            )}
            {progress && <p role="status">{progress}</p>}
            {error && (
              <p role="alert" className="atlas-auth-error">
                {error}
              </p>
            )}
          </form>
        </>
      )}
      {storageError && (
        <p role="alert" className="atlas-auth-error">
          {error}
        </p>
      )}
    </>
  )
  return (
    <main className="atlas-auth-screen" dir="rtl">
      {isUpgrade ? (
        <dialog
          className="atlas-auth-panel atlas-migration-dialog"
          aria-labelledby="atlas-setup-title"
          ref={(dialog) => {
            if (dialog && !dialog.open) dialog.showModal()
          }}
          onCancel={(event) => event.preventDefault()}
        >
          {content}
        </dialog>
      ) : (
        <section
          className="atlas-auth-panel"
          aria-labelledby="atlas-setup-title"
        >
          {content}
        </section>
      )}
    </main>
  )
}
