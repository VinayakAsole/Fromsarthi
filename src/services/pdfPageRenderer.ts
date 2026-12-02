import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export interface RenderedPdfPage {
  imageBlob: Blob
  numPages: number
  width: number
  height: number
}

export async function renderPdfPageToBlob(
  pdfBlob: Blob,
  pageNumber = 1,
  scale = 2
): Promise<RenderedPdfPage> {
  const bytes = new Uint8Array(await pdfBlob.arrayBuffer())
  const loadingTask = pdfjsLib.getDocument({ data: bytes })
  try {
    const pdf = await loadingTask.promise
    const safePage = Math.min(Math.max(1, pageNumber), pdf.numPages)
    const page = await pdf.getPage(safePage)
    const viewport = page.getViewport({ scale })

    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas unavailable')

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    await page.render({ canvasContext: ctx, canvas, viewport }).promise

    const imageBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (!b) reject(new Error('Failed to render PDF page'))
        else resolve(b)
      }, 'image/png')
    })

    return {
      imageBlob,
      numPages: pdf.numPages,
      width: canvas.width,
      height: canvas.height,
    }
  } finally {
    await loadingTask.destroy()
  }
}
