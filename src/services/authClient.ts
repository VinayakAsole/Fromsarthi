import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser'
import {
  derivePasswordKek,
  derivePrfKek,
  deriveRecoverySecrets,
  exportVaultKeyBase64,
  generateMasterVaultKey,
  generateRandomBase64,
  generateRecoveryCode,
  importRawWrapKek,
  importVaultKeyBase64,
  normalizeWebAuthnPrfExtensions,
  prfValueToArrayBuffer,
  rowToSyncPayload,
  syncPayloadToRow,
  unwrapMasterVaultKey,
  wrapMasterVaultKey,
  type EncryptedDocumentRow,
  type SyncBlobItem,
} from './vaultCrypto.ts'

export interface BiometricCredentialInfo {
  id: string
  label: string
  prfEnabled: boolean
  createdAt: string
}

export interface AuthUser {
  id: string
  username: string
  displayName: string
  vaultSalt: string
  hasRecoveryKey: boolean
  hasBiometric: boolean
  biometrics: BiometricCredentialInfo[]
}

export interface AuthSessionResult {
  user: AuthUser
  vaultKey: CryptoKey
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || `Request failed (${res.status})`
    )
  }
  return data as T
}

const SAVED_PROFILE_KEY = 'formsarthi_saved_profile'
const LAST_USER_KEY = 'formsarthi_last_user'
const DEVICE_BIO_PREFIX = 'formsarthi_bio_device_'
const WINDOW_MVK_KEY = 'formsarthi_window_mvk'

export async function saveWindowSessionVaultKey(
  userId: string,
  vaultKey: CryptoKey
): Promise<void> {
  try {
    const keyB64 = await exportVaultKeyBase64(vaultKey)
    window.sessionStorage.setItem(
      WINDOW_MVK_KEY,
      JSON.stringify({ userId, keyB64 })
    )
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export async function restoreWindowSessionVaultKey(
  expectedUserId: string
): Promise<CryptoKey | null> {
  try {
    const raw = window.sessionStorage.getItem(WINDOW_MVK_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { userId?: string; keyB64?: string }
    if (!parsed || parsed.userId !== expectedUserId || !parsed.keyB64) {
      return null
    }
    return await importVaultKeyBase64(parsed.keyB64)
  } catch {
    return null
  }
}

export function hasWindowSessionVaultKey(): boolean {
  try {
    return Boolean(window.sessionStorage.getItem(WINDOW_MVK_KEY))
  } catch {
    return false
  }
}

export function clearWindowSessionVaultKey(): void {
  try {
    window.sessionStorage.removeItem(WINDOW_MVK_KEY)
  } catch {
    // Ignore
  }
}

export function saveRememberedProfile(user: AuthUser): void {
  try {
    localStorage.setItem(LAST_USER_KEY, user.username)
    localStorage.setItem(SAVED_PROFILE_KEY, JSON.stringify(user))
  } catch {
    // Ignore storage quota errors
  }
}

export function getRememberedProfile(): AuthUser | null {
  try {
    const raw = localStorage.getItem(SAVED_PROFILE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AuthUser>
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.username !== 'string') {
      return null
    }
    return {
      id: parsed.id,
      username: parsed.username,
      displayName: parsed.displayName || parsed.username,
      vaultSalt: parsed.vaultSalt || '',
      hasRecoveryKey: Boolean(parsed.hasRecoveryKey),
      hasBiometric: Boolean(parsed.hasBiometric),
      biometrics: Array.isArray(parsed.biometrics) ? parsed.biometrics : [],
    }
  } catch {
    return null
  }
}

export function clearRememberedProfile(): void {
  try {
    localStorage.removeItem(SAVED_PROFILE_KEY)
    localStorage.removeItem(LAST_USER_KEY)
  } catch {
    // Ignore
  }
}

export function hasDeviceBiometric(userId: string): boolean {
  try {
    return localStorage.getItem(`${DEVICE_BIO_PREFIX}${userId}`) === '1'
  } catch {
    return false
  }
}

export function markDeviceBiometric(userId: string): void {
  try {
    localStorage.setItem(`${DEVICE_BIO_PREFIX}${userId}`, '1')
  } catch {
    // Ignore
  }
}

export function clearDeviceBiometric(userId: string): void {
  try {
    localStorage.removeItem(`${DEVICE_BIO_PREFIX}${userId}`)
  } catch {
    // Ignore
  }
}

export function isBiometricSupported(): boolean {
  return browserSupportsWebAuthn()
}

export async function getCurrentSessionUser(): Promise<AuthUser | null> {
  const res = await fetch('/api/auth/me', { credentials: 'same-origin' })
  if (!res.ok) return null
  const data = (await res.json()) as { user: AuthUser }
  saveRememberedProfile(data.user)
  return data.user
}

export async function registerAccount(params: {
  username: string
  displayName: string
  password: string
}): Promise<AuthSessionResult> {
  const vaultSalt = generateRandomBase64(16)
  const mvk = await generateMasterVaultKey()
  const kek = await derivePasswordKek(params.password, vaultSalt)
  const wrappedMvkPassword = await wrapMasterVaultKey(mvk, kek)

  const data = await apiJson<{ user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: params.username,
      displayName: params.displayName,
      password: params.password,
      vaultSalt,
      wrappedMvkPassword,
    }),
  })

  saveRememberedProfile(data.user)
  return { user: data.user, vaultKey: mvk }
}

export async function loginWithPassword(params: {
  username: string
  password: string
}): Promise<AuthSessionResult> {
  const data = await apiJson<{ user: AuthUser; wrappedMvkPassword: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  )

  const kek = await derivePasswordKek(params.password, data.user.vaultSalt)
  const vaultKey = await unwrapMasterVaultKey(data.wrappedMvkPassword, kek)
  saveRememberedProfile(data.user)
  return { user: data.user, vaultKey }
}

export async function unlockActiveSessionWithPassword(
  password: string
): Promise<CryptoKey> {
  const data = await apiJson<{ vaultSalt: string; wrappedMvkPassword: string }>(
    '/api/auth/unlock-password',
    {
      method: 'POST',
      body: JSON.stringify({ password }),
    }
  )
  const kek = await derivePasswordKek(password, data.vaultSalt)
  return unwrapMasterVaultKey(data.wrappedMvkPassword, kek)
}

export function getNextFingerLabel(
  biometrics: BiometricCredentialInfo[] = []
): string {
  const used = new Set(biometrics.map((b) => b.label.trim().toLowerCase()))
  let n = 1
  while (used.has(`finger${n}`)) n += 1
  return `finger${n}`
}

export async function registerBiometricPasskey(
  vaultKey: CryptoKey,
  label = 'finger1'
): Promise<AuthUser> {
  if (!browserSupportsWebAuthn()) {
    throw new Error('This browser does not support WebAuthn biometric passkeys.')
  }

  const { options, challengeId } = await apiJson<{
    options: Parameters<typeof startRegistration>[0]['optionsJSON']
    challengeId: string
  }>('/api/webauthn/register/options', {
    method: 'POST',
    body: JSON.stringify({}),
  })

  const regResponse = await startRegistration({ optionsJSON: options })

  const bioWrapSecret = generateRandomBase64(32)
  const wrapKek = await importRawWrapKek(bioWrapSecret)
  const wrappedMvkBio = await wrapMasterVaultKey(vaultKey, wrapKek)

  const verified = await apiJson<{ user: AuthUser }>(
    '/api/webauthn/register/verify',
    {
      method: 'POST',
      body: JSON.stringify({
        challengeId,
        label,
        response: regResponse,
        prfEnabled: false,
        wrappedMvkBio,
        bioWrapSecret,
      }),
    }
  )

  // If authenticator supports PRF, upgrade credential so even the server wrap secret is eliminated
  const extResults = regResponse.clientExtensionResults as
    | { prf?: { enabled?: boolean } }
    | undefined
  if (extResults?.prf?.enabled) {
    try {
      const authInit = await apiJson<{
        options: Parameters<typeof startAuthentication>[0]['optionsJSON']
        challengeId: string
      }>('/api/webauthn/login/options', {
        method: 'POST',
        body: JSON.stringify({}),
      })
      authInit.options.extensions = {
        prf: {
          eval: {
            first: new TextEncoder().encode('FormSarthiVaultKeyV1'),
          },
        },
      }
      const authResp = await startAuthentication({
        optionsJSON: authInit.options,
      })
      const prfOut = (
        authResp.clientExtensionResults as
          | { prf?: { results?: { first?: ArrayBuffer | ArrayBufferView } } }
          | undefined
      )?.prf?.results?.first

      if (prfOut) {
        const prfKek = await derivePrfKek(prfValueToArrayBuffer(prfOut))
        const prfWrapped = await wrapMasterVaultKey(vaultKey, prfKek)
        const upgraded = await apiJson<{ user: AuthUser }>(
          '/api/webauthn/credentials/upgrade-prf',
          {
            method: 'POST',
            body: JSON.stringify({
              credentialId: regResponse.id,
              wrappedMvkBio: prfWrapped,
            }),
          }
        )
        markDeviceBiometric(upgraded.user.id)
        saveRememberedProfile(upgraded.user)
        return upgraded.user
      }
    } catch {
      // Non-fatal: server-gated WebAuthn wrap remains active
    }
  }

  markDeviceBiometric(verified.user.id)
  saveRememberedProfile(verified.user)
  return verified.user
}

export async function loginOrUnlockWithBiometric(
  username?: string
): Promise<AuthSessionResult> {
  if (!browserSupportsWebAuthn()) {
    throw new Error('This browser does not support WebAuthn biometric passkeys.')
  }

  const { options, challengeId } = await apiJson<{
    options: Parameters<typeof startAuthentication>[0]['optionsJSON']
    challengeId: string
  }>('/api/webauthn/login/options', {
    method: 'POST',
    body: JSON.stringify({ username }),
  })

  const normalizedOptions = normalizeWebAuthnPrfExtensions(options)
  let authResp
  try {
    authResp = await startAuthentication({ optionsJSON: normalizedOptions })
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === 'NotAllowedError' || /not allowed|timed out|cancel/i.test(err.message))
    ) {
      throw new Error(
        'Biometric prompt was cancelled or no passkey for this account exists on this device. Sign in with your Password and enroll this device in Settings → Add biometric.'
      )
    }
    throw err
  }

  const verified = await apiJson<{
    user: AuthUser
    prfEnabled: boolean
    wrappedMvkBio: string
    bioWrapSecret: string | null
  }>('/api/webauthn/login/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, response: authResp }),
  })

  let kek: CryptoKey
  if (verified.prfEnabled) {
    const prfFirst = (
      authResp.clientExtensionResults as
        | { prf?: { results?: { first?: ArrayBuffer | ArrayBufferView | string } } }
        | undefined
    )?.prf?.results?.first
    if (!prfFirst) {
      throw new Error('Authenticator did not return PRF biometric key.')
    }
    kek = await derivePrfKek(prfValueToArrayBuffer(prfFirst))
  } else {
    if (!verified.bioWrapSecret) {
      throw new Error('Server did not release biometric wrap key.')
    }
    kek = await importRawWrapKek(verified.bioWrapSecret)
  }

  const vaultKey = await unwrapMasterVaultKey(verified.wrappedMvkBio, kek)
  markDeviceBiometric(verified.user.id)
  saveRememberedProfile(verified.user)
  return { user: verified.user, vaultKey }
}

export async function removeBiometricPasskey(credId: string): Promise<AuthUser> {
  const data = await apiJson<{ user: AuthUser }>(
    `/api/webauthn/credentials/${encodeURIComponent(credId)}`,
    { method: 'DELETE' }
  )
  if (data.user.biometrics.length === 0) {
    clearDeviceBiometric(data.user.id)
  }
  saveRememberedProfile(data.user)
  return data.user
}

export async function logoutSession(): Promise<void> {
  clearWindowSessionVaultKey()
  clearRememberedProfile()
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    })
  } catch {
    // Allow local Vault lock/sign-out to proceed even when offline or server is unreachable
  }
}

export async function changeAccountPassword(params: {
  vaultKey: CryptoKey
  currentPassword: string
  newPassword: string
}): Promise<AuthUser> {
  const newVaultSalt = generateRandomBase64(16)
  const newKek = await derivePasswordKek(params.newPassword, newVaultSalt)
  const newWrappedMvkPassword = await wrapMasterVaultKey(params.vaultKey, newKek)

  const data = await apiJson<{ user: AuthUser }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({
      currentPassword: params.currentPassword,
      newPassword: params.newPassword,
      newVaultSalt,
      newWrappedMvkPassword,
    }),
  })
  return data.user
}

export async function setupRecoveryKey(
  vaultKey: CryptoKey,
  currentPassword: string
): Promise<{ user: AuthUser; recoveryCode: string }> {
  const recoveryCode = generateRecoveryCode()
  const recoverySalt = generateRandomBase64(16)
  const { authKey, kek } = await deriveRecoverySecrets(recoveryCode, recoverySalt)
  const wrappedMvkRecovery = await wrapMasterVaultKey(vaultKey, kek)

  const data = await apiJson<{ user: AuthUser }>('/api/auth/recovery/setup', {
    method: 'POST',
    body: JSON.stringify({
      currentPassword,
      recoveryAuthKey: authKey,
      recoverySalt,
      wrappedMvkRecovery,
    }),
  })
  return { user: data.user, recoveryCode }
}

export async function recoverPasswordWithKey(params: {
  username: string
  recoveryCode: string
  newPassword: string
}): Promise<AuthSessionResult> {
  const tempSalt = generateRandomBase64(16)
  const { authKey } = await deriveRecoverySecrets(params.recoveryCode, tempSalt)

  const startData = await apiJson<{
    recoverySalt: string
    wrappedMvkRecovery: string
  }>('/api/auth/recovery/start', {
    method: 'POST',
    body: JSON.stringify({
      username: params.username,
      recoveryAuthKey: authKey,
    }),
  })

  const { kek: recoveryKek } = await deriveRecoverySecrets(
    params.recoveryCode,
    startData.recoverySalt
  )
  const vaultKey = await unwrapMasterVaultKey(startData.wrappedMvkRecovery, recoveryKek)

  const newVaultSalt = generateRandomBase64(16)
  const newKek = await derivePasswordKek(params.newPassword, newVaultSalt)
  const newWrappedMvkPassword = await wrapMasterVaultKey(vaultKey, newKek)

  const completeData = await apiJson<{ user: AuthUser }>(
    '/api/auth/recovery/complete',
    {
      method: 'POST',
      body: JSON.stringify({
        username: params.username,
        recoveryAuthKey: authKey,
        newPassword: params.newPassword,
        newVaultSalt,
        newWrappedMvkPassword,
      }),
    }
  )

  saveRememberedProfile(completeData.user)
  return { user: completeData.user, vaultKey }
}

export async function deleteServerAccount(password: string): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/auth/delete-account', {
    method: 'POST',
    body: JSON.stringify({ password }),
  })
  clearWindowSessionVaultKey()
  clearRememberedProfile()
}

export interface RemoteSyncResponse {
  docs: SyncBlobItem[]
  deletedIds: { id: string; updatedAt: string }[]
}

export async function fetchCloudVaultSync(): Promise<RemoteSyncResponse> {
  return apiJson<RemoteSyncResponse>('/api/vault/sync', { method: 'GET' })
}

export async function pushCloudVaultRows(
  rows: EncryptedDocumentRow[]
): Promise<void> {
  if (rows.length === 0) return
  await apiJson<{ synced: number }>('/api/vault/sync', {
    method: 'PUT',
    body: JSON.stringify({ docs: rows.map(rowToSyncPayload) }),
  })
}

export async function deleteCloudVaultDoc(docId: string): Promise<void> {
  await apiJson<{ ok: boolean }>(
    `/api/vault/sync/${encodeURIComponent(docId)}`,
    { method: 'DELETE' }
  )
}

export async function clearCloudVault(): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/vault/sync', { method: 'DELETE' })
}

export function buildRowFromSync(
  item: SyncBlobItem,
  ownerId: string
): EncryptedDocumentRow {
  return syncPayloadToRow(item, ownerId)
}
