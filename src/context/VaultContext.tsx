import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from 'react'
import { useAuth } from './AuthContext'
import { useMfa } from './MfaContext'
import {
  getCryptoSettings,
  saveCryptoSettings,
  saveKeyCheck,
  listVaultItems,
  getVersion,
  getMfaStatus,
  updateVaultItem,
} from '../vault/vaultService'
import {
  deriveKey,
  generateSalt,
  decryptPassword as decryptLegacy,
  seal,
  open,
  aad,
  BOUND_ALGO,
  KEY_CHECK_PLAINTEXT,
  type EncryptResult,
} from '../vault/cryptoService'
import type {
  CryptoSettingsResponse,
  ItemDetails,
  SecurityQuestion,
  SecurityQuestionSetDetail,
  TrashItemResponse,
  VaultEntry,
  VaultItemResponse,
  VaultItemVersionDetail,
  VaultLockState,
} from '../vault/types'

export type { EncryptResult }

export interface EncryptedDetails {
  metaEncrypted: string
  metaIv: string
  metaAlgo: string
}

// ── Context Shape ─────────────────────────────────────────────────────

interface VaultContextValue {
  lockState: VaultLockState
  cryptoSettings: CryptoSettingsResponse | null
  /** Checks the authenticator and vault settings again (after the authenticator is set up). */
  refresh: () => Promise<void>
  /** Set up a brand-new master password (first time). Returns error string or null. */
  setupMasterPassword: (masterPassword: string) => Promise<string | null>
  /** Unlock vault with existing master password. Returns error string or null. */
  unlock: (masterPassword: string) => Promise<string | null>
  /** Clear the derived key from memory (lock the vault). */
  lock: () => void
  /** Encrypts a password for one entry (bound to its itemUid). */
  encryptPassword: (plain: string, itemUid: string) => Promise<EncryptResult>
  /** Decrypts one version of an entry's password. */
  decryptPassword: (version: VaultItemVersionDetail, itemUid: string | null | undefined) => Promise<string>
  /** Encrypts an entry's title, website, username and notes together. */
  encryptDetails: (itemUid: string, details: ItemDetails) => Promise<EncryptedDetails>
  /** Decrypts an entry's details (or reads the plain ones of an entry not yet upgraded). */
  openEntry: (item: VaultItemResponse) => Promise<VaultEntry>
  /** Details of a trashed entry, or null when they cannot be read (vault locked). */
  trashDetails: (item: TrashItemResponse) => Promise<ItemDetails | null>
  encryptQuestions: (itemUid: string, questions: SecurityQuestion[]) => Promise<{ payloadEncrypted: string; payloadIv: string; encryptionAlgo: string }>
  decryptQuestions: (itemUid: string, set: SecurityQuestionSetDetail) => Promise<SecurityQuestion[]>
  /** Reload vault items trigger (bump to force re-fetch in PasswordList). */
  vaultVersion: number
  bumpVaultVersion: () => void
}

// ── Default KDF parameters ────────────────────────────────────────────

const DEFAULT_KDF = {
  kdfAlgorithm: 'ARGON2ID',
  kdfIterations: 3,
  kdfMemoryKb: 65536,
  kdfParallelism: 4,
}

/** The vault locks itself after this long without a click, key press or touch. */
const IDLE_LOCK_MS = 15 * 60_000

const EMPTY_DETAILS: ItemDetails = { title: '', websiteUrl: '', username: '', notes: '' }

function parseDetails(json: string): ItemDetails {
  const d = JSON.parse(json) as Partial<ItemDetails>
  return {
    title: String(d.title ?? ''),
    websiteUrl: String(d.websiteUrl ?? ''),
    username: String(d.username ?? ''),
    notes: String(d.notes ?? ''),
  }
}

// ── Context ───────────────────────────────────────────────────────────

const VaultContext = createContext<VaultContextValue | undefined>(undefined)

export function VaultProvider({ children }: { children: ReactNode }) {
  const { isAuthChecked, isGuest } = useAuth()
  const { withMfa, forgetCode } = useMfa()
  const [lockState, setLockState] = useState<VaultLockState>('checking')
  const [cryptoSettings, setCryptoSettings] = useState<CryptoSettingsResponse | null>(null)
  const [vaultVersion, setVaultVersion] = useState(0)

  // Keep derived key in a ref — not reactive state — so it never leaks into logs/devtools
  const derivedKeyRef = useRef<CryptoKey | null>(null)
  const userIdRef = useRef<string>('')

  const requireKey = () => {
    if (!derivedKeyRef.current || !userIdRef.current) throw new Error('Vault is locked')
    return { key: derivedKeyRef.current, userId: userIdRef.current }
  }

  // ── Once auth is confirmed: authenticator first, then the vault settings ──
  const refresh = useCallback(async () => {
    try {
      const mfa = await getMfaStatus()
      if (!mfa.enabled) {
        // The vault authenticator is mandatory and comes before everything else
        setLockState('mfa-setup')
        return
      }
      const settings = await getCryptoSettings()
      if (settings) {
        setCryptoSettings(settings)
        userIdRef.current = settings.userId
        setLockState('locked')
      } else {
        setLockState('no-settings')
      }
    } catch {
      // Do not conflate a server/network error with "no settings exist"
      setLockState('error')
    }
  }, [])

  useEffect(() => {
    if (!isAuthChecked || isGuest) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the vault state once signed in
    void refresh()
  }, [isAuthChecked, isGuest, refresh])

  // ── Crypto helpers ─────────────────────────────────────────────────
  const encryptDetailsWith = async (key: CryptoKey, userId: string, itemUid: string, details: ItemDetails) => {
    const sealed = await seal(JSON.stringify(details), key, aad.details(userId, itemUid))
    return { metaEncrypted: sealed.ciphertext, metaIv: sealed.iv, metaAlgo: BOUND_ALGO }
  }

  const decryptPasswordWith = async (key: CryptoKey, userId: string, v: VaultItemVersionDetail, itemUid?: string | null) => {
    if (v.encryptionAlgo === BOUND_ALGO) {
      if (!itemUid) throw new Error('This entry is missing its ID')
      return open(v.passwordEncrypted, v.encryptionIv, key, aad.password(userId, itemUid))
    }
    return decryptLegacy(v.passwordEncrypted, v.encryptionIv, key)
  }

  /** Encrypts the details of entries saved before encryption covered them, then clears the plain copy. */
  const upgradeOldEntries = async (key: CryptoKey, userId: string, items: VaultItemResponse[]) => {
    for (const item of items) {
      if (item.metaEncrypted) continue
      try {
        const itemUid = item.itemUid ?? crypto.randomUUID()
        const details: ItemDetails = {
          title: item.title ?? '',
          websiteUrl: item.websiteUrl ?? '',
          username: item.username ?? '',
          notes: '',
        }
        await updateVaultItem(item.vaultItemId, { itemUid, ...(await encryptDetailsWith(key, userId, itemUid, details)) })
      } catch {
        // Leave this one for the next unlock; the vault still opens
      }
    }
  }

  // ── Setup master password (first-time) ─────────────────────────────
  const setupMasterPassword = useCallback(async (masterPassword: string): Promise<string | null> => {
    try {
      const kdfSalt = generateSalt(32)
      const settings = await saveCryptoSettings({ ...DEFAULT_KDF, kdfSalt })
      const key = await deriveKey(masterPassword, settings)
      const check = await seal(KEY_CHECK_PLAINTEXT, key, aad.keyCheck(settings.userId))
      const saved = await saveKeyCheck(check.ciphertext, check.iv)
      derivedKeyRef.current = key
      userIdRef.current = saved.userId
      setCryptoSettings(saved)
      setLockState('unlocked')
      return null
    } catch (err) {
      return (err as Error).message || 'Failed to set up master password'
    }
  }, [])

  // ── Unlock vault with existing master password ─────────────────────
  const unlock = useCallback(async (masterPassword: string): Promise<string | null> => {
    try {
      let settings = cryptoSettings ?? (await getCryptoSettings())
      if (!settings) return 'Crypto settings not found'
      const userId = settings.userId
      const key = await deriveKey(masterPassword, settings)

      if (settings.keyCheckEncrypted && settings.keyCheckIv) {
        // AES-GCM refuses the wrong key, so a mistyped master password cannot open the vault
        try {
          await open(settings.keyCheckEncrypted, settings.keyCheckIv, key, aad.keyCheck(userId))
        } catch {
          return 'That master password is not right'
        }
      } else {
        // Vaults made before the key check: check once against a saved password (which needs an
        // authenticator code), then store the key check so later unlocks need no code
        const items = await listVaultItems()
        let code: string | undefined
        if (items.length > 0) {
          const newest = items.reduce((a, b) => (a.updatedAt >= b.updatedAt ? a : b))
          const version = await withMfa(
            (c) => {
              code = c
              return getVersion(newest.vaultItemId, newest.currentVersion, c)
            },
            'Confirm with your authenticator once to finish upgrading your vault',
          )
          try {
            await decryptPasswordWith(key, userId, version, newest.itemUid)
          } catch {
            return 'That master password is not right'
          }
        }
        const check = await seal(KEY_CHECK_PLAINTEXT, key, aad.keyCheck(userId))
        settings = await withMfa((c) => saveKeyCheck(check.ciphertext, check.iv, code ?? c))
      }

      await upgradeOldEntries(key, userId, await listVaultItems())

      derivedKeyRef.current = key
      userIdRef.current = userId
      setCryptoSettings(settings)
      setLockState('unlocked')
      setVaultVersion((v) => v + 1)
      return null
    } catch (err) {
      if ((err as Error).message === 'Cancelled') return 'An authenticator code is needed to finish upgrading your vault'
      return (err as Error).message || 'Failed to unlock vault'
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cryptoSettings, withMfa])

  // ── Lock vault ──────────────────────────────────────────────────────
  const lock = useCallback(() => {
    derivedKeyRef.current = null
    forgetCode()
    setLockState('locked')
  }, [forgetCode])

  // ── Lock when idle ─────────────────────────────────────────────────
  useEffect(() => {
    if (lockState !== 'unlocked') return
    let timer = setTimeout(lock, IDLE_LOCK_MS)
    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(lock, IDLE_LOCK_MS)
    }
    const events = ['pointerdown', 'keydown', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    return () => {
      clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [lockState, lock])

  // ── Public crypto API ──────────────────────────────────────────────
  const encryptPassword = useCallback(async (plain: string, itemUid: string): Promise<EncryptResult> => {
    const { key, userId } = requireKey()
    const sealed = await seal(plain, key, aad.password(userId, itemUid))
    return { passwordEncrypted: sealed.ciphertext, encryptionIv: sealed.iv, encryptionAlgo: BOUND_ALGO }
  }, [])

  const decryptPassword = useCallback(async (v: VaultItemVersionDetail, itemUid?: string | null) => {
    const { key, userId } = requireKey()
    return decryptPasswordWith(key, userId, v, itemUid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const encryptDetails = useCallback(async (itemUid: string, details: ItemDetails) => {
    const { key, userId } = requireKey()
    return encryptDetailsWith(key, userId, itemUid, details)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const openEntry = useCallback(async (item: VaultItemResponse): Promise<VaultEntry> => {
    const { key, userId } = requireKey()
    if (item.metaEncrypted && item.metaIv && item.itemUid) {
      try {
        const json = await open(item.metaEncrypted, item.metaIv, key, aad.details(userId, item.itemUid))
        return { ...item, details: parseDetails(json), readable: true }
      } catch {
        return { ...item, details: { ...EMPTY_DETAILS, title: 'Unreadable entry' }, readable: false }
      }
    }
    return {
      ...item,
      details: { title: item.title ?? '', websiteUrl: item.websiteUrl ?? '', username: item.username ?? '', notes: '' },
      readable: true,
    }
  }, [])

  const trashDetails = useCallback(async (item: TrashItemResponse): Promise<ItemDetails | null> => {
    if (!item.metaEncrypted) {
      return { title: item.title ?? '', websiteUrl: item.websiteUrl ?? '', username: item.username ?? '', notes: '' }
    }
    if (!derivedKeyRef.current || !item.metaIv || !item.itemUid) return null
    try {
      const json = await open(item.metaEncrypted, item.metaIv, derivedKeyRef.current, aad.details(userIdRef.current, item.itemUid))
      return parseDetails(json)
    } catch {
      return null
    }
  }, [])

  const encryptQuestions = useCallback(async (itemUid: string, questions: SecurityQuestion[]) => {
    const { key, userId } = requireKey()
    const sealed = await seal(JSON.stringify(questions), key, aad.questions(userId, itemUid))
    return { payloadEncrypted: sealed.ciphertext, payloadIv: sealed.iv, encryptionAlgo: BOUND_ALGO }
  }, [])

  const decryptQuestions = useCallback(async (itemUid: string, set: SecurityQuestionSetDetail) => {
    const { key, userId } = requireKey()
    const json = await open(set.payloadEncrypted, set.payloadIv, key, aad.questions(userId, itemUid))
    const list = JSON.parse(json) as SecurityQuestion[]
    return list.map((q) => ({ question: String(q.question ?? ''), answer: String(q.answer ?? '') }))
  }, [])

  const bumpVaultVersion = useCallback(() => {
    setVaultVersion((v) => v + 1)
  }, [])

  return (
    <VaultContext.Provider
      value={{
        lockState,
        cryptoSettings,
        refresh,
        setupMasterPassword,
        unlock,
        lock,
        encryptPassword,
        decryptPassword,
        encryptDetails,
        openEntry,
        trashDetails,
        encryptQuestions,
        decryptQuestions,
        vaultVersion,
        bumpVaultVersion,
      }}
    >
      {children}
    </VaultContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext)
  if (!ctx) throw new Error('useVault must be used inside <VaultProvider>')
  return ctx
}
