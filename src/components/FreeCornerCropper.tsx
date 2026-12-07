import { useCallback, useEffect, useRef, useState } from 'react'
import type { Area } from 'react-easy-crop'

export interface NormBox {
  x: number
  y: number
  w: number
  h: number
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'

interface DragState {
  handle: DragHandle
  startX: number
  startY: number
  startBox: NormBox
  imgWidth: number
  imgHeight: number
}

interface FreeCornerCropperProps {
  imageUrl: string
  onCropComplete: (areaPixels: Area) => void
  resetNonce?: number
  presetBox?: NormBox
  presetNonce?: number
  imageFilter?: string
}

const MIN_NORM_SIZE = 0.06

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val))
}

function toAreaPixels(box: NormBox, naturalW: number, naturalH: number): Area {
  const safeW = Math.max(1, naturalW)
  const safeH = Math.max(1, naturalH)
  return {
    x: Math.round(box.x * safeW),
    y: Math.round(box.y * safeH),
    width: Math.max(1, Math.round(box.w * safeW)),
    height: Math.max(1, Math.round(box.h * safeH)),
  }
}

export function FreeCornerCropper({
  imageUrl,
  onCropComplete,
  resetNonce = 0,
  presetBox,
  presetNonce = 0,
  imageFilter,
}: FreeCornerCropperProps) {
  const imgRef = useRef<HTMLImageElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const [box, setBox] = useState<NormBox>(
    () => presetBox ?? { x: 0.08, y: 0.08, w: 0.84, h: 0.84 }
  )
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null)

  const emitArea = useCallback(
    (nextBox: NormBox, nat: { w: number; h: number } | null) => {
      if (!nat) return
      onCropComplete(toAreaPixels(nextBox, nat.w, nat.h))
    },
    [onCropComplete]
  )

  useEffect(() => {
    if (resetNonce === 0) return
    const full: NormBox = { x: 0, y: 0, w: 1, h: 1 }
    const id = requestAnimationFrame(() => {
      setBox(full)
      emitArea(full, naturalSize)
    })
    return () => cancelAnimationFrame(id)
  }, [resetNonce, naturalSize, emitArea])

  useEffect(() => {
    if (!presetBox || presetNonce === 0) return
    const id = requestAnimationFrame(() => {
      setBox(presetBox)
      emitArea(presetBox, naturalSize)
    })
    return () => cancelAnimationFrame(id)
  }, [presetBox, presetNonce, naturalSize, emitArea])

  const startDrag = (handle: DragHandle, e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const imgEl = imgRef.current
    if (!imgEl) return
    const rect = imgEl.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startBox: { ...box },
      imgWidth: rect.width,
      imgHeight: rect.height,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const dx = (e.clientX - drag.startX) / drag.imgWidth
    const dy = (e.clientY - drag.startY) / drag.imgHeight
    const b = drag.startBox
    let { x, y, w, h } = b

    if (drag.handle === 'move') {
      x = clamp(b.x + dx, 0, 1 - b.w)
      y = clamp(b.y + dy, 0, 1 - b.h)
    } else {
      const rightEdge = b.x + b.w
      const bottomEdge = b.y + b.h

      if (drag.handle.includes('w')) {
        const nextX = clamp(b.x + dx, 0, rightEdge - MIN_NORM_SIZE)
        w = rightEdge - nextX
        x = nextX
      }
      if (drag.handle.includes('e')) {
        w = clamp(b.w + dx, MIN_NORM_SIZE, 1 - b.x)
      }
      if (drag.handle.includes('n')) {
        const nextY = clamp(b.y + dy, 0, bottomEdge - MIN_NORM_SIZE)
        h = bottomEdge - nextY
        y = nextY
      }
      if (drag.handle.includes('s')) {
        h = clamp(b.h + dy, MIN_NORM_SIZE, 1 - b.y)
      }
    }

    const nextBox = { x, y, w, h }
    setBox(nextBox)
    emitArea(nextBox, naturalSize)
  }

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return
    dragRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  return (
    <div
      data-testid="cropper"
      className="relative w-full h-full flex items-center justify-center p-3 select-none overflow-hidden"
    >
      <div className="relative inline-flex max-w-full max-h-full items-center justify-center">
        <img
          ref={imgRef}
          src={imageUrl}
          alt="Crop source"
          draggable={false}
          onLoad={(e) => {
            const nat = {
              w: e.currentTarget.naturalWidth,
              h: e.currentTarget.naturalHeight,
            }
            setNaturalSize(nat)
            emitArea(box, nat)
          }}
          className="block max-w-full max-h-[236px] sm:max-h-[316px] w-auto h-auto object-contain pointer-events-none"
          style={imageFilter ? { filter: imageFilter } : undefined}
        />

        {/* Flexible interactive crop box */}
        <div
          role="application"
          aria-label="Free corner crop selection"
          onPointerDown={(e) => startDrag('move', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="absolute cursor-move border-2"
          style={{
            left: `${box.x * 100}%`,
            top: `${box.y * 100}%`,
            width: `${box.w * 100}%`,
            height: `${box.h * 100}%`,
            borderColor: '#38bdf8',
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.56)',
            touchAction: 'none',
          }}
        >
          {/* Rule-of-thirds guides */}
          <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div
                key={idx}
                className="border border-white/20"
              />
            ))}
          </div>

          {/* 4 Corner Handles (large touch targets) */}
          {(
            [
              { id: 'nw', pos: '-top-3 -left-3 cursor-nwse-resize', dot: 'top-1.5 left-1.5' },
              { id: 'ne', pos: '-top-3 -right-3 cursor-nesw-resize', dot: 'top-1.5 right-1.5' },
              { id: 'sw', pos: '-bottom-3 -left-3 cursor-nesw-resize', dot: 'bottom-1.5 left-1.5' },
              { id: 'se', pos: '-bottom-3 -right-3 cursor-nwse-resize', dot: 'bottom-1.5 right-1.5' },
            ] as const
          ).map((c) => (
            <div
              key={c.id}
              onPointerDown={(e) => startDrag(c.id, e)}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className={`absolute w-7 h-7 flex items-center justify-center z-20 ${c.pos}`}
              style={{ touchAction: 'none' }}
            >
              <span
                className={`absolute w-3.5 h-3.5 rounded-full border-2 bg-white shadow ${c.dot}`}
                style={{ borderColor: '#0284c7' }}
              />
            </div>
          ))}

          {/* 4 Edge Handles */}
          <div
            onPointerDown={(e) => startDrag('n', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-10 h-5 flex items-center justify-center cursor-ns-resize z-10"
            style={{ touchAction: 'none' }}
          >
            <span className="w-6 h-1 rounded-full bg-white shadow border border-sky-600" />
          </div>
          <div
            onPointerDown={(e) => startDrag('s', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 w-10 h-5 flex items-center justify-center cursor-ns-resize z-10"
            style={{ touchAction: 'none' }}
          >
            <span className="w-6 h-1 rounded-full bg-white shadow border border-sky-600" />
          </div>
          <div
            onPointerDown={(e) => startDrag('w', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="absolute top-1/2 -translate-y-1/2 -left-2.5 w-5 h-10 flex items-center justify-center cursor-ew-resize z-10"
            style={{ touchAction: 'none' }}
          >
            <span className="w-1 h-6 rounded-full bg-white shadow border border-sky-600" />
          </div>
          <div
            onPointerDown={(e) => startDrag('e', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="absolute top-1/2 -translate-y-1/2 -right-2.5 w-5 h-10 flex items-center justify-center cursor-ew-resize z-10"
            style={{ touchAction: 'none' }}
          >
            <span className="w-1 h-6 rounded-full bg-white shadow border border-sky-600" />
          </div>
        </div>
      </div>
    </div>
  )
}
