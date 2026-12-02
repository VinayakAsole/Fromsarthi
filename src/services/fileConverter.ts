import JSZip from 'jszip'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {
  buildIcoFromPngBytes,
  csvToJson,
  htmlToText,
  jsonToCsv,
  markdownToHtml,
} from './converterPure'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export interface ConvertedOutputFile {
  name: string
  blob: Blob
  mimeType: string
  sizeKB: number
  isImage: boolean
}

export interface ConversionRunResult {
  files: ConvertedOutputFile[]
  zipBlob?: Blob
  zipName?: string
}

export interface ConversionOptions {
  scale?: number // 1, 1.5, 2 for PDF -> Image
  quality?: number // 0.5 - 0.95 for lossy image formats
  onProgress?: (msg: string) => void
}

function stripExt(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

function blobToCanvas(blob: Blob, fillWhite = false, targetSquareSize?: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const w = targetSquareSize ?? (img.naturalWidth || 800)
      const h = targetSquareSize ?? (img.naturalHeight || 800)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, w)
      canvas.height = Math.max(1, h)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Canvas context unavailable'))
        return
      }
      if (fillWhite) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not decode source image'))
    }
    img.src = url
  })
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) reject(new Error(`Browser could not encode ${mimeType}`))
        else resolve(b)
      },
      mimeType,
      quality
    )
  })
}

async function renderPdfToImages(
  file: Blob,
  baseName: string,
  targetMime: 'image/jpeg' | 'image/png' | 'image/webp',
  ext: string,
  options: ConversionOptions
): Promise<ConvertedOutputFile[]> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjsLib.getDocument({ data: bytes })
  const scale = options.scale ?? 2
  const quality = options.quality ?? 0.92
  const outputs: ConvertedOutputFile[] = []

  try {
    let pdf
    try {
      pdf = await loadingTask.promise
    } catch {
      throw new Error('Invalid or corrupted PDF file.')
    }
    for (let p = 1; p <= pdf.numPages; p++) {
      options.onProgress?.(`Rendering page ${p} of ${pdf.numPages}...`)
      const page = await pdf.getPage(p)
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('2D canvas unavailable')

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      await page.render({ canvasContext: ctx, canvas, viewport }).promise
      const outBlob = await canvasToBlob(
        canvas,
        targetMime,
        targetMime === 'image/png' ? undefined : quality
      )
      const suffix = pdf.numPages > 1 ? `_page-${p}` : ''
      outputs.push({
        name: `${baseName}${suffix}.${ext}`,
        blob: outBlob,
        mimeType: targetMime,
        sizeKB: outBlob.size / 1024,
        isImage: true,
      })
    }

    return outputs
  } finally {
    await loadingTask.destroy()
  }
}

async function extractPdfText(file: Blob, baseName: string, options: ConversionOptions): Promise<ConvertedOutputFile[]> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjsLib.getDocument({ data: bytes })
  const chunks: string[] = []

  try {
    let pdf
    try {
      pdf = await loadingTask.promise
    } catch {
      throw new Error('Invalid or corrupted PDF file.')
    }
    for (let p = 1; p <= pdf.numPages; p++) {
      options.onProgress?.(`Reading text on page ${p} of ${pdf.numPages}...`)
      const page = await pdf.getPage(p)
      const content = await page.getTextContent()
      const line = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
      chunks.push(`--- Page ${p} ---\n${line}`)
    }

    const textBlob = new Blob([chunks.join('\n\n')], { type: 'text/plain;charset=utf-8' })
    return [
      {
        name: `${baseName}.txt`,
        blob: textBlob,
        mimeType: 'text/plain',
        sizeKB: textBlob.size / 1024,
        isImage: false,
      },
    ]
  } finally {
    await loadingTask.destroy()
  }
}

async function imagesToPdf(
  inputs: { name: string; blob: Blob }[],
  options: ConversionOptions
): Promise<ConvertedOutputFile[]> {
  const pdfDoc = await PDFDocument.create()

  for (let i = 0; i < inputs.length; i++) {
    options.onProgress?.(`Embedding image ${i + 1} of ${inputs.length}...`)
    const item = inputs[i]
    const isPng = item.blob.type === 'image/png'
    const isJpg = item.blob.type === 'image/jpeg'

    let imgBytes: Uint8Array
    let embedded

    if (isPng) {
      imgBytes = new Uint8Array(await item.blob.arrayBuffer())
      embedded = await pdfDoc.embedPng(imgBytes)
    } else if (isJpg) {
      imgBytes = new Uint8Array(await item.blob.arrayBuffer())
      embedded = await pdfDoc.embedJpg(imgBytes)
    } else {
      const canvas = await blobToCanvas(item.blob, true)
      const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.92)
      imgBytes = new Uint8Array(await jpgBlob.arrayBuffer())
      embedded = await pdfDoc.embedJpg(imgBytes)
    }

    const page = pdfDoc.addPage([embedded.width, embedded.height])
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: embedded.width,
      height: embedded.height,
    })
  }

  const pdfBytes = await pdfDoc.save()
  const outBlob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' })
  const baseName = stripExt(inputs[0].name)
  return [
    {
      name: inputs.length > 1 ? `${baseName}_combined.pdf` : `${baseName}.pdf`,
      blob: outBlob,
      mimeType: 'application/pdf',
      sizeKB: outBlob.size / 1024,
      isImage: false,
    },
  ]
}

async function mergePdfs(
  inputs: { name: string; blob: Blob }[],
  options: ConversionOptions
): Promise<ConvertedOutputFile[]> {
  if (inputs.length < 2) {
    throw new Error('Select at least 2 PDF files to merge.')
  }
  const merged = await PDFDocument.create()
  for (let i = 0; i < inputs.length; i++) {
    options.onProgress?.(`Merging PDF ${i + 1} of ${inputs.length}...`)
    const bytes = new Uint8Array(await inputs[i].blob.arrayBuffer())
    const src = await PDFDocument.load(bytes)
    const pages = await merged.copyPages(src, src.getPageIndices())
    pages.forEach((p) => merged.addPage(p))
  }
  const pdfBytes = await merged.save()
  const outBlob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' })
  return [
    {
      name: `${stripExt(inputs[0].name)}_merged.pdf`,
      blob: outBlob,
      mimeType: 'application/pdf',
      sizeKB: outBlob.size / 1024,
      isImage: false,
    },
  ]
}

function wrapParagraphs(
  raw: string,
  measureWidth: (s: string) => number,
  maxWidth: number
): string[] {
  const wrappedLines: string[] = []
  for (const paragraph of raw.replace(/\r\n/g, '\n').split('\n')) {
    if (!paragraph.trim()) {
      wrappedLines.push('')
      continue
    }
    let current = ''
    for (const word of paragraph.split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word
      if (measureWidth(candidate) <= maxWidth) {
        current = candidate
      } else {
        if (current) wrappedLines.push(current)
        if (measureWidth(word) <= maxWidth) {
          current = word
        } else {
          // Break single oversized token to prevent horizontal overflow
          let slice = ''
          for (const ch of word) {
            if (slice && measureWidth(slice + ch) > maxWidth) {
              wrappedLines.push(slice)
              slice = ch
            } else {
              slice += ch
            }
          }
          current = slice
        }
      }
    }
    if (current) wrappedLines.push(current)
  }
  return wrappedLines
}

async function textToPdf(file: Blob, baseName: string): Promise<ConvertedOutputFile[]> {
  const raw = await file.text()
  const pdfDoc = await PDFDocument.create()
  const pageWidth = 595.28 // A4
  const pageHeight = 841.89
  const margin = 48
  const fontSize = 11
  const lineHeight = 16
  const maxWidth = pageWidth - margin * 2

  const hasNonWinAnsi = /[^\x20-\x7E\xA0-\xFF\r\n\t]/.test(raw)

  if (!hasNonWinAnsi) {
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
    const wrappedLines = wrapParagraphs(
      raw,
      (s) => font.widthOfTextAtSize(s, fontSize),
      maxWidth
    )

    let page = pdfDoc.addPage([pageWidth, pageHeight])
    let y = pageHeight - margin

    for (const line of wrappedLines) {
      if (y < margin + lineHeight) {
        page = pdfDoc.addPage([pageWidth, pageHeight])
        y = pageHeight - margin
      }
      if (line) {
        page.drawText(line, {
          x: margin,
          y,
          size: fontSize,
          font,
          color: rgb(0.06, 0.09, 0.16),
        })
      }
      y -= lineHeight
    }
  } else {
    // Render Unicode / Devanagari scripts cleanly via Canvas to avoid WinAnsi encoding crash
    const scale = 2
    const canvasW = Math.round(pageWidth * scale)
    const canvasH = Math.round(pageHeight * scale)
    const scaledMargin = margin * scale
    const scaledFontSize = fontSize * scale
    const scaledLineH = lineHeight * scale
    const scaledMaxW = maxWidth * scale

    const measureCanvas = document.createElement('canvas')
    const measureCtx = measureCanvas.getContext('2d')
    if (!measureCtx) throw new Error('2D canvas unavailable')
    const fontSpec = `${scaledFontSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif`
    measureCtx.font = fontSpec

    const wrappedLines = wrapParagraphs(
      raw,
      (s) => measureCtx.measureText(s).width,
      scaledMaxW
    )

    const linesPerPage = Math.max(1, Math.floor((canvasH - scaledMargin * 2) / scaledLineH))
    const totalPages = Math.max(1, Math.ceil(wrappedLines.length / linesPerPage))

    for (let p = 0; p < totalPages; p++) {
      const canvas = document.createElement('canvas')
      canvas.width = canvasW
      canvas.height = canvasH
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvasW, canvasH)
      ctx.fillStyle = '#0f172a'
      ctx.font = fontSpec
      ctx.textBaseline = 'top'

      const chunk = wrappedLines.slice(p * linesPerPage, (p + 1) * linesPerPage)
      chunk.forEach((line, idx) => {
        if (line) ctx.fillText(line, scaledMargin, scaledMargin + idx * scaledLineH)
      })

      const pngBlob = await canvasToBlob(canvas, 'image/png')
      const embedded = await pdfDoc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()))
      const page = pdfDoc.addPage([pageWidth, pageHeight])
      page.drawImage(embedded, { x: 0, y: 0, width: pageWidth, height: pageHeight })
    }
  }

  const pdfBytes = await pdfDoc.save()
  const outBlob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' })
  return [
    {
      name: `${baseName}.pdf`,
      blob: outBlob,
      mimeType: 'application/pdf',
      sizeKB: outBlob.size / 1024,
      isImage: false,
    },
  ]
}

async function convertRasterImage(
  inputs: { name: string; blob: Blob }[],
  targetMime: 'image/jpeg' | 'image/png' | 'image/webp',
  ext: string,
  quality: number,
  options: ConversionOptions
): Promise<ConvertedOutputFile[]> {
  const out: ConvertedOutputFile[] = []
  for (let i = 0; i < inputs.length; i++) {
    options.onProgress?.(`Converting image ${i + 1} of ${inputs.length}...`)
    const canvas = await blobToCanvas(inputs[i].blob, targetMime === 'image/jpeg')
    const blob = await canvasToBlob(
      canvas,
      targetMime,
      targetMime === 'image/png' ? undefined : quality
    )
    out.push({
      name: `${stripExt(inputs[i].name)}.${ext}`,
      blob,
      mimeType: targetMime,
      sizeKB: blob.size / 1024,
      isImage: true,
    })
  }
  return out
}

export async function runFileConversion(
  profileId: string,
  inputs: { name: string; blob: Blob }[],
  options: ConversionOptions = {}
): Promise<ConversionRunResult> {
  if (inputs.length === 0) {
    throw new Error('Select or upload at least one file to convert.')
  }

  const first = inputs[0]
  const baseName = stripExt(first.name)
  const quality = options.quality ?? 0.92
  let files: ConvertedOutputFile[] = []

  switch (profileId) {
    case 'pdf_to_jpg':
      files = await renderPdfToImages(first.blob, baseName, 'image/jpeg', 'jpg', options)
      break
    case 'pdf_to_png':
      files = await renderPdfToImages(first.blob, baseName, 'image/png', 'png', options)
      break
    case 'pdf_to_webp':
      files = await renderPdfToImages(first.blob, baseName, 'image/webp', 'webp', options)
      break
    case 'pdf_to_txt':
      files = await extractPdfText(first.blob, baseName, options)
      break
    case 'merge_pdf':
      files = await mergePdfs(inputs, options)
      break
    case 'img_to_pdf':
      files = await imagesToPdf(inputs, options)
      break
    case 'png_to_jpg':
    case 'webp_to_jpg':
      files = await convertRasterImage(inputs, 'image/jpeg', 'jpg', quality, options)
      break
    case 'jpg_to_png':
    case 'webp_to_png':
    case 'svg_to_png':
      files = await convertRasterImage(inputs, 'image/png', 'png', quality, options)
      break
    case 'img_to_webp':
      files = await convertRasterImage(inputs, 'image/webp', 'webp', quality, options)
      break
    case 'img_to_ico': {
      const canvas = await blobToCanvas(first.blob, false, 64)
      const pngBlob = await canvasToBlob(canvas, 'image/png')
      const pngBytes = new Uint8Array(await pngBlob.arrayBuffer())
      const icoBytes = buildIcoFromPngBytes(pngBytes, 64)
      const icoBlob = new Blob([icoBytes as BlobPart], { type: 'image/x-icon' })
      files = [
        {
          name: `${baseName}.ico`,
          blob: icoBlob,
          mimeType: 'image/x-icon',
          sizeKB: icoBlob.size / 1024,
          isImage: false,
        },
      ]
      break
    }
    case 'txt_to_pdf':
      files = await textToPdf(first.blob, baseName)
      break
    case 'json_to_csv': {
      const csv = jsonToCsv(await first.blob.text())
      const b = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      files = [{ name: `${baseName}.csv`, blob: b, mimeType: 'text/csv', sizeKB: b.size / 1024, isImage: false }]
      break
    }
    case 'csv_to_json': {
      const json = csvToJson(await first.blob.text())
      const b = new Blob([json], { type: 'application/json;charset=utf-8' })
      files = [{ name: `${baseName}.json`, blob: b, mimeType: 'application/json', sizeKB: b.size / 1024, isImage: false }]
      break
    }
    case 'md_to_html': {
      const html = markdownToHtml(await first.blob.text(), baseName)
      const b = new Blob([html], { type: 'text/html;charset=utf-8' })
      files = [{ name: `${baseName}.html`, blob: b, mimeType: 'text/html', sizeKB: b.size / 1024, isImage: false }]
      break
    }
    case 'html_to_txt': {
      const txt = htmlToText(await first.blob.text())
      const b = new Blob([txt], { type: 'text/plain;charset=utf-8' })
      files = [{ name: `${baseName}.txt`, blob: b, mimeType: 'text/plain', sizeKB: b.size / 1024, isImage: false }]
      break
    }
    default:
      throw new Error('Unsupported conversion type')
  }

  let zipBlob: Blob | undefined
  let zipName: string | undefined
  if (files.length > 1) {
    const zip = new JSZip()
    for (const f of files) {
      zip.file(f.name, f.blob)
    }
    zipBlob = await zip.generateAsync({ type: 'blob' })
    zipName = `${baseName}_converted.zip`
  }

  return { files, zipBlob, zipName }
}
