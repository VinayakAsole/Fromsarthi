import { useCallback, useEffect, useRef, useState } from 'react'
import { Fingerprint, KeyRound, Lock, LogOut, ShieldCheck, UserPlus } from 'lucide-react'
import {
  clearRememberedProfile,
  getNextFingerLabel,
  hasDeviceBiometric,
  isBiometricSupported,
  loginOrUnlockWithBiometric,
  loginWithPassword,
  logoutSession,
  recoverPasswordWithKey,
  registerAccount,
  registerBiometricPasskey,
  saveRememberedProfile,
  unlockActiveSessionWithPassword,
  type AuthSessionResult,
  type AuthUser,
} from '../services/authClient'
import { BrandMark } from './BrandMark'

interface AuthGateProps {
  lockedUser: AuthUser | null
  onAuthenticated: (session: AuthSessionResult) => void
  onLoggedOut: () => void
}

export function AuthGate({
  lockedUser,
  onAuthenticated,
  onLoggedOut,
}: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>('login')
  const [username, setUsername] = useState(
    () => lockedUser?.username || localStorage.getItem('formsarthi_last_user') || ''
  )
  const [displayName, setDisplayName] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswordFallback, setShowPasswordFallback] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Post-registration / post-login biometric enrollment prompt
  const [pendingSession, setPendingSession] = useState<AuthSessionResult | null>(
    null
  )
  const skippedEnrollRef = useRef(false)
  const autoPromptedRef = useRef(false)

  const bioSupported = isBiometricSupported()
  const canBiometricOnlyUnlock = Boolean(
    lockedUser && bioSupported && lockedUser.hasBiometric
  )
  const showPasswordForm = !canBiometricOnlyUnlock || showPasswordFallback

  const finishAuth = useCallback(
    (session: AuthSessionResult) => {
      saveRememberedProfile(session.user)
      onAuthenticated(session)
    },
    [onAuthenticated]
  )

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (lockedUser) {
        const vaultKey = await unlockActiveSessionWithPassword(password)
        const session = { user: lockedUser, vaultKey }
        if (bioSupported && !hasDeviceBiometric(lockedUser.id)) {
          setPendingSession(session)
        } else {
          finishAuth(session)
        }
      } else if (mode === 'login') {
        const session = await loginWithPassword({ username, password })
        if (bioSupported && !hasDeviceBiometric(session.user.id)) {
          setPendingSession(session)
        } else {
          finishAuth(session)
        }
      } else if (mode === 'recover') {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.')
        }
        const session = await recoverPasswordWithKey({
          username,
          recoveryCode,
          newPassword: password,
        })
        finishAuth(session)
      } else {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.')
        }
        const session = await registerAccount({
          username,
          displayName: displayName || username,
          password,
        })
        if (bioSupported) {
          setPendingSession(session)
        } else {
          finishAuth(session)
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setBusy(false)
    }
  }

  const handleBiometric = useCallback(
    async (opts?: { auto?: boolean }) => {
      setError('')
      setBusy(true)
      try {
        const targetUser = lockedUser?.username || username.trim()
        if (!targetUser) {
          throw new Error('Enter your username first to use biometric sign-in.')
        }
        const session = await loginOrUnlockWithBiometric(targetUser)
        finishAuth(session)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Biometric unlock failed'
        if (!opts?.auto) {
          setError(msg)
        }
      } finally {
        setBusy(false)
      }
    },
    [lockedUser, username, finishAuth]
  )

  useEffect(() => {
    if (
      canBiometricOnlyUnlock &&
      lockedUser &&
      hasDeviceBiometric(lockedUser.id) &&
      !showPasswordFallback &&
      !pendingSession &&
      !autoPromptedRef.current
    ) {
      autoPromptedRef.current = true
      void handleBiometric({ auto: true })
    }
  }, [
    canBiometricOnlyUnlock,
    lockedUser,
    showPasswordFallback,
    pendingSession,
    handleBiometric,
  ])

  const handleEnrollBiometricNow = async () => {
    if (!pendingSession) return
    skippedEnrollRef.current = false
    setError('')
    setBusy(true)
    try {
      const updatedUser = await registerBiometricPasskey(
        pendingSession.vaultKey,
        getNextFingerLabel(pendingSession.user.biometrics)
      )
      if (!skippedEnrollRef.current) {
        finishAuth({ user: updatedUser, vaultKey: pendingSession.vaultKey })
      }
    } catch (err) {
      if (!skippedEnrollRef.current) {
        setError(err instanceof Error ? err.message : 'Could not enable biometrics')
      }
    } finally {
      setBusy(false)
    }
  }

  // Biometric setup prompt right after creating a new account
  if (pendingSession) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-4"
        style={{ backgroundColor: 'var(--bg-page)' }}
      >
        <div
          className="w-full max-w-md rounded-[24px] border p-6 flex flex-col gap-5 text-center"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--card-shadow)',
          }}
        >
          <div
            className="mx-auto h-14 w-14 rounded-2xl flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-navy)', color: '#38bdf8' }}
          >
            <Fingerprint size={28} strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="text-xl font-medium">Enable Biometric Unlock?</h2>
            <p
              className="text-sm mt-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Use your device Fingerprint, Face ID, or Windows Hello to unlock
              your encrypted document vault without typing your password.
            </p>
          </div>
          {error && (
            <p className="text-xs" style={{ color: 'var(--expired)' }}>
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleEnrollBiometricNow()}
              className="h-11 rounded-full text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-text)',
              }}
            >
              <Fingerprint size={18} strokeWidth={1.75} />
              {busy ? 'Waiting for biometric scan...' : 'Enable Biometric Unlock'}
            </button>
            <button
              type="button"
              onClick={() => {
                skippedEnrollRef.current = true
                setBusy(false)
                finishAuth(pendingSession)
              }}
              className="h-10 rounded-full text-sm border"
              style={{
                borderColor: 'var(--border-strong)',
                color: 'var(--text-secondary)',
              }}
            >
              Skip for now
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--bg-page)' }}
    >
      <div
        className="w-full max-w-md rounded-[28px] overflow-hidden border"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-hairline)',
          boxShadow: 'var(--card-shadow)',
        }}
      >
        {/* Top Midnight Navy Header */}
        <div
          className="p-6 text-white flex flex-col gap-2"
          style={{ backgroundColor: 'var(--bg-navy)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <BrandMark size={24} />
              <span className="text-lg font-medium font-display">FormSarthi</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-white/10 text-sky-300">
              <ShieldCheck size={13} strokeWidth={1.75} />
              AES-256 Encrypted
            </span>
          </div>
          <h1 className="text-xl font-medium mt-2">
            {lockedUser
              ? `Unlock Vault (${lockedUser.displayName})`
              : mode === 'login'
              ? 'Sign in to your encrypted Vault'
              : mode === 'recover'
              ? 'Recover access with Recovery Key'
              : 'Create your private Vault account'}
          </h1>
          <p className="text-xs text-slate-300">
            Documents are encrypted locally with your key before IndexedDB
            storage. No other user can decrypt or access your records.
          </p>
        </div>

        <form onSubmit={handlePasswordSubmit} className="p-6 flex flex-col gap-4">
          {!lockedUser && (
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-full border"
              style={{
                backgroundColor: 'var(--bg-page)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setError('')
                  setPassword('')
                  setConfirmPassword('')
                }}
                className="h-8 rounded-full text-xs font-medium transition-colors"
                style={{
                  backgroundColor:
                    mode === 'login' ? 'var(--bg-navy)' : 'transparent',
                  color: mode === 'login' ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register')
                  setError('')
                  setPassword('')
                  setConfirmPassword('')
                }}
                className="h-8 rounded-full text-xs font-medium transition-colors"
                style={{
                  backgroundColor:
                    mode === 'register' ? 'var(--bg-navy)' : 'transparent',
                  color:
                    mode === 'register' ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                Create account
              </button>
            </div>
          )}

          {lockedUser ? (
            <div
              className="rounded-2xl border px-3.5 py-2.5 flex items-center justify-between text-xs"
              style={{
                backgroundColor: 'var(--bg-page)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <span style={{ color: 'var(--text-secondary)' }}>
                Signed in as <strong>@{lockedUser.username}</strong>
              </span>
              <button
                type="button"
                onClick={async () => {
                  setError('')
                  setPassword('')
                  setConfirmPassword('')
                  setShowPasswordFallback(false)
                  clearRememberedProfile()
                  await logoutSession()
                  onLoggedOut()
                }}
                className="inline-flex items-center gap-1 font-medium hover:underline"
                style={{ color: 'var(--expired)' }}
              >
                <LogOut size={13} strokeWidth={1.75} />
                Sign out
              </button>
            </div>
          ) : (
            <>
              {mode === 'register' && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Rahul Deshmukh"
                    className="h-10 px-3.5 rounded-xl text-sm border"
                    style={{
                      backgroundColor: 'var(--bg-page)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              )}

              <div className="flex flex-col gap-1">
                <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Username
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="letters, numbers, . _ -"
                  className="h-10 px-3.5 rounded-xl text-sm border"
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </>
          )}

          {showPasswordForm && (
            <>
              <div className="flex flex-col gap-1">
                <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {mode === 'recover' ? 'New password (min 8 characters)' : 'Password'}{' '}
                  {mode === 'register' && !lockedUser ? '(min 8 characters)' : ''}
                </label>
                <input
                  type="password"
                  required
                  minLength={(mode === 'register' || mode === 'recover') && !lockedUser ? 8 : 1}
                  autoComplete={
                    (mode === 'register' || mode === 'recover') && !lockedUser
                      ? 'new-password'
                      : 'current-password'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'recover' ? 'Enter new password' : 'Enter password'}
                  className="h-10 px-3.5 rounded-xl text-sm border"
                  style={{
                    backgroundColor: 'var(--bg-page)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {mode === 'recover' && !lockedUser && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Recovery Key
                  </label>
                  <input
                    type="text"
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder="FS-XXXX-XXXX-XXXX-XXXX"
                    className="h-10 px-3.5 rounded-xl text-sm border font-mono-tabular uppercase"
                    style={{
                      backgroundColor: 'var(--bg-page)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              )}

              {(mode === 'register' || mode === 'recover') && !lockedUser && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Confirm password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="h-10 px-3.5 rounded-xl text-sm border"
                    style={{
                      backgroundColor: 'var(--bg-page)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              )}
            </>
          )}

          {canBiometricOnlyUnlock && !showPasswordFallback && (
            <div
              className="rounded-2xl border p-4 flex flex-col items-center text-center gap-2"
              style={{
                backgroundColor: 'var(--bg-page)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div
                className="h-12 w-12 rounded-2xl flex items-center justify-center"
                style={{ backgroundColor: 'var(--bg-navy)', color: '#38bdf8' }}
              >
                <Fingerprint size={24} strokeWidth={1.75} />
              </div>
              <p className="text-sm font-medium">Biometric Permission Required</p>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Verify with Fingerprint, Face ID, or device biometrics to unlock
                your encrypted Vault.
              </p>
            </div>
          )}

          {error && (
            <div
              className="rounded-xl px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--expired-bg)',
                color: 'var(--expired)',
              }}
            >
              {error}
            </div>
          )}

          {canBiometricOnlyUnlock && !showPasswordFallback ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBiometric()}
                className="h-11 rounded-full text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-text)',
                }}
              >
                <Fingerprint size={18} strokeWidth={1.75} />
                {busy
                  ? 'Waiting for biometrics...'
                  : 'Unlock with Biometrics (Fingerprint / Face)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setShowPasswordFallback(true)
                }}
                className="text-xs text-center hover:underline"
                style={{ color: 'var(--text-secondary)' }}
              >
                Use password instead
              </button>
            </>
          ) : (
            <>
              <button
                type="submit"
                disabled={busy}
                className="h-11 rounded-full text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-text)',
                }}
              >
                {lockedUser ? (
                  <>
                    <Lock size={16} strokeWidth={1.75} />
                    {busy ? 'Decrypting Vault...' : 'Unlock with Password'}
                  </>
                ) : mode === 'login' ? (
                  <>
                    <KeyRound size={16} strokeWidth={1.75} />
                    {busy ? 'Signing in...' : 'Sign in & Unlock'}
                  </>
                ) : mode === 'recover' ? (
                  <>
                    <KeyRound size={16} strokeWidth={1.75} />
                    {busy ? 'Recovering Vault...' : 'Reset password & Unlock'}
                  </>
                ) : (
                  <>
                    <UserPlus size={16} strokeWidth={1.75} />
                    {busy ? 'Creating encrypted Vault...' : 'Create encrypted Vault'}
                  </>
                )}
              </button>

              {canBiometricOnlyUnlock && showPasswordFallback && (
                <button
                  type="button"
                  onClick={() => {
                    setError('')
                    setPassword('')
                    setShowPasswordFallback(false)
                  }}
                  className="text-xs text-center hover:underline"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Back to Biometric Unlock
                </button>
              )}
            </>
          )}

          {!lockedUser && (mode === 'login' || mode === 'recover') && (
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'recover' : 'login')
                setError('')
                setPassword('')
                setConfirmPassword('')
              }}
              className="text-xs text-center hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              {mode === 'login'
                ? 'Forgot password? Use Recovery Key'
                : 'Back to password Sign in'}
            </button>
          )}

          {bioSupported && !lockedUser && mode === 'login' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBiometric()}
              className="h-11 rounded-full text-sm font-medium border flex items-center justify-center gap-2 transition-colors hover:bg-[var(--bg-raised)] disabled:opacity-50"
              style={{
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <Fingerprint
                size={18}
                strokeWidth={1.75}
                style={{ color: 'var(--accent)' }}
              />
              Sign in with Biometrics
            </button>
          )}
        </form>
      </div>
    </div>
  )
}
