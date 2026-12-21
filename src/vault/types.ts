// ── Crypto Settings ─────────────────────────────────────────────────

export interface CryptoSettingsResponse {
  userId: string
  kdfAlgorithm: string
  kdfSalt: string // base64
  kdfIterations: number
  kdfMemoryKb: number
  kdfParallelism: number
  /** base64 key check and IV; null until the browser has stored one */
  keyCheckEncrypted?: string | null
  keyCheckIv?: string | null
  createdAt: string
  updatedAt: string
}

export interface CryptoSettingsRequest {
  kdfAlgorithm: string
  kdfSalt: string // base64
  kdfIterations: number
  kdfMemoryKb: number
  kdfParallelism: number
}

// ── Vault Items ──────────────────────────────────────────────────────

export type VaultItemStatus = 'ACTIVE' | 'DELETED'

export interface VaultItemResponse {
  vaultItemId: number
  userId: string
  /** Plain details exist only on entries not yet encrypted (migrated on the next unlock) */
  title: string | null
  websiteUrl: string | null
  username: string | null
  notesEncrypted: string | null
  /** Browser-chosen UUID the encrypted fields are bound to */
  itemUid?: string | null
  /** base64 AES-256-GCM ciphertext of the entry's details (see ItemDetails) */
  metaEncrypted?: string | null
  metaIv?: string | null
  metaAlgo?: string | null
  currentQuestionsVersion?: number | null
  status: VaultItemStatus
  currentVersion: number
  createdAt: string
  updatedAt: string
}

export interface CreateVaultItemRequest {
  title?: string
  websiteUrl?: string
  username?: string
  notesEncrypted?: string
  /** Browser-chosen UUID the encrypted fields are bound to */
  itemUid?: string | null
  /** base64 AES-256-GCM ciphertext of the entry's details (see ItemDetails) */
  metaEncrypted?: string | null
  metaIv?: string | null
  metaAlgo?: string | null
  passwordEncrypted: string
  encryptionIv: string
  encryptionAlgo: string
}

export interface UpdateVaultItemRequest {
  title?: string
  websiteUrl?: string
  username?: string
  notesEncrypted?: string
  /** Browser-chosen UUID the encrypted fields are bound to */
  itemUid?: string | null
  /** base64 AES-256-GCM ciphertext of the entry's details (see ItemDetails) */
  metaEncrypted?: string | null
  metaIv?: string | null
  metaAlgo?: string | null
}

/** The details of an entry, encrypted together as one JSON document */
export interface ItemDetails {
  title: string
  websiteUrl: string
  username: string
  notes: string
}

/** An entry with its details decrypted for display */
export interface VaultEntry extends VaultItemResponse {
  details: ItemDetails
  /** false when the details could not be decrypted */
  readable: boolean
}

// ── Password Versions ────────────────────────────────────────────────

export interface VaultItemVersionSummary {
  versionId: number
  vaultItemId: number
  versionNumber: number
  encryptionAlgo: string
  createdBy: string
  createdAt: string
}

export interface VaultItemVersionDetail {
  versionId: number
  vaultItemId: number
  versionNumber: number
  passwordEncrypted: string
  encryptionIv: string
  encryptionAlgo: string
  createdBy: string
  createdAt: string
}

export interface AddVersionRequest {
  passwordEncrypted: string
  encryptionIv: string
  encryptionAlgo: string
}

// ── Trash ────────────────────────────────────────────────────────────

export interface TrashItemResponse {
  deletedId: number
  vaultItemId: number
  userId: string
  title: string | null
  websiteUrl: string | null
  username: string | null
  /** Browser-chosen UUID the encrypted fields are bound to */
  itemUid?: string | null
  /** base64 AES-256-GCM ciphertext of the entry's details (see ItemDetails) */
  metaEncrypted?: string | null
  metaIv?: string | null
  metaAlgo?: string | null
  deletedAt: string
  originalCreatedAt: string
}

// ── Audit Logs ───────────────────────────────────────────────────────

export type AuditActionType =
  | 'CREATE'
  | 'VIEW'
  | 'VIEW_PASSWORD'
  | 'UPDATE'
  | 'ADD_VERSION'
  | 'DELETE'
  | 'RESTORE'
  | 'PERMANENT_DELETE'
  | 'VIEW_QUESTIONS'
  | 'ADD_QUESTIONS'
  | 'MFA_ENABLED'
  | 'MFA_FAILED'
  | 'MFA_RECOVERED'
  | 'MFA_RECOVERY_CODES'

export interface AuditLogResponse {
  auditId: number
  userId: string
  vaultItemId: number
  actionType: AuditActionType
  ipAddress: string
  userAgent: string
  status: string
  actionTimestamp: string
}

// ── Vault authenticator ──────────────────────────────────────────────

export interface MfaStatus {
  enabled: boolean
  recoveryCodesLeft: number
  lockedUntil: string | null
}

export interface MfaSetup {
  secret: string
  otpauthUri: string
  /** data:image/png URI, or null if the server could not draw it */
  qrCode: string | null
}

// ── Security questions ───────────────────────────────────────────────

export interface SecurityQuestion {
  question: string
  answer: string
}

export interface SecurityQuestionSetSummary {
  versionNumber: number
  createdBy: string
  createdAt: string
}

export interface SecurityQuestionSetDetail extends SecurityQuestionSetSummary {
  vaultItemId: number
  payloadEncrypted: string
  payloadIv: string
  encryptionAlgo: string
}

// ── View Sessions ────────────────────────────────────────────────────

export interface ViewSessionResponse {
  sessionId: number
  userId: string
  vaultItemId: number
  sessionIp: string
  viewedAt: string
}

// ── API Error ────────────────────────────────────────────────────────

export interface ApiError {
  timestamp: string
  status: number
  error: string
  message: string
}

// ── Vault Context state ──────────────────────────────────────────────

export type VaultLockState = 'checking' | 'mfa-setup' | 'no-settings' | 'locked' | 'unlocked' | 'error'
