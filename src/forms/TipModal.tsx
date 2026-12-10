import { useState, type FormEvent } from 'react'
import { db, uid, type Tip } from '../db'
import { Markdown, Modal } from '../ui'

export function TipModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: Tip | null
  onClose: () => void
  onSaved: () => void
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [markdownBody, setMarkdownBody] = useState(initial?.markdownBody ?? '')
  const [preview, setPreview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function close() {
    if (!saving) onClose()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving || !title.trim() || !markdownBody.trim()) return
    setSaving(true)
    setError('')
    const updatedAt = Date.now()
    const fields = { title: title.trim(), markdownBody, updatedAt }
    try {
      if (initial) {
        const updated = await db.tips.update(initial.id, fields)
        if (!updated) {
          setError('این نکته حذف شده و دیگر قابل ویرایش نیست.')
          return
        }
      } else {
        await db.tips.add({ ...fields, id: uid(), createdAt: updatedAt })
      }
      onSaved()
    } catch {
      setError('ذخیرهٔ نکته انجام نشد. دوباره تلاش کن.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={initial ? 'ویرایش نکته' : 'نکتهٔ جدید'} onClose={close}>
      <form
        className="form"
        onSubmit={submit}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close()
        }}
      >
        <label>
          عنوان نکته
          <input
            dir="auto"
            autoFocus
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <div className="tip-editor">
          <div className="editor-heading">
            <label htmlFor="tip-markdown">متن مارک‌داون</label>
            <button
              type="button"
              className="soft-button"
              onClick={() => setPreview(!preview)}
            >
              {preview ? 'بازگشت به ویرایش' : 'پیش‌نمایش'}
            </button>
          </div>
          <textarea
            id="tip-markdown"
            className="code-editor"
            dir="auto"
            rows={10}
            hidden={preview}
            value={markdownBody}
            onChange={(event) => setMarkdownBody(event.target.value)}
          />
          {preview && (
            <div className="markdown-preview">
              {markdownBody.trim() ? (
                <Markdown value={markdownBody} bilingual />
              ) : (
                <p>متن نکته هنوز خالی است.</p>
              )}
            </div>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="form-footer">
          <button
            type="button"
            className="soft-button"
            onClick={close}
            disabled={saving}
          >
            انصراف
          </button>
          <button
            className="primary"
            type="submit"
            disabled={saving || !title.trim() || !markdownBody.trim()}
          >
            {saving ? 'در حال ذخیره…' : 'ذخیرهٔ نکته'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
