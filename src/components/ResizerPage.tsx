import { useEffect, useRef, useState } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, Lock, Upload } from 'lucide-react'
import { RESIZER_PRESETS } from '../data/presets'
import { FreeCornerCropper } from './FreeCornerCropper'
import { useBlobUrl } from '../hooks/useBlobUrl'
import { useTranslation } from '../i18n/useTranslation'
import {
  cmToPx,
  exportResizedMedia,
  type SolveResult,
} from '../services/mediaProcessor'
import { renderPdfPageToBlob } from '../services/pdfPageRenderer'
import { evaluateValidity, formatIsoToIndian } from '../services/validityChecker'
import type { DocumentRecord, ExportFormat } from '../types'
import { triggerBlobDownload } from '../utils/download'
import type { AppNotification } from './NotificationCenter'
import { StatusBadge } from './StatusBadge'

interface ResizerPageProps {
  docs: DocumentRecord[]
  selectedDocId: string | null
  onSelectDocId: (id: string | null) => void
  referenceDate: Date
  onNotify: (n: Omit<AppNotification, 'id' | 'timestamp'>) => void
}

export function ResizerPage({
  docs,
  selectedDocId,
  onSelectDocId,
  referenceDate,
  onNotify,
}: ResizerPageProps) {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [localFile, setLocalFile] = useState<{
    name: string
    blob: Blob
    mimeType: string
  } | null>(null)

  const [presetId, setPresetId] = useState<string>('mpsc_photo')
  const [unit, setUnit] = useState<'px' | 'cm'>('px')
  const [dpi, setDpi] = useState<number>(200)
  const [widthVal, setWidthVal] = useState<number>(200)
  const [heightVal, setHeightVal] = useState<number>(230)
  const [minKB, setMinKB] = useState<number>(20)
  const [maxKB, setMaxKB] = useState<number>(50)
  const [format, setFormat] = useState<ExportFormat>('image/jpeg')
  const [lockAspect, setLockAspect] = useState<boolean>(true)

  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null)
  const [cropResetNonce, setCropResetNonce] = useState(0)

  const [processing, setProcessing] = useState(false)
  const [result, setResult] = useState<SolveResult | null>(null)
  const [panelOpen, setPanelOpen] = useState(true)
  const [dimsOpen, setDimsOpen] = useState(true)
  const [pdfPage, setPdfPage] = useState(1)
  const [pdfNumPages, setPdfNumPages] = useState(1)
  const [renderedPdfBlob, setRenderedPdfBlob] = useState<Blob | null>(null)
  const [renderingPdf, setRenderingPdf] = useState(false)

  const selectedDoc = docs.find((d) => d.id === selectedDocId) ?? null
  const activeSource = localFile
    ? {
        name: localFile.name,
        blob: localFile.blob,
        mimeType: localFile.mimeType,
        doc: null as DocumentRecord | null,
      }
    : selectedDoc
    ? {
        name: selectedDoc.title,
        blob: selectedDoc.originalFileBlob,
        mimeType: selectedDoc.mimeType,
        doc: selectedDoc,
      }
    : null

  const validity = activeSource?.doc
    ? evaluateValidity(activeSource.doc, referenceDate)
    : null
  const isBlocked = validity?.status === 'expired'
  const isPdfSource = Boolean(
    activeSource &&
      (activeSource.mimeType === 'application/pdf' ||
        activeSource.name.toLowerCase().endsWith('.pdf'))
  )

  const activeSourceBlob = activeSource?.blob ?? null
  useEffect(() => {
    if (!isPdfSource || !activeSourceBlob) return
    let cancelled = false
    const startId = requestAnimationFrame(() => {
      if (!cancelled) setRenderingPdf(true)
    })
    renderPdfPageToBlob(activeSourceBlob, pdfPage, 2)
      .then((res) => {
        if (cancelled) return
        setRenderedPdfBlob(res.imageBlob)
        setPdfNumPages(res.numPages)
      })
      .catch((err) => {
        if (cancelled) return
        setRenderedPdfBlob(null)
        onNotify({
          type: 'error',
          title: 'PDF render error',
          message: err instanceof Error ? err.message : 'Could not render PDF page',
        })
      })
      .finally(() => {
        if (!cancelled) setRenderingPdf(false)
      })

    return () => {
      cancelled = true
      cancelAnimationFrame(startId)
    }
  }, [isPdfSource, activeSourceBlob, pdfPage, onNotify])

  const effectiveBlob = isPdfSource
    ? renderedPdfBlob
    : activeSource?.blob ?? null
  const effectiveMime = isPdfSource
    ? renderedPdfBlob
      ? 'image/png'
      : ''
    : activeSource?.mimeType ?? ''

  const imageUrl = useBlobUrl(effectiveBlob, effectiveMime)

  const lastNotifiedBlockedRef = useRef<string | null>(null)
  useEffect(() => {
    if (isBlocked && !localFile && selectedDoc) {
      if (lastNotifiedBlockedRef.current !== selectedDoc.id) {
        lastNotifiedBlockedRef.current = selectedDoc.id
        onNotify({
          type: 'error',
          title: t('resizer.blocked'),
          message: `${selectedDoc.title} expired on ${formatIsoToIndian(
            selectedDoc.expiryDate
          )}. Upload a renewed document in Vault to unlock export.`,
        })
      }
    } else {
      lastNotifiedBlockedRef.current = null
    }
  }, [isBlocked, localFile, selectedDoc, onNotify, t])

  const applyPreset = (id: string) => {
    setPresetId(id)
    setResult(null)
    if (id === 'custom') setDimsOpen(true)
    const preset = RESIZER_PRESETS.find((p) => p.id === id)
    if (!preset) return
    setUnit('px')
    setWidthVal(preset.widthPx)
    setHeightVal(preset.heightPx)
    setMinKB(preset.minKB)
    setMaxKB(preset.maxKB)
    setFormat(preset.format)
    setLockAspect(preset.lockAspect)
  }

  const targetWidthPx =
    unit === 'px' ? Math.round(widthVal) : cmToPx(Math.max(0.1, widthVal), Math.min(600, Math.max(72, dpi)))
  const targetHeightPx =
    unit === 'px' ? Math.round(heightVal) : cmToPx(Math.max(0.1, heightVal), Math.min(600, Math.max(72, dpi)))

  const specError =
    !Number.isFinite(widthVal) ||
    !Number.isFinite(heightVal) ||
    widthVal <= 0 ||
    heightVal <= 0
      ? t('resizer.invalid_dims')
      : targetWidthPx > 6000 || targetHeightPx > 6000
      ? t('resizer.max_dims')
      : !Number.isFinite(minKB) ||
        !Number.isFinite(maxKB) ||
        minKB < 0 ||
        maxKB < 1 ||
        maxKB < minKB
      ? t('resizer.invalid_kb')
      : ''

  const handleProcess = async () => {
    if (!imageUrl || isBlocked || specError) return
    setProcessing(true)
    try {
      const res = await exportResizedMedia({
        imageUrl,
        cropArea: croppedAreaPixels,
        targetWidth: targetWidthPx,
        targetHeight: targetHeightPx,
        minKB,
        maxKB,
        format,
      })
      setResult(res)
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Resizer processing error',
        message: err instanceof Error ? err.message : 'Processing failed',
      })
    } finally {
      setProcessing(false)
    }
  }

  const handleDownload = () => {
    if (!result || isBlocked || !activeSource) return
    const ext =
      format === 'application/pdf'
        ? 'pdf'
        : format === 'image/png'
        ? 'png'
        : 'jpg'
    const baseName = activeSource.name.replace(/\.[^.]+$/, '')
    triggerBlobDownload(
      result.blob,
      `${baseName}_${targetWidthPx}x${targetHeightPx}.${ext}`
    )
  }

  const meterPercent = result
    ? Math.min(100, Math.round((result.sizeKB / Math.max(1, maxKB)) * 100))
    : 0

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-medium leading-tight tracking-tight">
            {t('resizer.title')}
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {t('resizer.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-3.5 rounded-lg text-sm border flex items-center gap-2 transition-colors hover:bg-[var(--bg-raised)]"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Upload size={16} strokeWidth={1.5} />
            {t('resizer.quick_upload')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) {
                setResult(null)
                setPdfPage(1)
                setRenderedPdfBlob(null)
                onSelectDocId(null)
                setLocalFile({ name: f.name, blob: f, mimeType: f.type })
              }
              e.target.value = ''
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Source + Presets + Rules */}
        <div
          className="lg:col-span-5 rounded-2xl border p-5 flex flex-col gap-4"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {t('resizer.panel_title')}
              </div>
              {!panelOpen && (
                <div className="text-[11px] font-mono-tabular truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {RESIZER_PRESETS.find((p) => p.id === presetId)?.label.split(' (')[0] ?? t('resizer.custom_preset')} • {Math.max(1, targetWidthPx)}×{Math.max(1, targetHeightPx)} px • {minKB}–{maxKB} KB
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPanelOpen((o) => !o)}
              aria-expanded={panelOpen}
              className="h-7 px-2.5 rounded-full text-xs border flex items-center gap-1 shrink-0 hover:bg-[var(--bg-raised)] transition-colors"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              {panelOpen ? <ChevronUp size={14} strokeWidth={1.75} /> : <ChevronDown size={14} strokeWidth={1.75} />}
              {panelOpen ? t('common.hide') : t('common.show')}
            </button>
          </div>

          {panelOpen && (
            <>
              {/* Source Selector */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t('resizer.source')}
            </label>
            <select
              value={localFile ? '__local__' : selectedDocId ?? ''}
              onChange={(e) => {
                setResult(null)
                setPdfPage(1)
                setRenderedPdfBlob(null)
                setLocalFile(null)
                onSelectDocId(e.target.value || null)
              }}
              className="h-9 px-3 rounded-lg text-sm border"
              style={{
                backgroundColor: 'var(--bg-raised)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">{t('resizer.select_doc')}</option>
              {localFile && (
                <option value="__local__">Quick upload: {localFile.name}</option>
              )}
              {docs.map((d) => {
                const ev = evaluateValidity(d, referenceDate)
                return (
                  <option key={d.id} value={d.id}>
                    {d.title} {ev.status === 'expired' ? '(Expired)' : ''}
                  </option>
                )
              })}
            </select>
            {validity && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {validity.reason}
                </span>
                <StatusBadge status={validity.status} />
              </div>
            )}
          </div>

          {/* Preset Profiles */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t('resizer.preset')}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {RESIZER_PRESETS.map((p) => {
                const active = presetId === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className="p-2.5 rounded-xl border text-left transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--bg-raised)'
                        : 'var(--bg-page)',
                      borderColor: active
                        ? 'var(--accent)'
                        : 'var(--border-hairline)',
                    }}
                  >
                    <div className="text-xs font-medium truncate">
                      {p.id === 'custom'
                        ? t('resizer.custom_preset')
                        : p.label.split(' (')[0]}
                    </div>
                    <div
                      className="text-[11px] font-mono-tabular mt-0.5 truncate"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {p.id === 'custom'
                        ? t('resizer.custom_specs')
                        : `${p.widthPx}×${p.heightPx} • ${p.minKB}–${p.maxKB} KB`}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Exact Parameters */}
          <div
            className="p-3.5 rounded-xl border flex flex-col gap-3"
            style={{
              backgroundColor: 'var(--bg-page)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {t('resizer.dimensions')}
              </span>
              <div className="flex items-center gap-1.5">
                {dimsOpen && (
                  <>
                    <button
                      type="button"
                      onClick={() => setUnit('px')}
                      className="px-2 py-0.5 rounded text-xs font-mono-tabular"
                      style={{
                        backgroundColor:
                          unit === 'px' ? 'var(--bg-raised)' : 'transparent',
                        color:
                          unit === 'px'
                            ? 'var(--text-primary)'
                            : 'var(--text-muted)',
                      }}
                    >
                      px
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnit('cm')}
                      className="px-2 py-0.5 rounded text-xs font-mono-tabular"
                      style={{
                        backgroundColor:
                          unit === 'cm' ? 'var(--bg-raised)' : 'transparent',
                        color:
                          unit === 'cm'
                            ? 'var(--text-primary)'
                            : 'var(--text-muted)',
                      }}
                    >
                      cm
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setDimsOpen((o) => !o)}
                  aria-expanded={dimsOpen}
                  aria-label={dimsOpen ? t('common.hide') : t('common.show')}
                  className="h-6 px-2 rounded-full text-[11px] border flex items-center gap-1 hover:bg-[var(--bg-raised)] transition-colors"
                  style={{
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {dimsOpen ? <ChevronUp size={13} strokeWidth={1.75} /> : <ChevronDown size={13} strokeWidth={1.75} />}
                  {dimsOpen ? t('common.hide') : t('common.show')}
                </button>
              </div>
            </div>

            {!dimsOpen ? (
              <div className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                {Math.max(1, targetWidthPx)}×{Math.max(1, targetHeightPx)} px • {minKB}–{maxKB} KB • {format === 'application/pdf' ? 'PDF' : format === 'image/png' ? 'PNG' : 'JPG'}
              </div>
            ) : (
              <>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('resizer.width')} ({unit})
                </label>
                <input
                  type="number"
                  step={unit === 'cm' ? '0.1' : '1'}
                  min={unit === 'cm' ? 0.1 : 1}
                  max={6000}
                  value={widthVal}
                  onChange={(e) => {
                    setPresetId('custom')
                    const v = Number(e.target.value)
                    setWidthVal(Number.isFinite(v) ? v : 0)
                  }}
                  className="h-8 px-2.5 rounded-lg text-xs border font-mono-tabular"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('resizer.height')} ({unit})
                </label>
                <input
                  type="number"
                  step={unit === 'cm' ? '0.1' : '1'}
                  min={unit === 'cm' ? 0.1 : 1}
                  max={6000}
                  value={heightVal}
                  onChange={(e) => {
                    setPresetId('custom')
                    const v = Number(e.target.value)
                    setHeightVal(Number.isFinite(v) ? v : 0)
                  }}
                  className="h-8 px-2.5 rounded-lg text-xs border font-mono-tabular"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>

            {unit === 'cm' && (
              <div className="flex items-center justify-between gap-3">
                <label className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  DPI ({targetWidthPx}×{targetHeightPx} px)
                </label>
                <input
                  type="number"
                  min={72}
                  max={600}
                  value={dpi}
                  onChange={(e) => setDpi(Number(e.target.value) || 200)}
                  className="w-24 h-8 px-2.5 rounded-lg text-xs border font-mono-tabular"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              <div className="flex flex-col gap-1">
                <label className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('resizer.min_kb')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={minKB}
                  onChange={(e) => {
                    setPresetId('custom')
                    const v = Number(e.target.value)
                    setMinKB(Number.isFinite(v) ? v : 0)
                  }}
                  className="h-8 px-2.5 rounded-lg text-xs border font-mono-tabular"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('resizer.max_kb')}
                </label>
                <input
                  type="number"
                  min={1}
                  value={maxKB}
                  onChange={(e) => {
                    setPresetId('custom')
                    const v = Number(e.target.value)
                    setMaxKB(Number.isFinite(v) ? v : 0)
                  }}
                  className="h-8 px-2.5 rounded-lg text-xs border font-mono-tabular"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('resizer.format')}
                </label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as ExportFormat)}
                  className="h-8 px-2 rounded-lg text-xs border font-mono-tabular"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="image/jpeg">JPG</option>
                  <option value="image/png">PNG</option>
                  <option value="application/pdf">PDF</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={lockAspect}
                onChange={(e) => setLockAspect(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              {t('resizer.lock_aspect')} ({Math.max(1, targetWidthPx)}:{Math.max(1, targetHeightPx)})
            </label>
            {specError && (
              <p className="text-xs" style={{ color: 'var(--expired)' }}>
                {specError}
              </p>
            )}
              </>
            )}
          </div>
            </>
          )}

          {/* Primary Process Button */}
          <button
            type="button"
            disabled={!imageUrl || processing || isBlocked || Boolean(specError)}
            onClick={handleProcess}
            className="h-10 px-4 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              backgroundColor: isBlocked ? 'var(--bg-raised)' : 'var(--accent)',
              color: isBlocked ? 'var(--expired)' : 'var(--accent-text)',
            }}
          >
            {isBlocked ? (
              <>
                <Lock size={16} strokeWidth={1.5} />
                {t('resizer.blocked')}
              </>
            ) : processing ? (
              t('resizer.solving')
            ) : (
              t('resizer.process')
            )}
          </button>
        </div>

        {/* Right: Cropper & Instrument KB Meter */}
        <div
          className="lg:col-span-7 rounded-2xl border p-5 flex flex-col gap-4"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div
            className="relative w-full h-[260px] sm:h-[340px] rounded-xl overflow-hidden border flex items-center justify-center"
            style={{
              backgroundColor: 'var(--bg-deep)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            {isPdfSource && renderingPdf ? (
              <div className="p-6 text-center">
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                  Rendering PDF page {pdfPage}...
                </p>
              </div>
            ) : imageUrl ? (
              !lockAspect ? (
                <FreeCornerCropper
                  imageUrl={imageUrl}
                  resetNonce={cropResetNonce}
                  onCropComplete={setCroppedAreaPixels}
                />
              ) : (
                <Cropper
                  image={imageUrl}
                  crop={crop}
                  zoom={zoom}
                  aspect={
                    targetWidthPx > 0 && targetHeightPx > 0
                      ? targetWidthPx / targetHeightPx
                      : undefined
                  }
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={(_, areaPixels) => setCroppedAreaPixels(areaPixels)}
                />
              )
            ) : (
              <div className="p-6 text-center">
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                  {t('resizer.empty_hint')}
                </p>
              </div>
            )}
          </div>

          {isPdfSource && pdfNumPages > 1 && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={pdfPage <= 1 || renderingPdf}
                onClick={() => {
                  setResult(null)
                  setPdfPage((p) => Math.max(1, p - 1))
                }}
                className="h-8 px-3 rounded-lg border flex items-center gap-1 disabled:opacity-40"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <ChevronLeft size={14} strokeWidth={1.75} />
                {t('resizer.prev_page')}
              </button>
              <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {t('resizer.page')} {pdfPage} / {pdfNumPages}
              </span>
              <button
                type="button"
                disabled={pdfPage >= pdfNumPages || renderingPdf}
                onClick={() => {
                  setResult(null)
                  setPdfPage((p) => Math.min(pdfNumPages, p + 1))
                }}
                className="h-8 px-3 rounded-lg border flex items-center gap-1 disabled:opacity-40"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                {t('resizer.next_page')}
                <ChevronRight size={14} strokeWidth={1.75} />
              </button>
            </div>
          )}

          {imageUrl && (
            !lockAspect ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>
                  Drag any corner or edge freely
                  {croppedAreaPixels
                    ? ` • Selection: ${Math.round(croppedAreaPixels.width)}×${Math.round(
                        croppedAreaPixels.height
                      )} px`
                    : ''}
                </span>
                <div className="flex items-center gap-1.5">
                  {croppedAreaPixels && (
                    <button
                      type="button"
                      onClick={() => {
                        setPresetId('custom')
                        setUnit('px')
                        setWidthVal(Math.max(1, Math.round(croppedAreaPixels.width)))
                        setHeightVal(Math.max(1, Math.round(croppedAreaPixels.height)))
                        setResult(null)
                      }}
                      className="h-7 px-2.5 rounded-lg border hover:bg-[var(--bg-raised)]"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      Match crop size
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCropResetNonce((n) => n + 1)}
                    className="h-7 px-2.5 rounded-lg border hover:bg-[var(--bg-raised)]"
                    style={{
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Full image
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <span
                  className="text-xs w-12 shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t('resizer.zoom')}
                </span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="flex-1 accent-[var(--accent)]"
                />
                <span
                  className="text-xs font-mono-tabular w-12 text-right"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {zoom.toFixed(1)}×
                </span>
              </div>
            )
          )}

          {/* Live KB Gauge Output */}
          <div
            className="rounded-xl border p-4 flex flex-col gap-3"
            style={{
              backgroundColor: 'var(--bg-page)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>
                {t('resizer.kb_solver')}
              </span>
              <span className="font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                Target: {minKB}–{maxKB} KB • {targetWidthPx}×{targetHeightPx} px
              </span>
            </div>

            <div
              className="h-2 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--bg-raised)' }}
            >
              <div
                className="h-full transition-[width] duration-200"
                style={{
                  width: `${meterPercent}%`,
                  backgroundColor: !result
                    ? 'var(--text-muted)'
                    : result.withinRange
                    ? 'var(--valid)'
                    : 'var(--expiring)',
                }}
              />
            </div>

            {result ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-tabular">
                  <span
                    className="text-sm font-medium"
                    style={{
                      color: result.withinRange
                        ? 'var(--valid)'
                        : 'var(--expiring)',
                    }}
                  >
                    {result.sizeKB.toFixed(1)} KB
                  </span>
                  {result.qualityUsed !== null && (
                    <span style={{ color: 'var(--text-muted)' }}>
                      Quality {Math.round(result.qualityUsed * 100)}%
                    </span>
                  )}
                  {result.padded && (
                    <span style={{ color: 'var(--text-muted)' }}>
                      EXIF-padded to meet {minKB} KB minimum
                    </span>
                  )}
                  {!result.withinRange && (
                    <span style={{ color: 'var(--expiring)' }}>
                      Outside target range — adjust dimensions or format
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isBlocked}
                  onClick={handleDownload}
                  className="h-9 px-4 rounded-lg text-sm font-medium flex items-center gap-2 shrink-0 disabled:opacity-40"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <Download size={16} strokeWidth={1.5} />
                  {t('resizer.download')}
                </button>
              </div>
            ) : (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Run &ldquo;Crop &amp; fit to KB range&rdquo; to inspect output size before
                downloading.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
