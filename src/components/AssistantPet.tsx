import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Trash2, Upload } from 'lucide-react'

export type PetMood =
  | 'idle'
  | 'happy'
  | 'thinking'
  | 'listening'
  | 'alert'
  | 'yawning'
  | 'sleepy'
  | 'angry'

export interface CopyBurstTarget {
  x: number
  y: number
  nonce: number
}

interface AssistantPetProps {
  externalMood: 'auto' | 'listening' | 'thinking' | 'happy' | 'alert'
  alertMessage: string | null
  isWatchingInput: boolean
  isSpeaking: boolean
  askBurstNonce: number
  copyBurst: CopyBurstTarget | null
  deadlineTips: string[]
  stageRef: React.RefObject<HTMLDivElement | null>
  inputFormRef: React.RefObject<HTMLFormElement | null>
  askButtonRef: React.RefObject<HTMLButtonElement | null>
  quickPromptsRef: React.RefObject<HTMLDivElement | null>
  onGoToVault?: () => void
  onShortcutUploadDoc?: () => void
  onShortcutCheckExpired?: () => void
  onShortcutClearChat?: () => void
}

interface Pos {
  x: number
  y: number
}

const EMOTION_INTERVAL_MS = 10_000
const INACTIVITY_YAWN_MS = 10_000
const YAWN_DURATION_MS = 1_100
const PET_FOOT_OFFSET_Y = 58

const CONFETTI_PIECES = [
  { char: '✦', color: '#38bdf8', cx: '-26px', delay: '0s' },
  { char: '★', color: '#facc15', cx: '-12px', delay: '0.06s' },
  { char: '●', color: '#4ade80', cx: '0px', delay: '0.03s' },
  { char: '♪', color: '#fb7185', cx: '14px', delay: '0.08s' },
  { char: '✦', color: '#a855f7', cx: '26px', delay: '0.04s' },
]

function clampPos(x: number, y: number): Pos {
  if (typeof window === 'undefined') return { x: 24, y: 120 }
  const maxX = Math.max(24, window.innerWidth - 96)
  const maxY = Math.max(84, window.innerHeight - 135)
  return {
    x: Math.min(maxX, Math.max(16, Math.round(x))),
    y: Math.min(maxY, Math.max(64, Math.round(y))),
  }
}

function getPerchCandidates(
  stageEl: HTMLDivElement | null,
  inputEl: HTMLFormElement | null,
  quickEl: HTMLDivElement | null
): DOMRect[] {
  if (typeof window === 'undefined') return []
  const candidates: DOMRect[] = []
  if (inputEl) candidates.push(inputEl.getBoundingClientRect())
  if (quickEl) {
    quickEl.querySelectorAll('button').forEach((btn) => {
      candidates.push(btn.getBoundingClientRect())
    })
  }
  if (stageEl) {
    stageEl.querySelectorAll('.rounded-2xl').forEach((card) => {
      candidates.push(card.getBoundingClientRect())
    })
  }
  return candidates.filter(
    (r) =>
      r.width >= 90 &&
      r.top >= 88 &&
      r.top <= window.innerHeight - 85 &&
      r.right > 40 &&
      r.left < window.innerWidth - 40
  )
}

function pickCardEdgePerch(
  stageEl: HTMLDivElement | null,
  inputEl: HTMLFormElement | null,
  quickEl: HTMLDivElement | null
): Pos {
  const rects = getPerchCandidates(stageEl, inputEl, quickEl)
  if (rects.length > 0) {
    const rect = rects[Math.floor(Math.random() * rects.length)]
    const minX = rect.left + 10
    const maxX = Math.max(minX, rect.right - 74)
    const x = minX + Math.random() * (maxX - minX)
    return clampPos(x, rect.top - PET_FOOT_OFFSET_Y)
  }
  if (typeof window === 'undefined') return { x: 40, y: 140 }
  return clampPos(
    24 + Math.random() * Math.max(40, window.innerWidth - 130),
    window.innerHeight - 135
  )
}

const CALM_ROAM_MOODS: PetMood[] = ['idle', 'idle', 'happy']

export function AssistantPet({
  externalMood,
  alertMessage,
  isWatchingInput,
  isSpeaking,
  askBurstNonce,
  copyBurst,
  deadlineTips,
  stageRef,
  inputFormRef,
  askButtonRef,
  quickPromptsRef,
  onGoToVault,
  onShortcutUploadDoc,
  onShortcutCheckExpired,
  onShortcutClearChat,
}: AssistantPetProps) {
  const [pos, setPos] = useState<Pos>(() =>
    typeof window !== 'undefined'
      ? clampPos(window.innerWidth - 120, 140)
      : { x: 220, y: 140 }
  )
  const [facingLeft, setFacingLeft] = useState(false)
  const [fastMove, setFastMove] = useState(false)
  const [roamMood, setRoamMood] = useState<PetMood>('idle')
  const [replyMoodActive, setReplyMoodActive] = useState(false)
  const [sleepPhase, setSleepPhase] = useState<'awake' | 'yawning' | 'sleeping'>('awake')
  const [headbutting, setHeadbutting] = useState(false)
  const [copyCelebrating, setCopyCelebrating] = useState(false)
  const [shortcutMenuOpen, setShortcutMenuOpen] = useState(false)
  const [activeDeadlineTip, setActiveDeadlineTip] = useState<string | null>(null)
  const [tapMood, setTapMood] = useState<PetMood | null>(null)
  const [dismissedAlertNonce, setDismissedAlertNonce] = useState<number>(0)
  const [dragging, setDragging] = useState(false)

  const pokeCountRef = useRef(0)
  const lastTapTimeRef = useRef(0)
  const pokeResetTimerRef = useRef<number | null>(null)
  const singleTapTimerRef = useRef<number | null>(null)
  const yawnTimerRef = useRef<number | null>(null)
  const bedTimerRef = useRef<number | null>(null)
  const deadlineIndexRef = useRef(0)
  const mountedPerchRef = useRef(false)
  const dragOffsetRef = useRef<{
    dx: number
    dy: number
    startX: number
    startY: number
    moved: boolean
  } | null>(null)
  const lastAskNonceRef = useRef(askBurstNonce)
  const lastCopyNonceRef = useRef(copyBurst?.nonce ?? 0)
  const prevAlertMsgRef = useRef<string | null>(null)
  const [alertNonce, setAlertNonce] = useState(0)

  const moveTo = useCallback((next: Pos, quick = false) => {
    setFastMove(quick)
    setPos((prev) => {
      if (Math.abs(next.x - prev.x) > 8) {
        setFacingLeft(next.x < prev.x)
      }
      return next
    })
  }, [])

  // Initial perch right on top edge of Ask card on mount
  useEffect(() => {
    if (mountedPerchRef.current) return
    mountedPerchRef.current = true
    const frame = requestAnimationFrame(() => {
      const rect = inputFormRef.current?.getBoundingClientRect()
      if (rect && rect.top >= 80) {
        moveTo(clampPos(rect.right - 135, rect.top - PET_FOOT_OFFSET_Y), true)
      } else {
        moveTo(
          pickCardEdgePerch(
            stageRef.current,
            inputFormRef.current,
            quickPromptsRef.current
          ),
          true
        )
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [inputFormRef, quickPromptsRef, stageRef, moveTo])

  // Copy Celebration Confetti / High-Five when user taps Copy on an answer
  useEffect(() => {
    if (!copyBurst || copyBurst.nonce === lastCopyNonceRef.current) return
    lastCopyNonceRef.current = copyBurst.nonce

    const frame = requestAnimationFrame(() => {
      setSleepPhase('awake')
      setShortcutMenuOpen(false)
      moveTo(clampPos(copyBurst.x - 28, copyBurst.y - PET_FOOT_OFFSET_Y), true)
      setCopyCelebrating(true)
    })

    const timer = window.setTimeout(() => {
      setCopyCelebrating(false)
      setFastMove(false)
    }, 2600)

    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [copyBurst, moveTo])

  // Deadline Reminders: occasionally show a friendly mini speech tip when expiring/expired docs exist
  useEffect(() => {
    if (deadlineTips.length === 0) {
      const frame = requestAnimationFrame(() => setActiveDeadlineTip(null))
      return () => cancelAnimationFrame(frame)
    }

    let hideTimer: number | null = null
    const showTip = () => {
      const tip = deadlineTips[deadlineIndexRef.current % deadlineTips.length]
      deadlineIndexRef.current += 1
      setActiveDeadlineTip(tip)
      if (hideTimer) window.clearTimeout(hideTimer)
      hideTimer = window.setTimeout(() => setActiveDeadlineTip(null), 6500)
    }

    const firstTimer = window.setTimeout(showTip, 5500)
    const repeatTimer = window.setInterval(showTip, 22_000)

    return () => {
      window.clearTimeout(firstTimer)
      window.clearInterval(repeatTimer)
      if (hideTimer) window.clearTimeout(hideTimer)
    }
  }, [deadlineTips])

  // Show reply mood (happy / alert) cleanly for 10 seconds
  useEffect(() => {
    if (externalMood !== 'happy' && externalMood !== 'alert') {
      const frame = requestAnimationFrame(() => setReplyMoodActive(false))
      return () => cancelAnimationFrame(frame)
    }
    const frame = requestAnimationFrame(() => setReplyMoodActive(true))
    const calmTimer = window.setTimeout(
      () => setReplyMoodActive(false),
      EMOTION_INTERVAL_MS
    )
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(calmTimer)
    }
  }, [externalMood, alertMessage])

  // Global screen inactivity tracker -> 10s idle -> 1s yawn -> bed sleep
  useEffect(() => {
    const busy =
      isWatchingInput ||
      isSpeaking ||
      copyCelebrating ||
      shortcutMenuOpen ||
      externalMood === 'listening' ||
      externalMood === 'thinking' ||
      headbutting ||
      dragging

    const armSleepTimers = () => {
      if (yawnTimerRef.current) window.clearTimeout(yawnTimerRef.current)
      if (bedTimerRef.current) window.clearTimeout(bedTimerRef.current)
      setSleepPhase('awake')
      if (!busy) {
        yawnTimerRef.current = window.setTimeout(() => {
          setSleepPhase('yawning')
          bedTimerRef.current = window.setTimeout(() => {
            setSleepPhase('sleeping')
          }, YAWN_DURATION_MS)
        }, INACTIVITY_YAWN_MS)
      }
    }

    const frame = requestAnimationFrame(armSleepTimers)

    const onUserActivity = () => {
      armSleepTimers()
    }

    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'touchstart',
      'wheel',
    ]
    for (const ev of events) {
      window.addEventListener(ev, onUserActivity, { passive: true })
    }

    return () => {
      cancelAnimationFrame(frame)
      if (yawnTimerRef.current) window.clearTimeout(yawnTimerRef.current)
      if (bedTimerRef.current) window.clearTimeout(bedTimerRef.current)
      for (const ev of events) {
        window.removeEventListener(ev, onUserActivity)
      }
    }
  }, [
    isWatchingInput,
    isSpeaking,
    copyCelebrating,
    shortcutMenuOpen,
    externalMood,
    headbutting,
    dragging,
  ])

  // Headbutt "head throw" action onto Ask button
  useEffect(() => {
    if (askBurstNonce === lastAskNonceRef.current) return
    lastAskNonceRef.current = askBurstNonce

    const rect = askButtonRef.current?.getBoundingClientRect()
    const target = rect
      ? clampPos(rect.left + rect.width * 0.5 - 32, rect.top - PET_FOOT_OFFSET_Y)
      : pos

    const frame = requestAnimationFrame(() => {
      setSleepPhase('awake')
      setShortcutMenuOpen(false)
      moveTo(target, true)
      setHeadbutting(true)
    })

    const endTimer = window.setTimeout(() => {
      setHeadbutting(false)
      setFastMove(false)
    }, 620)

    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(endTimer)
    }
  }, [askBurstNonce, askButtonRef, moveTo, pos])

  useEffect(() => {
    if (alertMessage && alertMessage !== prevAlertMsgRef.current) {
      prevAlertMsgRef.current = alertMessage
      const frame = requestAnimationFrame(() => setAlertNonce((n) => n + 1))
      return () => cancelAnimationFrame(frame)
    }
    if (!alertMessage) {
      prevAlertMsgRef.current = null
    }
  }, [alertMessage])

  // Move to perch beside input bar/mic when listening or typing
  useEffect(() => {
    if (
      (!isWatchingInput && externalMood !== 'listening') ||
      headbutting ||
      copyCelebrating ||
      dragging
    ) {
      return
    }
    const rect = inputFormRef.current?.getBoundingClientRect()
    if (!rect) return
    const target = clampPos(rect.right - 92, rect.top - PET_FOOT_OFFSET_Y)
    const frame = requestAnimationFrame(() => {
      setSleepPhase('awake')
      moveTo(target, true)
    })
    return () => cancelAnimationFrame(frame)
  }, [isWatchingInput, externalMood, headbutting, copyCelebrating, dragging, inputFormRef, moveTo])

  // 10-second gentle card-edge roaming cadence
  useEffect(() => {
    const busy =
      headbutting ||
      copyCelebrating ||
      shortcutMenuOpen ||
      dragging ||
      sleepPhase !== 'awake' ||
      isWatchingInput ||
      isSpeaking ||
      externalMood === 'listening' ||
      externalMood === 'thinking' ||
      Boolean(tapMood)
    if (busy) return

    const stepRoam = () => {
      moveTo(
        pickCardEdgePerch(
          stageRef.current,
          inputFormRef.current,
          quickPromptsRef.current
        ),
        false
      )
      const next =
        CALM_ROAM_MOODS[Math.floor(Math.random() * CALM_ROAM_MOODS.length)]
      setRoamMood(next)
    }

    const timer = window.setInterval(stepRoam, EMOTION_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [
    headbutting,
    copyCelebrating,
    shortcutMenuOpen,
    dragging,
    sleepPhase,
    isWatchingInput,
    isSpeaking,
    externalMood,
    tapMood,
    stageRef,
    inputFormRef,
    quickPromptsRef,
    moveTo,
  ])

  useEffect(() => {
    const onResize = () => setPos((p) => clampPos(p.x, p.y))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const triggerSingleTap = useCallback(() => {
    setSleepPhase('awake')
    pokeCountRef.current += 1
    if (pokeResetTimerRef.current) window.clearTimeout(pokeResetTimerRef.current)
    pokeResetTimerRef.current = window.setTimeout(() => {
      pokeCountRef.current = 0
      setTapMood(null)
    }, 4500)

    if (pokeCountRef.current >= 3) {
      setTapMood('angry')
    } else {
      setTapMood('happy')
    }
  }, [])

  // Handle single tap (happy / angry if poked 3+) vs double-tap (3-bubble shortcut ring!)
  const handlePetTap = useCallback(() => {
    const now = Date.now()
    const elapsed = now - lastTapTimeRef.current
    lastTapTimeRef.current = now

    if (elapsed > 0 && elapsed < 330) {
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current)
      pokeCountRef.current = 0
      setTapMood(null)
      setSleepPhase('awake')
      setShortcutMenuOpen((prev) => !prev)
      return
    }

    if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current)
    singleTapTimerRef.current = window.setTimeout(() => {
      setShortcutMenuOpen(false)
      triggerSingleTap()
    }, 240)
  }, [triggerSingleTap])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragOffsetRef.current = {
      dx: e.clientX - pos.x,
      dy: e.clientY - pos.y,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    }
    setDragging(true)
    setSleepPhase('awake')
    setFastMove(true)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragOffsetRef.current
    if (!d) return
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 6) {
      d.moved = true
      setShortcutMenuOpen(false)
    }
    const next = clampPos(e.clientX - d.dx, e.clientY - d.dy)
    if (Math.abs(next.x - pos.x) > 4) setFacingLeft(next.x < pos.x)
    setPos(next)
  }

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragOffsetRef.current
    if (!d) return
    dragOffsetRef.current = null
    setDragging(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    if (!d.moved) {
      handlePetTap()
    }
  }

  const activeMood: PetMood = copyCelebrating
    ? 'happy'
    : tapMood
    ? tapMood
    : externalMood === 'thinking'
    ? 'thinking'
    : externalMood === 'listening' || isWatchingInput
    ? 'listening'
    : isSpeaking
    ? 'happy'
    : replyMoodActive && externalMood === 'alert'
    ? 'alert'
    : replyMoodActive && externalMood === 'happy'
    ? 'happy'
    : sleepPhase === 'yawning'
    ? 'yawning'
    : sleepPhase === 'sleeping'
    ? 'sleepy'
    : roamMood

  const showAlertBubble =
    !copyCelebrating &&
    !shortcutMenuOpen &&
    activeMood === 'alert' &&
    Boolean(alertMessage) &&
    dismissedAlertNonce !== alertNonce

  const showDeadlineBubble =
    !copyCelebrating &&
    !shortcutMenuOpen &&
    !showAlertBubble &&
    !headbutting &&
    Boolean(activeDeadlineTip)

  const animClass = headbutting
    ? 'pet-anim-headbutt'
    : `pet-anim-${activeMood}`

  const isAngry = activeMood === 'angry'
  const isYawning = activeMood === 'yawning' && !headbutting
  const isSleeping = activeMood === 'sleepy' && !headbutting
  const isVoiceAccessory =
    !isSleeping && !isYawning && (activeMood === 'listening' || isSpeaking)

  const shellStroke = isAngry ? '#ef4444' : '#38bdf8'
  const shellFill = isAngry ? '#7f1d1d' : '#11192e'
  const faceFill = isAngry ? '#450a0a' : '#0b1120'
  const earFill = isAngry ? '#dc2626' : '#1d4ed8'
  const eyeColor = isAngry ? '#fca5a5' : activeMood === 'alert' ? '#fbbf24' : '#38bdf8'

  const shadowClass = headbutting
    ? 'pet-shadow-headbutt'
    : activeMood === 'happy'
    ? 'pet-shadow-happy'
    : activeMood === 'idle'
    ? 'pet-shadow-idle'
    : 'pet-shadow-static'

  return (
    <div
      className="fixed inset-0 pointer-events-none z-40 overflow-hidden"
      aria-hidden="false"
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="button"
        tabIndex={-1}
        aria-label="Sarthi companion pet (double-tap for quick shortcuts)"
        className="pointer-events-auto absolute top-0 left-0 select-none cursor-grab active:cursor-grabbing"
        style={{
          transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
          transition: dragging
            ? 'none'
            : fastMove
            ? 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)'
            : 'transform 3.8s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
          willChange: 'transform',
          touchAction: 'none',
        }}
      >
        {/* Quick 3-Bubble Shortcut Tap Menu (Double-Tap Pet) */}
        {shortcutMenuOpen && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 pointer-events-auto z-50"
          >
            <button
              type="button"
              onClick={() => {
                setShortcutMenuOpen(false)
                onShortcutUploadDoc?.()
              }}
              className="h-8 px-2.5 rounded-full border shadow-md text-[11px] font-medium whitespace-nowrap inline-flex items-center gap-1 transition-transform hover:scale-105"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--accent)',
                color: 'var(--text-primary)',
              }}
            >
              <Upload size={12} style={{ color: 'var(--accent)' }} />
              Upload Doc
            </button>
            <button
              type="button"
              onClick={() => {
                setShortcutMenuOpen(false)
                onShortcutCheckExpired?.()
              }}
              className="h-8 px-2.5 rounded-full border shadow-md text-[11px] font-medium whitespace-nowrap inline-flex items-center gap-1 transition-transform hover:scale-105"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--expiring)',
                color: 'var(--text-primary)',
              }}
            >
              <AlertTriangle size={12} style={{ color: 'var(--expiring)' }} />
              Check Expired
            </button>
            <button
              type="button"
              onClick={() => {
                setShortcutMenuOpen(false)
                onShortcutClearChat?.()
              }}
              className="h-8 px-2.5 rounded-full border shadow-md text-[11px] font-medium whitespace-nowrap inline-flex items-center gap-1 transition-transform hover:scale-105"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
            >
              <Trash2 size={12} />
              Clear Chat
            </button>
          </div>
        )}

        {/* Copy Celebration Sparkle Pill */}
        {copyCelebrating && (
          <div
            className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap shadow-md pointer-events-none"
            style={{
              backgroundColor: 'var(--bg-navy)',
              borderColor: '#38bdf8',
              color: '#ffffff',
            }}
          >
            Copied! Good luck! ✨
          </div>
        )}

        {/* Deadline Reminder Speech Tip */}
        {showDeadlineBubble && activeDeadlineTip && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-full mb-1.5 right-0 w-56 rounded-2xl border px-3 py-2 text-left text-[11px] leading-snug shadow-lg pointer-events-auto"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--expiring)',
              color: 'var(--text-primary)',
            }}
          >
            <div className="flex items-center justify-between gap-1 font-semibold" style={{ color: 'var(--expiring)' }}>
              <span>⏰ Expiry Tip</span>
              <button
                type="button"
                onClick={() => setActiveDeadlineTip(null)}
                className="text-[11px] opacity-70 px-1"
                aria-label="Dismiss tip"
              >
                ×
              </button>
            </div>
            <div className="mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {activeDeadlineTip}
            </div>
            {onGoToVault && (
              <button
                type="button"
                onClick={() => {
                  setActiveDeadlineTip(null)
                  onGoToVault()
                }}
                className="mt-1 text-[11px] font-medium hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                Check Vault →
              </button>
            )}
          </div>
        )}

        {/* Floating Confusion Alert Notification right above Pet */}
        {showAlertBubble && alertMessage && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setDismissedAlertNonce(alertNonce)
            }}
            className="absolute bottom-full mb-1.5 right-0 w-56 rounded-2xl border px-3 py-2 text-left text-[11px] leading-snug shadow-lg pointer-events-auto"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--expiring)',
              color: 'var(--text-primary)',
            }}
            title="Tap to dismiss"
          >
            <div
              className="font-semibold flex items-center justify-between gap-1"
              style={{ color: 'var(--expiring)' }}
            >
              <span>?! Wait — Check this</span>
              <span className="text-[10px] opacity-70">×</span>
            </div>
            <div className="mt-0.5 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
              {alertMessage}
            </div>
          </button>
        )}

        <div className="relative w-16 h-16 flex items-center justify-center">
          {/* Soft Ground Shadow under feet */}
          {!isSleeping && activeMood !== 'thinking' && (
            <span
              className={`pointer-events-none absolute bottom-1 left-1/2 w-9 h-2 rounded-full blur-[1.5px] ${shadowClass}`}
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.7)' }}
            />
          )}

          <div className={`relative w-16 h-16 flex items-center justify-center ${animClass}`}>
            {/* Copy Celebration Confetti Burst */}
            {copyCelebrating &&
              CONFETTI_PIECES.map((p, i) => (
                <span
                  key={`${copyBurst?.nonce ?? 0}-${i}`}
                  className="pet-confetti-piece absolute top-0 left-1/2 text-xs font-bold pointer-events-none"
                  style={
                    {
                      color: p.color,
                      '--cx': p.cx,
                      animationDelay: p.delay,
                    } as React.CSSProperties
                  }
                >
                  {p.char}
                </span>
              ))}

            {/* Headbutt Spark */}
            {headbutting && (
              <span
                className="absolute -bottom-1 right-1 text-sm font-bold pointer-events-none"
                style={{ color: '#facc15' }}
              >
                ✦
              </span>
            )}

            {/* Happy Dance Music Notes & Heart */}
            {activeMood === 'happy' && !headbutting && !copyCelebrating && (
              <>
                <span
                  className="absolute -top-2 -left-1 text-xs font-bold pet-fx-float pointer-events-none"
                  style={{ color: '#4ade80' }}
                >
                  ♪
                </span>
                <span
                  className="absolute -top-3 left-1/2 -translate-x-1/2 text-[11px] font-bold pet-fx-float pointer-events-none"
                  style={{ color: '#fb7185', animationDelay: '0.35s' }}
                >
                  ♥
                </span>
                <span
                  className="absolute -top-3 right-0 text-xs font-bold pet-fx-float pointer-events-none"
                  style={{ color: '#38bdf8', animationDelay: '0.7s' }}
                >
                  ♫
                </span>
              </>
            )}

            {/* Thinking Orbit Sparkles */}
            {activeMood === 'thinking' && !headbutting && (
              <span
                className="absolute -top-2 right-0 px-1.5 py-0.5 rounded-full text-[9px] font-bold pointer-events-none shadow"
                style={{ backgroundColor: 'var(--bg-navy)', color: '#38bdf8' }}
              >
                •••
              </span>
            )}

            {/* Confused / Alert Floating Marks */}
            {activeMood === 'alert' && !headbutting && (
              <>
                <span
                  className="absolute -top-2 left-1 text-xs font-bold pet-fx-float pointer-events-none"
                  style={{ color: '#f59e0b' }}
                >
                  ?
                </span>
                <span
                  className="absolute -top-3 right-1 text-xs font-bold pet-fx-float pointer-events-none"
                  style={{ color: '#ef4444', animationDelay: '0.5s' }}
                >
                  !
                </span>
              </>
            )}

            {/* Listening / Speaking Cyan Pulse */}
            {(activeMood === 'listening' || isSpeaking) && !headbutting && (
              <span
                className="absolute inset-1 rounded-full animate-ping opacity-25 pointer-events-none"
                style={{ backgroundColor: '#38bdf8' }}
              />
            )}

            {/* Angry Grumpy Steam Puffs */}
            {isAngry && !headbutting && (
              <>
                <span
                  className="absolute -top-2 left-0 text-xs font-bold pet-fx-float pointer-events-none"
                  style={{ color: '#ef4444' }}
                >
                  ♨
                </span>
                <span
                  className="absolute -top-3 right-1 text-xs font-bold pet-fx-float pointer-events-none"
                  style={{ color: '#f97316', animationDelay: '0.5s' }}
                >
                  💢
                </span>
              </>
            )}

            {/* 1-Second Pre-Sleep Yawn Cue */}
            {isYawning && (
              <span
                className="absolute -top-2 right-0 px-1.5 py-0.5 rounded-full text-[9px] font-medium pet-fx-float pointer-events-none shadow-sm"
                style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-muted)' }}
              >
                yawn~
              </span>
            )}

            {/* Sleepy z Z z */}
            {isSleeping && (
              <>
                <span
                  className="absolute -top-1 right-1 text-[11px] font-bold pet-fx-float pointer-events-none"
                  style={{ color: '#60a5fa' }}
                >
                  zZ
                </span>
                <span
                  className="absolute -top-3 right-4 text-[9px] font-bold pet-fx-float pointer-events-none"
                  style={{ color: '#93c5fd', animationDelay: '0.9s' }}
                >
                  z
                </span>
              </>
            )}

            {/* SVG Mascot (Nightcap+Scarf Bed when Sleeping, Headphones when Voice/Speaking, Graduation Cap otherwise) */}
            {isSleeping ? (
              <svg
                width="68"
                height="68"
                viewBox="0 0 72 72"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                style={{ filter: 'drop-shadow(0 6px 10px rgba(15, 23, 42, 0.22))' }}
              >
                {/* Cozy Bed Frame & Headboard */}
                <rect x="6" y="28" width="6" height="30" rx="3" fill="#78350f" />
                <rect x="60" y="38" width="6" height="20" rx="3" fill="#78350f" />
                <rect x="8" y="48" width="56" height="8" rx="3" fill="#92400e" />

                {/* Soft White Pillow */}
                <rect x="13" y="34" width="22" height="12" rx="6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />

                {/* Pet Head Resting Cozy on Pillow */}
                <rect
                  x="15"
                  y="24"
                  width="26"
                  height="21"
                  rx="9"
                  fill="#11192e"
                  stroke="#38bdf8"
                  strokeWidth="2"
                />
                {/* Cozy Nightcap with Pom-Pom */}
                <path d="M16 26 L26 11 L40 24 Z" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="1.4" />
                <circle cx="26" cy="10" r="3" fill="#f8fafc" />

                <rect x="18" y="28" width="20" height="14" rx="6" fill="#0b1120" />
                <path d="M21 34 Q23.5 36.5 26 34" stroke="#93c5fd" strokeWidth="2" strokeLinecap="round" />
                <path d="M30 34 Q32.5 36.5 35 34" stroke="#93c5fd" strokeWidth="2" strokeLinecap="round" />
                <circle cx="20.5" cy="36.5" r="1.5" fill="#fb7185" opacity="0.5" />
                <circle cx="35.5" cy="36.5" r="1.5" fill="#fb7185" opacity="0.5" />

                {/* Cozy Warm Scarf tucked above Blanket */}
                <rect x="17" y="39" width="22" height="4" rx="2" fill="#ef4444" />

                {/* Full Blanket Covering Body Completely */}
                <path
                  d="M20 41 C28 38, 52 38, 62 41 L62 50 C62 52, 60 53, 58 53 L14 53 C12 53, 12 49, 14 45 C16 42, 18 41, 20 41 Z"
                  fill="#2563eb"
                  stroke="#60a5fa"
                  strokeWidth="1.8"
                />
                <path d="M18 43 C28 40, 48 41, 60 43" stroke="#bfdbfe" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="34" cy="47" r="1.6" fill="#fde047" opacity="0.85" />
                <circle cx="46" cy="46" r="1.3" fill="#fde047" opacity="0.85" />
                <circle cx="54" cy="49" r="1.5" fill="#bfdbfe" opacity="0.85" />
              </svg>
            ) : (
              <svg
                width="62"
                height="62"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                style={{
                  filter: 'drop-shadow(0 4px 8px rgba(15, 23, 42, 0.2))',
                  transform:
                    facingLeft && activeMood === 'idle' ? 'scaleX(-1)' : 'scaleX(1)',
                  transition: 'transform 0.3s ease',
                }}
              >
                {/* Antenna (Pulses brightly during SpeechSynthesis lip-sync!) */}
                <line
                  x1="32"
                  y1="10"
                  x2="32"
                  y2="16"
                  stroke={shellStroke}
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                {isSpeaking && (
                  <circle
                    cx="32"
                    cy="7.5"
                    r="6"
                    fill="#38bdf8"
                    opacity="0.35"
                    className="pet-antenna-glow"
                  />
                )}
                <circle
                  cx="32"
                  cy="7.5"
                  r="3.8"
                  className={isSpeaking ? 'pet-antenna-glow' : undefined}
                  fill={
                    isAngry
                      ? '#ef4444'
                      : activeMood === 'alert'
                      ? '#f59e0b'
                      : isSpeaking || activeMood === 'happy'
                      ? '#4ade80'
                      : '#38bdf8'
                  }
                />

                {/* Cute Head Accessories by Mode */}
                {isVoiceAccessory ? (
                  /* Studio Headphones when Listening or Reading Aloud */
                  <g>
                    <path
                      d="M11 30 C11 12, 53 12, 53 30"
                      stroke="#38bdf8"
                      strokeWidth="3"
                      strokeLinecap="round"
                      fill="none"
                    />
                    <rect x="6" y="25" width="7" height="14" rx="3.5" fill="#0284c7" stroke="#7dd3fc" strokeWidth="1.2" />
                    <rect x="51" y="25" width="7" height="14" rx="3.5" fill="#0284c7" stroke="#7dd3fc" strokeWidth="1.2" />
                    <path d="M53 36 Q49 43 41 42" stroke="#7dd3fc" strokeWidth="1.8" strokeLinecap="round" />
                  </g>
                ) : isYawning ? (
                  /* Sleepy Nightcap + Cozy Scarf on Pre-Sleep Yawn */
                  <g>
                    <path d="M21 17 L31 4 L43 17 Z" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="1.4" />
                    <circle cx="31" cy="3.5" r="2.6" fill="#f8fafc" />
                  </g>
                ) : !isAngry ? (
                  /* Tiny Graduation Cap for Exam Season Companion */
                  <g>
                    <polygon
                      points="32,7 48,13 32,18 16,13"
                      fill="#1e293b"
                      stroke="#facc15"
                      strokeWidth="1.2"
                    />
                    <rect x="24" y="14" width="16" height="4" rx="1" fill="#0f172a" />
                    <line x1="45" y1="14" x2="46" y2="21" stroke="#facc15" strokeWidth="1.5" strokeLinecap="round" />
                    <circle cx="46" cy="21.5" r="1.5" fill="#facc15" />
                  </g>
                ) : null}

                {/* Ears */}
                {!isVoiceAccessory && (
                  <>
                    <rect x="7" y={isYawning ? 24 : 27} width="6" height="12" rx="3" fill={earFill} />
                    <rect x="51" y={isYawning ? 24 : 27} width="6" height="12" rx="3" fill={earFill} />
                  </>
                )}

                {/* Head / Body Shell */}
                <rect
                  x="12"
                  y="16"
                  width="40"
                  height="34"
                  rx="15"
                  fill={shellFill}
                  stroke={shellStroke}
                  strokeWidth="2.5"
                />

                {/* Cozy Scarf when Yawning */}
                {isYawning && (
                  <rect x="18" y="47" width="28" height="4" rx="2" fill="#ef4444" />
                )}

                {/* Face Screen + Glossy Visor Highlight */}
                <rect x="17" y="22" width="30" height="22" rx="9" fill={faceFill} />
                <path
                  d="M20 24 L29 24 L23 41 L18 41 Z"
                  fill="#ffffff"
                  opacity="0.08"
                />

                {/* Cute Interactive Arms & Gestures */}
                <g
                  className={`pet-arm-l ${activeMood === 'happy' ? 'pet-arm-cheer-l' : ''}`}
                  style={{
                    transform: isYawning
                      ? 'rotate(48deg)'
                      : isAngry
                      ? 'rotate(18deg)'
                      : undefined,
                  }}
                >
                  <rect x="5" y="38" width="8" height="4.5" rx="2.25" fill={earFill} />
                </g>
                <g
                  className={`pet-arm-r ${
                    activeMood === 'happy'
                      ? 'pet-arm-cheer-r'
                      : activeMood === 'alert'
                      ? 'pet-arm-scratch-r'
                      : activeMood === 'idle'
                      ? 'pet-arm-wave-r'
                      : ''
                  }`}
                  style={{
                    transform: isYawning
                      ? 'rotate(-48deg)'
                      : activeMood === 'thinking'
                      ? 'rotate(-68deg)'
                      : isAngry
                      ? 'rotate(-18deg)'
                      : undefined,
                  }}
                >
                  <rect x="51" y="38" width="8" height="4.5" rx="2.25" fill={earFill} />
                </g>

                {/* Rosy / Angry Cheeks */}
                {(activeMood === 'happy' || isAngry || isYawning) && (
                  <>
                    <circle
                      cx="20.5"
                      cy="36.5"
                      r="2.6"
                      fill={isAngry ? '#ef4444' : '#fb7185'}
                      opacity={isAngry ? '0.9' : '0.65'}
                    />
                    <circle
                      cx="43.5"
                      cy="36.5"
                      r="2.6"
                      fill={isAngry ? '#ef4444' : '#fb7185'}
                      opacity={isAngry ? '0.9' : '0.65'}
                    />
                  </>
                )}

                {/* Eyes */}
                {activeMood === 'happy' ? (
                  <>
                    <path d="M20.5 32 Q24 26.5 27.5 32" stroke="#38bdf8" strokeWidth="2.8" strokeLinecap="round" />
                    <path d="M36.5 32 Q40 26.5 43.5 32" stroke="#38bdf8" strokeWidth="2.8" strokeLinecap="round" />
                  </>
                ) : isYawning ? (
                  <>
                    <path d="M20.5 30 Q24 32.5 27.5 30" stroke="#93c5fd" strokeWidth="2.4" strokeLinecap="round" />
                    <path d="M36.5 30 Q40 32.5 43.5 30" stroke="#93c5fd" strokeWidth="2.4" strokeLinecap="round" />
                  </>
                ) : isAngry ? (
                  <>
                    <line x1="20" y1="26" x2="27" y2="30" stroke="#fca5a5" strokeWidth="2.4" strokeLinecap="round" />
                    <line x1="44" y1="26" x2="37" y2="30" stroke="#fca5a5" strokeWidth="2.4" strokeLinecap="round" />
                    <circle cx="24" cy="32.5" r="2.7" fill="#ef4444" />
                    <circle cx="40" cy="32.5" r="2.7" fill="#ef4444" />
                  </>
                ) : activeMood === 'alert' ? (
                  <>
                    <line x1="20" y1="26" x2="26.5" y2="28.5" stroke="#fbbf24" strokeWidth="2.1" strokeLinecap="round" />
                    <line x1="44" y1="28.5" x2="37.5" y2="26.5" stroke="#fbbf24" strokeWidth="2.1" strokeLinecap="round" />
                    <circle cx="23.5" cy="32" r="3.1" fill="#fbbf24" />
                    <circle cx="40" cy="32" r="2.3" fill="#fbbf24" />
                  </>
                ) : activeMood === 'thinking' ? (
                  <>
                    <circle cx="24" cy="30" r="2.8" fill="#38bdf8" />
                    <rect x="37" y="29" width="6" height="2.6" rx="1.3" fill="#38bdf8" />
                  </>
                ) : activeMood === 'listening' ? (
                  <g>
                    <circle cx="23" cy="32.5" r="3.2" fill="#38bdf8" />
                    <circle cx="38.5" cy="32.5" r="3.2" fill="#38bdf8" />
                    <circle cx="22" cy="32.5" r="1.2" fill="#ffffff" />
                    <circle cx="37.5" cy="32.5" r="1.2" fill="#ffffff" />
                  </g>
                ) : (
                  <g className="pet-eye-blink">
                    <circle cx="24" cy="31" r="2.9" fill={eyeColor} />
                    <circle cx="40" cy="31" r="2.9" fill={eyeColor} />
                    <circle cx="25" cy="30" r="1" fill="#ffffff" />
                    <circle cx="41" cy="30" r="1" fill="#ffffff" />
                  </g>
                )}

                {/* Mouth (Sync-pulsing bright glow when Reading Aloud!) */}
                {isSpeaking ? (
                  <ellipse
                    cx="32"
                    cy="38.5"
                    rx="4.2"
                    ry="2.6"
                    fill="#4ade80"
                    className="pet-mouth-talk"
                  />
                ) : activeMood === 'happy' ? (
                  <path d="M26.5 37 Q32 42.5 37.5 37" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
                ) : isYawning ? (
                  <ellipse cx="32" cy="38" rx="3.4" ry="4" fill="#93c5fd" />
                ) : isAngry ? (
                  <path d="M26.5 40.5 Q32 35.5 37.5 40.5" stroke="#fca5a5" strokeWidth="2.4" strokeLinecap="round" />
                ) : activeMood === 'alert' ? (
                  <path d="M27.5 39 Q30 37 32.5 39 Q35 41 37 38.5" stroke="#fbbf24" strokeWidth="2.1" strokeLinecap="round" />
                ) : activeMood === 'listening' ? (
                  <ellipse cx="32" cy="38" rx="2.6" ry="2.2" fill="#38bdf8" />
                ) : (
                  <path d="M28 37.5 Q32 40.5 36 37.5" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
                )}

                {/* Cute Little Feet */}
                <rect x="21" y="51" width="8" height="4" rx="2" fill={earFill} />
                <rect x="35" y="51" width="8" height="4" rx="2" fill={earFill} />
              </svg>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
