import { Edit3, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { db, type Tip } from '../db'
import { textMatches } from '../presentation'
import { Empty, Markdown } from '../ui'

const normalizeSearch = (text: string) =>
  text
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\s\u200c]+/g, ' ')

export function Tips({
  tips,
  onEdit,
  toast,
}: {
  tips: Tip[] | undefined
  onEdit: (tip: Tip | null) => void
  toast: (message: string, warning?: boolean) => void
}) {
  const [query, setQuery] = useState('')
  const search = normalizeSearch(query)
  const matches = tips
    ?.filter(
      (tip) =>
        textMatches(normalizeSearch(tip.title), search) ||
        textMatches(normalizeSearch(tip.markdownBody), search),
    )
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      toast('کد کپی شد.')
    } catch {
      toast('کپی کد انجام نشد.', true)
    }
  }

  async function remove(tip: Tip) {
    if (!window.confirm(`نکتهٔ «${tip.title}» حذف شود؟`)) return
    try {
      await db.tips.delete(tip.id)
      toast('نکته حذف شد.')
    } catch {
      toast('حذف نکته انجام نشد.', true)
    }
  }

  return (
    <>
      <div className="page-heading tips-heading">
        <div>
          <h1>نکته‌ها</h1>
          <p>آموزش‌ها، نکته‌های نرم‌افزاری و قطعه‌کدها</p>
        </div>
        <button className="primary" type="button" onClick={() => onEdit(null)}>
          <Plus size={19} aria-hidden="true" /> نکتهٔ جدید
        </button>
      </div>
      <div className="toolbar tips-toolbar">
        <label className="searchbox">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            dir="auto"
            aria-label="جست‌وجو در عنوان و متن نکته‌ها"
            placeholder="جست‌وجو در عنوان و متن نکته‌ها..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      {matches ? (
        matches.length ? (
          <div className="timeline tips-list">
            {matches.map((tip) => (
              <article className="knowledge-card tip-card" key={tip.id}>
                <header className="tip-card-heading">
                  <h2 dir="auto">{tip.title}</h2>
                  <div className="card-actions">
                    <button
                      type="button"
                      aria-label={`ویرایش ${tip.title}`}
                      title="ویرایش نکته"
                      onClick={() => onEdit(tip)}
                    >
                      <Edit3 size={17} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`حذف ${tip.title}`}
                      title="حذف نکته"
                      onClick={() => void remove(tip)}
                    >
                      <Trash2 size={17} aria-hidden="true" />
                    </button>
                  </div>
                </header>
                <Markdown
                  value={tip.markdownBody}
                  bilingual
                  copyCode={copyCode}
                />
              </article>
            ))}
          </div>
        ) : (
          <Empty
            text={
              tips?.length
                ? 'نکته‌ای با این جست‌وجو پیدا نشد.'
                : 'هنوز نکته‌ای ثبت نشده است.'
            }
          />
        )
      ) : (
        <p role="status">در حال بارگذاری نکته‌ها…</p>
      )}
    </>
  )
}
