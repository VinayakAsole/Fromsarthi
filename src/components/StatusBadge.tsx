import { useTranslation } from '../i18n/useTranslation'
import type { ValidityStatus } from '../types'

interface StatusBadgeProps {
  status: ValidityStatus
  label?: string
}

const CONFIG: Record<
  ValidityStatus,
  { key: string; color: string; bg: string }
> = {
  valid: {
    key: 'status.valid',
    color: 'var(--valid)',
    bg: 'var(--valid-bg)',
  },
  expiring_soon: {
    key: 'status.expiring_soon',
    color: 'var(--expiring)',
    bg: 'var(--expiring-bg)',
  },
  expired: {
    key: 'status.expired',
    color: 'var(--expired)',
    bg: 'var(--expired-bg)',
  },
}

export function StatusBadge({ status, label }: StatusBadgeProps) {
  const { t } = useTranslation()
  const cfg = CONFIG[status]
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums border shrink-0"
      style={{
        color: cfg.color,
        backgroundColor: cfg.bg,
        borderColor: `color-mix(in srgb, ${cfg.color} 28%, transparent)`,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full shrink-0"
        style={{ backgroundColor: cfg.color }}
      />
      {label ?? t(cfg.key)}
    </span>
  )
}
