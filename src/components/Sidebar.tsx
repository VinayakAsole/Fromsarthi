import {
  ArrowLeftRight,
  Bell,
  ChevronDown,
  ChevronUp,
  Crop,
  Download,
  FolderCheck,
  HelpCircle,
  Lock,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react'
import { useTranslation } from '../i18n/useTranslation'
import { LANG_OPTIONS } from '../i18n/translations'
import { BrandMark } from './BrandMark'

export type NavTab = 'vault' | 'resizer' | 'convert' | 'assistant'

interface SidebarProps {
  activeTab: NavTab
  onSelectTab: (tab: NavTab) => void
  collapsed: boolean
  onToggleCollapse: () => void
  topBarHidden: boolean
  onToggleTopBar: () => void
  notificationCount: number
  onOpenNotifications: () => void
  onOpenSettings: () => void
  onOpenTutorial: () => void
  onLockVault: () => void
  canInstallPwa: boolean
  onInstallPwa: () => void
  username: string
}

const NAV_ITEMS: { id: NavTab; labelKey: string; icon: typeof FolderCheck }[] = [
  { id: 'vault', labelKey: 'nav.vault', icon: FolderCheck },
  { id: 'resizer', labelKey: 'nav.resizer', icon: Crop },
  { id: 'convert', labelKey: 'nav.convert', icon: ArrowLeftRight },
  { id: 'assistant', labelKey: 'nav.ask', icon: MessagesSquare },
]

export function Sidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  topBarHidden,
  onToggleTopBar,
  notificationCount,
  onOpenNotifications,
  onOpenSettings,
  onOpenTutorial,
  onLockVault,
  canInstallPwa,
  onInstallPwa,
  username,
}: SidebarProps) {
  const { lang, setLang, t } = useTranslation()

  return (
    <>
      {/* Desktop floating rounded Midnight Navy sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 transition-[width] duration-200 select-none md:my-3 md:ml-3 md:rounded-[24px] overflow-hidden ${
          collapsed ? 'w-14' : 'w-60'
        }`}
        style={{
          backgroundColor: 'var(--bg-navy)',
          boxShadow: '0 10px 30px -8px rgba(15, 23, 42, 0.28)',
          color: '#f8fafc',
        }}
      >
        <div
          className="h-14 flex items-center justify-between px-3 border-b"
          style={{ borderColor: 'rgba(255, 255, 255, 0.08)' }}
        >
          {!collapsed && (
            <div className="flex items-center gap-2.5 pl-1">
              <BrandMark size={22} />
              <span className="text-[17px] font-medium tracking-tight text-white font-display">
                {t('app.name')}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-xl transition-colors hover:bg-white/10 text-slate-300"
            aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
            title={collapsed ? t('nav.expand') : t('nav.collapse')}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} strokeWidth={1.75} />
            ) : (
              <PanelLeftClose size={18} strokeWidth={1.75} />
            )}
          </button>
        </div>

        <nav className="flex-1 p-2.5 flex flex-col gap-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = activeTab === item.id
            const label = t(item.labelKey)
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className="relative h-10 px-3 rounded-xl flex items-center gap-2.5 text-sm transition-colors text-left font-display"
                style={{
                  backgroundColor: active
                    ? 'var(--bg-navy-raised)'
                    : 'transparent',
                  color: active ? '#ffffff' : '#94a3b8',
                  fontWeight: active ? 500 : 400,
                }}
                title={collapsed ? label : undefined}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r"
                    style={{ backgroundColor: 'var(--nav-accent)' }}
                  />
                )}
                <Icon
                  size={18}
                  strokeWidth={active ? 2 : 1.65}
                  style={{ color: active ? 'var(--nav-accent)' : '#94a3b8' }}
                  className="shrink-0"
                />
                {!collapsed && <span className="flex-1 truncate">{label}</span>}
              </button>
            )
          })}
        </nav>

        <div
          className="p-2.5 border-t flex flex-col gap-1"
          style={{ borderColor: 'rgba(255, 255, 255, 0.08)' }}
        >
          {!collapsed && (
            <div
              className="grid grid-cols-3 gap-1 p-1 rounded-xl mb-1"
              style={{ backgroundColor: 'rgba(255, 255, 255, 0.06)' }}
            >
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLang(opt.code)}
                  className="py-1 rounded-lg text-[11px] font-medium transition-colors"
                  style={{
                    backgroundColor:
                      lang === opt.code
                        ? 'var(--bg-navy-raised)'
                        : 'transparent',
                    color: lang === opt.code ? '#ffffff' : '#94a3b8',
                  }}
                >
                  {opt.nativeLabel}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenNotifications}
            className="h-9 px-3 rounded-xl flex items-center gap-2.5 text-sm transition-colors hover:bg-white/10 text-slate-300"
            title={collapsed ? t('nav.notifications') : undefined}
          >
            <div className="relative shrink-0">
              <Bell size={18} strokeWidth={1.65} className="text-slate-400" />
              {collapsed && notificationCount > 0 && (
                <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-rose-500" />
              )}
            </div>
            {!collapsed && (
              <>
                <span className="flex-1 text-left truncate">
                  {t('nav.notifications')}
                </span>
                {notificationCount > 0 && (
                  <span className="tabular-nums text-xs text-amber-300 font-medium">
                    {notificationCount}
                  </span>
                )}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenTutorial}
            className="h-9 px-3 rounded-xl flex items-center gap-2.5 text-sm transition-colors hover:bg-white/10 text-slate-300"
            title={collapsed ? t('nav.tutorial') : undefined}
          >
            <HelpCircle size={18} strokeWidth={1.65} className="text-slate-400 shrink-0" />
            {!collapsed && <span>{t('nav.tutorial')}</span>}
          </button>

          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="h-9 px-3 rounded-xl flex items-center gap-2.5 text-sm transition-colors hover:bg-white/10 text-sky-300"
              title={collapsed ? t('nav.install_app') : undefined}
            >
              <Download size={18} strokeWidth={1.65} className="shrink-0" />
              {!collapsed && <span>{t('nav.install_app')}</span>}
            </button>
          )}

          <button
            type="button"
            onClick={onLockVault}
            className="h-9 px-3 rounded-xl flex items-center gap-2.5 text-sm transition-colors hover:bg-white/10 text-slate-300"
            title={collapsed ? t('nav.lock_vault') : undefined}
          >
            <Lock size={18} strokeWidth={1.65} className="text-slate-400 shrink-0" />
            {!collapsed && <span>{t('nav.lock_vault')}</span>}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="h-9 px-3 rounded-xl flex items-center gap-2.5 text-sm transition-colors hover:bg-white/10 text-slate-300"
            title={collapsed ? t('nav.settings') : undefined}
          >
            <Settings size={18} strokeWidth={1.65} className="text-slate-400 shrink-0" />
            {!collapsed && <span>{t('nav.settings')}</span>}
          </button>

          {!collapsed && (
            <div className="px-3 pt-2 text-[11px] text-slate-400">
              @{username} • {t('app.powered_by')}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile top bar (collapsible with Show/Hide toggle) */}
      {!topBarHidden ? (
        <div
          className="md:hidden fixed top-0 left-0 right-0 h-14 z-30 flex items-center justify-between gap-2 px-3 rounded-b-[20px] transition-transform duration-200"
          style={{
            backgroundColor: 'var(--bg-navy)',
            boxShadow: '0 6px 20px -4px rgba(15, 23, 42, 0.25)',
            color: '#f8fafc',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="shrink-0">
              <BrandMark size={20} />
            </span>
            <span className="text-[15px] font-medium text-white font-display truncate">
              {t('app.name')}
            </span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {canInstallPwa && (
              <button
                type="button"
                onClick={onInstallPwa}
                className="h-7 px-2 rounded-full text-[11px] font-medium flex items-center gap-1 bg-sky-400/20 text-sky-300"
                aria-label={t('nav.install_app')}
                title={t('nav.install_app')}
              >
                <Download size={13} strokeWidth={1.75} />
              </button>
            )}
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as 'en' | 'mr' | 'hi')}
              aria-label={t('settings.language')}
              className="h-7 px-2 py-0 leading-none rounded-full text-[11px] border border-white/15 bg-white/10 text-white"
            >
              {LANG_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code} className="text-slate-900">
                  {opt.nativeLabel}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onOpenNotifications}
              className="p-1.5 rounded-full relative flex items-center justify-center text-slate-200 hover:bg-white/10"
              aria-label={t('nav.notifications')}
            >
              <Bell size={17} strokeWidth={1.65} />
              {notificationCount > 0 && (
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-rose-500" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenTutorial}
              className="p-1.5 rounded-full flex items-center justify-center text-slate-200 hover:bg-white/10"
              aria-label={t('nav.tutorial')}
            >
              <HelpCircle size={17} strokeWidth={1.65} />
            </button>

            <button
              type="button"
              onClick={onLockVault}
              className="p-1.5 rounded-full flex items-center justify-center text-slate-200 hover:bg-white/10"
              aria-label={t('nav.lock_vault')}
              title={t('nav.lock_vault')}
            >
              <Lock size={16} strokeWidth={1.65} />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="p-1.5 rounded-full flex items-center justify-center text-slate-200 hover:bg-white/10"
              aria-label={t('nav.settings')}
            >
              <Settings size={17} strokeWidth={1.65} />
            </button>

            <button
              type="button"
              onClick={onToggleTopBar}
              className="p-1.5 rounded-full flex items-center justify-center text-slate-300 hover:bg-white/10"
              aria-label={t('nav.hide_bar')}
              title={t('nav.hide_bar')}
            >
              <ChevronUp size={17} strokeWidth={1.75} />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggleTopBar}
          className="md:hidden fixed top-2 right-3 z-30 h-8 px-3 rounded-full flex items-center gap-1.5 text-xs font-medium text-white font-display"
          style={{
            backgroundColor: 'var(--bg-navy)',
            boxShadow: '0 6px 18px -4px rgba(15, 23, 42, 0.3)',
          }}
          aria-label={t('nav.show_bar')}
          title={t('nav.show_bar')}
        >
          <BrandMark size={15} />
          <ChevronDown size={14} strokeWidth={2} />
        </button>
      )}

      {/* Mobile rounded-edge bottom navigation bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 h-16 z-30 grid grid-cols-4 items-center rounded-t-[24px] px-2"
        style={{
          backgroundColor: 'var(--bg-navy)',
          boxShadow: '0 -8px 28px -4px rgba(15, 23, 42, 0.28)',
        }}
        aria-label="Mobile primary"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active = activeTab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl text-[11px] font-display transition-colors mx-1"
              style={{
                backgroundColor: active
                  ? 'var(--bg-navy-raised)'
                  : 'transparent',
                color: active ? '#ffffff' : '#94a3b8',
                fontWeight: active ? 600 : 400,
              }}
            >
              <Icon
                size={18}
                strokeWidth={active ? 2.1 : 1.65}
                style={{ color: active ? 'var(--nav-accent)' : '#94a3b8' }}
              />
              <span>{t(item.labelKey)}</span>
            </button>
          )
        })}
      </nav>
    </>
  )
}
