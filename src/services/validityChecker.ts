import type { DocumentCategory, ValidityEvaluation, ValidityStatus } from '../types'

const MS_PER_DAY = 86_400_000
const EXPIRING_SOON_DAYS = 30

/** Returns the end date (31 March) of the Indian Financial Year containing `date`. */
export function getFinancialYearEnd(date: Date): Date {
  const year = date.getFullYear()
  const month = date.getMonth() // 0-indexed: 0=Jan, 2=Mar, 3=Apr
  const fyEndYear = month <= 2 ? year : year + 1
  return new Date(fyEndYear, 2, 31)
}

/** Parses YYYY-MM-DD as a local calendar Date at midnight (avoids UTC day drift). */
export function parseIsoDateLocal(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const d = new Date(year, month, day)
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
    return null
  }
  return d
}

export function formatIsoToIndian(iso?: string): string {
  if (!iso) return '—'
  const d = parseIsoDateLocal(iso)
  if (!d) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}/${d.getFullYear()}`
}

/** Suggests default expiry date for FY-bound documents when issueDate is known. */
export function suggestExpiryFromIssue(
  category: DocumentCategory,
  issueDateIso: string
): string | undefined {
  const issued = parseIsoDateLocal(issueDateIso)
  if (!issued) return undefined

  if (category === 'income_certificate' || category === 'ews_certificate') {
    const end = getFinancialYearEnd(issued)
    const mm = String(end.getMonth() + 1).padStart(2, '0')
    const dd = String(end.getDate()).padStart(2, '0')
    return `${end.getFullYear()}-${mm}-${dd}`
  }

  if (category === 'ncl') {
    // NCL is commonly valid for 3 financial years (current FY + 2)
    const end = getFinancialYearEnd(issued)
    return `${end.getFullYear() + 2}-03-31`
  }

  if (category === 'bonafide') {
    // Academic year typically ends 31 May
    const y = issued.getMonth() <= 4 ? issued.getFullYear() : issued.getFullYear() + 1
    return `${y}-05-31`
  }

  return undefined
}

export function evaluateValidity(
  doc: {
    hasExpiry: boolean
    expiryDate?: string
    issueDate?: string
    category: DocumentCategory
  },
  referenceDate: Date = new Date()
): ValidityEvaluation {
  if (!doc.hasExpiry) {
    return { status: 'valid', daysRemaining: null, reason: 'No expiry date' }
  }

  if (!doc.expiryDate) {
    return {
      status: 'expiring_soon',
      daysRemaining: null,
      reason: 'Time-sensitive document — add expiry date to verify',
    }
  }

  const expiry = parseIsoDateLocal(doc.expiryDate)
  if (!expiry) {
    return {
      status: 'expiring_soon',
      daysRemaining: null,
      reason: 'Invalid expiry date format',
    }
  }

  const refMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  )
  const diffDays = Math.round((expiry.getTime() - refMidnight.getTime()) / MS_PER_DAY)

  if (diffDays < 0) {
    return {
      status: 'expired',
      daysRemaining: diffDays,
      reason: `Expired on ${formatIsoToIndian(doc.expiryDate)}`,
    }
  }

  if (diffDays <= EXPIRING_SOON_DAYS) {
    return {
      status: 'expiring_soon',
      daysRemaining: diffDays,
      reason:
        diffDays === 0
          ? 'Expires today'
          : `Expires in ${diffDays} day${diffDays === 1 ? '' : 's'} (${formatIsoToIndian(doc.expiryDate)})`,
    }
  }

  return {
    status: 'valid',
    daysRemaining: diffDays,
    reason: `Valid until ${formatIsoToIndian(doc.expiryDate)}`,
  }
}

export function isBlockedForExport(status: ValidityStatus): boolean {
  return status === 'expired'
}
