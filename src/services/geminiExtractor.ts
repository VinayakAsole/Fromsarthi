import { DOCUMENT_CATEGORIES } from '../data/presets.ts'
import type { DocumentCategory } from '../types.ts'

export interface ExtractionResult {
  title: string
  category: DocumentCategory
  customCategory?: string
  hasExpiry: boolean
  issueDate?: string
  expiryDate?: string
  extractedFields: Record<string, string>
}

const VALID_CATEGORIES = new Set(DOCUMENT_CATEGORIES.map((c) => c.id))

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const commaIdx = result.indexOf(',')
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = () => reject(new Error('Failed to read file for extraction'))
    reader.readAsDataURL(blob)
  })
}

export async function extractDocumentWithGemini(
  blob: Blob,
  mimeType: string
): Promise<ExtractionResult> {
  const base64Data = await blobToBase64(blob)
  const categoryList = DOCUMENT_CATEGORIES.map((c) => c.id).join(', ')

  const prompt = `You are extracting structured metadata from an official document (from India or anywhere in the world, in English, Marathi/Devanagari, Hindi/Devanagari, or any language) for exam/scholarship/admission forms.
Return strictly valid JSON matching this schema:
{
  "title": "Human readable document title (e.g., CITS National Trade Certificate, SSC Marksheet, Passport)",
  "category": "one of: ${categoryList}",
  "customCategory": "Specific document category name when it is NOT one of the specific built-in presets (e.g. 'CITS Certificate', 'ITI Marksheet', 'Diploma Certificate', 'Passport', 'Birth Certificate'), otherwise empty string",
  "hasExpiry": boolean,
  "issueDate": "YYYY-MM-DD or empty string if unknown",
  "expiryDate": "YYYY-MM-DD or empty string if no expiry or unknown (note: Indian Income/EWS/NCL certificates often expire on YYYY-03-31)",
  "extractedFields": {
    "key_in_snake_case": "exact string value from document"
  }
}
Category matching rules:
- If the document specifically matches one of the built-in presets (like ssc_marksheet, hsc_marksheet, aadhaar, pan, ncl, income_certificate, caste_certificate, domicile, etc.), use that exact category ID and leave customCategory empty.
- If it is ANY OTHER marksheet/transcript (e.g., ITI, CITS, Diploma, University Degree, B.Tech, foreign transcript), set category to "other_marksheet" and set customCategory to its exact type (e.g., "CITS Marksheet", "ITI Marksheet").
- If it is ANY OTHER certificate (e.g., CITS Certificate, NCVT/SCVT Certificate, Birth Certificate, Migration Certificate, Character Certificate, Experience Certificate, Course Certificate), set category to "other_certificate" and set customCategory to its exact type (e.g., "CITS Certificate").
- If it is ANY OTHER ID or official document worldwide (e.g., Passport, Driving License), set category to "other_document" and set customCategory to its exact type (e.g., "Passport").
Extraction rules:
- Read Devanagari (Marathi/Hindi) and English text accurately, converting Devanagari numerals (०-९) to standard ASCII digits (0-9) for dates, certificate numbers, and amounts.
- Be exact with digits (distinguish 0 vs O, 1 vs I).
- Include key fields like seat_no, roll_no, registration_no, certificate_no, barcode_no, issuing_authority, holder_name, trade_or_course, annual_income, aadhaar_no, pan_no, account_no, ifsc_code, cap_id, percentage, passing_year when present.`

  const response = await fetch('/api/ai/extract', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: mimeType || 'image/jpeg',
                data: base64Data,
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    }),
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`Gemini API error (${response.status}): ${errText.slice(0, 180)}`)
  }

  const json = await response.json()
  const rawText: string | undefined = json?.candidates?.[0]?.content?.parts?.[0]?.text
  if (!rawText) {
    throw new Error('Gemini returned no extracted text')
  }

  const parsed = JSON.parse(rawText)
  let safeCategory: DocumentCategory = VALID_CATEGORIES.has(parsed.category)
    ? parsed.category
    : 'other_document'

  let customCat = parsed.customCategory
    ? String(parsed.customCategory).trim()
    : ''

  // If Gemini returned an unknown string directly in category, preserve it as customCategory
  if (!VALID_CATEGORIES.has(parsed.category) && parsed.category && !customCat) {
    customCat = String(parsed.category).replace(/_/g, ' ').trim()
    const lower = customCat.toLowerCase()
    if (lower.includes('marksheet') || lower.includes('marks') || lower.includes('transcript')) {
      safeCategory = 'other_marksheet'
    } else if (lower.includes('certificate') || lower.includes('cert')) {
      safeCategory = 'other_certificate'
    }
  }

  const cleanFields: Record<string, string> = {}
  if (parsed.extractedFields && typeof parsed.extractedFields === 'object') {
    for (const [k, v] of Object.entries(parsed.extractedFields)) {
      if (v !== null && v !== undefined && String(v).trim() !== '') {
        cleanFields[k] = String(v).trim()
      }
    }
  }

  return {
    title: String(parsed.title || customCat || 'Uploaded Document').trim(),
    category: safeCategory,
    customCategory: customCat || undefined,
    hasExpiry: Boolean(parsed.hasExpiry),
    issueDate: parsed.issueDate ? String(parsed.issueDate).trim() : undefined,
    expiryDate: parsed.expiryDate ? String(parsed.expiryDate).trim() : undefined,
    extractedFields: cleanFields,
  }
}
