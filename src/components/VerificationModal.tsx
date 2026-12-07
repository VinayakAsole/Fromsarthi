import { useState } from 'react'
import { Plus, Sparkles, Trash2, X } from 'lucide-react'
import { CATEGORY_MAP, DOCUMENT_CATEGORIES } from '../data/presets'
import { useBlobUrl } from '../hooks/useBlobUrl'
import { useTranslation } from '../i18n/useTranslation'
import { extractDocumentWithGemini } from '../services/geminiExtractor'
import { suggestExpiryFromIssue } from '../services/validityChecker'
import type { DocumentCategory, DocumentRecord } from '../types'
import type { AppNotification } from './NotificationCenter'

interface VerificationModalProps {
  open: boolean
  initialRecord: Partial<DocumentRecord> & {
    originalFileBlob: Blob
    fileName: string
    mimeType: string
    originalSizeKB: number
  }
  onNotify: (n: Omit<AppNotification, 'id' | 'timestamp'>) => void
  onCancel: () => void
  onSave: (record: DocumentRecord) => Promise<void>
}

export function VerificationModal({
  open,
  initialRecord,
  onNotify,
  onCancel,
  onSave,
}: VerificationModalProps) {
  const { t } = useTranslation()
  const startCategory: DocumentCategory = initialRecord.category ?? 'aadhaar'
  const catMeta = CATEGORY_MAP[startCategory]

  const [category, setCategory] = useState<DocumentCategory>(startCategory)
  const [customCategory, setCustomCategory] = useState(
    initialRecord.customCategory ?? ''
  )
  const [title, setTitle] = useState(initialRecord.title ?? catMeta.label)
  const [hasExpiry, setHasExpiry] = useState(
    initialRecord.hasExpiry ?? catMeta.timeSensitive
  )
  const [issueDate, setIssueDate] = useState(initialRecord.issueDate ?? '')
  const [expiryDate, setExpiryDate] = useState(initialRecord.expiryDate ?? '')

  const buildInitialFields = (
    cat: DocumentCategory,
    existing?: Record<string, string>
  ): [string, string][] => {
    const entries: Record<string, string> = { ...(existing ?? {}) }
    for (const k of CATEGORY_MAP[cat].suggestedFields) {
      if (!(k in entries)) entries[k] = ''
    }
    return Object.entries(entries)
  }

  const [fields, setFields] = useState<[string, string][]>(() =>
    buildInitialFields(startCategory, initialRecord.extractedFields)
  )
  const [extracting, setExtracting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [titleError, setTitleError] = useState('')
  const previewUrl = useBlobUrl(
    initialRecord.originalFileBlob,
    initialRecord.mimeType
  )

  if (!open) return null

  const handleCategoryChange = (nextCat: DocumentCategory) => {
    setCategory(nextCat)
    const meta = CATEGORY_MAP[nextCat]
    setTitle(meta.label)
    if (
      nextCat !== 'other_marksheet' &&
      nextCat !== 'other_certificate' &&
      nextCat !== 'other_document'
    ) {
      setCustomCategory('')
    }
    setHasExpiry(meta.timeSensitive)
    setFields((prev) => {
      const existing = Object.fromEntries(prev.filter(([, v]) => v.trim() !== ''))
      return buildInitialFields(nextCat, existing)
    })
    if (meta.timeSensitive && issueDate && !expiryDate) {
      const suggested = suggestExpiryFromIssue(nextCat, issueDate)
      if (suggested) setExpiryDate(suggested)
    }
  }

  const handleIssueDateChange = (val: string) => {
    setIssueDate(val)
    if (hasExpiry && val && !expiryDate) {
      const suggested = suggestExpiryFromIssue(category, val)
      if (suggested) setExpiryDate(suggested)
    }
  }

  const handleAiExtract = async () => {
    setExtracting(true)
    try {
      const result = await extractDocumentWithGemini(
        initialRecord.originalFileBlob,
        initialRecord.mimeType
      )
      setCategory(result.category)
      setCustomCategory(result.customCategory ?? '')
      setTitle(result.title)
      setTitleError('')
      setHasExpiry(
        (prev) =>
          prev || result.hasExpiry || CATEGORY_MAP[result.category].timeSensitive
      )
      if (result.issueDate) setIssueDate(result.issueDate)
      if (result.expiryDate) {
        setExpiryDate(result.expiryDate)
      } else if (result.issueDate) {
        const s = suggestExpiryFromIssue(result.category, result.issueDate)
        if (s) setExpiryDate(s)
      }
      setFields(buildInitialFields(result.category, result.extractedFields))
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'AI extraction error',
        message: err instanceof Error ? err.message : 'Extraction failed',
      })
    } finally {
      setExtracting(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setTitleError(t('verify.title_required'))
      return
    }
    setTitleError('')
    setSaving(true)

    const cleanFields: Record<string, string> = {}
    for (const [k, v] of fields) {
      const cleanK = k.trim()
      const cleanV = v.trim()
      if (cleanK && cleanV) cleanFields[cleanK] = cleanV
    }

    const record: DocumentRecord = {
      id: initialRecord.id ?? `doc_${crypto.randomUUID().slice(0, 8)}`,
      category,
      customCategory: customCategory.trim() || undefined,
      title: trimmedTitle,
      originalFileBlob: initialRecord.originalFileBlob,
      fileHash: initialRecord.fileHash,
      fileName: initialRecord.fileName,
      mimeType: initialRecord.mimeType,
      originalDimensions: initialRecord.originalDimensions,
      originalSizeKB: initialRecord.originalSizeKB,
      uploadedAt: initialRecord.uploadedAt ?? new Date().toISOString(),
      verified: true,
      hasExpiry,
      issueDate: issueDate || undefined,
      expiryDate: hasExpiry && expiryDate ? expiryDate : undefined,
      extractedFields: cleanFields,
    }

    try {
      await onSave(record)
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Save failed',
        message: err instanceof Error ? err.message : 'Could not save document.',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-3xl rounded-2xl border p-5 flex flex-col gap-4 my-auto"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-medium">{t('verify.title')}</h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('verify.hint')}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-raised)]"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close modal"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Left: Preview + AI button */}
          <div className="md:col-span-5 flex flex-col gap-3">
            <div
              className="rounded-xl border overflow-hidden flex items-center justify-center min-h-[220px] max-h-[300px]"
              style={{
                backgroundColor: 'var(--bg-deep)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={title}
                  className="max-h-[290px] w-auto object-contain"
                />
              ) : (
                <div
                  className="p-4 text-center text-xs font-mono-tabular"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <div>{initialRecord.fileName}</div>
                  <div className="mt-1">
                    {initialRecord.originalSizeKB.toFixed(1)} KB •{' '}
                    {initialRecord.mimeType}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleAiExtract}
              disabled={extracting}
              className="h-9 px-3 rounded-lg text-sm font-medium border flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-raised)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <Sparkles
                size={16}
                strokeWidth={1.5}
                style={{ color: 'var(--accent)' }}
              />
              {extracting ? t('verify.extracting') : t('verify.extract_ai')}
            </button>
          </div>

          {/* Right: Structured fields */}
          <div className="md:col-span-7 flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {t('verify.category')}
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    handleCategoryChange(e.target.value as DocumentCategory)
                  }
                  className="h-9 px-2.5 rounded-lg text-sm border"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {DOCUMENT_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {t('verify.doc_title')}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value)
                    if (titleError) setTitleError('')
                  }}
                  className="h-9 px-3 rounded-lg text-sm border"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    borderColor: titleError
                      ? 'var(--expired)'
                      : 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
                {titleError && (
                  <span className="text-xs" style={{ color: 'var(--expired)' }}>
                    {titleError}
                  </span>
                )}
              </div>
            </div>

            {(category === 'other_marksheet' ||
              category === 'other_certificate' ||
              category === 'other_document' ||
              customCategory.trim() !== '') && (
              <div className="flex flex-col gap-1">
                <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Specific document type (auto-detected or custom)
                </label>
                <input
                  type="text"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="e.g. CITS Certificate, ITI Marksheet, Diploma, Passport"
                  className="h-9 px-3 rounded-lg text-sm border"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            )}

            {/* Dates & Expiry toggle */}
            <div
              className="p-3 rounded-xl border flex flex-col gap-2.5"
              style={{
                backgroundColor: 'var(--bg-page)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasExpiry}
                  onChange={(e) => setHasExpiry(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                {t('verify.time_sensitive')}
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t('verify.issue_date')}
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => handleIssueDateChange(e.target.value)}
                    className="h-8 px-2.5 rounded-lg text-xs border font-mono-tabular"
                    style={{
                      backgroundColor: 'var(--bg-raised)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                {hasExpiry && (
                  <div className="flex flex-col gap-1">
                    <label className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {t('verify.expiry_date')}
                    </label>
                    <input
                      type="date"
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      className="h-8 px-2.5 rounded-lg text-xs border font-mono-tabular"
                      style={{
                        backgroundColor: 'var(--bg-raised)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Key-Value Fields */}
            <div className="flex flex-col gap-2 md:max-h-56 md:overflow-y-auto md:pr-1">
              <div className="flex items-center justify-between">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {t('verify.fields')}
                </span>
                <button
                  type="button"
                  onClick={() => setFields((prev) => [...prev, ['', '']])}
                  className="text-xs flex items-center gap-1 hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  <Plus size={14} strokeWidth={1.5} />
                  {t('verify.add_field')}
                </button>
              </div>

              {fields.map(([k, v], idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={k}
                    onChange={(e) => {
                      const next = [...fields]
                      next[idx] = [e.target.value, v]
                      setFields(next)
                    }}
                    placeholder="field_name"
                    className="min-w-0 flex-[2] h-8 px-2.5 rounded-lg text-xs border font-mono-tabular"
                    style={{
                      backgroundColor: 'var(--bg-raised)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-secondary)',
                    }}
                  />
                  <input
                    type="text"
                    value={v}
                    onChange={(e) => {
                      const next = [...fields]
                      next[idx] = [k, e.target.value]
                      setFields(next)
                    }}
                    placeholder="Value"
                    className="min-w-0 flex-[3] h-8 px-2.5 rounded-lg text-xs border font-mono-tabular"
                    style={{
                      backgroundColor: 'var(--bg-raised)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setFields((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-raised)]"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label="Remove field"
                  >
                    <Trash2 size={14} strokeWidth={1.5} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div
          className="pt-3 border-t flex justify-end gap-2"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-4 rounded-lg text-sm border"
            style={{
              backgroundColor: 'var(--bg-raised)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {t('verify.cancel')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-text)',
            }}
          >
            {saving ? 'Saving...' : t('verify.save')}
          </button>
        </div>
      </form>
    </div>
  )
}
