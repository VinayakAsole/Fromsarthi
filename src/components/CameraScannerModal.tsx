import { useCallback, useEffect, useRef, useState } from 'react'
import type { Area } from 'react-easy-crop'
import {
  Camera,
  Check,
  Maximize2,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import { FreeCornerCropper, type NormBox } from './FreeCornerCropper'

export type DocSizePreset = 'auto' | 'a4' | 'id_card' | 'photo' | 'full'
export type ScanFilterMode = 'original' | 'bw' | 'enhance'

interface CameraScannerModalProps {
  open: boolean
  onClose: () => void
  onFallbackUpload: () => void
  onCaptureFile: (file: File) => void
}

const DOC_SIZE_OPTIONS: { id: DocSizePreset; label: string; ratio?: number }[] = [
  { id: 'auto', label: 'Auto Detect' },
  { id: 'a4', label: 'A4 / Cert', ratio: 1 / 1.414 },
  { id: 'id_card', label: 'ID Card', ratio: 1.585 },
  { id: 'photo', label: 'Photo', ratio: 35 / 45 },
  { id: 'full', label: 'Full Frame' },
]

const FILTER_OPTIONS: { id: ScanFilterMode; label: string; css?: string }[] = [
  { id: 'original', label: 'Original' },
  {
    id: 'bw',
    label: 'Black & White',
    css: 'grayscale(1) contrast(1.85) brightness(1.1)',
  },
  {
    id: 'enhance',
    label: 'Enhance',
    css: 'contrast(1.26) brightness(1.06) saturate(1.12)',
  },
]

function detectDocumentBounds(sourceCanvas: HTMLCanvasElement): NormBox {
  const sampleW = 160
  const sampleH = Math.max(
    90,
    Math.round((sourceCanvas.height / Math.max(1, sourceCanvas.width)) * sampleW)
  )
  const tmp = document.createElement('canvas')
  tmp.width = sampleW
  tmp.height = sampleH
  const ctx = tmp.getContext('2d')
  if (!ctx) return { x: 0.06, y: 0.06, w: 0.88, h: 0.88 }

  ctx.drawImage(sourceCanvas, 0, 0, sampleW, sampleH)
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH)

  const luma = new Float32Array(sampleW * sampleH)
  for (let i = 0; i < luma.length; i++) {
    const p = i * 4
    luma[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]
  }

  // Estimate border background brightness
  let borderSum = 0
  let borderCount = 0
  for (let x = 0; x < sampleW; x++) {
    borderSum += luma[x] + luma[(sampleH - 1) * sampleW + x]
    borderCount += 2
  }
  for (let y = 1; y < sampleH - 1; y++) {
    borderSum += luma[y * sampleW] + luma[y * sampleW + (sampleW - 1)]
    borderCount += 2
  }
  const borderAvg = borderSum / Math.max(1, borderCount)

  let minX = sampleW
  let minY = sampleH
  let maxX = 0
  let maxY = 0
  let hits = 0

  for (let y = 2; y < sampleH - 2; y++) {
    for (let x = 2; x < sampleW - 2; x++) {
      const idx = y * sampleW + x
      const grad =
        Math.abs(luma[idx] - luma[idx - 1]) +
        Math.abs(luma[idx] - luma[idx - sampleW])
      const paperDiff = Math.abs(luma[idx] - borderAvg)
      if (grad > 28 || paperDiff > 34) {
        hits += 1
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }

  if (hits < 80 || maxX - minX < sampleW * 0.25 || maxY - minY < sampleH * 0.25) {
    return { x: 0.06, y: 0.06, w: 0.88, h: 0.88 }
  }

  const pad = 0.025
  const x = Math.max(0.01, minX / sampleW - pad)
  const y = Math.max(0.01, minY / sampleH - pad)
  const right = Math.min(0.99, maxX / sampleW + pad)
  const bottom = Math.min(0.99, maxY / sampleH + pad)
  return {
    x,
    y,
    w: Math.max(0.2, right - x),
    h: Math.max(0.2, bottom - y),
  }
}

function buildPresetBox(
  preset: DocSizePreset,
  imgW: number,
  imgH: number,
  autoBox: NormBox
): NormBox {
  if (preset === 'auto') return autoBox
  if (preset === 'full') return { x: 0.01, y: 0.01, w: 0.98, h: 0.98 }

  const opt = DOC_SIZE_OPTIONS.find((o) => o.id === preset)
  const targetRatio = opt?.ratio ?? 1
  const imgRatio = imgW / Math.max(1, imgH)

  // Fit desired document aspect ratio cleanly inside the captured frame
  let normW = 0.84
  let normH = (normW * imgRatio) / targetRatio
  if (normH > 0.84) {
    normH = 0.84
    normW = (normH * targetRatio) / imgRatio
  }
  normW = Math.min(0.96, Math.max(0.15, normW))
  normH = Math.min(0.96, Math.max(0.15, normH))
  return {
    x: (1 - normW) / 2,
    y: (1 - normH) / 2,
    w: normW,
    h: normH,
  }
}

function applyPixelFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mode: ScanFilterMode
): void {
  if (mode === 'original') return
  const imgData = ctx.getImageData(0, 0, width, height)
  const d = imgData.data

  if (mode === 'bw') {
    for (let i = 0; i < d.length; i += 4) {
      const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
      // High-contrast clean document scan curve (boosts bright whites, deepens dark ink)
      const boosted = (luma - 128) * 1.95 + 142
      const val = boosted < 0 ? 0 : boosted > 255 ? 255 : boosted
      d[i] = val
      d[i + 1] = val
      d[i + 2] = val
    }
  } else if (mode === 'enhance') {
    const contrast = 1.28
    const brightness = 10
    for (let i = 0; i < d.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = (d[i + c] - 128) * contrast + 128 + brightness
        d[i + c] = v < 0 ? 0 : v > 255 ? 255 : v
      }
    }
  }

  ctx.putImageData(imgData, 0, 0)
}

export function CameraScannerModal({
  open,
  onClose,
  onFallbackUpload,
  onCaptureFile,
}: CameraScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const [phase, setPhase] = useState<'requesting' | 'denied' | 'live' | 'review'>(
    'requesting'
  )
  const [errorMsg, setErrorMsg] = useState('')
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment'
  )
  const [sizePreset, setSizePreset] = useState<DocSizePreset>('auto')
  const [filterMode, setFilterMode] = useState<ScanFilterMode>('enhance')

  const [capturedUrl, setCapturedUrl] = useState<string | null>(null)
  const [capturedSize, setCapturedSize] = useState<{ w: number; h: number }>({
    w: 1280,
    h: 720,
  })
  const [autoBox, setAutoBox] = useState<NormBox>({
    x: 0.06,
    y: 0.06,
    w: 0.88,
    h: 0.88,
  })
  const [presetBox, setPresetBox] = useState<NormBox>({
    x: 0.06,
    y: 0.06,
    w: 0.88,
    h: 0.88,
  })
  const [presetNonce, setPresetNonce] = useState(0)
  const [cropAreaPixels, setCropAreaPixels] = useState<Area | null>(null)
  const [exporting, setExporting] = useState(false)

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [])

  const startCamera = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setPhase('denied')
      setErrorMsg(
        'Camera API is unavailable in this browser or requires HTTPS.'
      )
      return
    }

    stopCamera()
    setPhase('requesting')
    setErrorMsg('')

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      })
      streamRef.current = stream
      setPhase('live')
      requestAnimationFrame(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current
          void videoRef.current.play().catch(() => {
            // Autoplay fallback handled by muted+playsInline
          })
        }
      })
    } catch (err) {
      setPhase('denied')
      if (err instanceof Error && err.name === 'NotAllowedError') {
        setErrorMsg(
          'Camera permission was denied. Allow camera access in your browser settings or upload a file.'
        )
      } else if (err instanceof Error && err.name === 'NotFoundError') {
        setErrorMsg('No camera device found. Upload a document file instead.')
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Could not access camera. Check permissions.'
        )
      }
    }
  }, [facingMode, stopCamera])

  useEffect(() => {
    if (!open) {
      stopCamera()
      return
    }
    const frame = requestAnimationFrame(() => {
      void startCamera()
    })
    return () => {
      cancelAnimationFrame(frame)
      stopCamera()
    }
  }, [open, startCamera, stopCamera])

  useEffect(() => {
    return () => {
      if (capturedUrl) URL.revokeObjectURL(capturedUrl)
    }
  }, [capturedUrl])

  if (!open) return null

  const handleCapture = () => {
    const video = videoRef.current
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    sourceCanvasRef.current = canvas
    const dims = { w: canvas.width, h: canvas.height }
    setCapturedSize(dims)

    const detected = detectDocumentBounds(canvas)
    setAutoBox(detected)
    const initial = buildPresetBox(sizePreset, dims.w, dims.h, detected)
    setPresetBox(initial)
    setPresetNonce((n) => n + 1)

    stopCamera()

    canvas.toBlob(
      (blob) => {
        if (!blob) return
        if (capturedUrl) URL.revokeObjectURL(capturedUrl)
        setCapturedUrl(URL.createObjectURL(blob))
        setPhase('review')
      },
      'image/jpeg',
      0.95
    )
  }

  const handleSizePresetChange = (next: DocSizePreset) => {
    setSizePreset(next)
    if (phase === 'review') {
      const nextBox = buildPresetBox(
        next,
        capturedSize.w,
        capturedSize.h,
        autoBox
      )
      setPresetBox(nextBox)
      setPresetNonce((n) => n + 1)
    }
  }

  const handleConfirmScan = async () => {
    const src = sourceCanvasRef.current
    if (!src) return
    setExporting(true)
    try {
      const area = cropAreaPixels ?? {
        x: Math.round(presetBox.x * src.width),
        y: Math.round(presetBox.y * src.height),
        width: Math.max(1, Math.round(presetBox.w * src.width)),
        height: Math.max(1, Math.round(presetBox.h * src.height)),
      }
      const sx = Math.max(0, Math.min(src.width - 1, Math.round(area.x)))
      const sy = Math.max(0, Math.min(src.height - 1, Math.round(area.y)))
      const sw = Math.max(1, Math.min(src.width - sx, Math.round(area.width)))
      const sh = Math.max(1, Math.min(src.height - sy, Math.round(area.height)))

      const out = document.createElement('canvas')
      out.width = sw
      out.height = sh
      const ctx = out.getContext('2d')
      if (!ctx) throw new Error('Canvas context unavailable')

      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh)
      applyPixelFilter(ctx, sw, sh, filterMode)

      const blob = await new Promise<Blob>((resolve, reject) => {
        out.toBlob(
          (b) => {
            if (!b) reject(new Error('Failed to encode scanned image'))
            else resolve(b)
          },
          'image/jpeg',
          0.92
        )
      })

      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const file = new File([blob], `scan_${stamp}.jpg`, {
        type: 'image/jpeg',
      })
      stopCamera()
      onCaptureFile(file)
      onClose()
    } finally {
      setExporting(false)
    }
  }

  const activeFilterCss = FILTER_OPTIONS.find((f) => f.id === filterMode)?.css

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 sm:p-4">
      <div
        className="w-full max-w-3xl max-h-[95vh] rounded-[26px] border overflow-hidden flex flex-col text-white"
        style={{
          backgroundColor: '#070d1a',
          borderColor: 'rgba(56, 189, 248, 0.32)',
          boxShadow: '0 24px 60px -12px rgba(2, 132, 199, 0.35)',
        }}
      >
        {/* Futuristic Scanner Top HUD */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3"
          style={{
            background:
              'linear-gradient(90deg, rgba(17,25,46,0.98) 0%, rgba(12,74,110,0.45) 100%)',
            borderColor: 'rgba(56, 189, 248, 0.2)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="h-8 w-8 rounded-xl flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: 'rgba(56, 189, 248, 0.14)',
                borderColor: 'rgba(56, 189, 248, 0.45)',
                color: '#38bdf8',
              }}
            >
              <ScanLine size={17} />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-medium flex items-center gap-2">
                Smart Document Scanner
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/30">
                  {phase === 'review' ? 'Adjust & Filter' : 'AI Frame'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {phase === 'review'
                  ? 'Drag any corner to fine-tune document edges & pick scan filter'
                  : 'Align document inside HUD frame — auto-detects borders on capture'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {phase === 'live' && (
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) =>
                    m === 'environment' ? 'user' : 'environment'
                  )
                }
                className="h-8 px-2.5 rounded-lg border text-xs inline-flex items-center gap-1.5 text-sky-200 hover:bg-white/10"
                style={{ borderColor: 'rgba(56, 189, 248, 0.3)' }}
                title="Switch front / back camera"
              >
                <RefreshCw size={13} />
                <span className="hidden sm:inline">Flip</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopCamera()
                onClose()
              }}
              className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-300 hover:bg-white/10"
              aria-label="Close scanner"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Main Viewport: Permission / Live HUD / Review Cropper */}
        <div className="relative flex-1 min-h-[300px] sm:min-h-[380px] bg-black flex items-center justify-center overflow-hidden">
          {phase === 'requesting' && (
            <div className="p-6 text-center flex flex-col items-center gap-3">
              <div className="h-14 w-14 rounded-2xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-sky-300 animate-pulse">
                <Camera size={26} />
              </div>
              <div className="text-sm font-medium">
                Requesting Camera Permission...
              </div>
              <p className="text-xs text-slate-400 max-w-xs">
                Tap &ldquo;Allow&rdquo; on your browser permission prompt to
                activate the futuristic scanner.
              </p>
            </div>
          )}

          {phase === 'denied' && (
            <div className="p-6 text-center flex flex-col items-center gap-3 max-w-sm">
              <div className="h-14 w-14 rounded-2xl bg-red-500/15 border border-red-400/40 flex items-center justify-center text-red-300">
                <Camera size={26} />
              </div>
              <div className="text-sm font-medium">Camera Unavailable</div>
              <p className="text-xs text-slate-300">{errorMsg}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="h-9 px-4 rounded-full text-xs font-medium bg-sky-400 text-slate-950"
                >
                  Retry Permission
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopCamera()
                    onClose()
                    onFallbackUpload()
                  }}
                  className="h-9 px-4 rounded-full text-xs border border-white/25 text-slate-200 inline-flex items-center gap-1.5 hover:bg-white/10"
                >
                  <Upload size={13} />
                  Upload File Instead
                </button>
              </div>
            </div>
          )}

          {phase === 'live' && (
            <>
              <video
                ref={videoRef}
                playsInline
                autoPlay
                muted
                className="w-full h-full max-h-[58vh] object-contain"
              />

              {/* Futuristic HUD Guide Reticle */}
              <div className="pointer-events-none absolute inset-5 sm:inset-8 flex items-center justify-center">
                <div
                  className="relative w-full h-full max-w-md border border-sky-400/35 rounded-xl overflow-hidden"
                  style={{
                    aspectRatio:
                      sizePreset === 'a4'
                        ? '1 / 1.414'
                        : sizePreset === 'id_card'
                        ? '1.585 / 1'
                        : sizePreset === 'photo'
                        ? '35 / 45'
                        : undefined,
                    maxHeight: '100%',
                  }}
                >
                  {/* Animated Scanning Laser */}
                  <div
                    className="scan-laser-line absolute inset-x-0 top-0 h-0.5"
                    style={{
                      background:
                        'linear-gradient(90deg, transparent, #38bdf8, transparent)',
                      boxShadow: '0 0 12px 2px rgba(56, 189, 248, 0.75)',
                    }}
                  />
                  {/* HUD Corner Brackets */}
                  <span className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-sky-400 rounded-tl-md" />
                  <span className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-sky-400 rounded-tr-md" />
                  <span className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-sky-400 rounded-bl-md" />
                  <span className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-sky-400 rounded-br-md" />
                </div>
              </div>
            </>
          )}

          {phase === 'review' && capturedUrl && (
            <div className="w-full h-[320px] sm:h-[380px]">
              <FreeCornerCropper
                imageUrl={capturedUrl}
                presetBox={presetBox}
                presetNonce={presetNonce}
                imageFilter={activeFilterCss}
                onCropComplete={setCropAreaPixels}
              />
            </div>
          )}
        </div>

        {/* Bottom Controls: Size Presets + Filter Modes + Actions */}
        {(phase === 'live' || phase === 'review') && (
          <div
            className="px-4 py-3.5 border-t flex flex-col gap-3"
            style={{
              backgroundColor: '#0b1324',
              borderColor: 'rgba(56, 189, 248, 0.2)',
            }}
          >
            {/* Document Size Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400 mr-1 inline-flex items-center gap-1">
                  <Maximize2 size={12} />
                  Size:
                </span>
                {DOC_SIZE_OPTIONS.map((opt) => {
                  const active = sizePreset === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSizePresetChange(opt.id)}
                      className="h-7 px-2.5 rounded-full text-[11px] border transition-colors"
                      style={{
                        backgroundColor: active
                          ? '#38bdf8'
                          : 'rgba(255,255,255,0.05)',
                        borderColor: active
                          ? '#38bdf8'
                          : 'rgba(255,255,255,0.14)',
                        color: active ? '#0b1120' : '#cbd5e1',
                        fontWeight: active ? 600 : 400,
                      }}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>

              {phase === 'review' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1 inline-flex items-center gap-1">
                    <Sparkles size={12} />
                    Filter:
                  </span>
                  {FILTER_OPTIONS.map((f) => {
                    const active = filterMode === f.id
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFilterMode(f.id)}
                        className="h-7 px-2.5 rounded-full text-[11px] border transition-colors"
                        style={{
                          backgroundColor: active
                            ? '#1d4ed8'
                            : 'rgba(255,255,255,0.05)',
                          borderColor: active
                            ? '#60a5fa'
                            : 'rgba(255,255,255,0.14)',
                          color: active ? '#ffffff' : '#cbd5e1',
                          fontWeight: active ? 600 : 400,
                        }}
                      >
                        {f.label}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Capture or Confirm Row */}
            {phase === 'live' ? (
              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    stopCamera()
                    onClose()
                    onFallbackUpload()
                  }}
                  className="h-9 px-3.5 rounded-full text-xs border border-white/20 text-slate-200 inline-flex items-center gap-1.5 hover:bg-white/10"
                >
                  <Upload size={13} />
                  Upload File
                </button>

                <button
                  type="button"
                  onClick={handleCapture}
                  className="h-12 px-7 rounded-full text-sm font-semibold inline-flex items-center gap-2 transition-transform active:scale-95"
                  style={{
                    background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)',
                    color: '#ffffff',
                    boxShadow: '0 0 20px rgba(56, 189, 248, 0.45)',
                  }}
                >
                  <Camera size={18} />
                  Capture Scan
                </button>

                <span className="w-20 hidden sm:block" />
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setCapturedUrl(null)
                    void startCamera()
                  }}
                  className="h-9 px-4 rounded-full text-xs border border-white/20 text-slate-200 inline-flex items-center gap-1.5 hover:bg-white/10"
                >
                  <RotateCcw size={13} />
                  Retake
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSizePreset('auto')
                      setPresetBox(autoBox)
                      setPresetNonce((n) => n + 1)
                    }}
                    className="h-9 px-3.5 rounded-full text-xs border border-sky-400/40 text-sky-300 hover:bg-sky-400/10"
                  >
                    Auto Crop
                  </button>
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleConfirmScan()}
                    className="h-9 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    style={{
                      backgroundColor: '#38bdf8',
                      color: '#0b1120',
                    }}
                  >
                    <Check size={15} strokeWidth={2.2} />
                    {exporting ? 'Processing...' : 'Use Document'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
