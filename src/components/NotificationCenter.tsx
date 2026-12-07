import { AlertOctagon, AlertTriangle, Bell, Info, X } from 'lucide-react'
import { useTranslation } from '../i18n/useTranslation'
import { evaluateValidity } from '../services/validityChecker'
import type { DocumentRecord } from '../types'
import { StatusBadge } from './StatusBadge'

export interface AppNotification {
  id: string
  type: 'error' | 'warning' | 'info'
  title: string
  message: string
  timestamp: string
}

interface NotificationCenterProps {
  open: boolean
  onClose: () => void
  docs: DocumentRecord[]
  referenceDate: Date
  notifications: AppNotification[]
  toasts: AppNotification[]
  onDismissToast: (id: string) => void
  onDismissNotification: (id: string) => void
  onClearNotifications: () => void
  onGoToVault: () => void
}

function NotifIcon({ type }: { type: AppNotification['type'] }) {
  if (type === 'error') {
    return (
      <AlertOctagon
        size={16}
        strokeWidth={1.5}
        className="shrink-0 mt-0.5"
        style={{ color: 'var(--expired)' }}
      />
    )
  }
  if (type === 'warning') {
    return (
      <AlertTriangle
        size={16}
        strokeWidth={1.5}
        className="shrink-0 mt-0.5"
        style={{ color: 'var(--expiring)' }}
      />
    )
  }
  return (
    <Info
      size={16}
      strokeWidth={1.5}
      className="shrink-0 mt-0.5"
      style={{ color: 'var(--accent)' }}
    />
  )
}

export function NotificationCenter({
  open,
  onClose,
  docs,
  referenceDate,
  notifications,
  toasts,
  onDismissToast,
  onDismissNotification,
  onClearNotifications,
  onGoToVault,
}: NotificationCenterProps) {
  const { t } = useTranslation()

  const docAlerts = docs
    .map((doc) => ({ doc, ev: evaluateValidity(doc, referenceDate) }))
    .filter((item) => item.ev.status !== 'valid')

  return (
    <>
      {/* Live Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 md:bottom-auto md:top-5 right-4 z-[70] flex flex-col gap-2 w-[min(360px,calc(100vw-2rem))] pointer-events-none">
          {toasts.map((item) => (
            <div
              key={item.id}
              className="pointer-events-auto rounded-xl border p-3.5 flex items-start gap-3 shadow-lg"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor:
                  item.type === 'error'
                    ? 'color-mix(in srgb, var(--expired) 45%, transparent)'
                    : item.type === 'warning'
                    ? 'color-mix(in srgb, var(--expiring) 45%, transparent)'
                    : 'var(--border-strong)',
              }}
            >
              <NotifIcon type={item.type} />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium">{item.title}</div>
                <p
                  className="text-xs mt-0.5 leading-snug"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {item.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDismissToast(item.id)}
                className="p-1 rounded hover:bg-[var(--bg-raised)]"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Dismiss notification"
              >
                <X size={14} strokeWidth={1.5} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Notification Drawer Modal */}
      {open && (
        <div
          className="fixed inset-0 z-[60] flex justify-end bg-black/55"
          onClick={onClose}
        >
          <div
            className="w-full max-w-md h-full border-l p-5 flex flex-col gap-4 overflow-y-auto"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-strong)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
              <div className="flex items-center gap-2">
                <Bell size={18} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                <h2 className="text-lg font-medium">{t('notif.title')}</h2>
              </div>
              <div className="flex items-center gap-2">
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearNotifications}
                    className="text-xs px-2.5 py-1 rounded-lg hover:bg-[var(--bg-raised)]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('notif.clear_all')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-raised)]"
                  style={{ color: 'var(--text-muted)' }}
                  aria-label="Close notifications"
                >
                  <X size={18} strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {docAlerts.length === 0 && notifications.length === 0 ? (
              <div
                className="flex-1 flex flex-col items-center justify-center text-center p-6 text-sm"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('notif.empty')}
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {docAlerts.length > 0 && (
                  <section className="flex flex-col gap-2.5">
                    <h3
                      className="text-xs font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('notif.doc_alerts')}
                    </h3>
                    {docAlerts.map(({ doc, ev }) => {
                      const isExpired = ev.status === 'expired'
                      return (
                        <div
                          key={doc.id}
                          className="rounded-xl border p-3.5 flex flex-col gap-2"
                          style={{
                            backgroundColor: isExpired
                              ? 'var(--expired-bg)'
                              : 'var(--expiring-bg)',
                            borderColor: isExpired
                              ? 'color-mix(in srgb, var(--expired) 35%, transparent)'
                              : 'color-mix(in srgb, var(--expiring) 35%, transparent)',
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-medium">{doc.title}</span>
                            <StatusBadge status={ev.status} />
                          </div>
                          <p
                            className="text-xs"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {isExpired
                              ? `${ev.reason} — blocked from portal export and copy. Upload a renewed copy.`
                              : ev.reason}
                          </p>
                          <div>
                            <button
                              type="button"
                              onClick={() => {
                                onGoToVault()
                                onClose()
                              }}
                              className="text-xs font-medium hover:underline"
                              style={{ color: 'var(--accent)' }}
                            >
                              {t('notif.open_vault')}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </section>
                )}

                {notifications.length > 0 && (
                  <section className="flex flex-col gap-2.5">
                    <h3
                      className="text-xs font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t('notif.system_alerts')}
                    </h3>
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className="rounded-xl border p-3.5 flex items-start gap-3"
                        style={{
                          backgroundColor: 'var(--bg-page)',
                          borderColor: 'var(--border-hairline)',
                        }}
                      >
                        <NotifIcon type={n.type} />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium">{n.title}</div>
                          <p
                            className="text-xs mt-0.5"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {n.message}
                          </p>
                          <span
                            className="text-[11px] font-mono-tabular mt-1 block"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {n.timestamp}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDismissNotification(n.id)}
                          className="p-1 rounded hover:bg-[var(--bg-raised)]"
                          style={{ color: 'var(--text-muted)' }}
                          aria-label="Remove"
                        >
                          <X size={14} strokeWidth={1.5} />
                        </button>
                      </div>
                    ))}
                  </section>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
