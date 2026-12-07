import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { db, DATA_DIR } from './db.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const DIST_DIR = path.join(ROOT_DIR, 'dist')
const PORT = Number(process.env.PORT || 8787)
const HOST =
  process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
const AI_DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT || 100)
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 90 // 90 days (sliding)
const CHALLENGE_TTL_MS = 1000 * 60 * 2 // 2 minutes
const COOKIE_NAME = 'fs_sid'
const MAX_BODY_BYTES = 12 * 1024 * 1024 // 12 MB for base64 document extraction

function loadEnvLocal() {
  const envPath = path.join(ROOT_DIR, '.env.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line)
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
    }
  }
}
loadEnvLocal()

function getServerWrapSecret() {
  if (process.env.SERVER_WRAP_SECRET) {
    return crypto.createHash('sha256').update(process.env.SERVER_WRAP_SECRET).digest()
  }
  const secretPath = path.join(DATA_DIR, '.secret')
  if (fs.existsSync(secretPath)) {
    return Buffer.from(fs.readFileSync(secretPath, 'utf8').trim(), 'hex')
  }
  const fresh = crypto.randomBytes(32)
  fs.writeFileSync(secretPath, fresh.toString('hex'), { mode: 0o600 })
  return fresh
}

const SERVER_WRAP_KEY = getServerWrapSecret()

function getGeminiApiKey() {
  return (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim()
}

// ── Password Hashing (scrypt) ────────────────────────────────────────────────
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

function verifyPassword(password, storedHash) {
  const [salt, hashHex] = String(storedHash).split(':')
  if (!salt || !hashHex) return false
  const derived = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(hashHex, 'hex')
  if (derived.length !== expected.length) return false
  return crypto.timingSafeEqual(derived, expected)
}

// ── Server-Side AES-256-GCM Encryption for Non-PRF Biometric Key Share ───────
function encryptServerSecret(plainText) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', SERVER_WRAP_KEY, iv)
  const enc = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return JSON.stringify({
    iv: iv.toString('base64'),
    ct: enc.toString('base64'),
    tag: tag.toString('base64'),
  })
}

function decryptServerSecret(jsonStr) {
  const { iv, ct, tag } = JSON.parse(jsonStr)
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    SERVER_WRAP_KEY,
    Buffer.from(iv, 'base64')
  )
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  const dec = Buffer.concat([
    decipher.update(Buffer.from(ct, 'base64')),
    decipher.final(),
  ])
  return dec.toString('utf8')
}

// ── Rate Limiter (Auth Brute-Force Protection) ───────────────────────────────
const rateBuckets = new Map()
function checkRateLimit(key, maxHits = 15, windowMs = 5 * 60 * 1000) {
  const now = Date.now()
  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets) {
      if (now > v.resetAt) rateBuckets.delete(k)
    }
  }
  const entry = rateBuckets.get(key)
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  entry.count += 1
  return entry.count <= maxHits
}

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

// ── HTTP Helpers ─────────────────────────────────────────────────────────────
function parseCookies(req) {
  const raw = req.headers.cookie || ''
  const out = {}
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim())
    }
  }
  return out
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function isHttpsProduction() {
  return process.env.NODE_ENV === 'production' && process.env.ALLOW_HTTP !== '1'
}

function getClientIp(req) {
  const trustProxy = process.env.TRUST_PROXY === '1' || process.env.NODE_ENV === 'production'
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for']
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim()
    }
  }
  return req.socket.remoteAddress || 'unknown'
}

function checkAndIncrementAiQuota(userId) {
  if (!Number.isFinite(AI_DAILY_LIMIT) || AI_DAILY_LIMIT <= 0) return true
  const dayUtc = new Date().toISOString().slice(0, 10)
  const existing = db
    .prepare('SELECT count FROM ai_daily_usage WHERE user_id = ? AND day_utc = ?')
    .get(userId, dayUtc)
  if (existing && existing.count >= AI_DAILY_LIMIT) {
    return false
  }
  db.prepare(
    `INSERT INTO ai_daily_usage (user_id, day_utc, count) VALUES (?, ?, 1)
     ON CONFLICT(user_id, day_utc) DO UPDATE SET count = count + 1`
  ).run(userId, dayUtc)
  return true
}

function createSessionCookieHeader(token, maxAgeSec) {
  return `${COOKIE_NAME}=${encodeURIComponent(
    token
  )}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${isHttpsProduction() ? '; Secure' : ''}`
}

function issueSession(res, userId) {
  const rawToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashToken(rawToken)
  const expiresAt = Date.now() + SESSION_TTL_MS
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt
  )
  res.setHeader('Set-Cookie', createSessionCookieHeader(rawToken, Math.floor(SESSION_TTL_MS / 1000)))
}

function maybeRefreshSession(req, res, authUser) {
  const cookies = parseCookies(req)
  const rawToken = cookies[COOKIE_NAME]
  if (!rawToken || !authUser) return
  const renewThresholdMs = SESSION_TTL_MS - 1000 * 60 * 60 * 24 // Refresh at most once per day
  if (authUser.sessionExpiresAt - Date.now() < renewThresholdMs) {
    const newExpiresAt = Date.now() + SESSION_TTL_MS
    db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(
      newExpiresAt,
      authUser.tokenHash
    )
    res.setHeader('Set-Cookie', createSessionCookieHeader(rawToken, Math.floor(SESSION_TTL_MS / 1000)))
  }
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req)
  const rawToken = cookies[COOKIE_NAME]
  if (!rawToken) return null
  const tokenHash = hashToken(rawToken)
  const session = db
    .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash)
  if (!session) return null
  if (session.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash)
    return null
  }
  const user = db
    .prepare(
      'SELECT id, username, display_name, vault_salt, wrapped_mvk_password, recovery_hash, created_at FROM users WHERE id = ?'
    )
    .get(session.user_id)
  return user ? { ...user, tokenHash, sessionExpiresAt: session.expires_at } : null
}

function getRpContext(req) {
  if (process.env.PUBLIC_ORIGIN) {
    try {
      const pub = new URL(process.env.PUBLIC_ORIGIN)
      return { rpID: pub.hostname, origin: pub.origin }
    } catch {
      // fall through
    }
  }
  const forwardedHost =
    (process.env.TRUST_PROXY === '1' || process.env.NODE_ENV === 'production') &&
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : ''
  const hostHeader = forwardedHost || req.headers.host || `localhost:${PORT}`
  const forwardedProto =
    (process.env.TRUST_PROXY === '1' || process.env.NODE_ENV === 'production') &&
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : ''
  const proto = forwardedProto || (isHttpsProduction() ? 'https' : 'http')
  const originHeader = req.headers.origin
  if (originHeader) {
    try {
      const u = new URL(originHeader)
      return { rpID: u.hostname, origin: u.origin }
    } catch {
      // fall through
    }
  }
  return { rpID: hostHeader.split(':')[0], origin: `${proto}://${hostHeader}` }
}

function verifySameOrigin(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    return false
  }
  const originHeader = req.headers.origin
  if (!originHeader) return true
  let parsedOrigin
  try {
    parsedOrigin = new URL(originHeader)
  } catch {
    return false
  }
  if (process.env.PUBLIC_ORIGIN) {
    try {
      return parsedOrigin.origin === new URL(process.env.PUBLIC_ORIGIN).origin
    } catch {
      return false
    }
  }
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim()
  if (host && parsedOrigin.host === host) {
    return true
  }
  if (process.env.NODE_ENV !== 'production') {
    const localHosts = new Set(['localhost', '127.0.0.1'])
    if (localHosts.has(parsedOrigin.hostname) && localHosts.has(host.split(':')[0])) {
      return true
    }
  }
  return false
}

function getBaseSecurityHeaders() {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
  }
  if (isHttpsProduction()) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
  }
  return headers
}

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' blob: data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ')

function tryServeStatic(req, res, pathname) {
  if (!fs.existsSync(DIST_DIR)) return false
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return false
  }
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
  let target = path.resolve(DIST_DIR, rel)
  const distPrefix = DIST_DIR + path.sep
  if (target !== DIST_DIR && !target.startsWith(distPrefix)) {
    sendJson(res, 403, { error: 'Forbidden' })
    return true
  }

  let isFallback = false
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    if (path.extname(rel)) return false
    target = path.join(DIST_DIR, 'index.html')
    if (!fs.existsSync(target)) return false
    isFallback = true
  }

  const ext = path.extname(target).toLowerCase()
  const mime = STATIC_MIME[ext] || 'application/octet-stream'
  const isImmutableAsset = !isFallback && rel.startsWith('assets/')
  const cacheControl = isImmutableAsset
    ? 'public, max-age=31536000, immutable'
    : 'no-cache'

  const headers = {
    'Content-Type': mime,
    'Cache-Control': cacheControl,
    ...getBaseSecurityHeaders(),
  }
  if (ext === '.html') {
    headers['Content-Security-Policy'] = HTML_CSP
  }
  res.writeHead(200, headers)
  if (req.method === 'HEAD') {
    res.end()
  } else {
    fs.createReadStream(target).pipe(res)
  }
  return true
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...getBaseSecurityHeaders(),
  })
  res.end(JSON.stringify(data))
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    let settled = false
    const chunks = []
    req.on('data', (chunk) => {
      if (settled) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        settled = true
        reject(new HttpError(413, 'Request payload too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      try {
        const text = Buffer.concat(chunks).toString('utf8')
        const parsed = text ? JSON.parse(text) : {}
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new HttpError(400, 'JSON object body required'))
          return
        }
        resolve(parsed)
      } catch {
        reject(new HttpError(400, 'Invalid JSON payload'))
      }
    })
    req.on('error', (err) => {
      if (!settled) {
        settled = true
        reject(err)
      }
    })
  })
}

function sanitizeUsername(raw) {
  return String(raw || '').trim().toLowerCase()
}

function isValidUsername(u) {
  return /^[a-z0-9._-]{3,32}$/.test(u)
}

function serializeUserPublic(user) {
  const creds = db
    .prepare('SELECT id, label, prf_enabled, created_at FROM webauthn_credentials WHERE user_id = ?')
    .all(user.id)
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    vaultSalt: user.vault_salt,
    hasRecoveryKey: Boolean(user.recovery_hash),
    hasBiometric: creds.length > 0,
    biometrics: creds.map((c) => ({
      id: c.id,
      label: c.label,
      prfEnabled: Boolean(c.prf_enabled),
      createdAt: c.created_at,
    })),
  }
}

// ── Route Handler ────────────────────────────────────────────────────────────
export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const method = req.method || 'GET'
  const ip = getClientIp(req)

  // Cleanup expired challenges occasionally
  db.prepare('DELETE FROM challenges WHERE expires_at < ?').run(Date.now())

  try {
    if ((method === 'GET' || method === 'HEAD') && !url.pathname.startsWith('/api/')) {
      if (tryServeStatic(req, res, url.pathname)) return
    }

    if (
      url.pathname.startsWith('/api/') &&
      method !== 'GET' &&
      method !== 'HEAD' &&
      !verifySameOrigin(req)
    ) {
      return sendJson(res, 403, { error: 'Cross-site request blocked.' })
    }

    if (method === 'GET' && url.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true })
    }

    // ── Register ──
    if (method === 'POST' && url.pathname === '/api/auth/register') {
      if (!checkRateLimit(`reg:${ip}`, 10)) {
        return sendJson(res, 429, { error: 'Too many registration attempts. Wait a few minutes.' })
      }
      const body = await readJsonBody(req)
      const username = sanitizeUsername(body.username)
      const displayName = String(body.displayName || username).trim().slice(0, 60)
      const password = String(body.password || '')
      const vaultSalt = String(body.vaultSalt || '')
      const wrappedMvkPassword = String(body.wrappedMvkPassword || '')

      if (!isValidUsername(username)) {
        return sendJson(res, 400, {
          error: 'Username must be 3-32 characters (letters, numbers, ., _, -).',
        })
      }
      if (password.length < 8 || password.length > 256) {
        return sendJson(res, 400, { error: 'Password must be 8-256 characters.' })
      }
      if (
        vaultSalt.length < 8 ||
        vaultSalt.length > 256 ||
        wrappedMvkPassword.length < 16 ||
        wrappedMvkPassword.length > 4096
      ) {
        return sendJson(res, 400, { error: 'Invalid client vault encryption key material.' })
      }

      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username)
      if (existing) {
        return sendJson(res, 409, { error: 'Username already exists.' })
      }

      const userId = `usr_${crypto.randomUUID()}`
      const passwordHash = hashPassword(password)
      const now = new Date().toISOString()

      db.prepare(
        `INSERT INTO users (id, username, display_name, password_hash, vault_salt, wrapped_mvk_password, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(userId, username, displayName, passwordHash, vaultSalt, wrappedMvkPassword, now)

      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId)
      issueSession(res, userId)
      return sendJson(res, 201, { user: serializeUserPublic(user) })
    }

    // ── Password Login ──
    if (method === 'POST' && url.pathname === '/api/auth/login') {
      const body = await readJsonBody(req)
      const username = sanitizeUsername(body.username)
      const password = String(body.password || '')
      if (
        !checkRateLimit(`login:${ip}:${username}`, 15) ||
        !checkRateLimit(`login-ip:${ip}`, 60)
      ) {
        return sendJson(res, 429, { error: 'Too many login attempts. Wait a few minutes.' })
      }

      const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username)
      if (!user || password.length > 256 || !verifyPassword(password, user.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid username or password.' })
      }

      issueSession(res, user.id)
      return sendJson(res, 200, {
        user: serializeUserPublic(user),
        wrappedMvkPassword: user.wrapped_mvk_password,
      })
    }

    // ── Session Check ──
    if (method === 'GET' && url.pathname === '/api/auth/me') {
      const user = getAuthenticatedUser(req)
      if (!user) {
        return sendJson(res, 401, { error: 'Not authenticated' })
      }
      maybeRefreshSession(req, res, user)
      return sendJson(res, 200, { user: serializeUserPublic(user) })
    }

    // ── Password Unlock (for active session after reload) ──
    if (method === 'POST' && url.pathname === '/api/auth/unlock-password') {
      if (!checkRateLimit(`unlock:${ip}`, 15)) {
        return sendJson(res, 429, { error: 'Too many unlock attempts. Wait a few minutes.' })
      }
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Session expired. Sign in again.' })

      const body = await readJsonBody(req)
      const password = String(body.password || '')
      const fullUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id)
      if (!fullUser || !verifyPassword(password, fullUser.password_hash)) {
        return sendJson(res, 401, { error: 'Incorrect password.' })
      }
      return sendJson(res, 200, {
        vaultSalt: fullUser.vault_salt,
        wrappedMvkPassword: fullUser.wrapped_mvk_password,
      })
    }

    // ── Logout ──
    if (method === 'POST' && url.pathname === '/api/auth/logout') {
      const authUser = getAuthenticatedUser(req)
      if (authUser) {
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(authUser.tokenHash)
      }
      res.setHeader('Set-Cookie', createSessionCookieHeader('', 0))
      return sendJson(res, 200, { ok: true })
    }

    // ── Change Password (re-wraps client MVK, revokes other sessions) ──
    if (method === 'POST' && url.pathname === '/api/auth/change-password') {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })
      if (!checkRateLimit(`chgpw:${ip}:${authUser.id}`, 10)) {
        return sendJson(res, 429, { error: 'Too many password change attempts. Wait a few minutes.' })
      }
      const body = await readJsonBody(req)
      const currentPassword = String(body.currentPassword || '')
      const newPassword = String(body.newPassword || '')
      const newVaultSalt = String(body.newVaultSalt || '')
      const newWrappedMvkPassword = String(body.newWrappedMvkPassword || '')

      if (newPassword.length < 8 || newPassword.length > 256) {
        return sendJson(res, 400, { error: 'New password must be 8-256 characters.' })
      }
      if (
        newVaultSalt.length < 8 ||
        newVaultSalt.length > 256 ||
        newWrappedMvkPassword.length < 16 ||
        newWrappedMvkPassword.length > 4096
      ) {
        return sendJson(res, 400, { error: 'Invalid vault key material.' })
      }

      const fullUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id)
      if (!fullUser || currentPassword.length > 256 || !verifyPassword(currentPassword, fullUser.password_hash)) {
        return sendJson(res, 401, { error: 'Current password is incorrect.' })
      }

      const newHash = hashPassword(newPassword)
      db.prepare(
        'UPDATE users SET password_hash = ?, vault_salt = ?, wrapped_mvk_password = ? WHERE id = ?'
      ).run(newHash, newVaultSalt, newWrappedMvkPassword, authUser.id)
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(
        authUser.id,
        authUser.tokenHash
      )
      const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id)
      return sendJson(res, 200, { user: serializeUserPublic(updatedUser) })
    }

    // ── Recovery Key Setup (requires current password; zero-knowledge) ──
    if (method === 'POST' && url.pathname === '/api/auth/recovery/setup') {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })
      const body = await readJsonBody(req)
      const currentPassword = String(body.currentPassword || '')
      const recoveryAuthKey = String(body.recoveryAuthKey || '')
      const recoverySalt = String(body.recoverySalt || '')
      const wrappedMvkRecovery = String(body.wrappedMvkRecovery || '')

      if (
        recoveryAuthKey.length < 32 ||
        recoveryAuthKey.length > 256 ||
        recoverySalt.length < 8 ||
        recoverySalt.length > 256 ||
        wrappedMvkRecovery.length < 16 ||
        wrappedMvkRecovery.length > 4096
      ) {
        return sendJson(res, 400, { error: 'Invalid recovery key material.' })
      }

      const fullUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id)
      if (!fullUser || currentPassword.length > 256 || !verifyPassword(currentPassword, fullUser.password_hash)) {
        return sendJson(res, 401, { error: 'Current password is incorrect.' })
      }

      const recoveryHash = hashPassword(recoveryAuthKey)
      db.prepare(
        'UPDATE users SET recovery_hash = ?, recovery_salt = ?, wrapped_mvk_recovery = ? WHERE id = ?'
      ).run(recoveryHash, recoverySalt, wrappedMvkRecovery, authUser.id)
      const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id)
      return sendJson(res, 200, { user: serializeUserPublic(updatedUser) })
    }

    // ── Recovery Start & Complete (unauthenticated password reset via Recovery Key) ──
    if (method === 'POST' && url.pathname === '/api/auth/recovery/start') {
      const body = await readJsonBody(req)
      const username = sanitizeUsername(body.username)
      const recoveryAuthKey = String(body.recoveryAuthKey || '')
      if (!checkRateLimit(`rec:${ip}:${username}`, 10)) {
        return sendJson(res, 429, { error: 'Too many recovery attempts. Wait a few minutes.' })
      }
      const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username)
      if (
        !user ||
        !user.recovery_hash ||
        recoveryAuthKey.length < 32 ||
        recoveryAuthKey.length > 256 ||
        !verifyPassword(recoveryAuthKey, user.recovery_hash)
      ) {
        return sendJson(res, 401, { error: 'Invalid username or recovery key.' })
      }
      return sendJson(res, 200, {
        recoverySalt: user.recovery_salt,
        wrappedMvkRecovery: user.wrapped_mvk_recovery,
      })
    }

    if (method === 'POST' && url.pathname === '/api/auth/recovery/complete') {
      const body = await readJsonBody(req)
      const username = sanitizeUsername(body.username)
      const recoveryAuthKey = String(body.recoveryAuthKey || '')
      const newPassword = String(body.newPassword || '')
      const newVaultSalt = String(body.newVaultSalt || '')
      const newWrappedMvkPassword = String(body.newWrappedMvkPassword || '')

      if (!checkRateLimit(`rec:${ip}:${username}`, 10)) {
        return sendJson(res, 429, { error: 'Too many recovery attempts. Wait a few minutes.' })
      }
      if (newPassword.length < 8 || newPassword.length > 256) {
        return sendJson(res, 400, { error: 'New password must be 8-256 characters.' })
      }
      if (
        newVaultSalt.length < 8 ||
        newVaultSalt.length > 256 ||
        newWrappedMvkPassword.length < 16 ||
        newWrappedMvkPassword.length > 4096
      ) {
        return sendJson(res, 400, { error: 'Invalid vault key material.' })
      }
      const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username)
      if (
        !user ||
        !user.recovery_hash ||
        recoveryAuthKey.length < 32 ||
        recoveryAuthKey.length > 256 ||
        !verifyPassword(recoveryAuthKey, user.recovery_hash)
      ) {
        return sendJson(res, 401, { error: 'Invalid username or recovery key.' })
      }

      const newHash = hashPassword(newPassword)
      db.prepare(
        'UPDATE users SET password_hash = ?, vault_salt = ?, wrapped_mvk_password = ? WHERE id = ?'
      ).run(newHash, newVaultSalt, newWrappedMvkPassword, user.id)
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id)

      const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)
      issueSession(res, user.id)
      return sendJson(res, 200, { user: serializeUserPublic(updatedUser) })
    }

    // ── Delete Account Permanently ──
    if (method === 'POST' && url.pathname === '/api/auth/delete-account') {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })
      const body = await readJsonBody(req)
      const password = String(body.password || '')
      const fullUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id)
      if (!fullUser || password.length > 256 || !verifyPassword(password, fullUser.password_hash)) {
        return sendJson(res, 401, { error: 'Incorrect password.' })
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(authUser.id)
      res.setHeader('Set-Cookie', createSessionCookieHeader('', 0))
      return sendJson(res, 200, { ok: true })
    }

    // ── Zero-Knowledge Encrypted Cloud Vault Sync (Phone <-> Web) ──
    if (method === 'GET' && url.pathname === '/api/vault/sync') {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })
      const rows = db
        .prepare(
          'SELECT doc_id, iv, payload, updated_at, deleted FROM encrypted_vault_blobs WHERE user_id = ?'
        )
        .all(authUser.id)
      const docs = []
      const deletedIds = []
      for (const r of rows) {
        if (r.deleted) {
          deletedIds.push({ id: r.doc_id, updatedAt: r.updated_at })
        } else {
          docs.push({
            id: r.doc_id,
            iv: r.iv,
            updatedAt: r.updated_at,
            payloadBase64: Buffer.from(r.payload).toString('base64'),
          })
        }
      }
      return sendJson(res, 200, { docs, deletedIds })
    }

    if (method === 'PUT' && url.pathname === '/api/vault/sync') {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })
      const body = await readJsonBody(req)
      if (!Array.isArray(body.docs)) {
        return sendJson(res, 400, { error: 'docs array is required.' })
      }
      const existingCount = db
        .prepare('SELECT COUNT(*) as cnt FROM encrypted_vault_blobs WHERE user_id = ? AND deleted = 0')
        .get(authUser.id).cnt
      if (existingCount + body.docs.length > 250) {
        return sendJson(res, 400, { error: 'Cloud sync limit of 250 documents reached.' })
      }

      const upsert = db.prepare(
        `INSERT INTO encrypted_vault_blobs (user_id, doc_id, iv, payload, updated_at, deleted)
         VALUES (?, ?, ?, ?, ?, 0)
         ON CONFLICT(user_id, doc_id) DO UPDATE SET
           iv = excluded.iv,
           payload = excluded.payload,
           updated_at = excluded.updated_at,
           deleted = 0`
      )
      for (const item of body.docs) {
        const docId = String(item?.id || '').trim()
        const iv = String(item?.iv || '')
        const updatedAt = String(item?.updatedAt || new Date().toISOString())
        const payloadBase64 = String(item?.payloadBase64 || '')
        if (!docId || docId.length > 80 || !iv || !payloadBase64) {
          return sendJson(res, 400, { error: 'Malformed encrypted sync record.' })
        }
        const payloadBuf = Buffer.from(payloadBase64, 'base64')
        upsert.run(authUser.id, docId, iv, payloadBuf, updatedAt)
      }
      return sendJson(res, 200, { synced: body.docs.length })
    }

    if (method === 'DELETE' && url.pathname === '/api/vault/sync') {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })
      const now = new Date().toISOString()
      db.prepare(
        'UPDATE encrypted_vault_blobs SET deleted = 1, payload = ?, updated_at = ? WHERE user_id = ?'
      ).run(Buffer.alloc(0), now, authUser.id)
      return sendJson(res, 200, { ok: true })
    }

    if (method === 'DELETE' && url.pathname.startsWith('/api/vault/sync/')) {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })
      const docId = decodeURIComponent(url.pathname.slice('/api/vault/sync/'.length)).trim()
      if (!docId) return sendJson(res, 400, { error: 'Missing docId' })
      const now = new Date().toISOString()
      db.prepare(
        `INSERT INTO encrypted_vault_blobs (user_id, doc_id, iv, payload, updated_at, deleted)
         VALUES (?, ?, '', ?, ?, 1)
         ON CONFLICT(user_id, doc_id) DO UPDATE SET
           payload = excluded.payload,
           updated_at = excluded.updated_at,
           deleted = 1`
      ).run(authUser.id, docId, Buffer.alloc(0), now)
      return sendJson(res, 200, { ok: true })
    }

    // ── WebAuthn Biometric Registration Options ──
    if (method === 'POST' && url.pathname === '/api/webauthn/register/options') {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Sign in first to register biometrics.' })

      const { rpID } = getRpContext(req)
      const existingCreds = db
        .prepare('SELECT id, transports FROM webauthn_credentials WHERE user_id = ?')
        .all(authUser.id)

      const options = await generateRegistrationOptions({
        rpName: 'FormSarthi',
        rpID,
        userName: authUser.username,
        userDisplayName: authUser.display_name,
        attestationType: 'none',
        excludeCredentials: existingCreds.map((c) => ({
          id: c.id,
          transports: c.transports ? JSON.parse(c.transports) : undefined,
        })),
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        extensions: {
          prf: {},
        },
      })

      const challengeId = `ch_${crypto.randomUUID()}`
      db.prepare(
        'INSERT INTO challenges (id, user_id, challenge, kind, expires_at) VALUES (?, ?, ?, ?, ?)'
      ).run(challengeId, authUser.id, options.challenge, 'reg', Date.now() + CHALLENGE_TTL_MS)

      return sendJson(res, 200, { options, challengeId })
    }

    // ── WebAuthn Biometric Registration Verify ──
    if (method === 'POST' && url.pathname === '/api/webauthn/register/verify') {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })

      const body = await readJsonBody(req)
      const challengeId = String(body.challengeId || '')
      const label = String(body.label || 'Biometric passkey').trim().slice(0, 60)
      const prfEnabled = Boolean(body.prfEnabled)
      const wrappedMvkBio = String(body.wrappedMvkBio || '')
      const bioWrapSecret = body.bioWrapSecret ? String(body.bioWrapSecret) : null

      if (!wrappedMvkBio || (!prfEnabled && !bioWrapSecret)) {
        return sendJson(res, 400, { error: 'Missing biometric vault wrapping key.' })
      }

      const ch = db
        .prepare('SELECT * FROM challenges WHERE id = ? AND user_id = ? AND kind = ?')
        .get(challengeId, authUser.id, 'reg')
      db.prepare('DELETE FROM challenges WHERE id = ?').run(challengeId)

      if (!ch || ch.expires_at < Date.now()) {
        return sendJson(res, 400, { error: 'Biometric registration challenge expired. Retry.' })
      }

      if (!body.response || typeof body.response !== 'object') {
        return sendJson(res, 400, { error: 'Missing biometric registration payload.' })
      }

      const { rpID, origin } = getRpContext(req)
      let verification
      try {
        verification = await verifyRegistrationResponse({
          response: body.response,
          expectedChallenge: ch.challenge,
          expectedOrigin: origin,
          expectedRPID: rpID,
          requireUserVerification: true,
        })
      } catch {
        return sendJson(res, 400, { error: 'Invalid biometric registration response.' })
      }

      if (!verification.verified || !verification.registrationInfo) {
        return sendJson(res, 400, { error: 'Biometric verification failed.' })
      }

      const { credential } = verification.registrationInfo
      const transports = body.response?.response?.transports
        ? JSON.stringify(body.response.response.transports)
        : null
      const serverBioSecretEnc = !prfEnabled && bioWrapSecret ? encryptServerSecret(bioWrapSecret) : null

      db.prepare(
        `INSERT OR REPLACE INTO webauthn_credentials
         (id, user_id, public_key, counter, transports, label, prf_enabled, wrapped_mvk_bio, server_bio_secret_enc, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        credential.id,
        authUser.id,
        Buffer.from(credential.publicKey),
        credential.counter,
        transports,
        label,
        prfEnabled ? 1 : 0,
        wrappedMvkBio,
        serverBioSecretEnc,
        new Date().toISOString()
      )

      const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id)
      return sendJson(res, 200, { user: serializeUserPublic(updatedUser) })
    }

    // ── Upgrade Credential to Hardware PRF (removes server_bio_secret_enc) ──
    if (method === 'POST' && url.pathname === '/api/webauthn/credentials/upgrade-prf') {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })
      const body = await readJsonBody(req)
      const credId = String(body.credentialId || '')
      const wrappedMvkBio = String(body.wrappedMvkBio || '')
      if (!credId || !wrappedMvkBio) {
        return sendJson(res, 400, { error: 'Missing credentialId or wrappedMvkBio.' })
      }
      const result = db
        .prepare(
          'UPDATE webauthn_credentials SET prf_enabled = 1, wrapped_mvk_bio = ?, server_bio_secret_enc = NULL WHERE id = ? AND user_id = ?'
        )
        .run(wrappedMvkBio, credId, authUser.id)
      if (result.changes === 0) {
        return sendJson(res, 404, { error: 'Credential not found for your account.' })
      }
      const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id)
      return sendJson(res, 200, { user: serializeUserPublic(updatedUser) })
    }

    // ── WebAuthn Biometric Login / Unlock Options ──
    if (method === 'POST' && url.pathname === '/api/webauthn/login/options') {
      if (!checkRateLimit(`bioopt:${ip}`, 20)) {
        return sendJson(res, 429, { error: 'Too many biometric attempts. Wait a few minutes.' })
      }
      const body = await readJsonBody(req)
      const authUser = getAuthenticatedUser(req)
      const username = authUser ? authUser.username : sanitizeUsername(body.username)

      const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username)
      if (!user) {
        return sendJson(res, 404, { error: 'No account found for that username.' })
      }

      const creds = db
        .prepare('SELECT id, transports, prf_enabled FROM webauthn_credentials WHERE user_id = ?')
        .all(user.id)
      if (creds.length === 0) {
        return sendJson(res, 400, {
          error: 'Biometric authentication is not enabled for this account yet.',
        })
      }

      const { rpID } = getRpContext(req)
      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: 'required',
        allowCredentials: creds.map((c) => ({
          id: c.id,
          transports: c.transports ? JSON.parse(c.transports) : undefined,
        })),
      })

      if (creds.some((c) => c.prf_enabled)) {
        options.extensions = { prf: { eval: { first: Buffer.from('FormSarthiVaultKeyV1').toString('base64url') } } }
      }

      const challengeId = `ch_${crypto.randomUUID()}`
      db.prepare(
        'INSERT INTO challenges (id, user_id, challenge, kind, expires_at) VALUES (?, ?, ?, ?, ?)'
      ).run(challengeId, user.id, options.challenge, 'auth', Date.now() + CHALLENGE_TTL_MS)

      return sendJson(res, 200, { options, challengeId })
    }

    // ── WebAuthn Biometric Login / Unlock Verify ──
    if (method === 'POST' && url.pathname === '/api/webauthn/login/verify') {
      if (!checkRateLimit(`biover:${ip}`, 20)) {
        return sendJson(res, 429, { error: 'Too many biometric attempts. Wait a few minutes.' })
      }
      const body = await readJsonBody(req)
      const challengeId = String(body.challengeId || '')
      const credentialId = String(body.response?.id || '')

      const ch = db
        .prepare('SELECT * FROM challenges WHERE id = ? AND kind = ?')
        .get(challengeId, 'auth')
      db.prepare('DELETE FROM challenges WHERE id = ?').run(challengeId)

      if (!ch || ch.expires_at < Date.now()) {
        return sendJson(res, 400, { error: 'Biometric challenge expired. Retry.' })
      }

      // Strictly verify the credential belongs to the user who initiated this challenge
      const cred = db
        .prepare('SELECT * FROM webauthn_credentials WHERE id = ? AND user_id = ?')
        .get(credentialId, ch.user_id)
      if (!cred) {
        return sendJson(res, 403, { error: 'Biometric credential does not belong to this account.' })
      }

      if (!body.response || typeof body.response !== 'object') {
        return sendJson(res, 400, { error: 'Missing biometric assertion payload.' })
      }

      const { rpID, origin } = getRpContext(req)
      let verification
      try {
        verification = await verifyAuthenticationResponse({
          response: body.response,
          expectedChallenge: ch.challenge,
          expectedOrigin: origin,
          expectedRPID: rpID,
          requireUserVerification: true,
          credential: {
            id: cred.id,
            publicKey: new Uint8Array(cred.public_key),
            counter: cred.counter,
            transports: cred.transports ? JSON.parse(cred.transports) : undefined,
          },
        })
      } catch {
        return sendJson(res, 400, { error: 'Invalid biometric assertion response.' })
      }

      if (!verification.verified) {
        return sendJson(res, 401, { error: 'Biometric verification failed.' })
      }

      db.prepare('UPDATE webauthn_credentials SET counter = ? WHERE id = ?').run(
        verification.authenticationInfo.newCounter,
        cred.id
      )

      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(cred.user_id)
      issueSession(res, user.id)

      return sendJson(res, 200, {
        user: serializeUserPublic(user),
        prfEnabled: Boolean(cred.prf_enabled),
        wrappedMvkBio: cred.wrapped_mvk_bio,
        bioWrapSecret:
          !cred.prf_enabled && cred.server_bio_secret_enc
            ? decryptServerSecret(cred.server_bio_secret_enc)
            : null,
      })
    }

    // ── Delete Biometric Credential (Strict Ownership Check) ──
    if (method === 'DELETE' && url.pathname.startsWith('/api/webauthn/credentials/')) {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) return sendJson(res, 401, { error: 'Unauthorized' })
      const credId = decodeURIComponent(url.pathname.slice('/api/webauthn/credentials/'.length))
      const result = db
        .prepare('DELETE FROM webauthn_credentials WHERE id = ? AND user_id = ?')
        .run(credId, authUser.id)
      if (result.changes === 0) {
        return sendJson(res, 404, { error: 'Biometric credential not found for your account.' })
      }
      const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id)
      return sendJson(res, 200, { user: serializeUserPublic(updatedUser) })
    }

    // ── Authenticated Gemini Proxy (keeps GEMINI_API_KEY off frontend) ──
    if (method === 'POST' && (url.pathname === '/api/ai/extract' || url.pathname === '/api/ai/query')) {
      const authUser = getAuthenticatedUser(req)
      if (!authUser) {
        return sendJson(res, 401, { error: 'Authentication required to use AI services.' })
      }
      if (!checkRateLimit(`ai:${authUser.id}`, 30)) {
        return sendJson(res, 429, { error: 'Too many AI requests. Please wait a few minutes.' })
      }
      const apiKey = getGeminiApiKey()
      if (!apiKey) {
        return sendJson(res, 503, { error: 'Server GEMINI_API_KEY is not configured in .env.local.' })
      }

      const body = await readJsonBody(req)
      if (!Array.isArray(body.contents) || body.contents.length === 0) {
        return sendJson(res, 400, { error: 'Invalid AI request payload.' })
      }
      if (!checkAndIncrementAiQuota(authUser.id)) {
        return sendJson(res, 429, {
          error: `Daily AI limit (${AI_DAILY_LIMIT} requests) reached. Local Vault search still works offline.`,
        })
      }
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`

      let upstream
      try {
        upstream = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(30_000),
        })
      } catch (upstreamErr) {
        const timedOut =
          upstreamErr instanceof Error && upstreamErr.name === 'TimeoutError'
        return sendJson(res, timedOut ? 504 : 502, {
          error: timedOut
            ? 'AI request timed out. Please retry.'
            : 'Could not reach AI upstream service.',
        })
      }
      const text = await upstream.text()
      res.writeHead(upstream.status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      return res.end(text)
    }

    return sendJson(res, 404, { error: 'Not found' })
  } catch (err) {
    const status = err instanceof HttpError ? err.statusCode : 500
    return sendJson(res, status, {
      error: err instanceof Error ? err.message : 'Internal server error',
    })
  }
})

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  server.listen(PORT, HOST, () => {
    console.log(`FormSarthi server listening on http://${HOST}:${PORT}`)
  })
}
