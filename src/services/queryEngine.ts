import { CATEGORY_MAP } from '../data/presets.ts'
import type { DocumentRecord, ValidityEvaluation } from '../types.ts'
import { evaluateValidity, formatIsoToIndian } from './validityChecker.ts'

export interface QueryAnswerItem {
  docId: string
  docTitle: string
  categoryLabel: string
  fieldLabel: string
  value: string
  validity: ValidityEvaluation
  blocked: boolean
  highlighted?: boolean
}

export interface QueryResponse {
  summary: string
  items: QueryAnswerItem[]
  detailItems: QueryAnswerItem[]
  source: 'local' | 'gemini'
}

const ALIAS_MAP: Record<string, string[]> = {
  ncl: ['ncl', 'non-creamy', 'non creamy', 'creamy layer', 'नॉन क्रिमी', 'नॉन-क्रिमी'],
  ssc_marksheet: ['10th', 'ssc', 'tenth', 'matric', '10वी', 'दहावी', '10वीं', 'दसवीं'],
  hsc_marksheet: ['12th', 'hsc', 'twelfth', '12वी', 'बारावी', '12वीं', 'बारहवीं'],
  income_certificate: ['income', 'utpanna', 'उत्पन्न', 'आय'],
  caste_certificate: ['caste', 'jati', 'जात', 'जाती', 'जाति'],
  caste_validity: ['validity', 'caste validity', 'जात वैधता', 'जाति वैधता'],
  domicile: ['domicile', 'residence', 'रहिवासी', 'अधिवास', 'निवास'],
  bonafide: ['bonafide', 'study certificate', 'बोनाफाईड'],
  bank_passbook: ['bank', 'ifsc', 'account', 'passbook', 'dbt', 'बँक', 'बैंक', 'खाते'],
  aadhaar: ['aadhaar', 'aadhar', 'uid', 'आधार'],
  pan: ['pan', 'पॅन', 'पैन'],
  leaving_certificate: ['lc', 'tc', 'leaving', 'transfer', 'saral', 'शाळा सोडल्याचा', 'टीसी'],
  fee_receipt: ['fee', 'receipt', 'cap', 'पावती', 'फीस'],
}

const STOP_WORDS = new Set([
  'what', 'is', 'my', 'the', 'for', 'and', 'give', 'me', 'still', 'are',
  'can', 'you', 'how', 'tell', 'show', 'find', 'check', 'does', 'have',
  'has', 'of', 'in', 'on', 'to', 'from', 'all', 'please', 'number', 'no',
  'details', 'detail', 'much', 'many', 'did', 'get', 'got', 'overall',
])

interface IntentRule {
  triggers: string[]
  targetKeys: string[]
  weight: number
}

const INTENT_RULES: IntentRule[] = [
  {
    triggers: ['percentage', 'percent', 'percentile', 'cgpa', 'sgpa', 'टक्के', 'टक्केवारी', 'प्रतिशत'],
    targetKeys: ['percentage', 'grade_or_percentage', 'sgpa_cgpa', 'cgpa', 'percentile'],
    weight: 120,
  },
  {
    triggers: ['total', 'marks', 'score', 'गुण', 'अंक'],
    targetKeys: ['total_marks_obtained', 'total_marks_out_of', 'marks_obtained', 'total_marks'],
    weight: 95,
  },
  {
    triggers: ['seat', 'बैठक', 'सीट'],
    targetKeys: ['seat_no'],
    weight: 120,
  },
  {
    triggers: ['roll'],
    targetKeys: ['roll_no'],
    weight: 120,
  },
  {
    triggers: ['certificate', 'cert', 'प्रमाणपत्र', 'संख्या'],
    targetKeys: ['certificate_no', 'validity_no', 'registration_no', 'document_no'],
    weight: 105,
  },
  {
    triggers: ['barcode', 'बारकोड'],
    targetKeys: ['barcode_no'],
    weight: 120,
  },
  {
    triggers: ['ifsc'],
    targetKeys: ['ifsc_code'],
    weight: 125,
  },
  {
    triggers: ['account', 'खाते'],
    targetKeys: ['account_no'],
    weight: 125,
  },
  {
    triggers: ['dbt', 'seeded', 'seed'],
    targetKeys: ['aadhaar_seeded'],
    weight: 125,
  },
  {
    triggers: ['mother', 'आई'],
    targetKeys: ['candidate_mother_name', 'mother_name'],
    weight: 125,
  },
  {
    triggers: ['name', 'नाव', 'नाम'],
    targetKeys: ['holder_name', 'candidate_full_name', 'student_name'],
    weight: 105,
  },
  {
    triggers: ['authority', 'officer', 'tahsildar', 'sdo'],
    targetKeys: ['issuing_authority'],
    weight: 115,
  },
  {
    triggers: ['board', 'university'],
    targetKeys: ['board_name', 'board_or_university'],
    weight: 115,
  },
  {
    triggers: ['year', 'passing', 'month'],
    targetKeys: ['passing_year', 'month_year_of_exam', 'academic_year'],
    weight: 100,
  },
  {
    triggers: ['result', 'pass', 'fail'],
    targetKeys: ['result'],
    weight: 115,
  },
  {
    triggers: ['centre', 'center'],
    targetKeys: ['centre_no'],
    weight: 115,
  },
  {
    triggers: ['serial', 'sr'],
    targetKeys: ['sr_no_of_statement'],
    weight: 115,
  },
  {
    triggers: ['annual', 'amount'],
    targetKeys: ['annual_income', 'amount_paid'],
    weight: 115,
  },
  {
    triggers: ['aadhaar', 'aadhar', 'uid', 'आधार'],
    targetKeys: ['aadhaar_no', 'vid'],
    weight: 115,
  },
  {
    triggers: ['pan', 'पॅन', 'पैन'],
    targetKeys: ['pan_no'],
    weight: 115,
  },
  {
    triggers: ['cap', 'prn', 'saral', 'udid', 'epic', 'ration', 'gr'],
    targetKeys: ['cap_id', 'prn_no', 'saral_id', 'udise_no', 'udid_no', 'epic_no', 'ration_card_no', 'gr_no'],
    weight: 115,
  },
]

function humanizeKey(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function tokenizeAll(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1)
}

function tokenizeMeaningful(text: string): string[] {
  return tokenizeAll(text).filter((w) => !STOP_WORDS.has(w))
}

function scoreFieldForQuery(
  fieldKey: string,
  fieldValue: string,
  qLower: string,
  meaningfulTokens: string[],
  mentionsSubject: boolean,
  matchedSubjectPrefixes: Set<string>
): number {
  const keyLower = fieldKey.toLowerCase()
  const subjectMatch = /^subject_(\d+)_(.+)$/.exec(keyLower)
  const isSubjectField = Boolean(subjectMatch)

  // Don't dump 30+ individual subject rows unless user asked about a specific subject
  if (isSubjectField && !mentionsSubject) {
    return 0
  }

  let score = 0
  const keyWords = keyLower.split(/[_\s]+/)

  // Direct token match against field key
  for (const tok of meaningfulTokens) {
    if (keyWords.includes(tok)) score += 60
    else if (tok.length >= 4 && keyLower.includes(tok)) score += 35
  }

  // Intent rule matches
  for (const rule of INTENT_RULES) {
    const triggered = rule.triggers.some(
      (tr) => meaningfulTokens.includes(tr) || qLower.includes(tr)
    )
    if (triggered && rule.targetKeys.includes(keyLower)) {
      score += rule.weight
    }
  }

  // When user asks e.g. "mathematics marks", boost sibling score fields of that subject above the subject name label
  if (mentionsSubject && subjectMatch) {
    const [, prefix, suffix] = subjectMatch
    if (matchedSubjectPrefixes.has(prefix)) {
      if (suffix === 'marks_obtained' || suffix === 'grade' || suffix === 'percentage') {
        score += 140
      } else if (suffix === 'max_marks') {
        score += /\b(max|out of|total)\b/i.test(qLower) ? 135 : 80
      } else if (suffix === 'marks_in_words') {
        score += /\bwords\b/i.test(qLower) ? 135 : 70
      } else if (suffix === 'name') {
        score += 95
      } else {
        score += 65
      }
    } else {
      const valLower = fieldValue.toLowerCase()
      for (const tok of meaningfulTokens) {
        if (tok.length >= 3 && valLower.includes(tok)) score += 90
      }
    }
  }

  return score
}

export function queryVaultLocally(
  query: string,
  docs: DocumentRecord[],
  referenceDate: Date = new Date()
): QueryResponse {
  const qLower = query.toLowerCase()
  const meaningfulTokens = tokenizeMeaningful(query)
  const searchTokens = meaningfulTokens.length > 0 ? meaningfulTokens : tokenizeAll(query)

  if (docs.length === 0) {
    return {
      summary: 'Your Vault has no documents yet. Upload documents in Vault first.',
      items: [],
      detailItems: [],
      source: 'local',
    }
  }

  const scoredDocs = docs
    .map((doc) => {
      const catMeta = CATEGORY_MAP[doc.category]
      const catLabel = doc.customCategory || catMeta?.label || doc.category
      const aliases = ALIAS_MAP[doc.category] ?? []
      let score = 0

      for (const alias of aliases) {
        if (qLower.includes(alias)) score += 8
      }

      const haystack = `${doc.title} ${catLabel} ${Object.keys(doc.extractedFields).join(' ')} ${Object.values(doc.extractedFields).join(' ')}`.toLowerCase()
      for (const tok of searchTokens) {
        if (haystack.includes(tok)) score += 2
      }

      return { doc, catLabel, score, validity: evaluateValidity(doc, referenceDate) }
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)

  if (scoredDocs.length === 0) {
    return {
      summary:
        'No matching fields found in your verified Vault documents. Try naming the document (e.g., 10th seat number, NCL validity, income certificate).',
      items: [],
      detailItems: [],
      source: 'local',
    }
  }

  // Prefer single best-matching document unless another ties very closely
  const topScore = scoredDocs[0].score
  const topDocs = scoredDocs.filter((d) => d.score >= topScore - 1).slice(0, 1)

  const asksValidity = /(\b(valid|expir|renew|expired|status|still)\b|वैध|मुदत|एक्सपायर|संपली)/i.test(qLower)
  const asksIssueDate = /(\b(issue|issued|date)\b|तारीख|तिथि|जारी)/i.test(qLower)
  const mentionsSubject = /\b(subject|marathi|hindi|english|math|mathematics|science|social|mechanical|drawing|health|personality|information)\b/i.test(
    qLower
  )

  const highlightedItems: QueryAnswerItem[] = []
  const detailItems: QueryAnswerItem[] = []

  for (const { doc, catLabel, validity } of topDocs) {
    const blocked = validity.status === 'expired'
    const fieldEntries = Object.entries(doc.extractedFields)
    const matchedSubjectPrefixes = new Set<string>()
    if (mentionsSubject) {
      for (const [key, val] of fieldEntries) {
        const m = /^subject_(\d+)_/i.exec(key)
        if (!m) continue
        const valLower = val.toLowerCase()
        if (searchTokens.some((tok) => tok.length >= 3 && valLower.includes(tok))) {
          matchedSubjectPrefixes.add(m[1])
        }
      }
    }

    const scoredFields = fieldEntries.map(([key, val]) => ({
      key,
      val,
      score: scoreFieldForQuery(
        key,
        val,
        qLower,
        searchTokens,
        mentionsSubject,
        matchedSubjectPrefixes
      ),
    }))

    const maxFieldScore = Math.max(0, ...scoredFields.map((f) => f.score))
    const matchedFields =
      maxFieldScore >= 50
        ? scoredFields.filter((f) => f.score >= maxFieldScore - 20)
        : []

    const matchedKeys = new Set(matchedFields.map((f) => f.key))

    for (const { key, val } of matchedFields) {
      highlightedItems.push({
        docId: doc.id,
        docTitle: doc.title,
        categoryLabel: catLabel,
        fieldLabel: humanizeKey(key),
        value: val,
        validity,
        blocked,
        highlighted: true,
      })
    }

    if (asksIssueDate && doc.issueDate) {
      highlightedItems.push({
        docId: doc.id,
        docTitle: doc.title,
        categoryLabel: catLabel,
        fieldLabel: 'Issue date',
        value: formatIsoToIndian(doc.issueDate),
        validity,
        blocked,
        highlighted: true,
      })
    }

    if (asksValidity) {
      highlightedItems.push({
        docId: doc.id,
        docTitle: doc.title,
        categoryLabel: catLabel,
        fieldLabel: 'Validity status',
        value: validity.reason,
        validity,
        blocked,
        highlighted: true,
      })
    }

    // Fallback: if no specific field scored high, promote the first non-subject key field
    if (highlightedItems.length === 0 && fieldEntries.length > 0) {
      const firstGeneral =
        fieldEntries.find(([k]) => !/^subject_\d+_/.test(k.toLowerCase())) ??
        fieldEntries[0]
      matchedKeys.add(firstGeneral[0])
      highlightedItems.push({
        docId: doc.id,
        docTitle: doc.title,
        categoryLabel: catLabel,
        fieldLabel: humanizeKey(firstGeneral[0]),
        value: firstGeneral[1],
        validity,
        blocked,
        highlighted: true,
      })
    }

    for (const [key, val] of fieldEntries) {
      if (matchedKeys.has(key)) continue
      detailItems.push({
        docId: doc.id,
        docTitle: doc.title,
        categoryLabel: catLabel,
        fieldLabel: humanizeKey(key),
        value: val,
        validity,
        blocked,
      })
    }

    if (!asksIssueDate && doc.issueDate) {
      detailItems.push({
        docId: doc.id,
        docTitle: doc.title,
        categoryLabel: catLabel,
        fieldLabel: 'Issue date',
        value: formatIsoToIndian(doc.issueDate),
        validity,
        blocked,
      })
    }

    if (!asksValidity && doc.hasExpiry) {
      detailItems.push({
        docId: doc.id,
        docTitle: doc.title,
        categoryLabel: catLabel,
        fieldLabel: 'Validity status',
        value: validity.reason,
        validity,
        blocked,
      })
    }
  }

  const primary = topDocs[0]
  let summary = ''
  if (primary.validity.status === 'expired') {
    summary = `Warning: ${primary.doc.title} expired on ${formatIsoToIndian(
      primary.doc.expiryDate
    )}. Copy is blocked — upload a renewed document before submitting.`
  } else if (asksValidity) {
    summary = `${primary.doc.title} is ${primary.validity.status.replace('_', ' ')} (${primary.validity.reason}).`
  } else if (highlightedItems.length === 1) {
    summary = `Your ${highlightedItems[0].fieldLabel} is ${highlightedItems[0].value}.`
  } else if (highlightedItems.length > 1) {
    summary = highlightedItems
      .map((item) => `${item.fieldLabel}: ${item.value}`)
      .join(' • ')
  } else {
    summary = `${primary.doc.title} has no extracted fields saved yet. Open it in Vault to add details.`
  }

  return { summary, items: highlightedItems, detailItems, source: 'local' }
}

export async function queryWithGeminiFallback(
  query: string,
  docs: DocumentRecord[],
  referenceDate: Date = new Date()
): Promise<QueryResponse> {
  const local = queryVaultLocally(query, docs, referenceDate)
  if (local.items.length > 0) {
    return local
  }

  const vaultContext = docs.map((d) => ({
    id: d.id,
    title: d.title,
    category: d.customCategory || d.category,
    issueDate: d.issueDate,
    expiryDate: d.expiryDate,
    validity: evaluateValidity(d, referenceDate),
    fields: d.extractedFields,
  }))

  const response = await fetch('/api/ai/query', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `Answer the student's question concisely using ONLY this verified Vault JSON. If a document is expired, warn them clearly.
Question: ${query}
Vault: ${JSON.stringify(vaultContext)}
Return JSON: {"summary": "short natural answer", "matches": [{"docId": "...", "fieldLabel": "...", "value": "..."}]}`,
            },
          ],
        },
      ],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
    }),
  })

  if (!response.ok) return local

  try {
    const data = await response.json()
    const parsed = JSON.parse(data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}')
    const docMap = new Map(docs.map((d) => [d.id, d]))

    const items: QueryAnswerItem[] = Array.isArray(parsed.matches)
      ? parsed.matches
          .map((m: { docId?: string; fieldLabel?: string; value?: string }) => {
            const doc = docMap.get(String(m.docId || ''))
            if (!doc) return null
            const validity = evaluateValidity(doc, referenceDate)
            return {
              docId: doc.id,
              docTitle: doc.title,
              categoryLabel: doc.customCategory || CATEGORY_MAP[doc.category]?.label || doc.category,
              fieldLabel: String(m.fieldLabel || 'Value'),
              value: String(m.value || ''),
              validity,
              blocked: validity.status === 'expired',
              highlighted: true,
            }
          })
          .filter(Boolean)
      : []

    const detailItems: QueryAnswerItem[] = []
    const matchedDocIds = new Set(items.map((i) => i.docId))
    for (const docId of matchedDocIds) {
      const doc = docMap.get(docId)
      if (!doc) continue
      const validity = evaluateValidity(doc, referenceDate)
      const shownValues = new Set(items.filter((i) => i.docId === docId).map((i) => i.value))
      for (const [k, v] of Object.entries(doc.extractedFields)) {
        if (shownValues.has(v)) continue
        detailItems.push({
          docId: doc.id,
          docTitle: doc.title,
          categoryLabel: doc.customCategory || CATEGORY_MAP[doc.category]?.label || doc.category,
          fieldLabel: humanizeKey(k),
          value: v,
          validity,
          blocked: validity.status === 'expired',
        })
      }
    }

    return {
      summary: String(parsed.summary || local.summary),
      items,
      detailItems,
      source: 'gemini',
    }
  } catch {
    return local
  }
}
