import { useEffect, useState } from 'react'

export function useBlobUrl(
  blob: Blob | null | undefined,
  mimeType?: string
): string | null {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!blob || !mimeType?.startsWith('image/')) {
      const id = requestAnimationFrame(() => setUrl(null))
      return () => cancelAnimationFrame(id)
    }
    const objectUrl = URL.createObjectURL(blob)
    const id = requestAnimationFrame(() => setUrl(objectUrl))
    return () => {
      cancelAnimationFrame(id)
      URL.revokeObjectURL(objectUrl)
    }
  }, [blob, mimeType])

  return url
}
