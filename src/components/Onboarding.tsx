import { useState } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Crop,
  FolderArchive,
  MessageSquare,
  Shield,
} from 'lucide-react'
import { useTranslation } from '../i18n/useTranslation'

interface OnboardingProps {
  onComplete: () => void
}

interface OnboardingStep {
  iconBg: string
  icon: typeof FolderArchive
  titleKey: string
  descKey: string
}

const STEPS: OnboardingStep[] = [
  {
    iconBg: 'var(--accent)',
    icon: Shield,
    titleKey: 'onboard.welcome',
    descKey: 'onboard.welcome_desc',
  },
  {
    iconBg: 'var(--valid)',
    icon: FolderArchive,
    titleKey: 'onboard.vault_title',
    descKey: 'onboard.vault_desc',
  },
  {
    iconBg: 'var(--accent)',
    icon: Crop,
    titleKey: 'onboard.resizer_title',
    descKey: 'onboard.resizer_desc',
  },
  {
    iconBg: 'var(--expiring)',
    icon: ArrowLeftRight,
    titleKey: 'onboard.convert_title',
    descKey: 'onboard.convert_desc',
  },
  {
    iconBg: 'var(--accent)',
    icon: MessageSquare,
    titleKey: 'onboard.ask_title',
    descKey: 'onboard.ask_desc',
  },
]

export function Onboarding({ onComplete }: OnboardingProps) {
  const { t } = useTranslation()
  const [current, setCurrent] = useState(0)
  const [direction, setDirection] = useState<'next' | 'prev'>('next')

  const isLast = current === STEPS.length - 1
  const step = STEPS[current]
  const Icon = step.icon

  const goNext = () => {
    if (isLast) {
      onComplete()
      return
    }
    setDirection('next')
    setCurrent((c) => c + 1)
  }

  const goPrev = () => {
    if (current === 0) return
    setDirection('prev')
    setCurrent((c) => c - 1)
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--bg-page)' }}
    >
      <div className="w-full max-w-lg flex flex-col items-center text-center">
        {/* Skip */}
        <button
          type="button"
          onClick={onComplete}
          className="self-end mb-6 text-xs hover:underline"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('onboard.skip')}
        </button>

        {/* Icon */}
        <div
          key={`icon-${current}`}
          className={`h-20 w-20 rounded-2xl flex items-center justify-center mb-8 onboard-step-enter ${
            direction === 'next' ? 'onboard-from-right' : 'onboard-from-left'
          }`}
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-strong)',
          }}
        >
          <Icon size={32} strokeWidth={1.5} style={{ color: step.iconBg }} />
        </div>

        {/* Title */}
        <h2
          key={`title-${current}`}
          className={`text-2xl sm:text-3xl font-medium tracking-tight onboard-step-enter ${
            direction === 'next' ? 'onboard-from-right' : 'onboard-from-left'
          }`}
          style={{ animationDelay: '60ms' }}
        >
          {t(step.titleKey)}
        </h2>

        {/* Description */}
        <p
          key={`desc-${current}`}
          className={`mt-4 text-sm sm:text-base leading-relaxed max-w-md onboard-step-enter ${
            direction === 'next' ? 'onboard-from-right' : 'onboard-from-left'
          }`}
          style={{ color: 'var(--text-secondary)', animationDelay: '120ms' }}
        >
          {t(step.descKey)}
        </p>

        {/* Dot indicators */}
        <div className="flex gap-2 mt-10">
          {STEPS.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setDirection(i > current ? 'next' : 'prev')
                setCurrent(i)
              }}
              className="h-2 rounded-full transition-all duration-300"
              style={{
                width: i === current ? 24 : 8,
                backgroundColor:
                  i === current ? 'var(--accent)' : 'var(--bg-raised)',
              }}
              aria-label={`Step ${i + 1}`}
            />
          ))}
        </div>

        {/* Navigation */}
        <div className="flex items-center gap-3 mt-10">
          {current > 0 && (
            <button
              type="button"
              onClick={goPrev}
              className="h-11 px-5 rounded-xl text-sm border flex items-center gap-2 transition-colors hover:bg-[var(--bg-raised)]"
              style={{
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <ArrowLeft size={16} strokeWidth={1.5} />
              {t('onboard.prev')}
            </button>
          )}

          <button
            type="button"
            onClick={goNext}
            className="h-11 px-6 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-text)',
            }}
          >
            {isLast ? t('onboard.get_started') : t('onboard.next')}
            {!isLast && <ArrowRight size={16} strokeWidth={1.5} />}
          </button>
        </div>

        {/* Powered by */}
        <p
          className="mt-10 text-xs font-mono-tabular"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('app.powered_by')}
        </p>
      </div>
    </div>
  )
}
