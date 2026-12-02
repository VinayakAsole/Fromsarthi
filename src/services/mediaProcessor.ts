import { PDFDocument } from 'pdf-lib'
import type { Area } from 'react-easy-crop'
import type { ExportFormat } from '../types'

export function cmToPx(cm: number, dpi: number): number {
  return Math.max(1, Math.round((cm / 2.54) * dpi))
}

/**
 * Inserts a valid JPEG COM (0xFF 0xFE) comment segment right after the SOI marker (0xFF 0xD8)
 * so plain signatures or simple images meet portal minimum-KB checks without altering pixels.
 */
export function padJpegToMinBytes(jpegBytes: Uint8Array, minBytes: number): Uint8Array {
  if (jpegBytes.length >= minBytes) return jpegBytes
  if (jpegBytes.length < 2 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return jpegBytes
  }

  let needed = minBytes - jpegBytes.length
  const segments: Uint8Array[] = []

  // Each JPEG COM segment holds at most 65,533 payload bytes (length field includes 2 length bytes)
  while (needed > 0) {
    const payloadLen = Math.min(Math.max(needed - 4, 1), 65531)
    const segLen = payloadLen + 2
    const seg = new Uint8Array(4 + payloadLen)
    seg[0] = 0xff
    seg[1] = 0xfe
    seg[2] = (segLen >> 8) & 0xff
    seg[3] = segLen & 0xff
    seg.fill(0x20, 4) // harmless spaces inside JPEG comment marker
    segments.push(seg)
    needed -= seg.length
  }

  const extraTotal = segments.reduce((acc, s) => acc + s.length, 0)
  const out = new Uint8Array(jpegBytes.length + extraTotal)
  out.set(jpegBytes.subarray(0, 2), 0)
  let offset = 2
  for (const seg of segments) {
    out.set(seg, offset)
    offset += seg.length
  }
  out.set(jpegBytes.subarray(2), offset)
  return out
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/png',
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Canvas encoding returned empty blob'))
        else resolve(blob)
      },
      mimeType,
      quality
    )
  })
}

export async function drawCroppedToCanvas(
  imageUrl: string,
  cropArea: Area | null,
  targetWidth: number,
  targetHeight: number,
  fillWhiteBackground = true
): Promise<HTMLCanvasElement> {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Could not decode image'))
    img.src = imageUrl
  })

  const sx = cropArea ? Math.round(cropArea.x) : 0
  const sy = cropArea ? Math.round(cropArea.y) : 0
  const sw = cropArea ? Math.round(cropArea.width) : img.naturalWidth
  const sh = cropArea ? Math.round(cropArea.height) : img.naturalHeight

  const safeW = Math.min(6000, Math.max(1, Math.round(Number.isFinite(targetWidth) ? targetWidth : 1)))
  const safeH = Math.min(6000, Math.max(1, Math.round(Number.isFinite(targetHeight) ? targetHeight : 1)))

  const canvas = document.createElement('canvas')
  canvas.width = safeW
  canvas.height = safeH

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas context unavailable')

  if (fillWhiteBackground) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  return canvas
}

export interface SolveResult {
  blob: Blob
  sizeKB: number
  qualityUsed: number | null
  padded: boolean
  withinRange: boolean
}

export async function solveJpegWithinKbRange(
  canvas: HTMLCanvasElement,
  minKB: number,
  maxKB: number
): Promise<SolveResult> {
  let low = 0.1
  let high = 0.98
  let bestBlob: Blob | null = null
  let bestQuality = 0.85

  for (let i = 0; i < 8; i++) {
    const mid = (low + high) / 2
    const blob = await canvasToBlob(canvas, 'image/jpeg', mid)
    const sizeKB = blob.size / 1024

    bestBlob = blob
    bestQuality = mid

    if (sizeKB >= minKB && sizeKB <= maxKB) {
      return {
        blob,
        sizeKB,
        qualityUsed: Number(mid.toFixed(2)),
        padded: false,
        withinRange: true,
      }
    }

    if (sizeKB > maxKB) {
      high = mid
    } else {
      low = mid
    }
  }

  // Try the lowest quality if still above maxKB
  if (bestBlob && bestBlob.size / 1024 > maxKB) {
    const minQBlob = await canvasToBlob(canvas, 'image/jpeg', 0.1)
    if (minQBlob.size <= bestBlob.size) {
      bestBlob = minQBlob
      bestQuality = 0.1
    }
  }

  // Try max quality + COM padding if smaller than minKB
  if (bestBlob && bestBlob.size / 1024 < minKB) {
    const maxQBlob = await canvasToBlob(canvas, 'image/jpeg', 0.98)
    bestBlob = maxQBlob
    bestQuality = 0.98

    if (maxQBlob.size / 1024 < minKB) {
      const raw = new Uint8Array(await maxQBlob.arrayBuffer())
      const paddedBytes = padJpegToMinBytes(raw, Math.ceil(minKB * 1024) + 64)
      const paddedBlob = new Blob([paddedBytes as BlobPart], { type: 'image/jpeg' })
      const sizeKB = paddedBlob.size / 1024
      return {
        blob: paddedBlob,
        sizeKB,
        qualityUsed: 0.98,
        padded: true,
        withinRange: sizeKB >= minKB && sizeKB <= maxKB,
      }
    }
  }

  const finalBlob = bestBlob!
  const finalKB = finalBlob.size / 1024
  return {
    blob: finalBlob,
    sizeKB: finalKB,
    qualityUsed: Number(bestQuality.toFixed(2)),
    padded: false,
    withinRange: finalKB >= minKB && finalKB <= maxKB,
  }
}

export async function exportResizedMedia(params: {
  imageUrl: string
  cropArea: Area | null
  targetWidth: number
  targetHeight: number
  minKB: number
  maxKB: number
  format: ExportFormat
}): Promise<SolveResult> {
  const { imageUrl, cropArea, targetWidth, targetHeight, minKB, maxKB, format } = params
  const canvas = await drawCroppedToCanvas(
    imageUrl,
    cropArea,
    targetWidth,
    targetHeight,
    format !== 'image/png'
  )

  if (format === 'image/jpeg') {
    return solveJpegWithinKbRange(canvas, minKB, maxKB)
  }

  if (format === 'image/png') {
    const blob = await canvasToBlob(canvas, 'image/png')
    const sizeKB = blob.size / 1024
    return {
      blob,
      sizeKB,
      qualityUsed: null,
      padded: false,
      withinRange: sizeKB >= minKB && sizeKB <= maxKB,
    }
  }

  // PDF output: embed compressed JPEG sized slightly below maxKB to account for PDF container (~5 KB)
  const buildPdfFromJpeg = async (jBlob: Blob) => {
    const pdfDoc = await PDFDocument.create()
    const jpgBytes = new Uint8Array(await jBlob.arrayBuffer())
    const embedded = await pdfDoc.embedJpg(jpgBytes)
    const page = pdfDoc.addPage([embedded.width, embedded.height])
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: embedded.width,
      height: embedded.height,
    })
    const pdfBytes = await pdfDoc.save()
    return new Blob([pdfBytes as BlobPart], { type: 'application/pdf' })
  }

  const pdfOverheadKB = 5
  const innerMaxKB = Math.max(4, maxKB - pdfOverheadKB)
  const innerMinKB = Math.max(0, minKB - pdfOverheadKB)
  let jpegResult = await solveJpegWithinKbRange(canvas, innerMinKB, innerMaxKB)
  let pdfBlob = await buildPdfFromJpeg(jpegResult.blob)
  let sizeKB = pdfBlob.size / 1024

  if (sizeKB > maxKB && innerMaxKB > 4) {
    const actualOverhead = Math.max(1, Math.ceil(sizeKB - jpegResult.sizeKB) + 1)
    const tighterMax = Math.max(4, maxKB - actualOverhead)
    const tighterMin = Math.max(0, Math.min(innerMinKB, tighterMax - 1))
    jpegResult = await solveJpegWithinKbRange(canvas, tighterMin, tighterMax)
    pdfBlob = await buildPdfFromJpeg(jpegResult.blob)
    sizeKB = pdfBlob.size / 1024
  }

  return {
    blob: pdfBlob,
    sizeKB,
    qualityUsed: jpegResult.qualityUsed,
    padded: false,
    withinRange: sizeKB >= minKB && sizeKB <= maxKB,
  }
}
