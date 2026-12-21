import { argon2id } from 'hash-wasm'

const ALGO = 'AES-GCM'
const KEY_LENGTH = 256

// ── Base64 helpers ────────────────────────────────────────────────────

export function toBase64(buffer: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
}

/** Returns Uint8Array<ArrayBuffer> — compatible with Web Crypto API */
export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const src = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  return new Uint8Array(src.buffer.slice(0, src.byteLength)) as Uint8Array<ArrayBuffer>
}

/** Ensures the Uint8Array has a plain ArrayBuffer (not SharedArrayBuffer) */
function toArrayBuffer(u8: Uint8Array): Uint8Array<ArrayBuffer> {
  if (u8.buffer instanceof ArrayBuffer) return u8 as Uint8Array<ArrayBuffer>
  const copy = new ArrayBuffer(u8.byteLength)
  new Uint8Array(copy).set(u8)
  return new Uint8Array(copy) as Uint8Array<ArrayBuffer>
}

// ── Random bytes ──────────────────────────────────────────────────────

export function generateSalt(bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes))
  return toBase64(buf.buffer as ArrayBuffer)
}

export function generateIV(): string {
  const buf = crypto.getRandomValues(new Uint8Array(12)) // 96-bit IV for AES-GCM
  return toBase64(buf.buffer as ArrayBuffer)
}

// ── Argon2id KDF ─────────────────────────────────────────────────────

export interface KdfParams {
  kdfSalt: string      // base64
  kdfIterations: number
  kdfMemoryKb: number
  kdfParallelism: number
}

/**
 * Derive a 256-bit AES-GCM key from a master password using Argon2id.
 * Returns a CryptoKey that can be used for AES-256-GCM encrypt/decrypt.
 */
/**
 * Limits on what the server may ask for, matching VaultService on the backend. A server that
 * asked for less could make the key easy to guess; one that asked for more could freeze the tab.
 */
export const KDF_LIMITS = {
  minIterations: 2,
  maxIterations: 10,
  minMemoryKb: 19_456, // 19 MiB, the OWASP minimum
  maxMemoryKb: 1_048_576, // 1 GiB
  maxParallelism: 16,
  minSaltBytes: 16,
} as const

export function assertSafeKdfParams(params: KdfParams): void {
  const L = KDF_LIMITS
  const salt = fromBase64(params.kdfSalt)
  const ok =
    Number.isInteger(params.kdfIterations) && params.kdfIterations >= L.minIterations && params.kdfIterations <= L.maxIterations &&
    Number.isInteger(params.kdfMemoryKb) && params.kdfMemoryKb >= L.minMemoryKb && params.kdfMemoryKb <= L.maxMemoryKb &&
    Number.isInteger(params.kdfParallelism) && params.kdfParallelism >= 1 && params.kdfParallelism <= L.maxParallelism &&
    salt.length >= L.minSaltBytes
  if (!ok) {
    throw new Error('This vault\'s encryption settings are outside the safe range, so it was not opened')
  }
}

export async function deriveKey(masterPassword: string, params: KdfParams): Promise<CryptoKey> {
  assertSafeKdfParams(params)
  const saltBytes = fromBase64(params.kdfSalt)

  const keyMaterial = await argon2id({
    password: masterPassword,
    salt: saltBytes,
    iterations: params.kdfIterations,
    memorySize: params.kdfMemoryKb,
    parallelism: params.kdfParallelism,
    hashLength: 32, // 256 bits
    outputType: 'binary',
  })

  const keyBytes = toArrayBuffer(keyMaterial)

  return crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: ALGO, length: KEY_LENGTH },
    false, // not extractable
    ['encrypt', 'decrypt'],
  )
}

// ── AES-256-GCM Encrypt ──────────────────────────────────────────────

export interface EncryptResult {
  passwordEncrypted: string // base64
  encryptionIv: string      // base64
  encryptionAlgo: string
}

export async function encryptPassword(plaintext: string, key: CryptoKey): Promise<EncryptResult> {
  const ivRaw = crypto.getRandomValues(new Uint8Array(12))
  const ivBytes = toArrayBuffer(ivRaw)
  const encoded = new TextEncoder().encode(plaintext)

  const cipherBuffer = await crypto.subtle.encrypt(
    { name: ALGO, iv: ivBytes },
    key,
    encoded,
  )

  return {
    passwordEncrypted: toBase64(cipherBuffer),
    encryptionIv: toBase64(ivBytes.buffer),
    encryptionAlgo: 'AES-256-GCM',
  }
}

// ── AES-256-GCM Decrypt ──────────────────────────────────────────────

export async function decryptPassword(
  passwordEncrypted: string,
  encryptionIv: string,
  key: CryptoKey,
): Promise<string> {
  const ivBytes = fromBase64(encryptionIv)
  const cipherBytes = fromBase64(passwordEncrypted)

  const plainBuffer = await crypto.subtle.decrypt(
    { name: ALGO, iv: ivBytes },
    key,
    cipherBytes,
  )

  return new TextDecoder().decode(plainBuffer)
}

// ── Notes encryption (optional) ──────────────────────────────────────

export async function encryptNotes(
  notes: string,
  key: CryptoKey,
): Promise<{ notesEncrypted: string; notesIv: string }> {
  const ivRaw = crypto.getRandomValues(new Uint8Array(12))
  const ivBytes = toArrayBuffer(ivRaw)
  const encoded = new TextEncoder().encode(notes)

  const cipherBuffer = await crypto.subtle.encrypt(
    { name: ALGO, iv: ivBytes },
    key,
    encoded,
  )

  return {
    notesEncrypted: toBase64(cipherBuffer),
    notesIv: toBase64(ivBytes.buffer),
  }
}

export async function decryptNotes(
  notesEncrypted: string,
  notesIv: string,
  key: CryptoKey,
): Promise<string> {
  const ivBytes = fromBase64(notesIv)
  const cipherBytes = fromBase64(notesEncrypted)

  const plainBuffer = await crypto.subtle.decrypt(
    { name: ALGO, iv: ivBytes },
    key,
    cipherBytes,
  )

  return new TextDecoder().decode(plainBuffer)
}

// ── Bound encryption (AES-256-GCM with associated data) ─────────────
//
// Everything written since the vault authenticator arrived is bound to where it belongs: the
// user, and the entry's itemUid. The server cannot move a ciphertext to another entry or user
// (for example, show one entry's password under another entry's name): decryption then fails.

/** encryptionAlgo / metaAlgo value of ciphertexts bound with associated data */
export const BOUND_ALGO = 'AES-256-GCM/AAD-v1'

export const KEY_CHECK_PLAINTEXT = 'eternivity-password-vault/key-check/v1'

export const aad = {
  keyCheck: (userId: string) => `pv:kc:v1:${userId}`,
  details: (userId: string, itemUid: string) => `pv:meta:v1:${userId}:${itemUid}`,
  password: (userId: string, itemUid: string) => `pv:pw:v1:${userId}:${itemUid}`,
  questions: (userId: string, itemUid: string) => `pv:qa:v1:${userId}:${itemUid}`,
}

export interface Sealed {
  ciphertext: string // base64
  iv: string // base64
}

export async function seal(plaintext: string, key: CryptoKey, associatedData: string): Promise<Sealed> {
  const iv = toArrayBuffer(crypto.getRandomValues(new Uint8Array(12)))
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: ALGO, iv, additionalData: new TextEncoder().encode(associatedData) },
    key,
    new TextEncoder().encode(plaintext),
  )
  return { ciphertext: toBase64(cipherBuffer), iv: toBase64(iv.buffer) }
}

export async function open(ciphertext: string, iv: string, key: CryptoKey, associatedData: string): Promise<string> {
  const plainBuffer = await crypto.subtle.decrypt(
    { name: ALGO, iv: fromBase64(iv), additionalData: new TextEncoder().encode(associatedData) },
    key,
    fromBase64(ciphertext),
  )
  return new TextDecoder().decode(plainBuffer)
}
