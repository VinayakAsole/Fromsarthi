import { useRef, useState } from 'react'
import {
  Cloud,
  Copy,
  Download,
  Fingerprint,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  ShieldAlert,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useTranslation } from '../i18n/useTranslation'
import { LANG_OPTIONS, type Lang } from '../i18n/translations'
import {
  changeAccountPassword,
  deleteServerAccount,
  getNextFingerLabel,
  isBiometricSupported,
  registerBiometricPasskey,
  removeBiometricPasskey,
  setupRecoveryKey,
  type AuthUser,
} from '../services/authClient'

interface SettingsModalProps {
  open: boolean
  onClose: () => void
  theme: 'dark' | 'light'
  onToggleTheme: (t: 'dark' | 'light') => void
  user: AuthUser
  vaultKey: CryptoKey
  onUpdateUser: (u: AuthUser) => void
  onLockVault: () => void
  onLogout: () => Promise<void>
  onAccountDeleted: () => Promise<void>
  onSyncNow: () => Promise<void>
  syncStatus: 'idle' | 'syncing' | 'synced' | 'offline'
  onExportBackup: () => Promise<void>
  onImportBackup: (file: File) => Promise<void>
  onClearVault: () => Promise<void>
}

export function SettingsModal({
  open,
  onClose,
  theme,
  onToggleTheme,
  user,
  vaultKey,
  onUpdateUser,
  onLockVault,
  onLogout,
  onAccountDeleted,
  onSyncNow,
  syncStatus,
  onExportBackup,
  onImportBackup,
  onClearVault,
}: SettingsModalProps) {
  const { lang, setLang, t } = useTranslation()
  const backupInputRef = useRef<HTMLInputElement>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [bioBusy, setBioBusy] = useState(false)
  const [bioMsg, setBioMsg] = useState('')
  const [backupMsg, setBackupMsg] = useState('')

  // Account essentials panels
  const [acctPanel, setAcctPanel] = useState<
    'none' | 'recovery' | 'password' | 'delete'
  >('none')
  const [acctPassword, setAcctPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [acctBusy, setAcctBusy] = useState(false)
  const [acctMsg, setAcctMsg] = useState('')
  const [generatedCode, setGeneratedCode] = useState('')
  const [copiedCode, setCopiedCode] = useState(false)

  if (!open) return null

  const handleClose = () => {
    setConfirmClear(false)
    setBioMsg('')
    setBackupMsg('')
    setAcctPanel('none')
    setAcctPassword('')
    setNewPassword('')
    setConfirmNewPassword('')
    setAcctMsg('')
    setGeneratedCode('')
    onClose()
  }

  const bioSupported = isBiometricSupported()

  const handleAddBiometric = async () => {
    setBioBusy(true)
    setBioMsg('')
    try {
      const updated = await registerBiometricPasskey(
        vaultKey,
        getNextFingerLabel(user.biometrics)
      )
      onUpdateUser(updated)
      setBioMsg('Biometric passkey added.')
    } catch (err) {
      setBioMsg(err instanceof Error ? err.message : 'Biometric setup failed')
    } finally {
      setBioBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div
        className="w-full max-w-md rounded-2xl border p-5 flex flex-col gap-5 my-auto"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium">{t('settings.title')}</h2>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-raised)]"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close settings"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        {/* Account & Security */}
        <div
          className="rounded-2xl border p-4 flex flex-col gap-3"
          style={{
            backgroundColor: 'var(--bg-page)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">{user.displayName}</div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                @{user.username} • AES-256-GCM isolated vault
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  handleClose()
                  onLockVault()
                }}
                className="h-8 px-2.5 rounded-lg text-xs border flex items-center gap-1 whitespace-nowrap hover:bg-[var(--bg-raised)]"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                <Lock size={13} strokeWidth={1.65} />
                {t('settings.lock')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  handleClose()
                  await onLogout()
                }}
                className="h-8 px-2.5 rounded-lg text-xs border flex items-center gap-1 whitespace-nowrap hover:bg-[var(--bg-raised)]"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--expired)',
                }}
              >
                <LogOut size={13} strokeWidth={1.65} />
                {t('settings.sign_out')}
              </button>
            </div>
          </div>

          {bioSupported && (
            <div
              className="pt-3 border-t flex flex-col gap-2"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium flex items-center gap-1.5">
                  <Fingerprint
                    size={15}
                    strokeWidth={1.65}
                    style={{ color: 'var(--accent)' }}
                  />
                  {t('settings.biometrics')} ({user.biometrics.length})
                </span>
                <button
                  type="button"
                  disabled={bioBusy}
                  onClick={() => void handleAddBiometric()}
                  className="h-7 px-2.5 rounded-full text-xs font-medium whitespace-nowrap disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-text)',
                  }}
                >
                  {bioBusy ? '...' : t('settings.add_biometric')}
                </button>
              </div>

              {user.biometrics.map((b, idx) => {
                const displayLabel =
                  b.label === 'This device (Fingerprint / Face)' ||
                  b.label === 'Biometric passkey'
                    ? `finger${idx + 1}`
                    : b.label
                return (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg border"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <span className="truncate">{displayLabel}</span>
                  <button
                    type="button"
                    disabled={bioBusy}
                    onClick={async () => {
                      setBioBusy(true)
                      setBioMsg('')
                      try {
                        const updated = await removeBiometricPasskey(b.id)
                        onUpdateUser(updated)
                      } catch (err) {
                        setBioMsg(
                          err instanceof Error
                            ? err.message
                            : 'Could not remove biometric passkey'
                        )
                      } finally {
                        setBioBusy(false)
                      }
                    }}
                    className="text-xs hover:underline disabled:opacity-50"
                    style={{ color: 'var(--expired)' }}
                  >
                    Remove
                  </button>
                </div>
                )
              })}

              {bioMsg && (
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {bioMsg}
                </p>
              )}
            </div>
          )}

          {/* Account Actions Row: Sync, Recovery Key, Change Password, Delete */}
          <div
            className="pt-3 border-t flex flex-wrap items-center gap-2"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <button
              type="button"
              disabled={syncStatus === 'syncing'}
              onClick={() => void onSyncNow()}
              className="h-7 px-2.5 rounded-full text-xs border flex items-center gap-1.5 hover:bg-[var(--bg-card)] disabled:opacity-50"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              {syncStatus === 'syncing' ? (
                <RefreshCw size={12} strokeWidth={1.75} className="animate-spin" />
              ) : (
                <Cloud
                  size={12}
                  strokeWidth={1.75}
                  style={{
                    color:
                      syncStatus === 'synced'
                        ? 'var(--valid)'
                        : syncStatus === 'offline'
                        ? 'var(--expiring)'
                        : 'var(--accent)',
                  }}
                />
              )}
              {syncStatus === 'syncing'
                ? 'Syncing...'
                : syncStatus === 'synced'
                ? 'Cloud synced'
                : syncStatus === 'offline'
                ? 'Sync offline'
                : 'Sync now'}
            </button>

            <button
              type="button"
              onClick={() => {
                setAcctPanel((p) => (p === 'recovery' ? 'none' : 'recovery'))
                setAcctMsg('')
                setAcctPassword('')
              }}
              className="h-7 px-2.5 rounded-full text-xs border flex items-center gap-1 hover:bg-[var(--bg-card)]"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              <KeyRound size={12} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />
              {user.hasRecoveryKey ? 'Recovery key ✓' : 'Setup recovery key'}
            </button>

            <button
              type="button"
              onClick={() => {
                setAcctPanel((p) => (p === 'password' ? 'none' : 'password'))
                setAcctMsg('')
                setAcctPassword('')
                setNewPassword('')
                setConfirmNewPassword('')
              }}
              className="h-7 px-2.5 rounded-full text-xs border hover:bg-[var(--bg-card)]"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              Change password
            </button>

            <button
              type="button"
              onClick={() => {
                setAcctPanel((p) => (p === 'delete' ? 'none' : 'delete'))
                setAcctMsg('')
                setAcctPassword('')
              }}
              className="h-7 px-2.5 rounded-full text-xs border hover:bg-[var(--bg-card)]"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--expired)',
              }}
            >
              Delete account
            </button>
          </div>

          {acctPanel === 'recovery' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                setAcctBusy(true)
                setAcctMsg('')
                try {
                  const res = await setupRecoveryKey(vaultKey, acctPassword)
                  onUpdateUser(res.user)
                  setGeneratedCode(res.recoveryCode)
                  setAcctPassword('')
                  setAcctMsg('Save this Recovery Key offline — you need it if you forget your password.')
                } catch (err) {
                  setAcctMsg(err instanceof Error ? err.message : 'Recovery setup failed')
                } finally {
                  setAcctBusy(false)
                }
              }}
              className="p-3 rounded-xl border flex flex-col gap-2.5"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="text-xs font-medium">
                {user.hasRecoveryKey
                  ? 'Generate new Recovery Key (replaces old key)'
                  : 'Create zero-knowledge Recovery Key'}
              </div>
              {generatedCode ? (
                <div
                  className="p-2.5 rounded-lg border flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    borderColor: 'var(--accent)',
                  }}
                >
                  <code className="text-xs font-mono-tabular select-all">
                    {generatedCode}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(generatedCode)
                        setCopiedCode(true)
                        setTimeout(() => setCopiedCode(false), 1500)
                      } catch {
                        // select-all remains available
                      }
                    }}
                    className="h-7 px-2 rounded text-xs border flex items-center gap-1"
                    style={{ borderColor: 'var(--border-hairline)' }}
                  >
                    <Copy size={12} />
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                </div>
              ) : (
                <>
                  <input
                    type="password"
                    required
                    value={acctPassword}
                    onChange={(e) => setAcctPassword(e.target.value)}
                    placeholder="Confirm current password"
                    className="h-8 px-2.5 rounded-lg text-xs border"
                    style={{
                      backgroundColor: 'var(--bg-page)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={acctBusy}
                    className="h-8 rounded-lg text-xs font-medium disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    {acctBusy ? 'Generating...' : 'Generate Recovery Key'}
                  </button>
                </>
              )}
            </form>
          )}

          {acctPanel === 'password' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (newPassword !== confirmNewPassword) {
                  setAcctMsg('New passwords do not match.')
                  return
                }
                setAcctBusy(true)
                setAcctMsg('')
                try {
                  const updated = await changeAccountPassword({
                    vaultKey,
                    currentPassword: acctPassword,
                    newPassword,
                  })
                  onUpdateUser(updated)
                  setAcctPassword('')
                  setNewPassword('')
                  setConfirmNewPassword('')
                  setAcctMsg('Password updated. Other device sessions signed out.')
                } catch (err) {
                  setAcctMsg(err instanceof Error ? err.message : 'Password change failed')
                } finally {
                  setAcctBusy(false)
                }
              }}
              className="p-3 rounded-xl border flex flex-col gap-2"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <input
                type="password"
                required
                value={acctPassword}
                onChange={(e) => setAcctPassword(e.target.value)}
                placeholder="Current password"
                className="h-8 px-2.5 rounded-lg text-xs border"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 characters)"
                className="h-8 px-2.5 rounded-lg text-xs border"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="password"
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Confirm new password"
                className="h-8 px-2.5 rounded-lg text-xs border"
                style={{
                  backgroundColor: 'var(--bg-page)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                disabled={acctBusy}
                className="h-8 rounded-lg text-xs font-medium disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-text)',
                }}
              >
                {acctBusy ? 'Updating...' : 'Update password'}
              </button>
            </form>
          )}

          {acctPanel === 'delete' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                setAcctBusy(true)
                setAcctMsg('')
                try {
                  await deleteServerAccount(acctPassword)
                  handleClose()
                  await onAccountDeleted()
                } catch (err) {
                  setAcctMsg(err instanceof Error ? err.message : 'Account deletion failed')
                } finally {
                  setAcctBusy(false)
                }
              }}
              className="p-3 rounded-xl border flex flex-col gap-2"
              style={{
                backgroundColor: 'var(--expired-bg)',
                borderColor: 'color-mix(in srgb, var(--expired) 40%, transparent)',
              }}
            >
              <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--expired)' }}>
                <ShieldAlert size={14} />
                Permanently delete account, biometrics, and synced Vault
              </div>
              <input
                type="password"
                required
                value={acctPassword}
                onChange={(e) => setAcctPassword(e.target.value)}
                placeholder="Enter password to confirm"
                className="h-8 px-2.5 rounded-lg text-xs border"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                disabled={acctBusy}
                className="h-8 rounded-lg text-xs font-medium text-white disabled:opacity-50"
                style={{ backgroundColor: 'var(--expired)' }}
              >
                {acctBusy ? 'Deleting...' : 'Delete my account forever'}
              </button>
            </form>
          )}

          {acctMsg && (
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {acctMsg}
            </p>
          )}
        </div>

        {/* Language */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Globe size={16} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
            <div className="text-sm font-medium">{t('settings.language')}</div>
          </div>
          <div
            className="inline-flex rounded-lg p-1 border"
            style={{
              backgroundColor: 'var(--bg-raised)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLang(opt.code as Lang)}
                className="px-3 py-1.5 rounded-md text-xs font-medium transition-colors"
                style={{
                  backgroundColor:
                    lang === opt.code ? 'var(--bg-card)' : 'transparent',
                  color:
                    lang === opt.code
                      ? 'var(--text-primary)'
                      : 'var(--text-muted)',
                }}
              >
                {opt.nativeLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Theme */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium">{t('settings.appearance')}</div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Midnight Navy &amp; Paper palette
            </div>
          </div>
          <div
            className="inline-flex rounded-lg p-1 border"
            style={{
              backgroundColor: 'var(--bg-raised)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <button
              type="button"
              aria-pressed={theme === 'dark'}
              onClick={() => onToggleTheme('dark')}
              className="px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor:
                  theme === 'dark' ? 'var(--bg-card)' : 'transparent',
                color:
                  theme === 'dark'
                    ? 'var(--text-primary)'
                    : 'var(--text-muted)',
              }}
            >
              <Moon size={14} strokeWidth={1.5} />
              {t('settings.dark')}
            </button>
            <button
              type="button"
              aria-pressed={theme === 'light'}
              onClick={() => onToggleTheme('light')}
              className="px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor:
                  theme === 'light' ? 'var(--bg-card)' : 'transparent',
                color:
                  theme === 'light'
                    ? 'var(--text-primary)'
                    : 'var(--text-muted)',
              }}
            >
              <Sun size={14} strokeWidth={1.5} />
              {t('settings.light')}
            </button>
          </div>
        </div>

        {/* Encrypted Backup & Restore */}
        <div
          className="pt-4 border-t flex flex-col gap-2.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div>
            <div className="text-sm font-medium">{t('settings.backup_title')}</div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('settings.backup_hint')}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                setBackupMsg('')
                try {
                  await onExportBackup()
                  setBackupMsg('Encrypted backup downloaded.')
                } catch (err) {
                  setBackupMsg(
                    err instanceof Error ? err.message : 'Export failed'
                  )
                }
              }}
              className="h-8 px-3 rounded-lg text-xs font-medium border flex items-center gap-1.5 whitespace-nowrap hover:bg-[var(--bg-raised)]"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <Download size={14} strokeWidth={1.5} />
              {t('settings.export_backup')}
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="h-8 px-3 rounded-lg text-xs font-medium border flex items-center gap-1.5 whitespace-nowrap hover:bg-[var(--bg-raised)]"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <Upload size={14} strokeWidth={1.5} />
              {t('settings.restore_backup')}
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".fsbackup,.json,application/json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                setBackupMsg('')
                try {
                  await onImportBackup(file)
                  setBackupMsg('Encrypted backup restored into Vault.')
                } catch (err) {
                  setBackupMsg(
                    err instanceof Error ? err.message : 'Restore failed'
                  )
                }
              }}
            />
          </div>
          {backupMsg && (
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {backupMsg}
            </p>
          )}
        </div>

        {/* Local Vault Data */}
        <div
          className="pt-4 border-t flex items-center justify-between gap-4"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div>
            <div className="text-sm font-medium">{t('settings.vault_data')}</div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('settings.remove_docs_hint')}
            </div>
          </div>
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="h-8 px-3 rounded-lg text-xs font-medium border flex items-center gap-1.5 whitespace-nowrap shrink-0"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--expired)',
              }}
            >
              <Trash2 size={14} strokeWidth={1.5} />
              {t('settings.clear_vault')}
            </button>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onClearVault()
                    setConfirmClear(false)
                    onClose()
                  } catch (err) {
                    setBackupMsg(
                      err instanceof Error ? err.message : 'Could not clear Vault'
                    )
                    setConfirmClear(false)
                  }
                }}
                className="h-8 px-3 rounded-lg text-xs font-medium text-white whitespace-nowrap"
                style={{ backgroundColor: 'var(--expired)' }}
              >
                {t('settings.confirm_clear')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="h-8 px-2.5 rounded-lg text-xs border whitespace-nowrap"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                {t('verify.cancel')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
