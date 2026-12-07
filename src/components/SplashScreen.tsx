import { useEffect, useState } from 'react'
import { useTranslation } from '../i18n/useTranslation'
import { BrandMark } from './BrandMark'

interface SplashScreenProps {
  onFinished: () => void
  minDurationMs?: number
}

export function SplashScreen({ onFinished, minDurationMs = 2800 }: SplashScreenProps) {
  const { t } = useTranslation()
  const [phase, setPhase] = useState<'enter' | 'hold' | 'exit'>('enter')

  useEffect(() => {
    const enterTimer = setTimeout(() => setPhase('hold'), 400)
    const exitTimer = setTimeout(() => setPhase('exit'), minDurationMs - 500)
    const doneTimer = setTimeout(onFinished, minDurationMs)

    return () => {
      clearTimeout(enterTimer)
      clearTimeout(exitTimer)
      clearTimeout(doneTimer)
    }
  }, [onFinished, minDurationMs])

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center transition-opacity duration-500 ${
        phase === 'exit' ? 'opacity-0' : 'opacity-100'
      }`}
      style={{ backgroundColor: 'var(--bg-page)' }}
    >
      {/* Ink circle animation */}
      <div className="relative mb-8">
        <div
          className={`splash-ink-ring h-24 w-24 rounded-full border-[3px] flex items-center justify-center transition-all duration-700 ${
            phase === 'enter'
              ? 'scale-50 opacity-0'
              : 'scale-100 opacity-100'
          }`}
          style={{
            borderColor: 'var(--accent)',
          }}
        >
          {/* Stamp mark */}
          <div
            className={`transition-all duration-500 delay-300 ${
              phase === 'enter' ? 'scale-0' : 'scale-100'
            }`}
          >
            <BrandMark size={40} />
          </div>
        </div>

        {/* Orbiting dots */}
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="splash-orbit-dot absolute h-2 w-2 rounded-full"
            style={{
              backgroundColor: 'var(--accent)',
              opacity: phase === 'enter' ? 0 : 0.5,
              top: '50%',
              left: '50%',
              animationDelay: `${i * 0.3}s`,
            }}
          />
        ))}
      </div>

      {/* App Name */}
      <h1
        className={`text-[36px] sm:text-[48px] font-medium tracking-tight transition-all duration-700 delay-200 ${
          phase === 'enter'
            ? 'translate-y-6 opacity-0'
            : 'translate-y-0 opacity-100'
        }`}
      >
        {t('app.name')}
      </h1>

      {/* Tagline */}
      <p
        className={`text-sm sm:text-base mt-2 max-w-xs sm:max-w-md text-center transition-all duration-700 delay-[400ms] ${
          phase === 'enter'
            ? 'translate-y-4 opacity-0'
            : 'translate-y-0 opacity-100'
        }`}
        style={{ color: 'var(--text-secondary)' }}
      >
        {t('app.tagline')}
      </p>

      {/* Loading bar */}
      <div
        className={`mt-10 w-40 sm:w-56 h-1 rounded-full overflow-hidden transition-opacity duration-500 delay-500 ${
          phase === 'enter' ? 'opacity-0' : 'opacity-100'
        }`}
        style={{ backgroundColor: 'var(--bg-raised)' }}
      >
        <div
          className="splash-progress h-full rounded-full"
          style={{ backgroundColor: 'var(--accent)' }}
        />
      </div>

      {/* Powered by */}
      <p
        className={`mt-6 text-xs font-mono-tabular transition-all duration-700 delay-[700ms] ${
          phase === 'enter'
            ? 'translate-y-3 opacity-0'
            : 'translate-y-0 opacity-100'
        }`}
        style={{ color: 'var(--text-muted)' }}
      >
        {t('app.powered_by')}
      </p>
    </div>
  )
}
