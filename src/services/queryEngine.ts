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
  missingTarget?: boolean
}

export interface ConversationTurn {
  question: string
  summary: string
  matchedDocTitles?: string[]
}

interface CategoryDetector {
  id: string
  label: string
  categoryIds?: string[]
  phrases: string[]
  compactPhrases?: string[]
}

const CATEGORY_DETECTORS: CategoryDetector[] = [
  {
    id: 'ncl',
    label: 'Non-Creamy Layer (NCL) Certificate',
    categoryIds: ['ncl'],
    phrases: ['ncl', 'non-creamy', 'non creamy', 'creamy layer', 'obc ncl', 'नॉन क्रिमी', 'नॉन-क्रिमी', 'नॉन क्रीमी'],
    compactPhrases: ['noncreamylayer', 'creamylayer', 'noncreamy'],
  },
  {
    id: 'ssc_marksheet',
    label: 'SSC (10th) Marksheet',
    categoryIds: ['ssc_marksheet'],
    phrases: ['10th', 'ssc', 'tenth', 'matric', '10वी', 'दहावी', '10वीं', 'दसवीं'],
  },
  {
    id: 'hsc_marksheet',
    label: 'HSC (12th) Marksheet',
    categoryIds: ['hsc_marksheet'],
    phrases: ['12th', 'hsc', 'twelfth', '12वी', 'बारावी', '12वीं', 'बारहवीं'],
  },
  {
    id: 'income_certificate',
    label: 'Income Certificate',
    categoryIds: ['income_certificate'],
    phrases: ['income', 'utpanna', 'उत्पन्न', 'आय'],
    compactPhrases: ['incomecertificate'],
  },
  {
    id: 'ews_certificate',
    label: 'EWS Certificate',
    categoryIds: ['ews_certificate'],
    phrases: ['ews', 'economically weaker'],
    compactPhrases: ['ewscertificate'],
  },
  {
    id: 'caste_validity',
    label: 'Caste Validity Certificate',
    categoryIds: ['caste_validity'],
    phrases: ['caste validity', 'जात वैधता', 'जाति वैधता'],
    compactPhrases: ['castevalidity'],
  },
  {
    id: 'caste_certificate',
    label: 'Caste Certificate',
    categoryIds: ['caste_certificate'],
    phrases: ['caste', 'jati', 'जात', 'जाती', 'जाति'],
    compactPhrases: ['castecertificate'],
  },
  {
    id: 'domicile',
    label: 'Domicile Certificate',
    categoryIds: ['domicile'],
    phrases: ['domicile', 'residence', 'रहिवासी', 'अधिवास', 'निवास'],
  },
  {
    id: 'nationality',
    label: 'Nationality Certificate',
    categoryIds: ['nationality'],
    phrases: ['nationality', 'राष्ट्रीयत्व'],
  },
  {
    id: 'bonafide',
    label: 'Bonafide Certificate',
    categoryIds: ['bonafide'],
    phrases: ['bonafide', 'study certificate', 'बोनाफाईड'],
  },
  {
    id: 'bank_passbook',
    label: 'Bank Passbook',
    categoryIds: ['bank_passbook'],
    phrases: ['bank', 'ifsc', 'passbook', 'dbt', 'बँक', 'बैंक', 'खाते'],
    compactPhrases: ['bankpassbook'],
  },
  {
    id: 'aadhaar',
    label: 'Aadhaar Card',
    categoryIds: ['aadhaar'],
    phrases: ['aadhaar', 'aadhar', 'uid', 'आधार'],
  },
  {
    id: 'pan',
    label: 'PAN Card',
    categoryIds: ['pan'],
    phrases: ['pan', 'पॅन', 'पैन'],
    compactPhrases: ['pancard'],
  },
  {
    id: 'voter_id',
    label: 'Voter ID (EPIC)',
    categoryIds: ['voter_id'],
    phrases: ['voter', 'epic', 'मतदान'],
    compactPhrases: ['voterid'],
  },
  {
    id: 'ration_card',
    label: 'Ration Card',
    categoryIds: ['ration_card'],
    phrases: ['ration', 'रेशन', 'राशन'],
    compactPhrases: ['rationcard'],
  },
  {
    id: 'leaving_certificate',
    label: 'Leaving / Transfer Certificate (LC/TC)',
    categoryIds: ['leaving_certificate'],
    phrases: ['lc', 'tc', 'leaving', 'transfer', 'saral', 'शाळा सोडल्याचा', 'टीसी'],
    compactPhrases: ['leavingcertificate', 'transfercertificate'],
  },
  {
    id: 'prev_year_marksheet',
    label: 'Previous Year Marksheet',
    categoryIds: ['prev_year_marksheet'],
    phrases: ['previous year', 'semester', 'sgpa', 'cgpa', 'prn'],
  },
  {
    id: 'fee_receipt',
    label: 'Admission Fee Receipt',
    categoryIds: ['fee_receipt'],
    phrases: ['fee', 'receipt', 'cap', 'पावती', 'फीस'],
    compactPhrases: ['feereceipt'],
  },
  {
    id: 'gap_certificate',
    label: 'Gap Certificate',
    categoryIds: ['gap_certificate'],
    phrases: ['gap'],
    compactPhrases: ['gapcertificate'],
  },
  {
    id: 'cits',
    label: 'CITS Certificate',
    phrases: ['cits', 'craft instructor', 'ncic', 'cti'],
  },
  {
    id: 'iti',
    label: 'ITI Certificate / Marksheet',
    phrases: ['iti', 'ncvt', 'scvt'],
  },
  {
    id: 'passport',
    label: 'Passport',
    phrases: ['passport', 'पासपोर्ट'],
  },
  {
    id: 'driving_license',
    label: 'Driving License',
    phrases: ['driving license', 'driving licence', 'dl'],
    compactPhrases: ['drivinglicense', 'drivinglicence'],
  },
]

const STOP_WORDS = new Set([
  'what', 'is', 'my', 'the', 'for', 'and', 'give', 'me', 'still', 'are',
  'can', 'you', 'how', 'tell', 'show', 'find', 'check', 'does', 'have',
  'has', 'of', 'in', 'on', 'to', 'from', 'all', 'please', 'number', 'no',
  'details', 'detail', 'much', 'many', 'did', 'get', 'got', 'overall',
  'about', 'with', 'this', 'that', 'when', 'where', 'which', 'was', 'were',
  'non', 'your', 'any', 'upload', 'uploaded', 'vault', 'file', 'files',
])

const GENERIC_DOC_WORDS = new Set([
  'certificate', 'cert', 'document', 'documents', 'doc', 'docs',
  'marksheet', 'card', 'layer', 'receipt', 'status', 'valid',
  'validity', 'expire', 'expired', 'expiry', 'issue', 'issued', 'date',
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

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function matchesPhrase(textLower: string, textCompact: string, phrase: string, compactPhrase?: string): boolean {
  const pLower = phrase.toLowerCase()
  if (/^[a-z0-9\s-]+$/i.test(pLower)) {
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(pLower)}($|[^\\p{L}\\p{N}])`, 'iu')
    if (pattern.test(textLower)) return true
  } else if (textLower.includes(pLower)) {
    return true
  }
  if (compactPhrase && textCompact.includes(compactPhrase)) return true
  return false
}

function detectCategoriesInText(text: string): CategoryDetector[] {
  const lower = text.toLowerCase()
  const compact = lower.replace(/[\s_-]+/g, '')
  const matched: CategoryDetector[] = []

  for (const det of CATEGORY_DETECTORS) {
    const hit =
      det.phrases.some((p) => matchesPhrase(lower, compact, p)) ||
      (det.compactPhrases?.some((cp) => compact.includes(cp)) ?? false)
    if (hit) matched.push(det)
  }

  // If "caste validity" matched, don't also treat it as a separate "caste_certificate" requirement
  if (matched.some((d) => d.id === 'caste_validity')) {
    return matched.filter((d) => d.id !== 'caste_certificate')
  }
  return matched
}

function docMatchesDetector(doc: DocumentRecord, det: CategoryDetector): boolean {
  if (det.categoryIds?.includes(doc.category)) return true
  const docText = `${doc.title} ${doc.customCategory || ''} ${CATEGORY_MAP[doc.category]?.label || ''}`
  const lower = docText.toLowerCase()
  const compact = lower.replace(/[\s_-]+/g, '')
  return (
    det.phrases.some((p) => matchesPhrase(lower, compact, p)) ||
    (det.compactPhrases?.some((cp) => compact.includes(cp)) ?? false)
  )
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
  const specificTokens = searchTokens.filter((tok) => !GENERIC_DOC_WORDS.has(tok))

  if (docs.length === 0) {
    return {
      summary: 'Your Vault has no documents yet. Upload documents in Vault first.',
      items: [],
      detailItems: [],
      source: 'local',
    }
  }

  const requestedCategories = detectCategoriesInText(query)

  // Check if user specifically asked about a known document type (e.g., Non-Creamy Layer, Aadhaar)
  // that is NOT uploaded in the Vault at all — never leak an unrelated document's details.
  if (requestedCategories.length > 0) {
    const anyMatchesRequested = docs.some((doc) =>
      requestedCategories.some((det) => docMatchesDetector(doc, det))
    )
    if (!anyMatchesRequested) {
      const missingNames = requestedCategories.map((d) => d.label).join(' / ')
      const availableList = docs
        .map((d) => `${d.title} (${d.customCategory || CATEGORY_MAP[d.category]?.label || d.category})`)
        .join(', ')
      return {
        summary: `${missingNames} is not uploaded in your Vault yet. Currently saved in your Vault: ${availableList}. Upload ${missingNames} in Vault first to view its details or validity.`,
        items: [],
        detailItems: [],
        source: 'local',
        missingTarget: true,
      }
    }
  }

  // Handle Vault inventory / expiry overview queries cleanly
  const isInventoryQuery =
    requestedCategories.length === 0 &&
    /(what|which|list|show|all).*(document|documents|doc|docs|vault|uploaded|expired|expiring|renew)|(document|documents|vault).*(have|uploaded|saved|expired|valid)/i.test(
      qLower
    )
  if (isInventoryQuery) {
    const asksExpiredOnly = /\b(expired|expiring|renew|invalid|alert)\b/i.test(qLower)
    const relevantDocs = docs
      .map((doc) => ({
        doc,
        catLabel: doc.customCategory || CATEGORY_MAP[doc.category]?.label || doc.category,
        validity: evaluateValidity(doc, referenceDate),
      }))
      .filter((entry) => !asksExpiredOnly || entry.validity.status !== 'valid')

    if (asksExpiredOnly && relevantDocs.length === 0) {
      return {
        summary: `All ${docs.length} document(s) in your Vault are valid right now — none are expired or expiring soon.`,
        items: [],
        detailItems: [],
        source: 'local',
      }
    }

    const items: QueryAnswerItem[] = relevantDocs.map(({ doc, catLabel, validity }) => ({
      docId: doc.id,
      docTitle: doc.title,
      categoryLabel: catLabel,
      fieldLabel: catLabel,
      value: doc.hasExpiry && doc.expiryDate
        ? `${validity.reason} (Valid up to ${formatIsoToIndian(doc.expiryDate)})`
        : validity.reason,
      validity,
      blocked: validity.status === 'expired',
      highlighted: true,
    }))

    return {
      summary: asksExpiredOnly
        ? `Found ${items.length} document(s) needing attention in your Vault.`
        : `You have ${docs.length} document(s) in your Vault: ${relevantDocs.map((d) => d.doc.title).join(', ')}.`,
      items,
      detailItems: [],
      source: 'local',
    }
  }

  const candidateDocs =
    requestedCategories.length > 0
      ? docs.filter((doc) => requestedCategories.some((det) => docMatchesDetector(doc, det)))
      : docs

  const scoredDocs = candidateDocs
    .map((doc) => {
      const catMeta = CATEGORY_MAP[doc.category]
      const catLabel = doc.customCategory || catMeta?.label || doc.category
      const titleAndCatTokens = new Set(tokenizeAll(`${doc.title} ${catLabel}`))
      const fieldTokens = new Set(
        tokenizeAll(
          `${Object.keys(doc.extractedFields).join(' ')} ${Object.values(doc.extractedFields).join(' ')}`
        )
      )
      let score = 0

      if (requestedCategories.some((det) => docMatchesDetector(doc, det))) {
        score += 20
      }

      for (const tok of specificTokens) {
        if (titleAndCatTokens.has(tok)) score += 6
        else if (fieldTokens.has(tok)) score += 4
        else if (tok.length >= 4) {
          for (const w of titleAndCatTokens) {
            if (w.includes(tok)) {
              score += 4
              break
            }
          }
        }
      }

      // Intent rule boost when user asks for a specific field (e.g., "what is my IFSC code?") without naming the document
      for (const rule of INTENT_RULES) {
        const triggered = rule.triggers.some((tr) =>
          matchesPhrase(qLower, qLower.replace(/[\s_-]+/g, ''), tr)
        )
        if (triggered) {
          const hasTargetField = Object.keys(doc.extractedFields).some((fk) =>
            rule.targetKeys.includes(fk.toLowerCase())
          )
          if (hasTargetField) score += 10
        }
      }

      return { doc, catLabel, score, validity: evaluateValidity(doc, referenceDate) }
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)

  if (scoredDocs.length === 0) {
    return {
      summary:
        'No matching fields found in your verified Vault documents. Try naming the document or field (e.g., 10th seat number, CITS certificate number, NCL validity).',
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
  referenceDate: Date = new Date(),
  history: ConversationTurn[] = []
): Promise<QueryResponse> {
  const local = queryVaultLocally(query, docs, referenceDate)
  if (local.missingTarget) {
    return local
  }

  // Send open-ended advisory/eligibility/follow-up/comparison queries to Gemini for deeper reasoning
  const needsDeepReasoning =
    /\b(eligible|eligibility|scholarship|mahadbt|mpsc|nsp|ssc|ibps|apply|missing|need|require|required|compare|summarize|summary|explain|ready|advice|suggest|should i|help)\b/i.test(
      query
    )

  if (local.items.length > 0 && !needsDeepReasoning) {
    return local
  }

  if (docs.length === 0) {
    return local
  }

  const requestedCategories = detectCategoriesInText(query)
  const vaultContext = docs.map((d) => ({
    id: d.id,
    title: d.title,
    category: d.customCategory || d.category,
    issueDate: d.issueDate,
    expiryDate: d.expiryDate,
    validity: evaluateValidity(d, referenceDate),
    fields: d.extractedFields,
  }))
  const recentHistory = history.slice(0, 4).map((h) => ({
    question: h.question,
    answer: h.summary,
    docs: h.matchedDocTitles ?? [],
  }))

  let response: Response
  try {
    response = await fetch('/api/ai/query', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `You are FormSarthi AI, an intelligent document & Indian/global exam/scholarship assistant.
Think carefully and answer the user's question accurately using ONLY the verified Vault JSON below (plus Indian/exam domain knowledge for requirements/eligibility advice).

STRICT RULES:
1. NEVER return matches from an unrelated document! If the user asks about a specific document (like Non-Creamy Layer, Aadhaar, PAN, Income Certificate) that is NOT present in Vault, explicitly say it is NOT in their Vault yet and return "matches": [].
2. Never invent document numbers, dates, or fields not present in Vault JSON.
3. If a matching document is expired, warn clearly in "summary".
4. Use Recent Conversation for follow-up pronouns ("it", "that certificate", "its date").
5. Answer in the same language as the question (English, Marathi, or Hindi).

Today: ${referenceDate.toISOString().slice(0, 10)}
Recent Conversation: ${JSON.stringify(recentHistory)}
Question: ${query}
Vault: ${JSON.stringify(vaultContext)}
Return strictly valid JSON: {"summary": "clear helpful answer", "matches": [{"docId": "...", "fieldLabel": "...", "value": "..."}]}`,
              },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.15 },
      }),
    })
  } catch {
    return local
  }

  if (!response.ok) return local

  try {
    const data = await response.json()
    const parsed = JSON.parse(data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}')
    const docMap = new Map(docs.map((d) => [d.id, d]))

    // Guardrail: reject any AI match that contradicts an explicit requested document category
    const allowedDocIds =
      requestedCategories.length > 0
        ? new Set(
            docs
              .filter((d) => requestedCategories.some((det) => docMatchesDetector(d, det)))
              .map((d) => d.id)
          )
        : null

    const items: QueryAnswerItem[] = Array.isArray(parsed.matches)
      ? parsed.matches
          .map((m: { docId?: string; fieldLabel?: string; value?: string }) => {
            const doc = docMap.get(String(m.docId || ''))
            if (!doc) return null
            if (allowedDocIds && !allowedDocIds.has(doc.id)) return null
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
