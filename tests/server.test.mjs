import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'formsarthi-api-test-'))
process.env.DATA_DIR = tempDir
process.env.AI_DAILY_LIMIT = '2'
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-dummy-key'

const { server } = await import('../server/index.mjs')
const { db } = await import('../server/db.mjs')

let baseUrl = ''

test.before(async () => {
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      baseUrl = `http://127.0.0.1:${addr.port}`
      resolve()
    })
  })
})

test.after(async () => {
  await new Promise((resolve) => server.close(resolve))
  db.close()
  fs.rmSync(tempDir, { recursive: true, force: true })
})

function extractSessionCookie(res) {
  const setCookie = res.headers.get('set-cookie') || ''
  const match = /fs_sid=([^;]+)/.exec(setCookie)
  return match ? `fs_sid=${match[1]}` : ''
}

test('health, static security headers, path traversal, and cross-site CSRF rejection', async () => {
  const health = await fetch(`${baseUrl}/api/health`)
  assert.equal(health.status, 200)
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(health.headers.get('x-frame-options'), 'DENY')
  assert.equal(health.headers.get('referrer-policy'), 'no-referrer')
  assert.deepEqual(await health.json(), { ok: true })

  // Path traversal must never expose DB or secret files
  const traversal = await fetch(`${baseUrl}/../server/auth.db`)
  assert.ok(traversal.status === 403 || traversal.status === 404)

  // Cross-site Origin & Sec-Fetch-Site must be blocked on mutating API calls
  const evilOrigin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ username: 'alice', password: 'Password123' }),
  })
  assert.equal(evilOrigin.status, 403)

  const evilFetchSite = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
    body: JSON.stringify({ username: 'alice', password: 'Password123' }),
  })
  assert.equal(evilFetchSite.status, 403)

  // Malformed JSON returns 400 instead of 500
  const badJson = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad-json',
  })
  assert.equal(badJson.status, 400)
})

test('user registration validation, login, unlock, session expiry, and logout revocation', async () => {
  const shortPw = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'validuser',
      password: '123',
      vaultSalt: 'c2FsdDEyMzQ1Njc4',
      wrappedMvkPassword: 'd3JhcHBlZF9tdmtfcGFzcw==',
    }),
  })
  assert.equal(shortPw.status, 400)

  const badUser = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'no spaces!',
      password: 'StrongPassword123!',
      vaultSalt: 'c2FsdDEyMzQ1Njc4',
      wrappedMvkPassword: 'd3JhcHBlZF9tdmtfcGFzcw==',
    }),
  })
  assert.equal(badUser.status, 400)

  const reg = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'alice_sec',
      displayName: 'Alice',
      password: 'AlicePassword!2026',
      vaultSalt: 'c2FsdF9hbGljZV8xMjM=',
      wrappedMvkPassword: '{"iv":"aXY=","ct":"Y3Q="}',
    }),
  })
  assert.equal(reg.status, 201)
  const setCookieHeader = reg.headers.get('set-cookie') || ''
  assert.ok(setCookieHeader.includes('HttpOnly'))
  assert.ok(setCookieHeader.includes('SameSite=Strict'))
  const aliceCookie = extractSessionCookie(reg)
  assert.ok(aliceCookie.startsWith('fs_sid='))

  // Duplicate username blocked
  const dup = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'alice_sec',
      password: 'AlicePassword!2026',
      vaultSalt: 'c2FsdF9hbGljZV8xMjM=',
      wrappedMvkPassword: '{"iv":"aXY=","ct":"Y3Q="}',
    }),
  })
  assert.equal(dup.status, 409)

  // Unauthenticated /me fails
  const unauthMe = await fetch(`${baseUrl}/api/auth/me`)
  assert.equal(unauthMe.status, 401)

  // Wrong password on unlock rejected
  const badUnlock = await fetch(`${baseUrl}/api/auth/unlock-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: aliceCookie },
    body: JSON.stringify({ password: 'WrongPassword!' }),
  })
  assert.equal(badUnlock.status, 401)

  // Correct unlock returns wrapped MVK
  const goodUnlock = await fetch(`${baseUrl}/api/auth/unlock-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: aliceCookie },
    body: JSON.stringify({ password: 'AlicePassword!2026' }),
  })
  assert.equal(goodUnlock.status, 200)
  const unlockBody = await goodUnlock.json()
  assert.equal(unlockBody.vaultSalt, 'c2FsdF9hbGljZV8xMjM=')

  // Logout invalidates the session server-side even if old cookie is replayed
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: aliceCookie },
    body: '{}',
  })
  assert.equal(logoutRes.status, 200)

  const replayMe = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: aliceCookie },
  })
  assert.equal(replayMe.status, 401)

  // Re-login and force session expiration in SQLite -> /me must return 401
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'alice_sec', password: 'AlicePassword!2026' }),
  })
  assert.equal(loginRes.status, 200)
  const freshCookie = extractSessionCookie(loginRes)
  db.prepare('UPDATE sessions SET expires_at = ?').run(Date.now() - 5000)

  const expiredMe = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: freshCookie },
  })
  assert.equal(expiredMe.status, 401)
})

test('strict cross-user isolation blocks Bob from accessing, modifying, or deleting Alice credentials', async () => {
  const regBob = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'bob_sec',
      displayName: 'Bob',
      password: 'BobPassword!2026',
      vaultSalt: 'c2FsdF9ib2JfMTIzNA==',
      wrappedMvkPassword: '{"iv":"Ym9iaXY=","ct":"Ym9iY3Q="}',
    }),
  })
  assert.equal(regBob.status, 201)
  const bobCookie = extractSessionCookie(regBob)

  const aliceRow = db.prepare('SELECT id FROM users WHERE username = ?').get('alice_sec')
  const bobRow = db.prepare('SELECT id FROM users WHERE username = ?').get('bob_sec')
  assert.ok(aliceRow && bobRow)

  // Seed credential for Alice + second credential for Bob
  const aliceCredId = 'cred_alice_only'
  const bobCredId = 'cred_bob_only'
  db.prepare(
    `INSERT INTO webauthn_credentials
     (id, user_id, public_key, counter, transports, label, prf_enabled, wrapped_mvk_bio, server_bio_secret_enc, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    aliceCredId,
    aliceRow.id,
    Buffer.from([1, 2, 3]),
    0,
    '["internal"]',
    'Alice Passkey',
    0,
    '{"iv":"x","ct":"y"}',
    'enc',
    new Date().toISOString()
  )
  db.prepare(
    `INSERT INTO webauthn_credentials
     (id, user_id, public_key, counter, transports, label, prf_enabled, wrapped_mvk_bio, server_bio_secret_enc, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    bobCredId,
    bobRow.id,
    Buffer.from([4, 5, 6]),
    0,
    '["internal"]',
    'Bob Passkey',
    0,
    '{"iv":"x","ct":"y"}',
    'enc',
    new Date().toISOString()
  )

  // Bob cannot delete Alice's biometric credential
  const bobDeleteAlice = await fetch(
    `${baseUrl}/api/webauthn/credentials/${encodeURIComponent(aliceCredId)}`,
    { method: 'DELETE', headers: { Cookie: bobCookie } }
  )
  assert.equal(bobDeleteAlice.status, 404)

  // Bob cannot upgrade Alice's credential to PRF
  const bobUpgradeAlice = await fetch(`${baseUrl}/api/webauthn/credentials/upgrade-prf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: bobCookie },
    body: JSON.stringify({
      credentialId: aliceCredId,
      wrappedMvkBio: '{"iv":"hack","ct":"hack"}',
    }),
  })
  assert.equal(bobUpgradeAlice.status, 404)

  // Verify Alice's credential is completely unchanged in DB
  const aliceCredCheck = db
    .prepare('SELECT prf_enabled, wrapped_mvk_bio FROM webauthn_credentials WHERE id = ?')
    .get(aliceCredId)
  assert.equal(aliceCredCheck.prf_enabled, 0)
  assert.equal(aliceCredCheck.wrapped_mvk_bio, '{"iv":"x","ct":"y"}')

  // Bob initiates a login challenge for Bob, then tries passing Alice's credential ID -> 403
  const bobOpts = await fetch(`${baseUrl}/api/webauthn/login/options`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: bobCookie },
    body: '{}',
  })
  assert.equal(bobOpts.status, 200)
  const { challengeId } = await bobOpts.json()

  const crossVerify = await fetch(`${baseUrl}/api/webauthn/login/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: bobCookie },
    body: JSON.stringify({
      challengeId,
      response: { id: aliceCredId },
    }),
  })
  assert.equal(crossVerify.status, 403)

  // Replaying the same challengeId fails because challenge is single-use and consumed -> 400
  const replayVerify = await fetch(`${baseUrl}/api/webauthn/login/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: bobCookie },
    body: JSON.stringify({
      challengeId,
      response: { id: bobCredId },
    }),
  })
  assert.equal(replayVerify.status, 400)
})

test('AI endpoints require authentication, validate payload, and enforce persisted daily quota', async () => {
  const unauthAi = await fetch(`${baseUrl}/api/ai/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: 'hi' }] }] }),
  })
  assert.equal(unauthAi.status, 401)

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'bob_sec', password: 'BobPassword!2026' }),
  })
  const bobCookie = extractSessionCookie(loginRes)
  const bobRow = db.prepare('SELECT id FROM users WHERE username = ?').get('bob_sec')

  // Invalid payload rejected 400 without consuming quota
  const badBody = await fetch(`${baseUrl}/api/ai/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: bobCookie },
    body: JSON.stringify({}),
  })
  assert.equal(badBody.status, 400)

  // Simulate Bob reaching AI_DAILY_LIMIT (= 2) -> next request blocked 429 before upstream fetch
  const dayUtc = new Date().toISOString().slice(0, 10)
  db.prepare(
    'INSERT INTO ai_daily_usage (user_id, day_utc, count) VALUES (?, ?, ?)'
  ).run(bobRow.id, dayUtc, 2)

  const overQuota = await fetch(`${baseUrl}/api/ai/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: bobCookie },
    body: JSON.stringify({ contents: [{ parts: [{ text: 'seat no' }] }] }),
  })
  assert.equal(overQuota.status, 429)
})

test('per-username login rate limit blocks brute force without locking out other accounts', async () => {
  for (let i = 0; i < 15; i++) {
    const attempt = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'target_victim', password: 'WrongPassword!' }),
    })
    assert.equal(attempt.status, 401)
  }

  const locked = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'target_victim', password: 'WrongPassword!' }),
  })
  assert.equal(locked.status, 429)

  // Separate user from the same proxy IP is still able to sign in normally
  const otherUserLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'alice_sec', password: 'AlicePassword!2026' }),
  })
  assert.equal(otherUserLogin.status, 200)
})

test('password change, recovery key reset, encrypted cloud sync isolation, and account deletion', async () => {
  const loginAlice = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'alice_sec', password: 'AlicePassword!2026' }),
  })
  assert.equal(loginAlice.status, 200)
  let aliceCookie = extractSessionCookie(loginAlice)

  // Setup recovery key for Alice
  const setupRec = await fetch(`${baseUrl}/api/auth/recovery/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: aliceCookie },
    body: JSON.stringify({
      currentPassword: 'AlicePassword!2026',
      recoveryAuthKey: 'a'.repeat(64),
      recoverySalt: 'cmVjX3NhbHRfMTIzNA==',
      wrappedMvkRecovery: '{"iv":"cmVj","ct":"bXZr"}',
    }),
  })
  assert.equal(setupRec.status, 200)
  assert.equal((await setupRec.json()).user.hasRecoveryKey, true)

  // Change Alice's password
  const chgPw = await fetch(`${baseUrl}/api/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: aliceCookie },
    body: JSON.stringify({
      currentPassword: 'AlicePassword!2026',
      newPassword: 'AliceNewPass!2026',
      newVaultSalt: 'bmV3X3NhbHRfMTIzNA==',
      newWrappedMvkPassword: '{"iv":"bmV3","ct":"bXZr"}',
    }),
  })
  assert.equal(chgPw.status, 200)

  // Recover password using recovery key
  const recStart = await fetch(`${baseUrl}/api/auth/recovery/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'alice_sec', recoveryAuthKey: 'a'.repeat(64) }),
  })
  assert.equal(recStart.status, 200)
  const recComplete = await fetch(`${baseUrl}/api/auth/recovery/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'alice_sec',
      recoveryAuthKey: 'a'.repeat(64),
      newPassword: 'AliceRecovered!2026',
      newVaultSalt: 'cmVjb3ZlcmVkX3NhbHQ=',
      newWrappedMvkPassword: '{"iv":"cmVjMg==","ct":"bXZrMg=="}',
    }),
  })
  assert.equal(recComplete.status, 200)
  aliceCookie = extractSessionCookie(recComplete)

  // Encrypted Cloud Sync isolation between Alice and Bob
  const pushAlice = await fetch(`${baseUrl}/api/vault/sync`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: aliceCookie },
    body: JSON.stringify({
      docs: [
        {
          id: 'doc_alice_sync_1',
          updatedAt: '2026-12-02T00:00:00Z',
          iv: 'aXYxMjM=',
          payloadBase64: Buffer.from('cipher-alice').toString('base64'),
        },
      ],
    }),
  })
  assert.equal(pushAlice.status, 200)

  const loginBob = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'bob_sec', password: 'BobPassword!2026' }),
  })
  const bobCookie = extractSessionCookie(loginBob)

  // Bob sees zero docs from Alice and deleting Alice's docId does not touch Alice's cloud row
  const bobSync = await fetch(`${baseUrl}/api/vault/sync`, { headers: { Cookie: bobCookie } })
  assert.equal(bobSync.status, 200)
  assert.equal((await bobSync.json()).docs.length, 0)

  await fetch(`${baseUrl}/api/vault/sync/doc_alice_sync_1`, {
    method: 'DELETE',
    headers: { Cookie: bobCookie },
  })

  const aliceSync = await fetch(`${baseUrl}/api/vault/sync`, { headers: { Cookie: aliceCookie } })
  const aliceSyncBody = await aliceSync.json()
  assert.equal(aliceSyncBody.docs.length, 1)
  assert.equal(aliceSyncBody.docs[0].id, 'doc_alice_sync_1')

  // Alice deletes her account cleanly
  const delAcct = await fetch(`${baseUrl}/api/auth/delete-account`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: aliceCookie },
    body: JSON.stringify({ password: 'AliceRecovered!2026' }),
  })
  assert.equal(delAcct.status, 200)

  const meAfterDelete = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: aliceCookie },
  })
  assert.equal(meAfterDelete.status, 401)
})
