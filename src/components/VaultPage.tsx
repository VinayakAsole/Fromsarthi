import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Award,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crop,
  Download,
  Eye,
  FileText,
  FolderArchive,
  GraduationCap,
  Layers,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserSquare2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { CATEGORY_MAP } from '../data/presets'
import { useBlobUrl } from '../hooks/useBlobUrl'
import { useTranslation } from '../i18n/useTranslation'
import { renderPdfPageToBlob } from '../services/pdfPageRenderer'
import {
  evaluateValidity,
  formatIsoToIndian,
  isBlockedForExport,
} from '../services/validityChecker'
import type { DocumentCategory, DocumentGroup, DocumentRecord } from '../types'
import { triggerBlobDownload } from '../utils/download'
import { CameraScannerModal } from './CameraScannerModal'
import type { AppNotification } from './NotificationCenter'
import { StatusBadge } from './StatusBadge'
import { VerificationModal } from './VerificationModal'

interface VaultPageProps {
  docs: DocumentRecord[]
  referenceDate: Date
  openUploadRequest?: boolean
  onConsumedUploadRequest?: () => void
  onOpenInResizer: (docId: string) => void
  onSaveDoc: (doc: DocumentRecord) => Promise<void>
  onSaveManyDocs: (docs: DocumentRecord[]) => Promise<void>
  onDeleteDoc: (docId: string) => Promise<void>
  onNotify: (n: Omit<AppNotification, 'id' | 'timestamp'>) => void
}

async function computeBlobHash(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buf)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function createSamplePngBlob(label: string): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = 600
  canvas.height = 400
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#f8fafc'
  ctx.fillRect(0, 0, 600, 400)
  ctx.strokeStyle = '#1d4ed8'
  ctx.lineWidth = 4
  ctx.strokeRect(16, 16, 568, 368)
  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 24px sans-serif'
  ctx.fillText('SAMPLE DOCUMENT', 40, 72)
  ctx.font = '18px monospace'
  ctx.fillStyle = '#475569'
  ctx.fillText(label, 40, 120)
  ctx.fillText('Verified Local Vault Preview', 40, 160)
  return new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b!), 'image/png')
  )
}

function BlobThumb({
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
        size={22}
        strokeWidth={1.5}
        style={{ color: 'var(--text-muted)' }}
      />
    )
  }
  return <img src={url} alt={alt} className="w-full h-full object-cover" />
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a))
  let y = Math.abs(Math.round(b))
  while (y !== 0) {
    const t = y
    y = x % y
    x = t
  }
  return x || 1
}

function formatRatioLabel(width: number, height: number): string {
  if (!width || !height) return 'Unknown'
  const d = gcd(width, height)
  const rw = Math.round(width / d)
  const rh = Math.round(height / d)
  const dec = (width / height).toFixed(2)
  if (rw <= 25 && rh <= 25) return `${rw}:${rh} (${dec}:1)`
  return `${dec}:1`
}

function DownloadVerifyModal({
  doc,
  referenceDate,
  onClose,
  onOpenInResizer,
}: {
  doc: DocumentRecord
  referenceDate: Date
  onClose: () => void
  onOpenInResizer: (docId: string) => void
}) {
  const { t } = useTranslation()
  const isPdf = doc.mimeType === 'application/pdf'
  const [measuredDims, setMeasuredDims] = useState<{
    width: number
    height: number
  } | null>(() =>
    doc.originalDimensions &&
    doc.originalDimensions.width > 0 &&
    doc.originalDimensions.height > 0
      ? doc.originalDimensions
      : null
  )

  useEffect(() => {
    if (measuredDims) return
    let cancelled = false
    if (isPdf) {
      renderPdfPageToBlob(doc.originalFileBlob, 1, 1)
        .then((r) => {
          if (!cancelled) setMeasuredDims({ width: r.width, height: r.height })
        })
        .catch(() => {
          // Leave unknown if unreadable
        })
    } else {
      const url = URL.createObjectURL(doc.originalFileBlob)
      const img = new Image()
      img.onload = () => {
        if (!cancelled) {
          setMeasuredDims({ width: img.naturalWidth, height: img.naturalHeight })
        }
        URL.revokeObjectURL(url)
      }
      img.onerror = () => URL.revokeObjectURL(url)
      img.src = url
    }
    return () => {
      cancelled = true
    }
  }, [doc, isPdf, measuredDims])

  const evalResult = evaluateValidity(doc, referenceDate)
  const blocked = isBlockedForExport(evalResult.status)
  const catMeta = CATEGORY_MAP[doc.category]
  const extLabel =
    doc.mimeType === 'application/pdf'
      ? 'PDF'
      : doc.mimeType === 'image/png'
      ? 'PNG'
      : doc.mimeType === 'image/webp'
      ? 'WebP'
      : 'JPEG'
  const sizeLabel =
    doc.originalSizeKB >= 1024
      ? `${(doc.originalSizeKB / 1024).toFixed(2)} MB (${doc.originalSizeKB.toFixed(1)} KB)`
      : `${doc.originalSizeKB.toFixed(1)} KB`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        className="w-full max-w-md rounded-[24px] border p-5 flex flex-col gap-4"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-12 h-12 rounded-xl border shrink-0 overflow-hidden flex items-center justify-center"
              style={{
                backgroundColor: 'var(--bg-raised)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <BlobThumb
                blob={doc.originalFileBlob}
                mimeType={doc.mimeType}
                alt={doc.title}
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-medium truncate">
                Verify before Download
              </h2>
              <p
                className="text-xs truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                {doc.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-raised)] shrink-0"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close download check"
          >
            <X size={18} strokeWidth={1.65} />
          </button>
        </div>

        <div
          className="rounded-2xl border p-3.5 grid grid-cols-2 gap-3 text-xs"
          style={{
            backgroundColor: 'var(--bg-page)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              File Size
            </div>
            <div className="font-medium font-mono-tabular mt-0.5">{sizeLabel}</div>
          </div>
          <div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Aspect Ratio
            </div>
            <div className="font-medium font-mono-tabular mt-0.5">
              {measuredDims
                ? formatRatioLabel(measuredDims.width, measuredDims.height)
                : 'Checking...'}
            </div>
          </div>
          <div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Dimensions
            </div>
            <div className="font-medium font-mono-tabular mt-0.5">
              {measuredDims
                ? `${measuredDims.width} × ${measuredDims.height} px`
                : 'Checking...'}
            </div>
          </div>
          <div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Format &amp; Category
            </div>
            <div className="font-medium truncate mt-0.5">
              {extLabel} • {doc.customCategory || catMeta?.label || doc.category}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs px-1">
          <span style={{ color: 'var(--text-secondary)' }}>
            Validity check:
          </span>
          <StatusBadge status={evalResult.status} />
        </div>

        {blocked && (
          <p className="text-xs" style={{ color: 'var(--expired)' }}>
            This document is expired. Upload a renewed version in Vault before exporting.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={blocked}
            onClick={() => {
              onClose()
              onOpenInResizer(doc.id)
            }}
            className="h-9 px-3 rounded-full text-xs border inline-flex items-center gap-1.5 hover:bg-[var(--bg-raised)] disabled:opacity-40"
            style={{
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            <Crop size={14} strokeWidth={1.5} />
            Adjust Size / Ratio
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-full text-xs border hover:bg-[var(--bg-raised)]"
              style={{
                borderColor: 'var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
            >
              {t('verify.cancel')}
            </button>
            <button
              type="button"
              disabled={blocked}
              onClick={() => {
                triggerBlobDownload(doc.originalFileBlob, doc.fileName)
                onClose()
              }}
              className="h-9 px-4 rounded-full text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-text)',
              }}
            >
              <Download size={14} strokeWidth={1.75} />
              Confirm &amp; {t('vault.download')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function DocumentViewerModal({
  doc,
  onClose,
}: {
  doc: DocumentRecord
  onClose: () => void
}) {
  const isPdf = doc.mimeType === 'application/pdf'
  const imgUrl = useBlobUrl(doc.originalFileBlob, doc.mimeType)
  const [pdfPage, setPdfPage] = useState(1)
  const [pdfPages, setPdfPages] = useState(1)
  const [pdfRender, setPdfRender] = useState<{
    key: string
    url: string | null
  }>({ key: '', url: null })
  const [zoom, setZoom] = useState(100)
  const currentPdfKey = `${doc.id}:${pdfPage}`
  const pdfLoading = isPdf && pdfRender.key !== currentPdfKey

  useEffect(() => {
    if (!isPdf) return
    let cancelled = false
    let activeUrl: string | null = null

    renderPdfPageToBlob(doc.originalFileBlob, pdfPage, 2)
      .then((rendered) => {
        if (cancelled) return
        setPdfPages(rendered.numPages)
        activeUrl = URL.createObjectURL(rendered.imageBlob)
        setPdfRender({ key: currentPdfKey, url: activeUrl })
      })
      .catch(() => {
        if (!cancelled) setPdfRender({ key: currentPdfKey, url: null })
      })

    return () => {
      cancelled = true
      if (activeUrl) URL.revokeObjectURL(activeUrl)
    }
  }, [doc, isPdf, pdfPage, currentPdfKey])

  const previewUrl = isPdf ? pdfRender.url : imgUrl

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4">
      <div
        className="w-full max-w-5xl max-h-[94vh] rounded-[24px] border flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <h2 className="text-sm sm:text-base font-medium truncate">
            {doc.title}
          </h2>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(50, z - 25))}
              className="h-8 w-8 rounded-lg border flex items-center justify-center hover:bg-[var(--bg-raised)]"
              style={{ borderColor: 'var(--border-hairline)' }}
              aria-label="Zoom out"
              title="Zoom out"
            >
              <ZoomOut size={15} strokeWidth={1.65} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              className="h-8 px-2 rounded-lg border text-xs font-mono-tabular hover:bg-[var(--bg-raised)]"
              style={{ borderColor: 'var(--border-hairline)' }}
              title="Reset zoom"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(250, z + 25))}
              className="h-8 w-8 rounded-lg border flex items-center justify-center hover:bg-[var(--bg-raised)]"
              style={{ borderColor: 'var(--border-hairline)' }}
              aria-label="Zoom in"
              title="Zoom in"
            >
              <ZoomIn size={15} strokeWidth={1.65} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-raised)]"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Close document view"
            >
              <X size={18} strokeWidth={1.65} />
            </button>
          </div>
        </div>

        <div
          className="flex-1 overflow-auto p-3 sm:p-4 flex items-center justify-center min-h-[320px]"
          style={{ backgroundColor: 'var(--bg-page)' }}
        >
          {pdfLoading ? (
            <div className="text-sm" style={{ color: 'var(--text-muted)' }}>
              Rendering PDF page...
            </div>
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt={doc.title}
              className="rounded-xl shadow-sm bg-white transition-[width] duration-150"
              style={{
                width: zoom === 100 ? 'auto' : `${zoom}%`,
                maxWidth: zoom === 100 ? '100%' : 'none',
                maxHeight: zoom === 100 ? '80vh' : 'none',
                objectFit: 'contain',
              }}
            />
          ) : (
            <div className="text-sm" style={{ color: 'var(--text-muted)' }}>
              Preview unavailable for this file.
            </div>
          )}
        </div>

        {isPdf && pdfPages > 1 && (
          <div
            className="px-4 py-2.5 border-t flex items-center justify-center gap-3 text-xs"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <button
              type="button"
              disabled={pdfPage <= 1}
              onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2.5 rounded-lg border inline-flex items-center gap-1 disabled:opacity-40"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              <ChevronLeft size={14} />
              Prev
            </button>
            <span className="font-mono-tabular">
              Page {pdfPage} / {pdfPages}
            </span>
            <button
              type="button"
              disabled={pdfPage >= pdfPages}
              onClick={() => setPdfPage((p) => Math.min(pdfPages, p + 1))}
              className="h-7 px-2.5 rounded-lg border inline-flex items-center gap-1 disabled:opacity-40"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              Next
              <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

const CATEGORY_CARDS: {
  id: DocumentGroup | 'all'
  bg: string
  icon: typeof Layers
}[] = [
  { id: 'all', bg: '#11192e', icon: Layers },
  { id: 'identity_banking', bg: '#0891b2', icon: ShieldCheck },
  { id: 'education', bg: '#1d4ed8', icon: GraduationCap },
  { id: 'eligibility_reservation', bg: '#dc2626', icon: Award },
  { id: 'biometrics', bg: '#15803d', icon: UserSquare2 },
]

export function VaultPage({
  docs,
  referenceDate,
  openUploadRequest = false,
  onConsumedUploadRequest,
  onOpenInResizer,
  onSaveDoc,
  onSaveManyDocs,
  onDeleteDoc,
  onNotify,
}: VaultPageProps) {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const [groupFilter, setGroupFilter] = useState<DocumentGroup | 'all'>('all')
  const [loadingSamples, setLoadingSamples] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null)
  const [downloadingDoc, setDownloadingDoc] = useState<DocumentRecord | null>(null)
  const [uploadChooserOpen, setUploadChooserOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)

  useEffect(() => {
    if (!openUploadRequest) return
    const frame = requestAnimationFrame(() => {
      setUploadChooserOpen(true)
      onConsumedUploadRequest?.()
    })
    return () => cancelAnimationFrame(frame)
  }, [openUploadRequest, onConsumedUploadRequest])
  const [draftRecord, setDraftRecord] = useState<
    | (Partial<DocumentRecord> & {
        originalFileBlob: Blob
        fileName: string
        mimeType: string
        originalSizeKB: number
      })
    | null
  >(null)

  const handleFilePicked = async (file: File) => {
    const allowedExt = /\.(jpe?g|png|webp|pdf)$/i.test(file.name)
    const allowedMime =
      file.type === 'image/jpeg' ||
      file.type === 'image/png' ||
      file.type === 'image/webp' ||
      file.type === 'application/pdf'
    if (!allowedMime && !(file.type === '' && allowedExt)) {
      onNotify({
        type: 'warning',
        title: 'Unsupported file format',
        message: 'Upload a JPG, PNG, WebP image, or PDF document.',
      })
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      onNotify({
        type: 'warning',
        title: 'File too large',
        message: 'Maximum Vault document size is 25 MB.',
      })
      return
    }

    try {
      const sizeKB = Number((file.size / 1024).toFixed(1))
      const fileHash = await computeBlobHash(file)

      const duplicate = docs.find(
        (d) =>
          (d.fileHash && d.fileHash === fileHash) ||
          (!d.fileHash && d.fileName === file.name && d.originalSizeKB === sizeKB)
      )
      if (duplicate) {
        onNotify({
          type: 'warning',
          title: 'Document already in Vault',
          message: `"${duplicate.title}" (${duplicate.fileName}) is already saved in your Vault.`,
        })
        return
      }

      let dims: { width: number; height: number } | undefined

      if (file.type.startsWith('image/')) {
        const url = URL.createObjectURL(file)
        dims = await new Promise((resolve) => {
          const img = new Image()
          img.onload = () => {
            URL.revokeObjectURL(url)
            resolve({ width: img.naturalWidth, height: img.naturalHeight })
          }
          img.onerror = () => {
            URL.revokeObjectURL(url)
            resolve(undefined)
          }
          img.src = url
        })
      }

      const cat: DocumentCategory = 'aadhaar'

      setDraftRecord({
        category: cat,
        title: CATEGORY_MAP[cat].label,
        originalFileBlob: file,
        fileHash,
        fileName: file.name,
        mimeType:
          file.type ||
          (file.name.toLowerCase().endsWith('.pdf')
            ? 'application/pdf'
            : 'image/jpeg'),
        originalDimensions: dims,
        originalSizeKB: sizeKB,
      })
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Could not open file',
        message: err instanceof Error ? err.message : 'Failed to inspect document.',
      })
    }
  }

  const handleLoadSamples = async () => {
    if (loadingSamples) return
    setLoadingSamples(true)
    try {
    const [sscBlob, nclBlob, incBlob, bankBlob] = await Promise.all([
      createSamplePngBlob('SSC Seat No: M214893 • Maharashtra Board'),
      createSamplePngBlob('NCL/2024/0098412 • Valid until 31/03/2027'),
      createSamplePngBlob('INC/2025/441209 • Expired 31/03/2026'),
      createSamplePngBlob('SBI Passbook • IFSC: SBIN0001234 • DBT Seeded'),
    ])

    const samples: DocumentRecord[] = [
      {
        id: 'sample_ssc',
        category: 'ssc_marksheet',
        title: 'SSC (10th) Marksheet',
        originalFileBlob: sscBlob,
        fileName: 'ssc-marksheet.png',
        mimeType: 'image/png',
        originalDimensions: { width: 600, height: 400 },
        originalSizeKB: Number((sscBlob.size / 1024).toFixed(1)),
        uploadedAt: new Date().toISOString(),
        verified: true,
        hasExpiry: false,
        issueDate: '2021-07-16',
        extractedFields: {
          seat_no: 'M214893',
          board_name: 'Maharashtra State Board, Pune',
          passing_year: '2021',
          percentage: '89.40%',
        },
      },
      {
        id: 'sample_ncl',
        category: 'ncl',
        title: 'Non-Creamy Layer Certificate',
        originalFileBlob: nclBlob,
        fileName: 'ncl-certificate.png',
        mimeType: 'image/png',
        originalDimensions: { width: 600, height: 400 },
        originalSizeKB: Number((nclBlob.size / 1024).toFixed(1)),
        uploadedAt: new Date().toISOString(),
        verified: true,
        hasExpiry: true,
        issueDate: '2024-04-15',
        expiryDate: '2027-03-31',
        extractedFields: {
          certificate_no: 'NCL/2024/0098412',
          barcode_no: '4120987654321098',
          issuing_authority: 'Sub-Divisional Officer (SDO), Darwha',
          holder_name: 'RAHUL DESHMUKH',
        },
      },
      {
        id: 'sample_income_expired',
        category: 'income_certificate',
        title: 'Income Certificate (FY 2025-26)',
        originalFileBlob: incBlob,
        fileName: 'income-2025.png',
        mimeType: 'image/png',
        originalDimensions: { width: 600, height: 400 },
        originalSizeKB: Number((incBlob.size / 1024).toFixed(1)),
        uploadedAt: new Date().toISOString(),
        verified: true,
        hasExpiry: true,
        issueDate: '2025-05-12',
        expiryDate: '2026-03-31',
        extractedFields: {
          certificate_no: 'INC/2025/441209',
          barcode_no: '8834120977551102',
          annual_income: '96,000',
          issuing_authority: 'Tahsildar, Darwha',
        },
      },
      {
        id: 'sample_bank',
        category: 'bank_passbook',
        title: 'Bank Passbook (Aadhaar-seeded)',
        originalFileBlob: bankBlob,
        fileName: 'bank-passbook.png',
        mimeType: 'image/png',
        originalDimensions: { width: 600, height: 400 },
        originalSizeKB: Number((bankBlob.size / 1024).toFixed(1)),
        uploadedAt: new Date().toISOString(),
        verified: true,
        hasExpiry: false,
        extractedFields: {
          account_no: '38910442190',
          ifsc_code: 'SBIN0001234',
          bank_name: 'State Bank of India',
          aadhaar_seeded: 'Active (NPCI)',
        },
      },
    ]

      await onSaveManyDocs(samples)
      onNotify({
        type: 'warning',
        title: 'Expired certificate detected',
        message: 'Income Certificate (FY 2025-26) expired on 31/03/2026.',
      })
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Failed to load sample docs',
        message: err instanceof Error ? err.message : 'Could not save samples.',
      })
    } finally {
      setLoadingSamples(false)
    }
  }

  const validCount = docs.filter(
    (d) => evaluateValidity(d, referenceDate).status === 'valid'
  ).length
  const attentionCount = docs.length - validCount

  const countByGroup = (grp: DocumentGroup | 'all') =>
    grp === 'all'
      ? docs.length
      : docs.filter((d) => CATEGORY_MAP[d.category]?.group === grp).length

  const filteredDocs = docs.filter((d) => {
    const meta = CATEGORY_MAP[d.category]
    if (groupFilter !== 'all' && meta?.group !== groupFilter) return false
    if (!search.trim()) return true
    const q = search.toLowerCase()
    const fieldsJoined = Object.values(d.extractedFields).join(' ').toLowerCase()
    return (
      d.title.toLowerCase().includes(q) ||
      (d.customCategory?.toLowerCase().includes(q) ?? false) ||
      (meta?.label.toLowerCase().includes(q) ?? false) ||
      fieldsJoined.includes(q)
    )
  })

  return (
    <div className="flex flex-col gap-6">
      {/* Top Rounded Midnight Navy Hero Card */}
      <section
        className="rounded-[24px] p-5 sm:p-6 text-white flex flex-col gap-5"
        style={{
          backgroundColor: 'var(--bg-navy)',
          boxShadow: '0 14px 36px -10px rgba(15, 23, 42, 0.28)',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-[26px] sm:text-[30px] font-medium leading-tight tracking-tight text-white">
              {t('vault.title')}
            </h1>
            <p className="text-sm mt-1 text-slate-300">{t('vault.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {docs.length === 0 && (
              <button
                type="button"
                disabled={loadingSamples}
                onClick={handleLoadSamples}
                className="h-10 px-4 rounded-full text-sm border border-white/20 text-slate-200 hover:bg-white/10 transition-colors disabled:opacity-50"
              >
                {t('vault.load_samples')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setUploadChooserOpen(true)}
              className="h-10 px-5 rounded-full text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-transform active:scale-[0.98]"
              style={{
                backgroundColor: '#38bdf8',
                color: '#0b1120',
              }}
            >
              <Plus size={16} strokeWidth={2} />
              {t('vault.upload')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) handleFilePicked(file)
                e.target.value = ''
              }}
            />
          </div>
        </div>
      </section>

      {/* 3-Column Interactive Stats Strip (inspired by reference) */}
      {docs.length > 0 && (
        <div
          className="rounded-[20px] border p-4 grid grid-cols-3 gap-2 text-center"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <button
            type="button"
            onClick={() => setGroupFilter('all')}
            className="flex flex-col items-center gap-1 py-1 rounded-xl hover:bg-[var(--bg-raised)] transition-colors"
          >
            <FolderArchive
              size={18}
              strokeWidth={1.5}
              style={{ color: 'var(--accent)' }}
            />
            <span className="text-lg font-medium font-mono-tabular">
              {docs.length}
            </span>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('vault.stat_documents')}
            </span>
          </button>

          <div className="flex flex-col items-center gap-1 py-1">
            <CheckCircle2
              size={18}
              strokeWidth={1.5}
              style={{ color: 'var(--valid)' }}
            />
            <span className="text-lg font-medium font-mono-tabular">
              {validCount}
            </span>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('status.valid')}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1 py-1">
            <AlertTriangle
              size={18}
              strokeWidth={1.5}
              style={{
                color:
                  attentionCount > 0 ? 'var(--expired)' : 'var(--text-muted)',
              }}
            />
            <span className="text-lg font-medium font-mono-tabular">
              {attentionCount}
            </span>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('vault.stat_alerts')}
            </span>
          </div>
        </div>
      )}

      {/* Interactive Category Cards + Search */}
      {docs.length > 0 && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {CATEGORY_CARDS.map((card) => {
              const Icon = card.icon
              const active = groupFilter === card.id
              const count = countByGroup(card.id)
              const label =
                card.id === 'all' ? t('vault.all') : t(`group.${card.id}`)
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setGroupFilter(card.id)}
                  className="rounded-[20px] p-4 text-left text-white flex flex-col justify-between gap-3 transition-transform hover:-translate-y-0.5"
                  style={{
                    backgroundColor: card.bg,
                    boxShadow: active
                      ? '0 0 0 3px var(--bg-page), 0 0 0 5px var(--accent)'
                      : '0 8px 20px -6px rgba(15, 23, 42, 0.22)',
                  }}
                >
                  <Icon size={20} strokeWidth={1.5} className="text-white/90" />
                  <div>
                    <div className="text-sm font-medium leading-snug">
                      {label}
                    </div>
                    <div className="text-xs text-white/80 font-mono-tabular mt-0.5">
                      {count} {count === 1 ? t('vault.doc_singular') : t('vault.doc_plural')}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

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
              placeholder={t('vault.search')}
              className="w-full h-10 pl-10 pr-4 rounded-full text-sm border"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
                boxShadow: 'var(--card-shadow)',
              }}
            />
          </div>
        </div>
      )}

      {/* Empty State / Dropzone */}
      {docs.length === 0 ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const file = e.dataTransfer.files?.[0]
            if (file) handleFilePicked(file)
          }}
          className="rounded-[24px] border border-dashed p-12 flex flex-col items-center justify-center text-center gap-3"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div
            className="h-12 w-12 rounded-2xl flex items-center justify-center border"
            style={{
              backgroundColor: 'var(--bg-raised)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--accent)',
            }}
          >
            <Upload size={22} strokeWidth={1.5} />
          </div>
          <div className="text-base font-medium">{t('vault.drop_title')}</div>
          <p className="text-sm max-w-md" style={{ color: 'var(--text-secondary)' }}>
            {t('vault.drop_hint')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredDocs.map((doc) => {
            const evalResult = evaluateValidity(doc, referenceDate)
            const blocked = evalResult.status === 'expired'
            const catMeta = CATEGORY_MAP[doc.category]

            return (
              <article
                key={doc.id}
                className="rounded-[20px] border p-5 flex flex-col gap-4 transition-shadow hover:shadow-md"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: blocked
                    ? 'color-mix(in srgb, var(--expired) 40%, transparent)'
                    : 'var(--border-hairline)',
                  boxShadow: 'var(--card-shadow)',
                }}
              >
                <div className="flex items-start gap-3.5">
                  {/* Preview Thumb (click to View) */}
                  <button
                    type="button"
                    onClick={() => setViewingDoc(doc)}
                    className="w-16 h-16 rounded-2xl border shrink-0 overflow-hidden flex items-center justify-center hover:opacity-90 transition-opacity"
                    style={{
                      backgroundColor: 'var(--bg-raised)',
                      borderColor: 'var(--border-hairline)',
                    }}
                    title={`${t('vault.view')}: ${doc.title}`}
                    aria-label={`${t('vault.view')}: ${doc.title}`}
                  >
                    <BlobThumb
                      blob={doc.originalFileBlob}
                      mimeType={doc.mimeType}
                      alt={doc.title}
                    />
                  </button>

                  {/* Document Title, Validation & Meta */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-[15px] font-medium truncate">
                        {doc.title}
                      </h3>
                      <StatusBadge status={evalResult.status} />
                    </div>
                    <div
                      className="text-xs mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>{doc.customCategory || catMeta?.label || doc.category}</span>
                      <span>•</span>
                      <span>{doc.originalSizeKB.toFixed(1)} KB</span>
                      {doc.issueDate && (
                        <>
                          <span>•</span>
                          <span>
                            {t('vault.issued')} {formatIsoToIndian(doc.issueDate)}
                          </span>
                        </>
                      )}
                      {doc.hasExpiry && doc.expiryDate && (
                        <>
                          <span>•</span>
                          <span
                            style={{
                              color: blocked ? 'var(--expired)' : 'var(--text-muted)',
                            }}
                          >
                            {t('vault.valid_up_to')} {formatIsoToIndian(doc.expiryDate)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingDoc(doc)}
                      className="h-8 px-3.5 rounded-full text-xs font-medium border flex items-center gap-1.5 transition-colors hover:bg-[var(--bg-raised)]"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Eye size={14} strokeWidth={1.5} />
                      {t('vault.view')}
                    </button>

                    <button
                      type="button"
                      onClick={() => setDownloadingDoc(doc)}
                      className="h-8 px-3.5 rounded-full text-xs font-medium border flex items-center gap-1.5 transition-colors hover:bg-[var(--bg-raised)]"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        color: blocked ? 'var(--expired)' : 'var(--text-primary)',
                      }}
                    >
                      <Download size={14} strokeWidth={1.5} />
                      {t('vault.download')}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenInResizer(doc.id)}
                      className="h-8 px-3.5 rounded-full text-xs font-medium border flex items-center gap-1.5 transition-colors hover:bg-[var(--bg-raised)]"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        color: blocked
                          ? 'var(--expired)'
                          : 'var(--text-primary)',
                      }}
                    >
                      <Crop size={14} strokeWidth={1.5} />
                      {blocked ? t('vault.export_locked') : t('vault.open_resizer')}
                    </button>

                    <button
                      type="button"
                      onClick={() => setDraftRecord(doc)}
                      className="h-8 px-3.5 rounded-full text-xs border flex items-center gap-1.5 transition-colors hover:bg-[var(--bg-raised)]"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Pencil size={14} strokeWidth={1.5} />
                      {t('vault.verify_edit')}
                    </button>
                  </div>

                  {confirmDeleteId === doc.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          setConfirmDeleteId(null)
                          try {
                            await onDeleteDoc(doc.id)
                          } catch (err) {
                            onNotify({
                              type: 'error',
                              title: 'Delete failed',
                              message:
                                err instanceof Error ? err.message : 'Could not delete document.',
                            })
                          }
                        }}
                        className="h-7 px-2.5 rounded-full text-xs font-medium text-white"
                        style={{ backgroundColor: 'var(--expired)' }}
                      >
                        {t('vault.confirm_delete')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="h-7 px-2.5 rounded-full text-xs border"
                        style={{
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {t('verify.cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(doc.id)}
                      className="h-8 w-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-raised)]"
                      style={{ color: 'var(--text-muted)' }}
                      aria-label={`${t('vault.delete')}: ${doc.title}`}
                      title={t('vault.delete')}
                    >
                      <Trash2 size={14} strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {viewingDoc && (
        <DocumentViewerModal
          doc={viewingDoc}
          onClose={() => setViewingDoc(null)}
        />
      )}

      {downloadingDoc && (
        <DownloadVerifyModal
          doc={downloadingDoc}
          referenceDate={referenceDate}
          onClose={() => setDownloadingDoc(null)}
          onOpenInResizer={onOpenInResizer}
        />
      )}

      {uploadChooserOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-sm rounded-[24px] border p-5 flex flex-col gap-4"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-medium">Add Document</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Choose live futuristic camera scan or upload a file
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadChooserOpen(false)}
                className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-raised)]"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Close add document options"
              >
                <X size={18} strokeWidth={1.65} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setUploadChooserOpen(false)
                  setCameraOpen(true)
                }}
                className="rounded-2xl border p-4 text-left flex items-center gap-3.5 transition-colors hover:bg-[var(--bg-raised)]"
                style={{
                  borderColor: 'var(--accent)',
                  backgroundColor: 'var(--bg-page)',
                }}
              >
                <span
                  className="h-11 w-11 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--bg-navy)', color: '#38bdf8' }}
                >
                  <Camera size={21} strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium">Scan with Camera</div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    Auto-crop, document sizes, B&amp;W / Enhance filters
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUploadChooserOpen(false)
                  fileInputRef.current?.click()
                }}
                className="rounded-2xl border p-4 text-left flex items-center gap-3.5 transition-colors hover:bg-[var(--bg-raised)]"
                style={{
                  borderColor: 'var(--border-hairline)',
                  backgroundColor: 'var(--bg-page)',
                }}
              >
                <span
                  className="h-11 w-11 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-raised)',
                    color: 'var(--accent)',
                  }}
                >
                  <Upload size={21} strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium">Upload Document File</div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    Pick JPG, PNG, WebP, or PDF from your device
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      <CameraScannerModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onFallbackUpload={() => fileInputRef.current?.click()}
        onCaptureFile={(file) => {
          void handleFilePicked(file)
        }}
      />

      {draftRecord && (
        <VerificationModal
          open={true}
          initialRecord={draftRecord}
          onNotify={onNotify}
          onCancel={() => setDraftRecord(null)}
          onSave={async (rec) => {
            if (!draftRecord.id && rec.fileHash) {
              const dup = docs.find((d) => d.fileHash === rec.fileHash)
              if (dup) {
                onNotify({
                  type: 'warning',
                  title: 'Document already in Vault',
                  message: `"${dup.title}" is already saved in your Vault.`,
                })
                setDraftRecord(null)
                return
              }
            }
            await onSaveDoc(rec)
            const ev = evaluateValidity(rec, referenceDate)
            if (ev.status !== 'valid') {
              onNotify({
                type: ev.status === 'expired' ? 'error' : 'warning',
                title: rec.title,
                message: ev.reason,
              })
            }
            setDraftRecord(null)
          }}
        />
      )}
    </div>
  )
}
