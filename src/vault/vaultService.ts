import { authFetch } from '../auth/httpClient'
import type {
  CryptoSettingsResponse,
  CryptoSettingsRequest,
  VaultItemResponse,
  CreateVaultItemRequest,
  UpdateVaultItemRequest,
  VaultItemVersionSummary,
  VaultItemVersionDetail,
  AddVersionRequest,
  TrashItemResponse,
  AuditLogResponse,
  ViewSessionResponse,
  MfaStatus,
  MfaSetup,
  SecurityQuestionSetSummary,
  SecurityQuestionSetDetail,
} from './types'

/** Header carrying the vault authenticator code on password and security-question views */
const MFA_HEADER = 'X-Vault-MFA'
const mfa = (code: string) => ({ headers: { [MFA_HEADER]: code } })

// ── Crypto Settings ───────────────────────────────────────────────────

export async function getCryptoSettings(): Promise<CryptoSettingsResponse | null> {
  try {
    return await authFetch<CryptoSettingsResponse>('/vault/crypto-settings')
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status
    if (status === 404) return null
    throw err
  }
}

export async function saveCryptoSettings(req: CryptoSettingsRequest): Promise<CryptoSettingsResponse> {
  return authFetch<CryptoSettingsResponse>('/vault/crypto-settings', {
    method: 'PUT',
    body: JSON.stringify(req),
  })
}

/** Stores the key check once. Needs an authenticator code when the vault already has entries. */
export async function saveKeyCheck(
  keyCheckEncrypted: string,
  keyCheckIv: string,
  mfaCode?: string,
): Promise<CryptoSettingsResponse> {
  return authFetch<CryptoSettingsResponse>('/vault/crypto-settings/key-check', {
    method: 'PUT',
    body: JSON.stringify({ keyCheckEncrypted, keyCheckIv }),
    ...(mfaCode ? mfa(mfaCode) : {}),
  })
}

// ── Vault authenticator ───────────────────────────────────────────────

export async function getMfaStatus(): Promise<MfaStatus> {
  return authFetch<MfaStatus>('/vault/mfa/status')
}

export async function beginMfaSetup(accountName?: string): Promise<MfaSetup> {
  return authFetch<MfaSetup>('/vault/mfa/setup', { method: 'POST', body: JSON.stringify({ accountName }) })
}

export async function enableMfa(code: string): Promise<string[]> {
  const res = await authFetch<{ recoveryCodes: string[] }>('/vault/mfa/enable', {
    method: 'POST',
    body: JSON.stringify({ code }),
  })
  return res.recoveryCodes
}

export async function regenerateRecoveryCodes(code: string): Promise<string[]> {
  const res = await authFetch<{ recoveryCodes: string[] }>('/vault/mfa/recovery-codes', { method: 'POST', ...mfa(code) })
  return res.recoveryCodes
}

export async function recoverMfa(recoveryCode: string): Promise<void> {
  await authFetch('/vault/mfa/recover', { method: 'POST', body: JSON.stringify({ recoveryCode }) })
}

// ── Vault Items ───────────────────────────────────────────────────────

export async function listVaultItems(): Promise<VaultItemResponse[]> {
  return authFetch<VaultItemResponse[]>('/vault/items')
}

export async function getVaultItem(vaultItemId: number): Promise<VaultItemResponse> {
  return authFetch<VaultItemResponse>(`/vault/items/${vaultItemId}`)
}

export async function createVaultItem(req: CreateVaultItemRequest): Promise<VaultItemResponse> {
  return authFetch<VaultItemResponse>('/vault/items', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export async function updateVaultItem(
  vaultItemId: number,
  req: UpdateVaultItemRequest,
): Promise<VaultItemResponse> {
  return authFetch<VaultItemResponse>(`/vault/items/${vaultItemId}`, {
    method: 'PUT',
    body: JSON.stringify(req),
  })
}

export async function deleteVaultItem(vaultItemId: number): Promise<void> {
  await authFetch(`/vault/items/${vaultItemId}`, { method: 'DELETE' })
}

// ── Password Versions ─────────────────────────────────────────────────

export async function listVersions(vaultItemId: number): Promise<VaultItemVersionSummary[]> {
  return authFetch<VaultItemVersionSummary[]>(`/vault/items/${vaultItemId}/versions`)
}

export async function getVersion(
  vaultItemId: number,
  versionNumber: number,
  mfaCode: string,
): Promise<VaultItemVersionDetail> {
  return authFetch<VaultItemVersionDetail>(`/vault/items/${vaultItemId}/versions/${versionNumber}`, mfa(mfaCode))
}

export async function addVersion(
  vaultItemId: number,
  req: AddVersionRequest,
): Promise<VaultItemVersionDetail> {
  return authFetch<VaultItemVersionDetail>(`/vault/items/${vaultItemId}/versions`, {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

// ── Security questions ────────────────────────────────────────────────

export async function listQuestionSets(vaultItemId: number): Promise<SecurityQuestionSetSummary[]> {
  return authFetch<SecurityQuestionSetSummary[]>(`/vault/items/${vaultItemId}/questions`)
}

export async function getQuestionSet(
  vaultItemId: number,
  versionNumber: number,
  mfaCode: string,
): Promise<SecurityQuestionSetDetail> {
  return authFetch<SecurityQuestionSetDetail>(`/vault/items/${vaultItemId}/questions/${versionNumber}`, mfa(mfaCode))
}

export async function addQuestionSet(
  vaultItemId: number,
  req: { payloadEncrypted: string; payloadIv: string; encryptionAlgo: string },
): Promise<SecurityQuestionSetDetail> {
  return authFetch<SecurityQuestionSetDetail>(`/vault/items/${vaultItemId}/questions`, {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

// ── Trash ─────────────────────────────────────────────────────────────

export async function listTrash(): Promise<TrashItemResponse[]> {
  return authFetch<TrashItemResponse[]>('/vault/trash')
}

export async function restoreFromTrash(vaultItemId: number): Promise<VaultItemResponse> {
  return authFetch<VaultItemResponse>(`/vault/trash/${vaultItemId}/restore`, { method: 'POST' })
}

export async function permanentlyDelete(vaultItemId: number): Promise<void> {
  await authFetch(`/vault/trash/${vaultItemId}`, { method: 'DELETE' })
}

// ── Audit Logs ────────────────────────────────────────────────────────

export async function getAuditLogs(): Promise<AuditLogResponse[]> {
  return authFetch<AuditLogResponse[]>('/vault/audit')
}

export async function getAuditLogsForItem(vaultItemId: number): Promise<AuditLogResponse[]> {
  return authFetch<AuditLogResponse[]>(`/vault/audit/${vaultItemId}`)
}

// ── View Sessions ─────────────────────────────────────────────────────

export async function getViewSessions(): Promise<ViewSessionResponse[]> {
  return authFetch<ViewSessionResponse[]>('/vault/view-sessions')
}

export async function getViewSessionsForItem(vaultItemId: number): Promise<ViewSessionResponse[]> {
  return authFetch<ViewSessionResponse[]>(`/vault/view-sessions/${vaultItemId}`)
}
