import { useCallback, useEffect, useRef, useState } from 'react'

export type PetMood =
  | 'idle'
  | 'happy'
  | 'thinking'
  | 'listening'
  | 'alert'
  | 'yawning'
  | 'sleepy'
  | 'angry'

interface AssistantPetProps {
  externalMood: 'auto' | 'listening' | 'thinking' | 'happy' | 'alert'
  alertMessage: string | null
  isWatchingInput: boolean
  askBurstNonce: number
  stageRef: React.RefObject<HTMLDivElement | null>
  inputFormRef: React.RefObject<HTMLFormElement | null>
  askButtonRef: React.RefObject<HTMLButtonElement | null>
  quickPromptsRef: React.RefObject<HTMLDivElement | null>
}

interface Pos {
  x: number
  y: number
}

const EMOTION_INTERVAL_MS = 10_000
const INACTIVITY_YAWN_MS = 10_000
const YAWN_DURATION_MS = 1_100
// Pet feet sit at bottom of the 64px container (around y + 58px)
const PET_FOOT_OFFSET_Y = 58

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
    // Rest feet directly on the card's top border edge
    return clampPos(x, rect.top - PET_FOOT_OFFSET_Y)
  }
  if (typeof window === 'undefined') return { x: 40, y: 140 }
  return clampPos(
    24 + Math.random() * Math.max(40, window.innerWidth - 130),
    window.innerHeight - 135
  )
}

// Calm natural moods while active (never randomly angry unless irritated)
const CALM_ROAM_MOODS: PetMood[] = ['idle', 'idle', 'happy']

export function AssistantPet({
  externalMood,
  alertMessage,
  isWatchingInput,
  askBurstNonce,
  stageRef,
  inputFormRef,
  askButtonRef,
  quickPromptsRef,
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
  const [tapMood, setTapMood] = useState<PetMood | null>(null)
  const [dismissedAlertNonce, setDismissedAlertNonce] = useState<number>(0)
  const [dragging, setDragging] = useState(false)

  const pokeCountRef = useRef(0)
  const pokeResetTimerRef = useRef<number | null>(null)
  const yawnTimerRef = useRef<number | null>(null)
  const bedTimerRef = useRef<number | null>(null)
  const mountedPerchRef = useRef(false)
  const dragOffsetRef = useRef<{
    dx: number
    dy: number
    startX: number
    startY: number
    moved: boolean
  } | null>(null)
  const lastAskNonceRef = useRef(askBurstNonce)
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

  // Initial perch right on top edge of Ask card / Quick prompt on mount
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

  // Show reply mood (happy / alert) cleanly for 10 seconds, then return to calm roam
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

  // Global screen inactivity tracker:
  // After 10s with no action anywhere on screen -> 1s yawn/stretch cue -> slip under blanket in bed
  useEffect(() => {
    const busy =
      isWatchingInput ||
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
  }, [isWatchingInput, externalMood, headbutting, dragging])

  // Headbutt "head throw" action onto Ask button when user clicks Ask
  useEffect(() => {
    if (askBurstNonce === lastAskNonceRef.current) return
    lastAskNonceRef.current = askBurstNonce

    const rect = askButtonRef.current?.getBoundingClientRect()
    const target = rect
      ? clampPos(rect.left + rect.width * 0.5 - 32, rect.top - PET_FOOT_OFFSET_Y)
      : pos

    const frame = requestAnimationFrame(() => {
      setSleepPhase('awake')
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

  // Track alert/reply changes so dismissed alerts reopen only on new answers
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

  // Move pet to perch right on top edge of input bar beside mic when listening or typing
  useEffect(() => {
    if ((!isWatchingInput && externalMood !== 'listening') || headbutting || dragging) {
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
  }, [isWatchingInput, externalMood, headbutting, dragging, inputFormRef, moveTo])

  // Realistic 10-second gentle card-edge roaming + emotion cadence (pauses when yawning/sleeping or busy)
  useEffect(() => {
    const busy =
      headbutting ||
      dragging ||
      sleepPhase !== 'awake' ||
      isWatchingInput ||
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
    dragging,
    sleepPhase,
    isWatchingInput,
    externalMood,
    tapMood,
    stageRef,
    inputFormRef,
    quickPromptsRef,
    moveTo,
  ])

  // Keep pet inside viewport on resize
  useEffect(() => {
    const onResize = () => setPos((p) => clampPos(p.x, p.y))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Angry ONLY if user irritates the pet (3+ rapid pokes)
  const triggerPokeReaction = useCallback(() => {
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
      triggerPokeReaction()
    }
  }

  const activeMood: PetMood = tapMood
    ? tapMood
    : externalMood === 'thinking'
    ? 'thinking'
    : externalMood === 'listening' || isWatchingInput
    ? 'listening'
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
    activeMood === 'alert' &&
    Boolean(alertMessage) &&
    dismissedAlertNonce !== alertNonce

  const animClass = headbutting
    ? 'pet-anim-headbutt'
    : `pet-anim-${activeMood}`

  const isAngry = activeMood === 'angry'
  const isYawning = activeMood === 'yawning' && !headbutting
  const isSleeping = activeMood === 'sleepy' && !headbutting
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
        aria-label="Sarthi companion pet"
        className="pointer-events-auto absolute top-0 left-0 select-none cursor-grab active:cursor-grabbing"
        style={{
          transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
          transition: dragging
            ? 'none'
            : fastMove
            ? 'transform 0.48s cubic-bezier(0.22, 1, 0.36, 1)'
            : 'transform 3.8s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
          willChange: 'transform',
          touchAction: 'none',
        }}
      >
        {/* Floating Confusion Alert Notification right above Pet */}
        {showAlertBubble && alertMessage && (
          <button
            type="button"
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
          {/* Soft Ground Shadow under feet (shrinks during jumps/dance) */}
          {!isSleeping && activeMood !== 'thinking' && (
            <span
              className={`pointer-events-none absolute bottom-1 left-1/2 w-9 h-2 rounded-full blur-[1.5px] ${shadowClass}`}
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.7)' }}
            />
          )}

          <div className={`relative w-16 h-16 flex items-center justify-center ${animClass}`}>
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
            {activeMood === 'happy' && !headbutting && (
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

            {/* Listening Cyan Pulse */}
            {activeMood === 'listening' && !headbutting && (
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

            {/* SVG Mascot (Bed + Full Blanket when Sleeping, Standing Cute Bot otherwise) */}
            {isSleeping ? (
              <svg
                width="66"
                height="66"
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
                <rect x="18" y="28" width="20" height="14" rx="6" fill="#0b1120" />
                {/* Closed Peaceful Eyes */}
                <path d="M21 34 Q23.5 36.5 26 34" stroke="#93c5fd" strokeWidth="2" strokeLinecap="round" />
                <path d="M30 34 Q32.5 36.5 35 34" stroke="#93c5fd" strokeWidth="2" strokeLinecap="round" />
                <circle cx="20.5" cy="36.5" r="1.5" fill="#fb7185" opacity="0.5" />
                <circle cx="35.5" cy="36.5" r="1.5" fill="#fb7185" opacity="0.5" />

                {/* Full Blanket Covering Body Completely up to Chin */}
                <path
                  d="M20 38 C28 35, 52 35, 62 39 L62 50 C62 52, 60 53, 58 53 L14 53 C12 53, 12 49, 14 44 C16 40, 18 39, 20 38 Z"
                  fill="#2563eb"
                  stroke="#60a5fa"
                  strokeWidth="1.8"
                />
                {/* Blanket Fold & Stars Pattern */}
                <path d="M18 41 C28 38, 48 39, 60 41" stroke="#bfdbfe" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="34" cy="46" r="1.6" fill="#fde047" opacity="0.85" />
                <circle cx="46" cy="45" r="1.3" fill="#fde047" opacity="0.85" />
                <circle cx="54" cy="48" r="1.5" fill="#bfdbfe" opacity="0.85" />
              </svg>
            ) : (
              <svg
                width="60"
                height="60"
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
                {/* Antenna */}
                <line
                  x1="32"
                  y1="9"
                  x2="32"
                  y2="16"
                  stroke={shellStroke}
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle
                  cx="32"
                  cy="7"
                  r="4"
                  fill={
                    isAngry
                      ? '#ef4444'
                      : activeMood === 'alert'
                      ? '#f59e0b'
                      : activeMood === 'happy'
                      ? '#4ade80'
                      : '#38bdf8'
                  }
                />

                {/* Ears (raised slightly when yawning stretch) */}
                <rect x="7" y={isYawning ? 24 : 27} width="6" height="12" rx="3" fill={earFill} />
                <rect x="51" y={isYawning ? 24 : 27} width="6" height="12" rx="3" fill={earFill} />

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

                {/* Face Screen + Glossy Visor Highlight */}
                <rect x="17" y="22" width="30" height="22" rx="9" fill={faceFill} />
                <path
                  d="M20 24 L29 24 L23 41 L18 41 Z"
                  fill="#ffffff"
                  opacity="0.08"
                />

                {/* Cute Interactive Arms & Gestures */}
                <g
                  className={`pet-arm-l ${
                    activeMood === 'happy'
                      ? 'pet-arm-cheer-l'
                      : ''
                  }`}
                  style={{
                    transform: isYawning
                      ? 'rotate(48deg)'
                      : isAngry
                      ? 'rotate(18deg)'
                      : undefined,
                  }}
                >
                  <rect
                    x="5"
                    y="38"
                    width="8"
                    height="4.5"
                    rx="2.25"
                    fill={earFill}
                  />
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
                  <rect
                    x="51"
                    y="38"
                    width="8"
                    height="4.5"
                    rx="2.25"
                    fill={earFill}
                  />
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

                {/* Mouth */}
                {activeMood === 'happy' ? (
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
