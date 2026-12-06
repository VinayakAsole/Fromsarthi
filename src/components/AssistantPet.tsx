import { useEffect, useState } from 'react'
import { EyeOff, Footprints, Pin, Sparkles } from 'lucide-react'

export type PetMood =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'happy'
  | 'excited'
  | 'concerned'
  | 'sleepy'

interface AssistantPetProps {
  mood: PetMood
  statusText: string
}

const MOOD_PRESETS: { id: 'auto' | PetMood; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'happy', label: 'Happy' },
  { id: 'thinking', label: 'Think' },
  { id: 'listening', label: 'Listen' },
  { id: 'concerned', label: 'Alert' },
  { id: 'sleepy', label: 'Sleep' },
]

const MOOD_STATUS: Record<PetMood, string> = {
  idle: 'Ready! Ask me anything about your Vault.',
  listening: 'Listening carefully to your voice...',
  thinking: 'Thinking & scanning your Vault...',
  happy: 'Found it! You can copy or inspect details below.',
  excited: 'Yay! Ready whenever you want to search or ask!',
  concerned: 'Notice: missing or expired document detected.',
  sleepy: 'Zzz... cozy standby. Tap me anytime!',
}

export function AssistantPet({ mood, statusText }: AssistantPetProps) {
  const [hidden, setHidden] = useState(false)
  const [roaming, setRoaming] = useState(true)
  const [overrideMood, setOverrideMood] = useState<'auto' | PetMood>('auto')
  const [pettedBurst, setPettedBurst] = useState(false)

  useEffect(() => {
    if (!pettedBurst) return
    const timer = window.setTimeout(() => setPettedBurst(false), 1600)
    return () => window.clearTimeout(timer)
  }, [pettedBurst])

  const activeMood: PetMood = pettedBurst
    ? 'excited'
    : overrideMood === 'auto'
    ? mood
    : overrideMood

  const bubbleMessage =
    pettedBurst
      ? 'Hehe! Tap Ask or Mic anytime!'
      : overrideMood !== 'auto'
      ? MOOD_STATUS[overrideMood]
      : statusText || MOOD_STATUS[activeMood]

  const canGlide =
    roaming &&
    !pettedBurst &&
    (activeMood === 'idle' || activeMood === 'sleepy')

  if (hidden) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setHidden(false)}
          className="h-7 px-3 rounded-full text-xs border inline-flex items-center gap-1.5 hover:bg-[var(--bg-raised)]"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-secondary)',
          }}
        >
          <Sparkles size={13} style={{ color: 'var(--accent)' }} />
          Show Sarthi Pet
        </button>
      </div>
    )
  }

  return (
    <div
      className="rounded-2xl border px-3.5 py-2.5 flex flex-col gap-2 overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor:
          activeMood === 'concerned'
            ? 'color-mix(in srgb, var(--expiring) 45%, transparent)'
            : activeMood === 'listening' || activeMood === 'thinking'
            ? 'var(--accent)'
            : 'var(--border-hairline)',
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className={roaming ? 'w-24 shrink-0 flex items-center' : 'shrink-0'}>
            <div className={canGlide ? 'pet-roaming shrink-0' : 'shrink-0'}>
            <button
              type="button"
              onClick={() => setPettedBurst(true)}
              aria-label="Sarthi Assistant Pet — tap to interact"
              title="Tap Sarthi Pet!"
              className={`relative w-12 h-12 flex items-center justify-center focus:outline-none select-none cursor-pointer pet-anim-${activeMood}`}
            >
              {/* Listening pulse halo */}
              {activeMood === 'listening' && (
                <span
                  className="absolute inset-0 rounded-full animate-ping opacity-30"
                  style={{ backgroundColor: '#38bdf8' }}
                />
              )}

              {/* Sleepy zZz badge */}
              {activeMood === 'sleepy' && (
                <span
                  className="absolute -top-1 -right-1 text-[10px] font-bold pet-zzz-float pointer-events-none"
                  style={{ color: 'var(--accent)' }}
                >
                  zZ
                </span>
              )}

              {/* Thinking dots */}
              {activeMood === 'thinking' && (
                <span
                  className="absolute -top-1.5 right-0 px-1 rounded-full text-[10px] font-bold animate-bounce pointer-events-none"
                  style={{
                    backgroundColor: 'var(--bg-navy)',
                    color: '#38bdf8',
                  }}
                >
                  •••
                </span>
              )}

              {/* Crisp Lightweight Vector Mascot (Zero-Lag SVG) */}
              <svg
                width="44"
                height="44"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                {/* Antenna */}
                <line
                  x1="32"
                  y1="10"
                  x2="32"
                  y2="17"
                  stroke="#38bdf8"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle
                  cx="32"
                  cy="8"
                  r="4"
                  fill={
                    activeMood === 'concerned'
                      ? '#f59e0b'
                      : activeMood === 'happy' || activeMood === 'excited'
                      ? '#4ade80'
                      : '#38bdf8'
                  }
                />

                {/* Ears */}
                <rect x="7" y="27" width="6" height="12" rx="3" fill="#1d4ed8" />
                <rect x="51" y="27" width="6" height="12" rx="3" fill="#1d4ed8" />

                {/* Head Shell */}
                <rect
                  x="12"
                  y="16"
                  width="40"
                  height="34"
                  rx="15"
                  fill="#11192e"
                  stroke="#38bdf8"
                  strokeWidth="2.4"
                />

                {/* Face Screen */}
                <rect x="17" y="22" width="30" height="22" rx="9" fill="#0b1120" />

                {/* Rosy Cheeks when Happy / Excited */}
                {(activeMood === 'happy' || activeMood === 'excited') && (
                  <>
                    <circle cx="21" cy="36" r="2.4" fill="#fb7185" opacity="0.7" />
                    <circle cx="43" cy="36" r="2.4" fill="#fb7185" opacity="0.7" />
                  </>
                )}

                {/* Eyes by Emotion */}
                {activeMood === 'happy' || activeMood === 'excited' ? (
                  <>
                    <path
                      d="M21 32 Q24 27 27 32"
                      stroke="#38bdf8"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                    <path
                      d="M37 32 Q40 27 43 32"
                      stroke="#38bdf8"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                  </>
                ) : activeMood === 'sleepy' ? (
                  <>
                    <path
                      d="M21 32 Q24 34.5 27 32"
                      stroke="#94a3b8"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M37 32 Q40 34.5 43 32"
                      stroke="#94a3b8"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  </>
                ) : activeMood === 'concerned' ? (
                  <>
                    <line
                      x1="20"
                      y1="27"
                      x2="27"
                      y2="29"
                      stroke="#fbbf24"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <line
                      x1="44"
                      y1="27"
                      x2="37"
                      y2="29"
                      stroke="#fbbf24"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <circle cx="24" cy="32" r="2.6" fill="#fbbf24" />
                    <circle cx="40" cy="32" r="2.6" fill="#fbbf24" />
                  </>
                ) : activeMood === 'thinking' ? (
                  <>
                    <circle cx="24" cy="31" r="2.6" fill="#38bdf8" />
                    <rect
                      x="37"
                      y="30"
                      width="6"
                      height="2.5"
                      rx="1.2"
                      fill="#38bdf8"
                    />
                  </>
                ) : (
                  <g className="pet-eye-blink">
                    <circle
                      cx="24"
                      cy="31"
                      r={activeMood === 'listening' ? '3.3' : '2.8'}
                      fill="#38bdf8"
                    />
                    <circle
                      cx="40"
                      cy="31"
                      r={activeMood === 'listening' ? '3.3' : '2.8'}
                      fill="#38bdf8"
                    />
                    <circle cx="25" cy="30" r="1" fill="#ffffff" />
                    <circle cx="41" cy="30" r="1" fill="#ffffff" />
                  </g>
                )}

                {/* Mouth by Emotion */}
                {activeMood === 'happy' || activeMood === 'excited' ? (
                  <path
                    d="M27 37 Q32 42 37 37"
                    stroke="#38bdf8"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                ) : activeMood === 'concerned' ? (
                  <path
                    d="M28 39 Q32 36 36 39"
                    stroke="#fbbf24"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                ) : activeMood === 'listening' ? (
                  <ellipse cx="32" cy="38" rx="2.8" ry="2.2" fill="#38bdf8" />
                ) : activeMood === 'sleepy' ? (
                  <line
                    x1="29"
                    y1="38"
                    x2="35"
                    y2="38"
                    stroke="#94a3b8"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                ) : (
                  <path
                    d="M28 37.5 Q32 40.5 36 37.5"
                    stroke="#38bdf8"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                )}

                {/* Cute Little Feet */}
                <rect x="21" y="51" width="8" height="4" rx="2" fill="#1d4ed8" />
                <rect x="35" y="51" width="8" height="4" rx="2" fill="#1d4ed8" />
              </svg>
            </button>
          </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium">Sarthi Pet</span>
              <span
                className="text-[10px] px-1.5 py-0.5 rounded-full capitalize"
                style={{
                  backgroundColor: 'var(--bg-raised)',
                  color: 'var(--text-secondary)',
                }}
              >
                {activeMood}
              </span>
            </div>
            <p
              className="text-xs truncate mt-0.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              {bubbleMessage}
            </p>
          </div>
        </div>

        {/* Mini Engine Controls: Roam/Dock + Hide */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setRoaming((r) => !r)}
            className="h-7 px-2 rounded-lg border text-[11px] inline-flex items-center gap-1 hover:bg-[var(--bg-raised)]"
            style={{
              borderColor: 'var(--border-hairline)',
              color: roaming ? 'var(--accent)' : 'var(--text-muted)',
            }}
            title={roaming ? 'Switch to docked position' : 'Enable roaming animation'}
          >
            {roaming ? <Footprints size={12} /> : <Pin size={12} />}
            <span className="hidden sm:inline">{roaming ? 'Roam' : 'Dock'}</span>
          </button>
          <button
            type="button"
            onClick={() => setHidden(true)}
            className="h-7 w-7 rounded-lg border inline-flex items-center justify-center hover:bg-[var(--bg-raised)]"
            style={{
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-muted)',
            }}
            aria-label="Hide Sarthi Pet"
            title="Hide pet"
          >
            <EyeOff size={12} />
          </button>
        </div>
      </div>

      {/* Interactive Emotion Switcher */}
      <div className="flex flex-wrap items-center gap-1 pt-0.5">
        {MOOD_PRESETS.map((m) => {
          const active = overrideMood === m.id && !pettedBurst
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setPettedBurst(false)
                setOverrideMood(m.id)
              }}
              className="h-6 px-2 rounded-full text-[11px] border transition-colors"
              style={{
                backgroundColor: active ? 'var(--bg-navy)' : 'var(--bg-page)',
                borderColor: active
                  ? 'var(--bg-navy)'
                  : 'var(--border-hairline)',
                color: active ? '#ffffff' : 'var(--text-muted)',
              }}
            >
              {m.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
