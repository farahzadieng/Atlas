import { Search, FolderKanban, ArrowLeft, History } from 'lucide-react'
import {
  getRecentlyUpdatedProjects,
  textMatches,
  statusText,
  timeFmt,
} from '../presentation'
import {
  db,
  type ProjectStatus,
  type Project,
  type Card,
  type Activity,
} from '../db'
import { Empty, ProjectTile } from '../ui'
import { type Page } from '../navigation'
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'

interface DashboardProps {
  dashQuery: string
  setDashQuery: Dispatch<SetStateAction<string>>
  activeProjects: Project[]
  go: (p: Page, id?: string, cardId?: string) => void
  setFilter: Dispatch<SetStateAction<string>>
  mainTasks: Card[]
  projects: Project[]
  searchShortcutEnabled: boolean
  cards: Card[]
  setProjectForm: Dispatch<SetStateAction<Project | null | undefined>>
}

export function Dashboard({
  dashQuery,
  setDashQuery,
  activeProjects,
  go,
  setFilter,
  mainTasks,
  projects,
  searchShortcutEnabled,
  cards,
  setProjectForm,
}: DashboardProps) {
  const searchInput = useRef<HTMLInputElement>(null)
  const usesCommand = /Mac|iPhone|iPad|iPod/i.test(navigator.platform)
  const activitySummary = useLiveQuery(async () => {
    const latestActivity = new Map<string, number>()
    const activities: Activity[] = []
    await db.activity
      .orderBy('createdAt')
      .reverse()
      .each((activity) => {
        if (activities.length < 8) activities.push(activity)
        if (!latestActivity.has(activity.projectId)) {
          latestActivity.set(activity.projectId, activity.createdAt)
        }
      })
    return { activities, latestActivity }
  }, [])
  const activities = activitySummary?.activities ?? []
  const recentProjects = getRecentlyUpdatedProjects(
    projects,
    cards,
    activitySummary?.latestActivity,
  )

  useEffect(() => {
    function handleSearchShortcut(event: KeyboardEvent) {
      if (
        !searchShortcutEnabled ||
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        (event.code !== 'KeyK' && event.key.toLowerCase() !== 'k')
      ) {
        return
      }
      event.preventDefault()
      searchInput.current?.focus()
    }

    window.addEventListener('keydown', handleSearchShortcut)
    return () => window.removeEventListener('keydown', handleSearchShortcut)
  }, [searchShortcutEnabled])

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">PERSONAL WORKSPACE</span>
          <h1>
            خوش آمدی به IZAD <span className="wave">✦</span>
          </h1>
          <p>همه چیزهایی که باید به خاطر بسپاری، در یک فضای آرام و منظم.</p>
        </div>
        <div className="dash-search">
          <div className="searchbox">
            <Search size={18} />
            <input
              ref={searchInput}
              aria-label="جست‌وجوی زنده پروژه‌ها"
              placeholder="جست‌وجوی پروژه‌ها..."
              value={dashQuery}
              onChange={(e) => setDashQuery(e.target.value)}
            />
            <button
              className="search-shortcut"
              type="button"
              aria-label="فعال‌کردن جست‌وجوی پروژه‌ها"
              aria-keyshortcuts="Meta+K Control+K"
              onClick={() => searchInput.current?.focus()}
            >
              <kbd dir="ltr">{usesCommand ? '⌘ K' : 'Ctrl K'}</kbd>
            </button>
          </div>
          {dashQuery.trim() && (
            <div className="dash-suggestions">
              {activeProjects
                .filter((p) => textMatches(p.title, dashQuery))
                .slice(0, 8)
                .map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setDashQuery('')
                      go('project', p.id)
                    }}
                  >
                    <FolderKanban size={16} />
                    {p.title}
                    <ArrowLeft size={15} />
                  </button>
                ))}
              {!activeProjects.some((p) => textMatches(p.title, dashQuery)) && (
                <span>پروژه‌ای پیدا نشد.</span>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="stats-grid">
        {(['active', 'rest', 'suspended', 'completed'] as ProjectStatus[]).map(
          (s) => (
            <button
              className="stat-card"
              key={s}
              onClick={() => {
                go('projects')
                setFilter(s)
              }}
            >
              <small>{statusText[s]}</small>
              <strong>
                {activeProjects
                  .filter((p) => p.status === s)
                  .length.toLocaleString('fa')}
              </strong>
              <span className={`status-dot ${s}`} />
            </button>
          ),
        )}
      </div>
      <section
        className="panel recent-projects"
        aria-labelledby="recent-projects-heading"
        aria-busy={!activitySummary}
      >
        <div className="section-title">
          <h2 id="recent-projects-heading">آخرین پروژه‌های به‌روزشده</h2>
        </div>
        {!activitySummary ? (
          <p className="muted">در حال بارگذاری پروژه‌های اخیر…</p>
        ) : recentProjects.length ? (
          <ul className="recent-project-list">
            {recentProjects.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => go('project', p.id)}>
                  <FolderKanban size={18} aria-hidden="true" />
                  <span>{p.title}</span>
                  <ArrowLeft size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">هنوز پروژه‌ای ثبت نشده است.</p>
        )}
      </section>
      <div className="dash-grid">
        <section className="panel">
          <div className="section-title">
            <div>
              <span className="eyebrow">FOCUS</span>
              <h2>تسک‌های اصلی</h2>
            </div>
            <span className="muted">
              {mainTasks.length.toLocaleString('fa')} مورد
            </span>
          </div>
          {mainTasks.length ? (
            mainTasks.slice(0, 12).map((c) => (
              <button
                key={c.id}
                className="task-row"
                onClick={() => go('project', c.projectId, c.id)}
              >
                <span className="task-indicator" />
                <span>
                  <b>{c.title}</b>
                  <small>
                    {projects.find((p) => p.id === c.projectId)?.title ||
                      'پروژه'}
                  </small>
                </span>
                <ArrowLeft size={16} />
              </button>
            ))
          ) : (
            <Empty text="هنوز تسک اصلی تعریف نشده است." />
          )}
        </section>
        <section className="panel">
          <div className="section-title">
            <div>
              <span className="eyebrow">RECENT</span>
              <h2>آخرین فعالیت‌ها</h2>
            </div>
          </div>
          {activities.length ? (
            activities.slice(0, 8).map((a) => (
              <button
                key={a.id}
                className="activity-row"
                onClick={() => go('project', a.projectId)}
              >
                <History size={16} />
                <span>
                  {a.message}
                  <small>{timeFmt(a.createdAt)}</small>
                </span>
              </button>
            ))
          ) : (
            <Empty text="فعالیت‌های پروژه اینجا دیده خواهند شد." />
          )}
        </section>
      </div>
      <section className="panel">
        <div className="section-title">
          <h2>پروژه‌های فعال</h2>
          <button className="text-button" onClick={() => go('projects')}>
            مشاهده همه <ArrowLeft size={15} />
          </button>
        </div>
        <div className="project-grid">
          {activeProjects
            .filter((p) => p.status === 'active')
            .slice(0, 6)
            .map((p) => (
              <ProjectTile
                key={p.id}
                p={p}
                count={cards.filter((c) => c.projectId === p.id).length}
                onOpen={() => go('project', p.id)}
                onEdit={() => setProjectForm(p)}
              />
            ))}
        </div>
        {!activeProjects.some((p) => p.status === 'active') && (
          <Empty text="اولین پروژه‌ات را بساز." />
        )}
      </section>
    </>
  )
}
