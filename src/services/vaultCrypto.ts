import type { DocumentRecord } from '../types.ts'

export interface EncryptedDocumentRow {
  id: string
  ownerId: string
  updatedAt: string
  iv: string
  payload: ArrayBuffer
}

const PBKDF2_ITERATIONS = 310_000

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export function base64UrlToUint8Array(b64u: string): Uint8Array<ArrayBuffer> {
  const std = b64u.replace(/-/g, '+').replace(/_/g, '/')
  const pad = std.length % 4 === 0 ? '' : '='.repeat(4 - (std.length % 4))
  const decoded = fromBase64(std + pad)
  const out = new Uint8Array(new ArrayBuffer(decoded.length))
  out.set(decoded)
  return out
}

export function normalizeWebAuthnPrfExtensions<
  T extends { extensions?: object },
>(options: T): T {
  const extObj = options?.extensions as Record<string, unknown> | undefined
  const prf = extObj?.prf as
    | {
        eval?: { first?: unknown; second?: unknown }
        evalByCredential?: Record<string, { first?: unknown; second?: unknown }>
      }
    | undefined
  if (!prf) return options

  const convertVals = (v?: { first?: unknown; second?: unknown }) => {
    if (!v) return v
    return {
      ...v,
      ...(typeof v.first === 'string'
        ? { first: base64UrlToUint8Array(v.first) }
        : {}),
      ...(typeof v.second === 'string'
        ? { second: base64UrlToUint8Array(v.second) }
        : {}),
    }
  }

  const nextEvalByCred = prf.evalByCredential
    ? Object.fromEntries(
        Object.entries(prf.evalByCredential).map(([k, v]) => [k, convertVals(v)])
      )
    : undefined

  return {
    ...options,
    extensions: {
      ...extObj,
      prf: {
        ...prf,
        ...(prf.eval ? { eval: convertVals(prf.eval) } : {}),
        ...(nextEvalByCred ? { evalByCredential: nextEvalByCred } : {}),
      },
    },
  } as T
}

export function prfValueToArrayBuffer(
  val: ArrayBuffer | ArrayBufferView | string
): ArrayBuffer {
  if (val instanceof ArrayBuffer) return val
  if (ArrayBuffer.isView(val)) {
    return val.buffer.slice(
      val.byteOffset,
      val.byteOffset + val.byteLength
    ) as ArrayBuffer
  }
  return base64UrlToUint8Array(String(val)).buffer
}

export function generateRandomBase64(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return toBase64(bytes)
}

export function generateRecoveryCode(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let raw = ''
  for (let i = 0; i < bytes.length; i++) {
    raw += alphabet[bytes[i] % alphabet.length]
  }
  return `FS-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export async function deriveRecoverySecrets(
  code: string,
  recoverySaltBase64: string
): Promise<{ authKey: string; kek: CryptoKey }> {
  const normalized = normalizeRecoveryCode(code)
  if (normalized.length < 12) {
    throw new Error('Enter your full Recovery Key (e.g. FS-XXXX-XXXX-XXXX-XXXX).')
  }
  const enc = new TextEncoder()
  const digest = await crypto.subtle.digest(
    'SHA-256',
    enc.encode(`FormSarthi-Recovery-Auth|${normalized}`)
  )
  const authKey = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  const kek = await derivePasswordKek(normalized, recoverySaltBase64)
  return { authKey, kek }
}

export interface SyncBlobItem {
  id: string
  updatedAt: string
  iv: string
  payloadBase64: string
}

export function rowToSyncPayload(row: EncryptedDocumentRow): SyncBlobItem {
  return {
    id: row.id,
    updatedAt: row.updatedAt,
    iv: row.iv,
    payloadBase64: toBase64(new Uint8Array(row.payload)),
  }
}

export function syncPayloadToRow(
  item: SyncBlobItem,
  ownerId: string
): EncryptedDocumentRow {
  const bytes = fromBase64(item.payloadBase64)
  return {
    id: item.id,
    ownerId,
    updatedAt: item.updatedAt,
    iv: item.iv,
    payload: bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer,
  }
}

export async function generateMasterVaultKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ])
}

export async function exportVaultKeyBase64(mvk: CryptoKey): Promise<string> {
  const raw = await crypto.subtle.exportKey('raw', mvk)
  return toBase64(new Uint8Array(raw))
}

export async function importVaultKeyBase64(b64: string): Promise<CryptoKey> {
  const raw = fromBase64(b64)
  return crypto.subtle.importKey(
    'raw',
    raw as BufferSource,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

export async function derivePasswordKek(
  password: string,
  vaultSaltBase64: string
): Promise<CryptoKey> {
  const enc = new TextEncoder()
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  const salt = fromBase64(vaultSaltBase64)
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function derivePrfKek(prfBytes: ArrayBuffer): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    prfBytes,
    'HKDF',
    false,
    ['deriveKey']
  )
  const enc = new TextEncoder()
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: enc.encode('FormSarthi-PRF-Salt-v1'),
      info: enc.encode('MasterVaultKey-Wrap'),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function importRawWrapKek(
  base64Secret: string
): Promise<CryptoKey> {
  const raw = fromBase64(base64Secret)
  return crypto.subtle.importKey(
    'raw',
    raw as BufferSource,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function wrapMasterVaultKey(
  mvk: CryptoKey,
  kek: CryptoKey
): Promise<string> {
  const rawMvk = await crypto.subtle.exportKey('raw', mvk)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    kek,
    rawMvk
  )
  return JSON.stringify({
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(ct)),
  })
}

export async function unwrapMasterVaultKey(
  wrappedJson: string,
  kek: CryptoKey
): Promise<CryptoKey> {
  const { iv, ct } = JSON.parse(wrappedJson) as { iv: string; ct: string }
  const rawMvk = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(iv) as BufferSource },
    kek,
    fromBase64(ct) as BufferSource
  )
  return crypto.subtle.importKey(
    'raw',
    rawMvk,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

export async function encryptDocumentRecord(
  doc: DocumentRecord,
  ownerId: string,
  mvk: CryptoKey
): Promise<EncryptedDocumentRow> {
  const { originalFileBlob, ...meta } = doc
  const metaBytes = new TextEncoder().encode(JSON.stringify(meta))
  const blobBytes = new Uint8Array(await originalFileBlob.arrayBuffer())

  const envelope = new Uint8Array(4 + metaBytes.length + blobBytes.length)
  new DataView(envelope.buffer).setUint32(0, metaBytes.length, false)
  envelope.set(metaBytes, 4)
  envelope.set(blobBytes, 4 + metaBytes.length)

  const iv = crypto.getRandomValues(new Uint8Array(12))
  const payload = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    mvk,
    envelope
  )

  return {
    id: doc.id,
    ownerId,
    updatedAt: new Date().toISOString(),
    iv: toBase64(iv),
    payload,
  }
}

export async function decryptDocumentRecord(
  row: EncryptedDocumentRow,
  mvk: CryptoKey
): Promise<DocumentRecord> {
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(row.iv) as BufferSource },
    mvk,
    row.payload
  )
  const bytes = new Uint8Array(plainBuf)
  const metaLen = new DataView(plainBuf).getUint32(0, false)
  const metaJson = new TextDecoder().decode(bytes.subarray(4, 4 + metaLen))
  const meta = JSON.parse(metaJson) as Omit<DocumentRecord, 'originalFileBlob'>
  const blobBytes = bytes.subarray(4 + metaLen)
  const originalFileBlob = new Blob([blobBytes], {
    type: meta.mimeType || 'application/octet-stream',
  })

  return {
    ...meta,
    originalFileBlob,
  }
}

export interface EncryptedBackupBundle {
  version: 1
  username: string
  exportedAt: string
  records: {
    id: string
    updatedAt: string
    iv: string
    payloadBase64: string
  }[]
}

export function serializeEncryptedBackup(
  rows: EncryptedDocumentRow[],
  username: string
): string {
  const bundle: EncryptedBackupBundle = {
    version: 1,
    username,
    exportedAt: new Date().toISOString(),
    records: rows.map((r) => ({
      id: r.id,
      updatedAt: r.updatedAt,
      iv: r.iv,
      payloadBase64: toBase64(new Uint8Array(r.payload)),
    })),
  }
  return JSON.stringify(bundle)
}

export async function parseAndVerifyEncryptedBackup(
  backupText: string,
  targetOwnerId: string,
  mvk: CryptoKey
): Promise<{ rows: EncryptedDocumentRow[]; docs: DocumentRecord[] }> {
  let parsed: Partial<EncryptedBackupBundle>
  try {
    parsed = JSON.parse(backupText) as Partial<EncryptedBackupBundle>
  } catch {
    throw new Error('Invalid .fsbackup file — select a valid FormSarthi backup file.')
  }
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.records)) {
    throw new Error('Invalid backup file format.')
  }

  const rows: EncryptedDocumentRow[] = []
  const docs: DocumentRecord[] = []

  for (const item of parsed.records) {
    if (!item?.id || !item?.iv || !item?.payloadBase64) {
      throw new Error('Corrupted record inside backup file.')
    }
    const payloadBytes = fromBase64(item.payloadBase64)
    const row: EncryptedDocumentRow = {
      id: String(item.id),
      ownerId: targetOwnerId,
      updatedAt: String(item.updatedAt || new Date().toISOString()),
      iv: String(item.iv),
      payload: payloadBytes.buffer.slice(
        payloadBytes.byteOffset,
        payloadBytes.byteOffset + payloadBytes.byteLength
      ) as ArrayBuffer,
    }

    let doc: DocumentRecord
    try {
      doc = await decryptDocumentRecord(row, mvk)
    } catch {
      throw new Error(
        'Backup could not be decrypted with your account key. Sign in with the original account.'
      )
    }
    rows.push(row)
    docs.push(doc)
  }

  return { rows, docs }
}
