import {
  useState,
  useRef,
  useEffect,
  useEffectEvent,
  useMemo,
  useLayoutEffect,
  useCallback,
} from 'react'
import { type Connection } from './deviceSettings'
import {
  LayoutDashboard,
  FolderKanban,
  CalendarDays,
  BookOpen,
  Inbox as InboxIcon,
  Settings2,
  X,
  Menu,
  Check,
  CircleAlert,
  FolderPlus,
  History,
  Lightbulb,
} from 'lucide-react'
import {
  db,
  activityEntry,
  readRecords,
  subscribeToRecords,
  importBackup,
  saveDownload,
  type Project,
  type Card,
  type Prompt,
  type Tip,
  type Activity,
} from './db'
import { syncCardChanges } from './cardSync'
import {
  getRecentlyUpdatedProjects,
  matchesCardFilter,
  textMatches,
  typeText,
} from './presentation'
import { Inbox } from './views/Inbox'
import { ProjectModal } from './forms/ProjectModal'
import { CardModal } from './forms/CardModal'
import { PromptModal } from './forms/PromptModal'
import { TipModal } from './forms/TipModal'
import { Dashboard } from './views/Dashboard'
import { Projects } from './views/Projects'
import { ProjectNotebook } from './views/ProjectNotebook'
import { Planner } from './views/Planner'
import { Prompts } from './views/Prompts'
import { Tips } from './views/Tips'
import { Settings } from './views/Settings'
import { CloudSyncStatus } from './views/CloudSyncStatus'

import { initialEntry, type NavigationEntry, type Page } from './navigation'

const navigation = [
  ['dashboard', 'داشبورد', LayoutDashboard, 'D'],
  ['projects', 'پروژه‌ها', FolderKanban, 'P'],
  ['planner', 'برنامه و کارها', CalendarDays, 'T'],
  ['prompts', 'مدیریت پرامپت', BookOpen, 'M'],
  ['inbox', 'اینباکس', InboxIcon, 'I'],
  ['tips', 'نکته‌ها', Lightbulb, 'K'],
  ['settings', 'تنظیمات', Settings2, 'S'],
] as const

const sidebarItems = [
  ...navigation,
  ['new-project', 'ایجاد پروژه جدید', FolderPlus, 'N'],
  ['latest-project', 'آخرین پروژهٔ به‌روزشده', History, 'L'],
] as const

type SidebarItem = (typeof sidebarItems)[number][0]

function App({
  connection,
  editConnection,
}: {
  connection: Connection
  editConnection: () => void
}) {
  const [entry, setEntry] = useState<NavigationEntry>(
    () => window.history.state?.atlas ?? initialEntry,
  )
  const { page, selected } = entry
  const entryRef = useRef(entry)
  const [direction, setDirection] = useState<'forward' | 'back'>()
  const [drawer, setDrawer] = useState(false),
    [theme, setTheme] = useState<'light' | 'dark' | 'system'>(() => {
      const saved = localStorage.getItem('atlas-theme-mode')
      return saved === 'light' || saved === 'dark' ? saved : 'system'
    }),
    [systemDark, setSystemDark] = useState(
      () => window.matchMedia('(prefers-color-scheme: dark)').matches,
    ),
    [notice, setNotice] = useState<{ message: string; warning: boolean }>()
  const noticeTimer = useRef<number | undefined>(undefined)
  const [projectForm, setProjectForm] = useState<Project | null | undefined>(
      undefined,
    ),
    [cardForm, setCardForm] = useState<Card | null | undefined>(undefined),
    [promptForm, setPromptForm] = useState<Prompt | null | undefined>(undefined)
  const [tipForm, setTipForm] = useState<Tip | null | undefined>(undefined)
  const [focusProjectTitle, setFocusProjectTitle] = useState(false)
  const [shortcutArmed, setShortcutArmed] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const modalOpen =
    projectForm !== undefined ||
    cardForm !== undefined ||
    promptForm !== undefined ||
    tipForm !== undefined
  const shortcutPrefix = /Mac|iPhone|iPad|iPod/i.test(navigator.platform)
    ? '⌘ J'
    : 'Ctrl J'
  const [focusedCardId, setFocusedCardId] = useState(entry.cardId)
  const [dashQuery, setDashQuery] = useState(''),
    [newCategory, setNewCategory] = useState(''),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all'),
    [promptTag, setPromptTag] = useState('all')
  const fileRef = useRef<HTMLInputElement>(null)
  const [records, setRecords] =
    useState<Awaited<ReturnType<typeof readRecords>>>()
  useEffect(() => {
    let request = 0
    function load() {
      const current = ++request
      void readRecords()
        .then((snapshot) => {
          if (current === request) setRecords(snapshot)
        })
        .catch(() => {
          if (current === request)
            setNotice({
              message: 'خواندن داده‌های دستگاه انجام نشد.',
              warning: true,
            })
        })
    }
    const unsubscribe = subscribeToRecords(load)
    load()
    return () => {
      request++
      unsubscribe()
    }
  }, [])
  const loadedProjects = records?.projects
  const loadedCards = records?.cards
  const projects = loadedProjects ?? []
  const cards = loadedCards ?? []
  const projectTypes = records?.projectTypes ?? []
  const activitySummary = useMemo(() => {
    if (!records) return
    const latestActivity = new Map<string, number>()
    const activities: Activity[] = []
    for (const activity of records.activity
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)) {
      if (activities.length < 8) activities.push(activity)
      if (!latestActivity.has(activity.projectId))
        latestActivity.set(activity.projectId, activity.createdAt)
    }
    return { activities, latestActivity }
  }, [records])
  const recentProjects = useMemo(
    () =>
      loadedProjects && loadedCards && activitySummary
        ? getRecentlyUpdatedProjects(
            loadedProjects,
            loadedCards,
            activitySummary.latestActivity,
          )
        : undefined,
    [loadedProjects, loadedCards, activitySummary],
  )
  const prompts = records?.prompts ?? []
  const inbox = records?.inbox ?? []
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) =>
      setSystemDark(event.matches)
    setSystemDark(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  const resolvedTheme =
    theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
    localStorage.setItem('atlas-theme-mode', theme)
  }, [theme, resolvedTheme])
  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])
  const toast = (message: string, warning = false) => {
    window.clearTimeout(noticeTimer.current)
    setNotice({ message, warning })
    noticeTimer.current = window.setTimeout(() => setNotice(undefined), 3500)
  }
  const openEntry = useCallback(
    (next: NavigationEntry, motion: 'forward' | 'back') => {
      entryRef.current = next
      setEntry(next)
      setDirection(motion)
      setFocusedCardId(next.cardId)
      setDrawer(false)
      setQuery('')
      setFilter('all')
    },
    [],
  )

  useEffect(() => {
    window.history.replaceState(
      { ...window.history.state, atlas: entryRef.current },
      '',
    )
    function onPopState(event: PopStateEvent) {
      const next: NavigationEntry | undefined = event.state?.atlas
      if (next) {
        setProjectForm(undefined)
        setFocusProjectTitle(false)
        setCardForm(undefined)
        setPromptForm(undefined)
        setTipForm(undefined)
        openEntry(
          next,
          next.index < entryRef.current.index ? 'back' : 'forward',
        )
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [openEntry])

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [page, selected])

  function go(
    p: Page,
    id = '',
    cardId?: string,
    motion: 'forward' | 'back' = 'forward',
  ) {
    const current = entryRef.current
    const next: NavigationEntry = {
      page: p,
      selected: id,
      cardId: p === 'project' ? (cardId ?? null) : null,
      index: current.index + 1,
      previousPage: current.page,
    }
    if (
      p === current.page &&
      id === current.selected &&
      next.cardId === current.cardId
    ) {
      openEntry(current, motion)
      return
    }
    window.history.pushState({ ...window.history.state, atlas: next }, '')
    openEntry(next, motion)
  }

  function backToProjects() {
    if (entryRef.current.previousPage === 'projects') {
      window.history.back()
    } else {
      go('projects', '', undefined, 'back')
    }
  }
  const activeProjects = projects.filter((p) => !p.archivedAt)
  const project = projects.find((p) => p.id === selected)
  const cardList = cards
    .filter((c) => c.projectId === selected)
    .filter((c) => !focusedCardId || c.id === focusedCardId)
    .filter((c) => matchesCardFilter(c, filter))
    .filter((c) =>
      textMatches(
        `${c.title} ${c.markdownBody} ${(c.checklistItems || []).map((i) => i.text).join(' ')}`,
        query,
      ),
    )
    .sort(
      (a, b) =>
        (a.type === 'task' ? (a.taskStatus === 'done' ? 2 : 0) : 1) -
          (b.type === 'task' ? (b.taskStatus === 'done' ? 2 : 0) : 1) ||
        Number(b.isPinned) - Number(a.isPinned) ||
        (
          b.eventDate ?? new Date(b.createdAt).toISOString().slice(0, 10)
        ).localeCompare(
          a.eventDate ?? new Date(a.createdAt).toISOString().slice(0, 10),
        ) ||
        b.createdAt - a.createdAt,
    )
  const mainTasks = cards
    .filter(
      (c) =>
        c.type === 'task' &&
        c.isMainTask &&
        c.taskStatus !== 'done' &&
        !projects.find((p) => p.id === c.projectId)?.archivedAt,
    )
    .sort((a, b) => b.updatedAt - a.updatedAt)
  function openSidebarItem(id: SidebarItem, fromKeyboard = false) {
    if (id === 'new-project') {
      setFocusProjectTitle(fromKeyboard)
      setDrawer(false)
      setProjectForm(null)
      return
    }

    if (id === 'latest-project') {
      setDrawer(false)
      if (recentProjects?.[0]) go('project', recentProjects[0].id)
      else
        toast(
          recentProjects
            ? 'هنوز پروژه‌ای ثبت نشده است.'
            : 'پروژه‌ها در حال بارگذاری‌اند.',
        )
      return
    }

    go(id)
  }

  const runShortcut = useEffectEvent((id: SidebarItem) => {
    openSidebarItem(id, true)
    if (id !== 'new-project') mainRef.current?.focus({ preventScroll: true })
  })
  const canUseShortcut = useEffectEvent(() => !modalOpen)

  useEffect(() => {
    let timer: number | undefined

    function cancelShortcut() {
      if (timer === undefined) return
      window.clearTimeout(timer)
      timer = undefined
      setShortcutArmed(false)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || !canUseShortcut()) {
        cancelShortcut()
        return
      }

      const key = event.code.startsWith('Key')
        ? event.code.slice(3)
        : event.key.toUpperCase()
      const primaryModifier = event.metaKey || event.ctrlKey

      if (key === 'J' && primaryModifier && !event.altKey && !event.shiftKey) {
        event.preventDefault()
        if (event.repeat) return
        cancelShortcut()
        setShortcutArmed(true)
        timer = window.setTimeout(cancelShortcut, 2500)
        return
      }

      if (
        timer === undefined ||
        ['Meta', 'Control', 'Shift', 'Alt'].includes(event.key)
      )
        return
      cancelShortcut()
      if (event.repeat || primaryModifier || event.altKey || event.shiftKey)
        return

      const item = sidebarItems.find(([, , , shortcut]) => shortcut === key)
      if (item) {
        event.preventDefault()
        runShortcut(item[0])
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('pointerdown', cancelShortcut)
    window.addEventListener('blur', cancelShortcut)
    window.addEventListener('popstate', cancelShortcut)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('pointerdown', cancelShortcut)
      window.removeEventListener('blur', cancelShortcut)
      window.removeEventListener('popstate', cancelShortcut)
    }
  }, [])

  async function removeProject(p: Project) {
    if (
      !window.confirm(
        `پروژه «${p.title}» همراه با تمام کارت‌ها و سوابقش حذف شود؟`,
      )
    )
      return
    try {
      await db.transaction((tx) => {
        tx.cards.deleteByProject(p.id)
        tx.activity.deleteByProject(p.id)
        tx.projects.delete(p.id)
      })
    } catch {
      toast('حذف پروژه انجام نشد.', true)
      return
    }
    backToProjects()
    void syncCardChanges(toast, 'پروژه و کارت‌های آن حذف شدند.')
  }
  async function removeCard(c: Card) {
    if (!window.confirm('این کارت حذف شود؟')) return
    try {
      await db.transaction((tx) => {
        tx.cards.delete(c.id)
        tx.activity.add(
          activityEntry(c.projectId, 'delete', `کارت «${c.title}» حذف شد`),
        )
      })
    } catch {
      toast('حذف کارت انجام نشد.', true)
      return
    }
    void syncCardChanges(toast, 'کارت حذف شد.')
  }
  async function updateCard(
    c: Card,
    patch: Partial<Card> | ((current: Card) => Partial<Card> | undefined),
    msg: string,
  ) {
    try {
      const updated = await db.transaction((tx) => {
        const current = tx.cards.get(c.id)
        if (!current) return false
        const changes = typeof patch === 'function' ? patch(current) : patch
        if (!changes) return false
        tx.cards.update(c.id, { ...changes, updatedAt: Date.now() })
        tx.activity.add(activityEntry(current.projectId, 'update', msg, c.id))
        return true
      })
      if (updated) void syncCardChanges(toast, 'کارت به‌روزرسانی شد.')
    } catch {
      toast('به‌روزرسانی کارت انجام نشد.', true)
    }
  }
  async function toggleChecklist(c: Card, index: number) {
    const item = c.checklistItems?.[index]
    if (!item) return
    await updateCard(
      c,
      (current) => {
        if (!current.checklistItems?.some(({ id }) => id === item.id)) return
        return {
          checklistItems: current.checklistItems.map((entry) =>
            entry.id === item.id ? { ...entry, done: !entry.done } : entry,
          ),
        }
      },
      `آیتم چک‌لیست «${c.title}» به‌روزرسانی شد`,
    )
  }
  async function importFile(file?: File) {
    if (!file) return
    if (
      !window.confirm(
        'اطلاعات بکاپ با اطلاعات فعلی ادغام شود؟ شناسه‌های مشترک جایگزین خواهند شد.',
      )
    )
      return
    try {
      const n = await importBackup(file)
      const restored = [
        `${n.projects} پروژه`,
        `${n.cards} کارت`,
        `${n.prompts} پرامپت`,
      ]
      if (n.tips) restored.push(`${n.tips} نکته`)
      const message = `${restored.join('، ')} بازیابی شد.`
      if (n.cards) void syncCardChanges(toast, message)
      else toast(message)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'خطای بازیابی')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  function exportProject(p: Project) {
    const c = cards
      .filter((x) => x.projectId === p.id)
      .sort((a, b) => a.createdAt - b.createdAt)
    const md =
      `# ${p.title}\n\n${p.description}\n\n` +
      c
        .map(
          (x) =>
            `## ${x.title}\n\nنوع: ${typeText[x.type]} | تاریخ: ${x.eventDate || new Date(x.createdAt).toISOString().slice(0, 10)}\n\n${x.markdownBody}\n\n${(x.checklistItems || []).map((i) => `- [${i.done ? 'x' : ' '}] ${i.text}`).join('\n')}`,
        )
        .join('\n\n---\n\n')
    saveDownload(
      new Blob([md], { type: 'text/markdown;charset=utf-8' }),
      `atlas-${p.id}.md`,
    )
  }
  return (
    <div className="app-shell">
      <aside
        className={`sidebar ${drawer ? 'open' : ''}`}
        data-shortcut-armed={shortcutArmed}
      >
        <div className="brand">
          <img
            className="brand-icon"
            src="/icon-192.png"
            alt=""
            width={42}
            height={42}
          />
          <div>
            <strong>
              اطلس<span className="brand-dot">.</span>
            </strong>
            <small>دفتر پروژه‌های شخصی</small>
          </div>
          <button
            className="icon-button close-nav"
            onClick={() => setDrawer(false)}
          >
            <X size={19} />
          </button>
        </div>
        <p className="side-label">فضای کار</p>
        <nav>
          {sidebarItems.map(([id, label, Icon, shortcut]) => (
            <button
              key={id}
              onClick={() => openSidebarItem(id)}
              aria-current={page === id ? 'page' : undefined}
              className={`nav-entry ${page === id || (page === 'project' && id === 'projects') ? 'active' : ''}`}
            >
              <Icon size={19} />
              <span>{label}</span>
              {id === 'inbox' && inbox.length > 0 && (
                <span className="mini-count">{inbox.length}</span>
              )}
              <kbd
                dir="ltr"
                className="sidebar-shortcut"
                aria-label={`${shortcutPrefix} و سپس ${shortcut}`}
              >
                {shortcutPrefix} · {shortcut}
              </kbd>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="offline-label">
            <span className="online-dot" /> ذخیره روی دستگاه
            <small>همگام‌سازی با PocketBase</small>
          </div>
          <small dir="ltr" className="atlas-release-label">
            {__ATLAS_VERSION__}
          </small>
        </div>
      </aside>
      {drawer && (
        <button
          className="nav-shade"
          onClick={() => setDrawer(false)}
          aria-label="بستن منو"
        />
      )}
      <main ref={mainRef} tabIndex={-1} className="main-area">
        <header className="topbar">
          <div className="head-crumb">
            <button
              className="icon-button menu"
              aria-label="باز کردن منو"
              aria-expanded={drawer}
              onClick={() => setDrawer(true)}
            >
              <Menu size={22} />
            </button>
            <span>Atlas</span>
            <span className="divider-slash">/</span>
            <b>
              {page === 'project'
                ? project?.title || 'پروژه'
                : navigation.find((n) => n[0] === page)?.[1]}
            </b>
          </div>
          <div className="head-actions">
            <CloudSyncStatus />
          </div>
        </header>
        <div
          key={`${page}:${selected}`}
          className="content"
          data-motion={direction}
        >
          {page === 'dashboard' && (
            <Dashboard
              dashQuery={dashQuery}
              setDashQuery={setDashQuery}
              activeProjects={activeProjects}
              go={go}
              setFilter={setFilter}
              mainTasks={mainTasks}
              projects={projects}
              searchShortcutEnabled={!drawer && !modalOpen}
              cards={cards}
              activities={activitySummary?.activities ?? []}
              recentProjects={recentProjects}
              setProjectForm={setProjectForm}
            />
          )}
          {page === 'projects' && (
            <Projects
              setProjectForm={setProjectForm}
              query={query}
              setQuery={setQuery}
              filter={filter}
              setFilter={setFilter}
              projects={projects}
              cards={cards}
              go={go}
            />
          )}
          {page === 'project' && project && (
            <ProjectNotebook
              onBack={backToProjects}
              project={project}
              setProjectForm={setProjectForm}
              exportProject={exportProject}
              cards={cards}
              selected={selected}
              setCardForm={setCardForm}
              query={query}
              setQuery={setQuery}
              filter={filter}
              setFilter={setFilter}
              cardList={cardList}
              focusedCardId={focusedCardId}
              clearFocusedCard={() => setFocusedCardId(null)}
              updateCard={updateCard}
              removeCard={removeCard}
              toggleChecklist={toggleChecklist}
            />
          )}
          {page === 'project' && loadedProjects && !project && (
            <section className="panel">
              <h1>پروژه پیدا نشد</h1>
              <button
                className="soft-button"
                type="button"
                onClick={backToProjects}
              >
                بازگشت به پروژه‌ها
              </button>
            </section>
          )}
          {page === 'planner' && (
            <Planner
              cards={cards}
              updateCard={updateCard}
              go={go}
              projects={projects}
            />
          )}
          {page === 'prompts' && (
            <Prompts
              setPromptForm={setPromptForm}
              query={query}
              setQuery={setQuery}
              promptTag={promptTag}
              setPromptTag={setPromptTag}
              prompts={prompts}
              toast={toast}
            />
          )}
          {page === 'inbox' && (
            <Inbox projects={projects} toast={toast} inbox={inbox} />
          )}
          {page === 'tips' && (
            <Tips tips={records?.tips} onEdit={setTipForm} toast={toast} />
          )}
          {page === 'settings' && (
            <Settings
              connection={connection}
              editConnection={editConnection}
              newCategory={newCategory}
              projectTypes={projectTypes}
              toast={toast}
              setNewCategory={setNewCategory}
              projects={projects}
              theme={theme}
              setTheme={setTheme}
              fileRef={fileRef}
              importFile={importFile}
            />
          )}
        </div>
      </main>
      {projectForm !== undefined && (
        <ProjectModal
          projectTypes={projectTypes}
          initial={projectForm}
          focusTitle={focusProjectTitle}
          onClose={() => {
            setProjectForm(undefined)
            setFocusProjectTitle(false)
          }}
          onSaved={(p) => {
            setProjectForm(undefined)
            setFocusProjectTitle(false)
            toast('پروژه ذخیره شد.')
            go('project', p.id)
          }}
          onDelete={removeProject}
        />
      )}
      {cardForm !== undefined && selected && (
        <CardModal
          projectId={selected}
          initial={cardForm}
          onClose={() => setCardForm(undefined)}
          onSaved={() => {
            setCardForm(undefined)
            void syncCardChanges(toast, 'کارت ذخیره شد.')
          }}
        />
      )}
      {promptForm !== undefined && (
        <PromptModal
          initial={promptForm}
          projects={projects}
          prompts={prompts}
          onClose={() => setPromptForm(undefined)}
          onSaved={() => {
            setPromptForm(undefined)
            toast('پرامپت ذخیره شد.')
          }}
        />
      )}
      {tipForm !== undefined && (
        <TipModal
          initial={tipForm}
          onClose={() => setTipForm(undefined)}
          onSaved={() => {
            setTipForm(undefined)
            toast('نکته ذخیره شد.')
          }}
        />
      )}
      {notice && (
        <div className="toast" role={notice.warning ? 'alert' : 'status'}>
          {notice.warning ? <CircleAlert size={17} /> : <Check size={17} />}
          {notice.message}
        </div>
      )}
      <nav className="mobile-tabs">
        {navigation
          .filter(([id]) => id !== 'settings')
          .map(([id, label, Icon]) => (
            <button
              key={id}
              aria-current={page === id ? 'page' : undefined}
              className={
                page === id || (page === 'project' && id === 'projects')
                  ? 'active'
                  : ''
              }
              onClick={() => go(id)}
            >
              <Icon size={20} />
              <span>
                {id === 'planner'
                  ? 'برنامه'
                  : id === 'prompts'
                    ? 'پرامپت‌ها'
                    : label}
              </span>
            </button>
          ))}
      </nav>
    </div>
  )
}

export default App
