import Dexie, { type EntityTable } from 'dexie'
import type { EncryptedDocumentRow } from '../services/vaultCrypto.ts'

class FormSarthiDB extends Dexie {
  encryptedDocuments!: EntityTable<EncryptedDocumentRow, 'id'>

  constructor() {
    super('FormSarthiDB')
    this.version(1).stores({
      documents: 'id, category, uploadedAt, verified, expiryDate',
    })
    this.version(2).stores({
      documents: 'id, category, uploadedAt, verified, expiryDate, fileHash',
    })
    this.version(3).stores({
      documents: 'id, category, uploadedAt, verified, expiryDate, fileHash',
      encryptedDocuments: 'id, ownerId, updatedAt',
    })
    this.version(4).stores({
      documents: null,
      encryptedDocuments: 'id, ownerId, updatedAt',
    })
  }
}

export const db = new FormSarthiDB()
