import { useRef, type ReactNode } from 'react'
import { X, FileText, FolderKanban, Edit3, Clipboard } from 'lucide-react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { type Project } from './db'
import { statusText, timeFmt } from './presentation'

export function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal-header">
          <h2>{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="بستن">
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}

export function Markdown({
  value,
  onToggle,
  bilingual = false,
  copyCode,
}: {
  value: string
  onToggle?: (index: number) => void
  bilingual?: boolean
  copyCode?: (code: string) => void
}) {
  let checkIndex = 0
  return (
    <div className={bilingual ? 'markdown markdown-bilingual' : 'markdown'}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          ...(bilingual && bilingualBlocks),
          ...(copyCode && {
            pre: ({ children }) => (
              <CopyableCode onCopy={copyCode}>{children}</CopyableCode>
            ),
          }),
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
          input: ({ type, checked }) => {
            if (type === 'checkbox') {
              const at = checkIndex++
              return (
                <input
                  type="checkbox"
                  checked={!!checked}
                  disabled={!onToggle}
                  onChange={() => onToggle?.(at)}
                  aria-label="تغییر وضعیت چک‌لیست"
                />
              )
            }
            return null
          },
        }}
      >
        {value || '_'}
      </ReactMarkdown>
    </div>
  )
}

const bilingualBlocks: Components = {
  p: ({ children }) => <p dir="auto">{children}</p>,
  h1: ({ children }) => <h1 dir="auto">{children}</h1>,
  h2: ({ children }) => <h2 dir="auto">{children}</h2>,
  h3: ({ children }) => <h3 dir="auto">{children}</h3>,
  h4: ({ children }) => <h4 dir="auto">{children}</h4>,
  h5: ({ children }) => <h5 dir="auto">{children}</h5>,
  h6: ({ children }) => <h6 dir="auto">{children}</h6>,
  li: ({ children, className }) => (
    <li className={className} dir="auto">
      {children}
    </li>
  ),
  th: ({ children, style }) => (
    <th style={style} dir="auto">
      {children}
    </th>
  ),
  td: ({ children, style }) => (
    <td style={style} dir="auto">
      {children}
    </td>
  ),
  code: ({ children, className }) => (
    <code className={className} dir="ltr">
      {children}
    </code>
  ),
}

function CopyableCode({
  children,
  onCopy,
}: {
  children: ReactNode
  onCopy: (code: string) => void
}) {
  const pre = useRef<HTMLPreElement>(null)
  return (
    <div className="markdown-code-block">
      <div className="markdown-code-toolbar">
        <button
          type="button"
          className="soft-button"
          onClick={() => {
            const code = pre.current?.textContent ?? ''
            // Markdown adds a line ending to non-empty code blocks.
            onCopy(code.replace(/\n$/, ''))
          }}
        >
          <Clipboard size={15} aria-hidden="true" /> کپی کد
        </button>
      </div>
      <pre ref={pre} dir="ltr">
        {children}
      </pre>
    </div>
  )
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <FileText size={25} />
      <p>{text}</p>
    </div>
  )
}

export function ProjectTile({
  p,
  count,
  onOpen,
  onEdit,
}: {
  p: Project
  count: number
  onOpen: () => void
  onEdit: () => void
}) {
  return (
    <article className="project-tile">
      <button className="tile-main" onClick={onOpen}>
        <div className="tile-head">
          <span className="tile-icon">
            <FolderKanban size={21} />
          </span>
          <span className={`status-pill ${p.status}`}>
            {statusText[p.status]}
            {p.archivedAt ? ' · بایگانی' : ''}
          </span>
        </div>
        <h3>{p.title}</h3>
        <p>{p.description || 'هنوز توضیحی ثبت نشده است.'}</p>
        <div className="tile-footer">
          <span>{count.toLocaleString('fa')} کارت</span>
          <span>{timeFmt(p.updatedAt)}</span>
        </div>
      </button>
      <button className="tile-edit" title="ویرایش پروژه" onClick={onEdit}>
        <Edit3 size={16} />
      </button>
    </article>
  )
}
