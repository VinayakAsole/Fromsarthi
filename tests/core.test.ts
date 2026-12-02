import assert from 'node:assert/strict'
import test from 'node:test'
import {
  evaluateValidity,
  getFinancialYearEnd,
  isBlockedForExport,
  suggestExpiryFromIssue,
} from '../src/services/validityChecker.ts'
import { cmToPx, padJpegToMinBytes } from '../src/services/mediaProcessor.ts'
import { queryVaultLocally } from '../src/services/queryEngine.ts'
import {
  buildIcoFromPngBytes,
  csvToJson,
  htmlToText,
  jsonToCsv,
  markdownToHtml,
} from '../src/services/converterPure.ts'
import {
  decryptDocumentRecord,
  derivePasswordKek,
  deriveRecoverySecrets,
  encryptDocumentRecord,
  generateMasterVaultKey,
  generateRandomBase64,
  generateRecoveryCode,
  normalizeWebAuthnPrfExtensions,
  parseAndVerifyEncryptedBackup,
  prfValueToArrayBuffer,
  rowToSyncPayload,
  serializeEncryptedBackup,
  syncPayloadToRow,
  unwrapMasterVaultKey,
  wrapMasterVaultKey,
} from '../src/services/vaultCrypto.ts'
import type { DocumentRecord } from '../src/types.ts'

test('validityChecker enforces Indian Financial Year and 30-day expiring threshold', () => {
  const ref = new Date(2026, 2, 15) // 15 March 2026
  const fyEnd = getFinancialYearEnd(new Date(2025, 4, 10)) // 10 May 2025 -> 31 Mar 2026
  assert.equal(fyEnd.getFullYear(), 2026)
  assert.equal(fyEnd.getMonth(), 2)
  assert.equal(fyEnd.getDate(), 31)

  assert.equal(suggestExpiryFromIssue('income_certificate', '2025-05-10'), '2026-03-31')
  assert.equal(suggestExpiryFromIssue('ncl', '2024-04-15'), '2027-03-31')

  const expiring = evaluateValidity(
    { category: 'income_certificate', hasExpiry: true, expiryDate: '2026-03-31' },
    ref
  )
  assert.equal(expiring.status, 'expiring_soon')
  assert.equal(expiring.daysRemaining, 16)
  assert.equal(isBlockedForExport(expiring.status), false)

  const expired = evaluateValidity(
    { category: 'income_certificate', hasExpiry: true, expiryDate: '2026-03-31' },
    new Date(2026, 3, 1) // 1 April 2026
  )
  assert.equal(expired.status, 'expired')
  assert.equal(isBlockedForExport(expired.status), true)
})

test('mediaProcessor cmToPx and JPEG COM padding preserves SOI and hits minBytes', () => {
  assert.equal(cmToPx(3.5, 200), 276)
  assert.equal(cmToPx(4.5, 200), 354)

  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])
  const padded = padJpegToMinBytes(fakeJpeg, 12000)
  assert.ok(padded.length >= 12000)
  assert.equal(padded[0], 0xff)
  assert.equal(padded[1], 0xd8) // SOI intact
  assert.equal(padded[2], 0xff)
  assert.equal(padded[3], 0xfe) // COM segment
})

test('queryVaultLocally highlights direct answer first, places other fields in detailItems, and blocks expired copy', () => {
  const docs: DocumentRecord[] = [
    {
      id: 'd1',
      category: 'ssc_marksheet',
      title: 'SSC (10th) Marksheet',
      originalFileBlob: new Blob(['']),
      fileName: 'ssc.png',
      mimeType: 'image/png',
      originalSizeKB: 100,
      uploadedAt: '2026-01-01T00:00:00Z',
      verified: true,
      hasExpiry: false,
      issueDate: '2018-03-01',
      extractedFields: {
        seat_no: 'H126494',
        dist_school_no: '08.03.001',
        issuing_authority: 'Maharashtra State Board, Pune',
        subject_01_name: 'MARATHI',
        subject_01_max_marks: '100',
        subject_01_marks_obtained: '060',
        subject_02_name: 'MATHEMATICS',
        subject_02_max_marks: '100',
        subject_02_marks_obtained: '075',
        total_marks_obtained: '324',
        percentage: '64.80',
      },
    },
    {
      id: 'd2',
      category: 'income_certificate',
      title: 'Income Certificate',
      originalFileBlob: new Blob(['']),
      fileName: 'inc.png',
      mimeType: 'image/png',
      originalSizeKB: 120,
      uploadedAt: '2026-01-01T00:00:00Z',
      verified: true,
      hasExpiry: true,
      issueDate: '2025-05-12',
      expiryDate: '2026-03-31',
      extractedFields: { certificate_no: 'INC/2025/441209' },
    },
    {
      id: 'd3',
      category: 'other_certificate',
      customCategory: 'CITS Certificate',
      title: 'CITS National Craft Instructor Certificate',
      originalFileBlob: new Blob(['']),
      fileName: 'cits.png',
      mimeType: 'image/png',
      originalSizeKB: 210,
      uploadedAt: '2026-01-01T00:00:00Z',
      verified: true,
      hasExpiry: false,
      extractedFields: {
        certificate_no: 'CITS/2025/99182',
        trade_or_course: 'Electrician',
      },
    },
  ]

  const sscRes = queryVaultLocally('What is my 10th seat number?', docs, new Date(2026, 10, 30))
  assert.equal(sscRes.items.length, 1)
  assert.equal(sscRes.items[0].value, 'H126494')
  assert.equal(sscRes.items[0].highlighted, true)
  assert.ok(sscRes.detailItems.some((d) => d.value === '08.03.001'))
  assert.ok(sscRes.detailItems.some((d) => d.value === '01/03/2018'))

  const pctRes = queryVaultLocally('percentage in 10th', docs, new Date(2026, 10, 30))
  assert.equal(pctRes.items.length, 1)
  assert.equal(pctRes.items[0].fieldLabel, 'Percentage')
  assert.equal(pctRes.items[0].value, '64.80')

  const mathRes = queryVaultLocally('mathematics marks', docs, new Date(2026, 10, 30))
  assert.ok(mathRes.items.some((i) => i.fieldLabel === 'Subject 02 Marks Obtained' && i.value === '075'))

  const incRes = queryVaultLocally('income certificate number', docs, new Date(2026, 10, 30))
  assert.ok(incRes.items.some((i) => i.value === 'INC/2025/441209' && i.blocked))

  const citsRes = queryVaultLocally('What is my CITS certificate number?', docs, new Date(2026, 10, 30))
  assert.ok(citsRes.items.some((i) => i.value === 'CITS/2025/99182'))
  assert.ok(citsRes.detailItems.some((d) => d.value === 'Electrician'))

  // Multilingual Marathi/Hindi queries match Vault docs
  const mrSscRes = queryVaultLocally('दहावी बैठक क्रमांक', docs, new Date(2026, 10, 30))
  assert.ok(mrSscRes.items.some((i) => i.value === 'H126494'))

  const hiIncRes = queryVaultLocally('आय प्रमाणपत्र संख्या', docs, new Date(2026, 10, 30))
  assert.ok(hiIncRes.items.some((i) => i.value === 'INC/2025/441209' && i.blocked))
})

test('converterPure converts JSON<->CSV, Markdown->HTML, HTML->TXT, and builds ICO headers', () => {
  const csv = jsonToCsv('[{"name":"Rahul","score":92},{"name":"Asha, K","score":88}]')
  assert.ok(csv.includes('"Asha, K"'))
  const parsedBack = JSON.parse(csvToJson(csv))
  assert.equal(parsedBack[1].name, 'Asha, K')
  assert.equal(parsedBack[0].score, '92')

  const html = markdownToHtml('# Hello\n- Item **one**', 'Test')
  assert.ok(html.includes('<h1>Hello</h1>'))
  assert.ok(html.includes('<strong>one</strong>'))
  assert.ok(htmlToText(html).includes('Hello'))

  const ico = buildIcoFromPngBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 64)
  assert.equal(ico[2], 1) // ICO type
  assert.equal(ico[6], 64) // width byte
  assert.equal(ico.length, 26)

  assert.throws(() => jsonToCsv('[]'), /empty/i)
  assert.throws(() => jsonToCsv('{bad'), /Invalid JSON/i)
  assert.throws(() => csvToJson('name,age'), /no data rows/i)
})

test('vaultCrypto encrypts documents with AES-256-GCM and rejects wrong password or wrong user key', async () => {
  const saltA = generateRandomBase64(16)
  const mvkA = await generateMasterVaultKey()
  const kekA = await derivePasswordKek('StrongPass!123', saltA)
  const wrappedA = await wrapMasterVaultKey(mvkA, kekA)

  const docA: DocumentRecord = {
    id: 'doc_secret_01',
    category: 'aadhaar',
    title: 'Aadhaar Card',
    originalFileBlob: new Blob(['SENSITIVE-AADHAAR-BYTES'], { type: 'text/plain' }),
    fileName: 'aadhaar.txt',
    mimeType: 'text/plain',
    originalSizeKB: 0.1,
    uploadedAt: '2026-12-01T00:00:00Z',
    verified: true,
    hasExpiry: false,
    extractedFields: { aadhaar_no: '9999-8888-7777' },
  }

  const encryptedRow = await encryptDocumentRecord(docA, 'usr_alice', mvkA)
  assert.equal(encryptedRow.ownerId, 'usr_alice')

  // Attacker / User B inspects raw ciphertext bytes -> plaintext cannot appear
  const rawHex = Buffer.from(encryptedRow.payload).toString('utf8')
  assert.equal(rawHex.includes('9999-8888-7777'), false)
  assert.equal(rawHex.includes('SENSITIVE-AADHAAR-BYTES'), false)

  // Wrong password fails to unwrap Alice's key
  const wrongKek = await derivePasswordKek('WrongPass!999', saltA)
  await assert.rejects(() => unwrapMasterVaultKey(wrappedA, wrongKek))

  // User B's MVK fails to decrypt Alice's IndexedDB row
  const mvkB = await generateMasterVaultKey()
  await assert.rejects(() => decryptDocumentRecord(encryptedRow, mvkB))

  // Correct password unwraps MVK and decrypts document intact
  const unwrappedA = await unwrapMasterVaultKey(wrappedA, kekA)
  const decrypted = await decryptDocumentRecord(encryptedRow, unwrappedA)
  assert.equal(decrypted.extractedFields.aadhaar_no, '9999-8888-7777')
  assert.equal(await decrypted.originalFileBlob.text(), 'SENSITIVE-AADHAAR-BYTES')

  // Encrypted backup roundtrip + wrong-user key rejection
  const backupJson = serializeEncryptedBackup([encryptedRow], 'alice')
  assert.equal(backupJson.includes('9999-8888-7777'), false)
  await assert.rejects(
    () => parseAndVerifyEncryptedBackup('not-json', 'usr_alice', unwrappedA),
    /Invalid \.fsbackup file/
  )
  await assert.rejects(() =>
    parseAndVerifyEncryptedBackup(backupJson, 'usr_bob', mvkB)
  )
  const restored = await parseAndVerifyEncryptedBackup(
    backupJson,
    'usr_alice_new_phone',
    unwrappedA
  )
  assert.equal(restored.docs[0].extractedFields.aadhaar_no, '9999-8888-7777')
  assert.equal(restored.rows[0].ownerId, 'usr_alice_new_phone')

  // Recovery key wrapping + cloud sync payload roundtrip
  const recCode = generateRecoveryCode()
  assert.ok(recCode.startsWith('FS-'))
  const recSalt = generateRandomBase64(16)
  const { authKey, kek: recKek } = await deriveRecoverySecrets(recCode, recSalt)
  assert.equal(authKey.length, 64)
  const wrappedByRecovery = await wrapMasterVaultKey(unwrappedA, recKek)
  const unwrappedByRecovery = await unwrapMasterVaultKey(wrappedByRecovery, recKek)
  const syncItem = rowToSyncPayload(encryptedRow)
  const syncedRow = syncPayloadToRow(syncItem, 'usr_alice_phone2')
  const decryptedSynced = await decryptDocumentRecord(syncedRow, unwrappedByRecovery)
  assert.equal(decryptedSynced.extractedFields.aadhaar_no, '9999-8888-7777')

  // WebAuthn PRF extension base64url string -> Uint8Array / ArrayBuffer normalization
  const saltB64u = Buffer.from('FormSarthiVaultKeyV1').toString('base64url')
  const normalizedOpts = normalizeWebAuthnPrfExtensions({
    challenge: 'abc',
    extensions: { prf: { eval: { first: saltB64u } } },
  })
  const firstVal = (normalizedOpts.extensions as { prf: { eval: { first: Uint8Array } } }).prf.eval.first
  assert.ok(firstVal instanceof Uint8Array)
  assert.equal(new TextDecoder().decode(firstVal), 'FormSarthiVaultKeyV1')
  const roundtripBuf = prfValueToArrayBuffer(firstVal)
  assert.ok(roundtripBuf instanceof ArrayBuffer)
  assert.equal(new TextDecoder().decode(roundtripBuf), 'FormSarthiVaultKeyV1')
})
