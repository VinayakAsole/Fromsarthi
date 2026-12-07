import { useRef, useState } from 'react'
import {
  Archive,
  ArrowRight,
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { useBlobUrl } from '../hooks/useBlobUrl'
import { useTranslation } from '../i18n/useTranslation'
import {
  CONVERSION_PROFILES,
  type ConversionGroup,
  type ConversionProfile,
} from '../services/converterPure'
import {
  runFileConversion,
  type ConversionRunResult,
} from '../services/fileConverter'
import { evaluateValidity } from '../services/validityChecker'
import type { DocumentRecord } from '../types'
import { triggerBlobDownload } from '../utils/download'
import type { AppNotification } from './NotificationCenter'

interface ConverterPageProps {
  docs: DocumentRecord[]
  referenceDate: Date
  onNotify: (n: Omit<AppNotification, 'id' | 'timestamp'>) => void
}

function OutputThumb({
  blob,
  mimeType,
  alt,
}: {
  blob: Blob
  mimeType: string
  alt: string
}) {
  const url = useBlobUrl(blob, mimeType)
  if (!url) {
    return (
      <FileText
        size={20}
        strokeWidth={1.5}
        style={{ color: 'var(--text-muted)' }}
      />
    )
  }
  return <img src={url} alt={alt} className="w-full h-full object-cover" />
}

export function ConverterPage({
  docs,
  referenceDate,
  onNotify,
}: ConverterPageProps) {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [search, setSearch] = useState('')
  const [groupFilter, setGroupFilter] = useState<ConversionGroup | 'all'>('all')
  const [selectedId, setSelectedId] = useState<string>(CONVERSION_PROFILES[0].id)
  const [listOpen, setListOpen] = useState(true)

  const [inputs, setInputs] = useState<{ id: string; name: string; blob: Blob }[]>([])
  const [pdfScale, setPdfScale] = useState<number>(2)
  const [quality, setQuality] = useState<number>(0.92)

  const [converting, setConverting] = useState(false)
  const [progressMsg, setProgressMsg] = useState('')
  const [output, setOutput] = useState<ConversionRunResult | null>(null)

  const activeProfile: ConversionProfile =
    CONVERSION_PROFILES.find((p) => p.id === selectedId) ?? CONVERSION_PROFILES[0]

  const filteredProfiles = CONVERSION_PROFILES.filter((p) => {
    if (groupFilter !== 'all' && p.group !== groupFilter) return false
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      p.title.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.fromLabel.toLowerCase().includes(q) ||
      p.toLabel.toLowerCase().includes(q) ||
      p.keywords.some((k) => k.includes(q))
    )
  })

  const compatibleVaultDocs = docs.filter((d) => {
    if (!activeProfile.vaultCompatible) return false
    if (activeProfile.accept.includes('pdf') && d.mimeType === 'application/pdf') {
      return true
    }
    if (activeProfile.accept.includes('image') && d.mimeType.startsWith('image/')) {
      return true
    }
    return false
  })

  const selectProfile = (id: string) => {
    setSelectedId(id)
    setInputs([])
    setOutput(null)
  }

  const handleFilesPicked = (fileList: FileList) => {
    const picked = Array.from(fileList).map((f) => ({
      id: crypto.randomUUID(),
      name: f.name,
      blob: f,
    }))
    setOutput(null)
    if (activeProfile.multiple) {
      setInputs((prev) => [...prev, ...picked])
    } else {
      setInputs(picked.slice(0, 1))
    }
  }

  const handlePickVaultDoc = (docId: string) => {
    const doc = docs.find((d) => d.id === docId)
    if (!doc) return
    const ev = evaluateValidity(doc, referenceDate)
    if (ev.status === 'expired') {
      onNotify({
        type: 'warning',
        title: `${doc.title} is expired`,
        message: `${ev.reason} — renew before submitting to portals.`,
      })
    }
    setOutput(null)
    const entry = { id: doc.id, name: doc.fileName || doc.title, blob: doc.originalFileBlob }
    if (activeProfile.multiple) {
      setInputs((prev) => [...prev, entry])
    } else {
      setInputs([entry])
    }
  }

  const handleConvert = async () => {
    if (inputs.length === 0) return
    setConverting(true)
    setProgressMsg('')
    setOutput(null)
    try {
      const result = await runFileConversion(activeProfile.id, inputs, {
        scale: pdfScale,
        quality,
        onProgress: (msg) => setProgressMsg(msg),
      })
      setOutput(result)
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Conversion error',
        message: err instanceof Error ? err.message : 'Could not convert file',
      })
    } finally {
      setConverting(false)
      setProgressMsg('')
    }
  }

  const isPdfToImage =
    activeProfile.id === 'pdf_to_jpg' ||
    activeProfile.id === 'pdf_to_png' ||
    activeProfile.id === 'pdf_to_webp'
  const usesQuality =
    activeProfile.toLabel === 'JPG' || activeProfile.toLabel === 'WebP'

  return (
    <div className="flex flex-col gap-6">
      {/* Midnight Navy Header */}
      <section
        className="rounded-[24px] p-5 sm:p-6 text-white"
        style={{
          backgroundColor: 'var(--bg-navy)',
          boxShadow: '0 14px 36px -10px rgba(15, 23, 42, 0.28)',
        }}
      >
        <h1 className="text-[26px] sm:text-[30px] font-medium leading-tight tracking-tight text-white">
          {t('convert.title')}
        </h1>
        <p className="text-sm mt-1 text-slate-300">{t('convert.subtitle')}</p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Searchable Conversion Selector */}
        <div
          className="lg:col-span-6 rounded-[20px] border p-5 flex flex-col gap-4"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {t('convert.choose_mode')}
              </div>
              {!listOpen && (
                <div className="text-xs font-medium truncate mt-0.5">
                  {activeProfile.title} ({activeProfile.fromLabel} → {activeProfile.toLabel})
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setListOpen((o) => !o)}
              aria-expanded={listOpen}
              className="h-7 px-2.5 rounded-full text-xs border flex items-center gap-1 shrink-0 hover:bg-[var(--bg-raised)] transition-colors"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              {listOpen ? <ChevronUp size={14} strokeWidth={1.75} /> : <ChevronDown size={14} strokeWidth={1.75} />}
              {listOpen ? t('common.hide') : t('common.show')}
            </button>
          </div>

          {listOpen && (
            <>
              <div className="relative">
            <Search
              size={16}
              strokeWidth={1.5}
              className="absolute left-3.5 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('convert.search')}
              className="w-full h-10 pl-10 pr-4 rounded-full text-sm border"
              style={{
                backgroundColor: 'var(--bg-page)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', t('vault.all')],
                ['pdf', 'PDF'],
                ['image', t('convert.group_images')],
                ['document_data', t('convert.group_text_data')],
              ] as const
            ).map(([grp, label]) => {
              const active = groupFilter === grp
              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setGroupFilter(grp)}
                  className="h-8 px-3 rounded-full text-xs border transition-colors"
                  style={{
                    backgroundColor: active
                      ? 'var(--bg-navy)'
                      : 'var(--bg-page)',
                    borderColor: active
                      ? 'var(--bg-navy)'
                      : 'var(--border-hairline)',
                    color: active ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  {label}
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:max-h-[420px] lg:overflow-y-auto lg:pr-1">
            {filteredProfiles.map((p) => {
              const active = p.id === activeProfile.id
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectProfile(p.id)}
                  className="rounded-2xl border p-3.5 text-left transition-all flex flex-col gap-1.5"
                  style={{
                    backgroundColor: active
                      ? 'var(--bg-raised)'
                      : 'var(--bg-page)',
                    borderColor: active
                      ? 'var(--accent)'
                      : 'var(--border-hairline)',
                  }}
                >
                  <div className="flex items-center gap-1.5 text-xs font-medium font-mono-tabular">
                    <span
                      className="px-2 py-0.5 rounded-md"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {p.fromLabel}
                    </span>
                    <ArrowRight
                      size={13}
                      strokeWidth={1.75}
                      style={{ color: 'var(--accent)' }}
                    />
                    <span
                      className="px-2 py-0.5 rounded-md"
                      style={{
                        backgroundColor: active
                          ? 'var(--accent)'
                          : 'var(--bg-card)',
                        color: active
                          ? 'var(--accent-text)'
                          : 'var(--text-primary)',
                      }}
                    >
                      {p.toLabel}
                    </span>
                  </div>
                  <div className="text-sm font-medium mt-0.5">{p.title}</div>
                  <p
                    className="text-xs leading-snug"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {p.description}
                  </p>
                </button>
              )
            })}
            {filteredProfiles.length === 0 && (
              <p
                className="text-sm col-span-2 py-8 text-center"
                style={{ color: 'var(--text-muted)' }}
              >
                No matching conversion found. Try PDF, JPG, PNG, CSV, JSON, or ICO.
              </p>
            )}
          </div>
            </>
          )}
        </div>

        {/* Right: File Input, Options & Output */}
        <div
          className="lg:col-span-6 rounded-[20px] border p-5 flex flex-col gap-4"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-medium">{activeProfile.title}</h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {activeProfile.description}
              </p>
            </div>
            <span
              className="text-xs px-2.5 py-1 rounded-full font-mono-tabular shrink-0"
              style={{
                backgroundColor: 'var(--bg-raised)',
                color: 'var(--text-secondary)',
              }}
            >
              {activeProfile.fromLabel} → {activeProfile.toLabel}
            </span>
          </div>

          {/* Dropzone + Vault Picker */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (e.dataTransfer.files?.length) {
                handleFilesPicked(e.dataTransfer.files)
              }
            }}
            className="rounded-2xl border border-dashed p-6 flex flex-col items-center text-center gap-3"
            style={{
              backgroundColor: 'var(--bg-page)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <Upload
              size={20}
              strokeWidth={1.65}
              style={{ color: 'var(--accent)' }}
            />
            <div className="text-sm font-medium">
              {activeProfile.multiple
                ? 'Drop one or more files here'
                : 'Drop your file here'}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-4 rounded-full text-xs font-medium border transition-colors hover:bg-[var(--bg-raised)]"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                Choose file{activeProfile.multiple ? 's' : ''}
              </button>

              {compatibleVaultDocs.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) handlePickVaultDoc(e.target.value)
                  }}
                  className="h-9 px-3 rounded-full text-xs border"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                  aria-label="Pick from Vault"
                >
                  <option value="">Or pick from Vault...</option>
                  {compatibleVaultDocs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={activeProfile.accept}
              multiple={activeProfile.multiple}
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleFilesPicked(e.target.files)
                }
                e.target.value = ''
              }}
            />
          </div>

          {/* Selected Input List */}
          {inputs.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {inputs.map((inp) => (
                <div
                  key={inp.id}
                  className="px-3.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <span className="truncate font-medium">{inp.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {(inp.blob.size / 1024).toFixed(1)} KB
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setInputs((prev) => prev.filter((x) => x.id !== inp.id))
                      }
                      className="p-1 rounded hover:bg-[var(--bg-raised)]"
                      style={{ color: 'var(--text-muted)' }}
                      aria-label="Remove file"
                    >
                      <Trash2 size={13} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Options */}
          {(isPdfToImage || usesQuality) && (
            <div
              className="p-3.5 rounded-2xl border flex flex-wrap items-center gap-4 text-xs"
              style={{
                backgroundColor: 'var(--bg-page)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              {isPdfToImage && (
                <div className="flex items-center gap-2">
                  <span style={{ color: 'var(--text-muted)' }}>Resolution:</span>
                  {[1, 1.5, 2].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setPdfScale(s)}
                      className="px-2.5 py-1 rounded-full border tabular-nums"
                      style={{
                        backgroundColor:
                          pdfScale === s ? 'var(--bg-navy)' : 'var(--bg-card)',
                        borderColor: 'var(--border-hairline)',
                        color:
                          pdfScale === s ? '#ffffff' : 'var(--text-secondary)',
                      }}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
              )}

              {usesQuality && (
                <div className="flex items-center gap-2 flex-1 min-w-[160px]">
                  <span style={{ color: 'var(--text-muted)' }}>Quality:</span>
                  <input
                    type="range"
                    min={0.5}
                    max={0.98}
                    step={0.02}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="flex-1 accent-[var(--accent)]"
                  />
                  <span className="tabular-nums w-9 text-right">
                    {Math.round(quality * 100)}%
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Convert Button */}
          <button
            type="button"
            disabled={inputs.length === 0 || converting}
            onClick={() => void handleConvert()}
            className="h-10 px-5 rounded-full text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-text)',
            }}
          >
            <ArrowRightLeft size={16} strokeWidth={1.75} />
            {converting
              ? progressMsg || t('convert.converting')
              : `${t('convert.action')} (${activeProfile.fromLabel} → ${
                  activeProfile.toLabel
                })`}
          </button>

          {/* Output Cards */}
          {output && (
            <div className="flex flex-col gap-3 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium" style={{ color: 'var(--valid)' }}>
                  Converted {output.files.length} file{output.files.length === 1 ? '' : 's'}
                </span>
                {output.zipBlob && output.zipName && (
                  <button
                    type="button"
                    onClick={() => triggerBlobDownload(output.zipBlob!, output.zipName!)}
                    className="h-8 px-3.5 rounded-full text-xs font-medium flex items-center gap-1.5"
                    style={{
                      backgroundColor: 'var(--bg-navy)',
                      color: '#ffffff',
                    }}
                  >
                    <Archive size={13} strokeWidth={1.75} />
                    Download all (.zip)
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2 lg:max-h-64 lg:overflow-y-auto lg:pr-1">
                {output.files.map((f, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border p-3 flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--bg-page)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-11 h-11 rounded-xl border shrink-0 overflow-hidden flex items-center justify-center"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: 'var(--border-hairline)',
                        }}
                      >
                        <OutputThumb
                          blob={f.blob}
                          mimeType={f.mimeType}
                          alt={f.name}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">
                          {f.name}
                        </div>
                        <div
                          className="text-[11px] tabular-nums"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {f.sizeKB.toFixed(1)} KB
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => triggerBlobDownload(f.blob, f.name)}
                      className="h-8 px-3 rounded-full text-xs font-medium border flex items-center gap-1.5 shrink-0 hover:bg-[var(--bg-raised)]"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Download size={13} strokeWidth={1.75} />
                      {t('resizer.download')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
