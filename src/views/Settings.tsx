import {
  db,
  uid,
  exportBackup,
  type Project,
  type ProjectCategory,
} from '../db'
import {
  Plus,
  Trash2,
  RefreshCw,
  Download,
  Upload,
  Edit3,
  Check,
  Mail,
  X,
} from 'lucide-react'
import { allowedEmail, cloudUrl } from '../atlasConfig'
import { saveSettings } from '../deviceSettings'
import { checkForAppUpdate } from '../appUpdate'
import { cloudConnectionError, requestCloudSync } from '../cloudSync'
import { renewCloudSession } from '../cloudSession'
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type RefObject,
} from 'react'

interface SettingsProps {
  newCategory: string
  projectTypes: ProjectCategory[]
  toast: (s: string) => void
  setNewCategory: Dispatch<SetStateAction<string>>
  projects: Project[]
  theme: 'light' | 'dark' | 'system'
  setTheme: Dispatch<SetStateAction<'light' | 'dark' | 'system'>>
  fileRef: RefObject<HTMLInputElement | null>
  importFile: (file?: File | undefined) => Promise<void>
}

export function Settings({
  newCategory,
  projectTypes,
  toast,
  setNewCategory,
  projects,
  theme,
  setTheme,
  fileRef,
  importFile,
}: SettingsProps) {
  const [editingCategory, setEditingCategory] = useState<string | null>(null)
  const [editedTitle, setEditedTitle] = useState('')
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [reconnecting, setReconnecting] = useState(false)
  const [renewingSession, setRenewingSession] = useState(false)
  const [connectionStatus, setConnectionStatus] = useState('')
  const settingsOpen = useRef(false)
  const [updateStatus, setUpdateStatus] = useState(
    () => sessionStorage.getItem('atlas-update-status') ?? '',
  )

  useEffect(() => {
    settingsOpen.current = true
    sessionStorage.removeItem('atlas-update-status')
    return () => {
      settingsOpen.current = false
    }
  }, [])

  async function reconnectCloud() {
    if (reconnecting) return
    setReconnecting(true)
    setConnectionStatus('در حال اتصال دوباره و همگام‌سازی داده‌ها…')
    try {
      // Dexie refreshes the existing session when needed before it syncs.
      await requestCloudSync('pull')
      setConnectionStatus(
        'اتصال به Dexie Cloud برقرار شد و داده‌ها همگام شدند.',
      )
    } catch (error) {
      setConnectionStatus(cloudConnectionError(error))
    } finally {
      setReconnecting(false)
    }
  }

  async function signInAgain() {
    if (reconnecting || renewingSession) return
    setRenewingSession(true)
    setConnectionStatus('در حال درخواست کد ورود برای ایمیل ثبت‌شده…')
    let signedIn = false
    try {
      await renewCloudSession()
      signedIn = true
      setConnectionStatus('ورود دوباره انجام شد. در حال همگام‌سازی…')
      await requestCloudSync('pull')
      setConnectionStatus(
        'ورود دوباره انجام شد و داده‌ها با Dexie Cloud همگام شدند.',
      )
    } catch (error) {
      const message = cloudConnectionError(error)
      setConnectionStatus(
        signedIn ? `ورود دوباره انجام شد. ${message}` : message,
      )
    } finally {
      setRenewingSession(false)
    }
  }

  async function checkForUpdates() {
    setCheckingUpdate(true)
    setUpdateStatus('در حال بررسی نسخه و همگام‌سازی داده‌ها…')
    const [app, data] = await Promise.allSettled([
      checkForAppUpdate(),
      requestCloudSync('pull'),
    ])
    if (!settingsOpen.current) return

    const dataStatus =
      data.status === 'fulfilled'
        ? 'داده‌ها با Dexie Cloud همگام شدند.'
        : cloudConnectionError(data.reason)

    if (app.status === 'fulfilled' && app.value === 'updated') {
      sessionStorage.setItem(
        'atlas-update-status',
        `نسخهٔ جدید بارگذاری شد. ${dataStatus}`,
      )
      window.location.reload()
      return
    }

    const appStatus =
      app.status === 'rejected'
        ? 'بررسی نسخه انجام نشد. دوباره تلاش کن.'
        : app.value === 'unavailable'
          ? 'بررسی نسخه در این محیط در دسترس نیست.'
          : 'برنامه به‌روز است.'
    setUpdateStatus(`${appStatus} ${dataStatus}`)
    setCheckingUpdate(false)
  }

  async function saveCategory(id: string) {
    const title = editedTitle.trim()
    if (!title) return
    if (
      projectTypes.some(
        (type) =>
          type.id !== id &&
          type.title.toLocaleLowerCase('fa') === title.toLocaleLowerCase('fa'),
      )
    ) {
      toast('این نوع قبلاً وجود دارد.')
      return
    }
    await db.projectTypes.update(id, { title })
    setEditingCategory(null)
    toast('نوع پروژه ویرایش شد.')
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">PREFERENCES</span>
          <h1>تنظیمات</h1>
          <p>ظاهر برنامه و حفاظت از اطلاعات شخصی.</p>
        </div>
      </div>
      <div className="settings-grid">
        <section className="panel">
          <div className="section-title">
            <h2>نوع پروژه‌های دلخواه</h2>
          </div>
          <p className="muted">
            برای هر موضوعی مثل نوشتن رمان، عنوان جدید بساز. دسته‌ای که پروژه
            دارد قابل حذف نیست.
          </p>
          <form
            className="category-add"
            onSubmit={async (e) => {
              e.preventDefault()
              const name = newCategory.trim()
              if (!name) return
              if (
                projectTypes.some(
                  (t) =>
                    t.title.toLocaleLowerCase('fa') ===
                    name.toLocaleLowerCase('fa'),
                )
              ) {
                toast('این نوع قبلاً وجود دارد.')
                return
              }
              await db.projectTypes.add({
                id: uid(),
                title: name,
                createdAt: Date.now(),
              })
              setNewCategory('')
              toast('نوع پروژه اضافه شد.')
            }}
          >
            <input
              placeholder="مثلاً نوشتن رمان"
              value={newCategory}
              maxLength={60}
              onChange={(e) => setNewCategory(e.target.value)}
            />
            <button className="primary" type="submit">
              <Plus size={16} /> افزودن
            </button>
          </form>
          <div className="category-list">
            {projectTypes.map((t) => (
              <div className="category-item" key={t.id}>
                {editingCategory === t.id ? (
                  <form
                    className="category-edit"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void saveCategory(t.id)
                    }}
                  >
                    <input
                      aria-label="نام نوع پروژه"
                      value={editedTitle}
                      maxLength={60}
                      autoFocus
                      onChange={(e) => setEditedTitle(e.target.value)}
                    />
                    <button
                      className="icon-button"
                      type="submit"
                      title="ذخیره نوع پروژه"
                    >
                      <Check size={16} />
                    </button>
                    <button
                      className="icon-button"
                      type="button"
                      title="انصراف"
                      onClick={() => setEditingCategory(null)}
                    >
                      <X size={16} />
                    </button>
                  </form>
                ) : (
                  <>
                    <span>{t.title}</span>
                    <button
                      className="icon-button"
                      title="ویرایش نوع پروژه"
                      onClick={() => {
                        setEditingCategory(t.id)
                        setEditedTitle(t.title)
                      }}
                    >
                      <Edit3 size={16} />
                    </button>
                  </>
                )}
                <button
                  className="icon-button"
                  title="حذف نوع پروژه"
                  disabled={
                    projectTypes.length <= 1 ||
                    projects.some((p) => p.type === t.id)
                  }
                  onClick={async () => {
                    if (
                      projectTypes.length > 1 &&
                      window.confirm(`نوع «${t.title}» حذف شود؟`)
                    ) {
                      await db.projectTypes.delete(t.id)
                      toast('نوع پروژه حذف شد.')
                    }
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>ظاهر</h2>
          </div>
          <p className="muted">
            تم انتخابی روی همین دستگاه به خاطر سپرده می‌شود.
          </p>
          <div className="segmented">
            <button
              className={theme === 'light' ? 'chosen' : ''}
              aria-pressed={theme === 'light'}
              onClick={() => setTheme('light')}
            >
              روشن
            </button>
            <button
              className={theme === 'dark' ? 'chosen' : ''}
              aria-pressed={theme === 'dark'}
              onClick={() => setTheme('dark')}
            >
              تاریک
            </button>
            <button
              className={theme === 'system' ? 'chosen' : ''}
              aria-pressed={theme === 'system'}
              onClick={() => setTheme('system')}
            >
              خودکار (سیستم)
            </button>
          </div>
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>نسخه پشتیبان</h2>
          </div>
          <p className="muted">
            اطلاعات پروژه‌ها، کارت‌ها، پرامپت‌ها و اینباکس در یک فایل JSON ذخیره
            می‌شوند.
          </p>
          <div className="action-row">
            <button className="primary" onClick={() => void exportBackup()}>
              <Download size={18} /> دریافت بکاپ
            </button>
            <button
              className="soft-button"
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={17} /> بازیابی بکاپ
            </button>
            <input
              ref={fileRef}
              hidden
              type="file"
              accept="application/json,.json"
              onChange={(e) => void importFile(e.target.files?.[0])}
            />
          </div>
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>وضعیت همگام‌سازی</h2>
          </div>
          <p>
            تغییرات ابتدا روی این دستگاه ذخیره می‌شوند و در صورت اتصال با Dexie
            Cloud همگام می‌شوند.
          </p>
          <div className="action-row">
            <button
              className="soft-button"
              type="button"
              onClick={() => void reconnectCloud()}
              disabled={reconnecting || renewingSession}
            >
              <RefreshCw size={17} aria-hidden="true" />
              {reconnecting ? 'در حال اتصال…' : 'اتصال دوباره به Dexie Cloud'}
            </button>
            <button
              className="soft-button"
              type="button"
              onClick={() => void signInAgain()}
              disabled={reconnecting || renewingSession}
            >
              <Mail size={17} aria-hidden="true" />
              ورود دوباره با کد ایمیلی
            </button>
          </div>
          <div className="cloud-connection-result" role="status">
            {connectionStatus}
          </div>
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>اتصال به Dexie Cloud</h2>
          </div>
          <p className="muted">
            تنظیمات اتصال فقط روی این دستگاه ذخیره شده‌اند و در GitHub منتشر
            نمی‌شوند.
          </p>
          <p className="muted" dir="ltr">
            {allowedEmail}
          </p>
          <p className="muted" dir="ltr">
            {cloudUrl}
          </p>
          <button
            className="soft-button"
            onClick={async () => {
              if (
                !window.confirm(
                  'قبل از تغییر دیتابیس، از اطلاعات نسخه فعلی پشتیبان بگیر. تغییر اتصال، داده‌های فضای ابری قبلی را منتقل نمی‌کند. ادامه می‌دهی؟',
                )
              )
                return
              const nextEmail = window.prompt('ایمیل حساب جدید:', allowedEmail)
              if (nextEmail === null) return
              const nextUrl = window.prompt('آدرس Dexie Cloud جدید:', cloudUrl)
              if (nextUrl === null) return
              try {
                await saveSettings({ email: nextEmail, dexieCloudUrl: nextUrl })
                window.location.reload()
              } catch (e) {
                window.alert(
                  e instanceof Error ? e.message : 'تنظیمات نامعتبر است.',
                )
              }
            }}
          >
            تغییر اتصال (پس از بکاپ)
          </button>
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>درباره اطلس</h2>
          </div>
          <div className="atlas-version-info">
            <span>نسخه نصب‌شده / در حال اجرا</span>
            <strong dir="ltr">{__ATLAS_VERSION__}</strong>
            <button
              className="soft-button atlas-update-button"
              type="button"
              disabled={checkingUpdate}
              onClick={() => void checkForUpdates()}
            >
              <RefreshCw size={16} aria-hidden="true" />
              {checkingUpdate ? 'در حال بررسی…' : 'بررسی به‌روزرسانی'}
            </button>
            <span role="status">{updateStatus}</span>
          </div>
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>اپل کلندر و ریمایندر</h2>
          </div>
          <p className="muted">
            در Safari آیفون و مک، دکمه‌های تقویم و یادآورها دو میانبر Atlas
            Calendar و Atlas Reminder را اجرا می‌کنند. میانبرها باید ورودی JSON
            (شامل عنوان، پروژه، تاریخ و توضیحات) را بخوانند، آیتم را در مقصد
            پیش‌فرض بسازند و سپس اپ Calendar یا Reminders را باز کنند. تنظیم و
            مجوز اولیه در هر دستگاه لازم است. این اتصال یک‌طرفه است و ثبت موفق
            به وب‌اپ گزارش نمی‌شود.
          </p>
        </section>
      </div>
    </>
  )
}
