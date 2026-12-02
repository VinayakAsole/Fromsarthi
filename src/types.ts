export type DocumentGroup =
  | 'identity_banking'
  | 'education'
  | 'eligibility_reservation'
  | 'biometrics'

export type DocumentCategory =
  | 'aadhaar'
  | 'pan'
  | 'voter_id'
  | 'bank_passbook'
  | 'ration_card'
  | 'ssc_marksheet'
  | 'hsc_marksheet'
  | 'leaving_certificate'
  | 'prev_year_marksheet'
  | 'bonafide'
  | 'fee_receipt'
  | 'gap_certificate'
  | 'domicile'
  | 'nationality'
  | 'caste_certificate'
  | 'caste_validity'
  | 'ncl'
  | 'income_certificate'
  | 'ews_certificate'
  | 'disability_certificate'
  | 'passport_photo'
  | 'signature'
  | 'other_marksheet'
  | 'other_certificate'
  | 'other_document'

export type ValidityStatus = 'valid' | 'expiring_soon' | 'expired'

export interface ValidityEvaluation {
  status: ValidityStatus
  daysRemaining: number | null
  reason: string
}

export interface DocumentRecord {
  id: string
  category: DocumentCategory
  customCategory?: string
  title: string
  originalFileBlob: Blob
  fileHash?: string
  fileName: string
  mimeType: string
  originalDimensions?: { width: number; height: number }
  originalSizeKB: number
  uploadedAt: string
  verified: boolean
  hasExpiry: boolean
  issueDate?: string
  expiryDate?: string
  extractedFields: Record<string, string>
}

export interface CategoryMeta {
  id: DocumentCategory
  label: string
  group: DocumentGroup
  timeSensitive: boolean
  suggestedFields: string[]
  hint: string
}

export type ExportFormat = 'image/jpeg' | 'image/png' | 'application/pdf'

export interface ResizerPreset {
  id: string
  portalName: string
  label: string
  widthPx: number
  heightPx: number
  minKB: number
  maxKB: number
  format: ExportFormat
  lockAspect: boolean
  notes: string
}
