export type ConversionGroup = 'pdf' | 'image' | 'document_data'

export interface ConversionProfile {
  id: string
  fromLabel: string
  toLabel: string
  title: string
  description: string
  group: ConversionGroup
  accept: string
  multiple: boolean
  vaultCompatible: boolean
  keywords: string[]
}

export const CONVERSION_PROFILES: ConversionProfile[] = [
  // PDF
  {
    id: 'pdf_to_jpg',
    fromLabel: 'PDF',
    toLabel: 'JPG',
    title: 'PDF to JPG',
    description: 'Convert each PDF page into a high-resolution JPG image',
    group: 'pdf',
    accept: '.pdf,application/pdf',
    multiple: false,
    vaultCompatible: true,
    keywords: ['pdf', 'jpg', 'jpeg', 'image', 'photo', 'page', 'extract'],
  },
  {
    id: 'pdf_to_png',
    fromLabel: 'PDF',
    toLabel: 'PNG',
    title: 'PDF to PNG',
    description: 'Render PDF pages as lossless PNG images',
    group: 'pdf',
    accept: '.pdf,application/pdf',
    multiple: false,
    vaultCompatible: true,
    keywords: ['pdf', 'png', 'image', 'lossless', 'page'],
  },
  {
    id: 'pdf_to_webp',
    fromLabel: 'PDF',
    toLabel: 'WebP',
    title: 'PDF to WebP',
    description: 'Convert PDF pages into compact WebP images',
    group: 'pdf',
    accept: '.pdf,application/pdf',
    multiple: false,
    vaultCompatible: true,
    keywords: ['pdf', 'webp', 'image', 'compress'],
  },
  {
    id: 'merge_pdf',
    fromLabel: 'PDFs',
    toLabel: 'PDF',
    title: 'Merge PDFs',
    description: 'Combine two or more PDF files into one document',
    group: 'pdf',
    accept: '.pdf,application/pdf',
    multiple: true,
    vaultCompatible: true,
    keywords: ['pdf', 'merge', 'combine', 'join', 'pack'],
  },
  {
    id: 'pdf_to_txt',
    fromLabel: 'PDF',
    toLabel: 'TXT',
    title: 'PDF to Text',
    description: 'Extract selectable text from PDF pages into a .txt file',
    group: 'pdf',
    accept: '.pdf,application/pdf',
    multiple: false,
    vaultCompatible: true,
    keywords: ['pdf', 'txt', 'text', 'extract'],
  },

  // Image
  {
    id: 'img_to_pdf',
    fromLabel: 'Image',
    toLabel: 'PDF',
    title: 'Images to PDF',
    description: 'Combine one or more JPG/PNG/WebP images into a single PDF',
    group: 'image',
    accept: 'image/*',
    multiple: true,
    vaultCompatible: true,
    keywords: ['image', 'jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'svg', 'pdf'],
  },
  {
    id: 'png_to_jpg',
    fromLabel: 'PNG',
    toLabel: 'JPG',
    title: 'PNG to JPG',
    description: 'Convert PNG to JPG with clean white background',
    group: 'image',
    accept: '.png,image/png,image/*',
    multiple: true,
    vaultCompatible: true,
    keywords: ['png', 'jpg', 'jpeg', 'convert'],
  },
  {
    id: 'jpg_to_png',
    fromLabel: 'JPG',
    toLabel: 'PNG',
    title: 'JPG to PNG',
    description: 'Convert JPG/JPEG photos to lossless PNG',
    group: 'image',
    accept: '.jpg,.jpeg,image/jpeg,image/*',
    multiple: true,
    vaultCompatible: true,
    keywords: ['jpg', 'jpeg', 'png', 'convert'],
  },
  {
    id: 'img_to_webp',
    fromLabel: 'Image',
    toLabel: 'WebP',
    title: 'Image to WebP',
    description: 'Convert JPG, PNG, GIF, BMP, or SVG to WebP',
    group: 'image',
    accept: 'image/*',
    multiple: true,
    vaultCompatible: true,
    keywords: ['webp', 'jpg', 'png', 'gif', 'bmp', 'svg', 'image'],
  },
  {
    id: 'webp_to_jpg',
    fromLabel: 'WebP',
    toLabel: 'JPG',
    title: 'WebP to JPG',
    description: 'Convert WebP images into standard JPG format',
    group: 'image',
    accept: '.webp,image/webp,image/*',
    multiple: true,
    vaultCompatible: true,
    keywords: ['webp', 'jpg', 'jpeg'],
  },
  {
    id: 'webp_to_png',
    fromLabel: 'WebP',
    toLabel: 'PNG',
    title: 'WebP to PNG',
    description: 'Convert WebP images into PNG format',
    group: 'image',
    accept: '.webp,image/webp,image/*',
    multiple: true,
    vaultCompatible: true,
    keywords: ['webp', 'png'],
  },
  {
    id: 'svg_to_png',
    fromLabel: 'SVG',
    toLabel: 'PNG',
    title: 'SVG to PNG',
    description: 'Rasterize vector SVG graphics into PNG',
    group: 'image',
    accept: '.svg,image/svg+xml',
    multiple: true,
    vaultCompatible: false,
    keywords: ['svg', 'png', 'vector', 'raster'],
  },
  {
    id: 'img_to_ico',
    fromLabel: 'Image',
    toLabel: 'ICO',
    title: 'Image to ICO',
    description: 'Create a 64×64 Windows/browser .ico icon from any image',
    group: 'image',
    accept: 'image/*',
    multiple: false,
    vaultCompatible: true,
    keywords: ['ico', 'favicon', 'icon', 'png', 'jpg'],
  },

  // Text & Data
  {
    id: 'txt_to_pdf',
    fromLabel: 'TXT / MD',
    toLabel: 'PDF',
    title: 'Text / Markdown to PDF',
    description: 'Turn plain text or Markdown notes into a formatted PDF',
    group: 'document_data',
    accept: '.txt,.md,.markdown,.log,.csv,text/plain,text/markdown',
    multiple: false,
    vaultCompatible: false,
    keywords: ['txt', 'text', 'md', 'markdown', 'pdf', 'document'],
  },
  {
    id: 'json_to_csv',
    fromLabel: 'JSON',
    toLabel: 'CSV',
    title: 'JSON to CSV',
    description: 'Convert a JSON array of records into a spreadsheet CSV',
    group: 'document_data',
    accept: '.json,application/json',
    multiple: false,
    vaultCompatible: false,
    keywords: ['json', 'csv', 'excel', 'spreadsheet', 'data'],
  },
  {
    id: 'csv_to_json',
    fromLabel: 'CSV',
    toLabel: 'JSON',
    title: 'CSV to JSON',
    description: 'Parse a CSV spreadsheet into structured JSON',
    group: 'document_data',
    accept: '.csv,text/csv',
    multiple: false,
    vaultCompatible: false,
    keywords: ['csv', 'json', 'excel', 'spreadsheet', 'data'],
  },
  {
    id: 'md_to_html',
    fromLabel: 'Markdown',
    toLabel: 'HTML',
    title: 'Markdown to HTML',
    description: 'Compile a .md file into a standalone styled HTML page',
    group: 'document_data',
    accept: '.md,.markdown,text/markdown,text/plain',
    multiple: false,
    vaultCompatible: false,
    keywords: ['md', 'markdown', 'html', 'web'],
  },
  {
    id: 'html_to_txt',
    fromLabel: 'HTML',
    toLabel: 'TXT',
    title: 'HTML to Text',
    description: 'Strip HTML tags and scripts into clean plain text',
    group: 'document_data',
    accept: '.html,.htm,text/html',
    multiple: false,
    vaultCompatible: false,
    keywords: ['html', 'txt', 'text', 'strip'],
  },
]

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function jsonToCsv(jsonText: string): string {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('Invalid JSON format. Check brackets, quotes, and commas.')
  }

  if (parsed === null || typeof parsed !== 'object') {
    throw new Error('Provide a non-empty JSON object or array of records.')
  }

  const rows: Record<string, unknown>[] = Array.isArray(parsed)
    ? parsed.map((r) => (r && typeof r === 'object' ? (r as Record<string, unknown>) : { value: r }))
    : [parsed as Record<string, unknown>]

  if (rows.length === 0) {
    throw new Error('JSON array is empty — nothing to export to CSV.')
  }

  const headers: string[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key)
        headers.push(key)
      }
    }
  }

  if (headers.length === 0) {
    throw new Error('JSON object has no fields to convert.')
  }

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
  ]
  return lines.join('\r\n')
}

export function csvToJson(csvText: string): string {
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ''
  let inQuotes = false

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i]
    const next = csvText[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentCell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      currentRow.push(currentCell)
      currentCell = ''
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell)
      rows.push(currentRow)
      currentRow = []
      currentCell = ''
      i++
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell)
      rows.push(currentRow)
      currentRow = []
      currentCell = ''
    } else {
      currentCell += ch
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell)
    rows.push(currentRow)
  }

  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''))
  if (nonEmpty.length < 2) {
    throw new Error('CSV appears empty or contains no data rows.')
  }

  const headers = nonEmpty[0].map((h, idx) => h.trim() || `col_${idx + 1}`)
  const records = nonEmpty.slice(1).map((r) => {
    const obj: Record<string, string> = {}
    headers.forEach((h, idx) => {
      obj[h] = r[idx] ?? ''
    })
    return obj
  })

  return JSON.stringify(records, null, 2)
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function markdownToHtml(md: string, title = 'Converted Document'): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let inList = false

  const formatInline = (text: string) =>
    escapeHtml(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      if (inList) {
        out.push('</ul>')
        inList = false
      }
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (heading) {
      if (inList) {
        out.push('</ul>')
        inList = false
      }
      const lvl = heading[1].length
      out.push(`<h${lvl}>${formatInline(heading[2])}</h${lvl}>`)
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) {
        out.push('<ul>')
        inList = true
      }
      out.push(`<li>${formatInline(trimmed.replace(/^[-*]\s+/, ''))}</li>`)
    } else {
      if (inList) {
        out.push('</ul>')
        inList = false
      }
      out.push(`<p>${formatInline(trimmed)}</p>`)
    }
  }
  if (inList) out.push('</ul>')

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>body{font-family:system-ui,sans-serif;max-width:740px;margin:40px auto;padding:0 20px;line-height:1.6;color:#0f172a}code{background:#f1f5f9;padding:2px 6px;border-radius:4px}</style>
</head>
<body>
${out.join('\n')}
</body>
</html>`
}

export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Wraps a square PNG buffer inside a standard Windows/browser .ico container. */
export function buildIcoFromPngBytes(pngBytes: Uint8Array, sizePx = 64): Uint8Array {
  const headerSize = 6
  const dirEntrySize = 16
  const out = new Uint8Array(headerSize + dirEntrySize + pngBytes.length)
  const view = new DataView(out.buffer)

  // ICONDIR
  view.setUint16(0, 0, true) // reserved
  view.setUint16(2, 1, true) // type = 1 (ICO)
  view.setUint16(4, 1, true) // count = 1 image

  // ICONDIRENTRY
  const dimByte = sizePx >= 256 ? 0 : sizePx
  out[6] = dimByte
  out[7] = dimByte
  out[8] = 0 // palette count
  out[9] = 0 // reserved
  view.setUint16(10, 1, true) // color planes
  view.setUint16(12, 32, true) // bits per pixel
  view.setUint32(14, pngBytes.length, true) // size of PNG data
  view.setUint32(18, headerSize + dirEntrySize, true) // offset

  out.set(pngBytes, headerSize + dirEntrySize)
  return out
}
