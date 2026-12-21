import { useEffect, useState, type FormEvent } from 'react'
import { Check, Copy, Download, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useVault } from '../context/VaultContext'
import { beginMfaSetup, enableMfa } from '../vault/vaultService'
import type { MfaSetup as MfaSetupData } from '../vault/types'
import base from './MasterPasswordSetup.module.css'
import styles from './MfaSetup.module.css'

/**
 * The vault authenticator, set up once before the vault opens. Every password and security-question
 * view then asks for a code from it, on top of the master password.
 */
export default function MfaSetup() {
  const { session } = useAuth()
  const { refresh } = useVault()
  const [setup, setSetup] = useState<MfaSetupData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showKey, setShowKey] = useState(false)

  useEffect(() => {
    let cancelled = false
    beginMfaSetup(session?.username)
      .then((s) => !cancelled && setSetup(s))
      .catch((err) => !cancelled && setLoadError((err as Error).message || 'Could not start the setup'))
    return () => {
      cancelled = true
    }
  }, [session?.username])

  const verify = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      setRecoveryCodes(await enableMfa(code))
    } catch (err) {
      setError((err as Error).message || 'That code did not work')
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  const codesText = () =>
    [
      'Eternivity Password Vault: recovery codes',
      'Each code works once. Using one removes your authenticator so you can set up a new one.',
      '',
      ...(recoveryCodes ?? []),
    ].join('\n')

  const copyCodes = async () => {
    try {
      await navigator.clipboard.writeText(codesText())
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard refused; the download still works */
    }
  }

  const downloadCodes = () => {
    const url = URL.createObjectURL(new Blob([codesText()], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'eternivity-vault-recovery-codes.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  if (recoveryCodes) {
    return (
      <div className={base.overlay}>
        <div className={base.panel}>
          <div className={base.iconWrap}>
            <Check strokeWidth={1.5} />
          </div>
          <h1 className={base.title}>Save your recovery codes</h1>
          <p className={base.sub}>
            If you lose your phone, one of these codes lets you set up a new authenticator. Each works once. They are
            shown only now.
          </p>
          <ol className={styles.codes}>
            {recoveryCodes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ol>
          <div className={styles.codeActions}>
            <button type="button" className={styles.ghostBtn} onClick={copyCodes}>
              {copied ? <Check size={16} strokeWidth={1.5} /> : <Copy size={16} strokeWidth={1.5} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" className={styles.ghostBtn} onClick={downloadCodes}>
              <Download size={16} strokeWidth={1.5} />
              Download
            </button>
          </div>
          <label className={styles.confirm}>
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            I have stored these codes somewhere safe
          </label>
          <button type="button" className={base.submitBtn} disabled={!saved} onClick={() => void refresh()}>
            Continue
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={base.overlay}>
      <div className={base.panel}>
        <div className={base.iconWrap}>
          <ShieldCheck strokeWidth={1.5} />
        </div>
        <h1 className={base.title}>Set up the vault authenticator</h1>
        <p className={base.sub}>
          Every time you view or copy a password, the vault asks for a code from your authenticator app. This is
          separate from the code you use to sign in.
        </p>

        {loadError && <div className={`${base.errorBox} ${styles.gap}`}>{loadError}</div>}

        {!setup && !loadError && (
          <div className={styles.loading}>
            <span className={base.spinner} />
            Preparing…
          </div>
        )}

        {setup && (
          <>
            <ol className={styles.steps}>
              <li>Open Google Authenticator, Microsoft Authenticator or a similar app</li>
              <li>Scan this code. It adds an entry named Eternivity Password Vault</li>
              <li>Enter the 6-digit code it shows</li>
            </ol>

            <div className={styles.qrRow}>
              {setup.qrCode ? (
                <img className={styles.qr} src={setup.qrCode} alt="QR code for your authenticator app" width={168} height={168} />
              ) : null}
            </div>

            <button type="button" className={styles.keyToggle} onClick={() => setShowKey((s) => !s)}>
              {showKey ? 'Hide the setup key' : 'Cannot scan? Enter a setup key instead'}
            </button>
            {showKey && (
              <>
                <code className={styles.key}>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
                <a className={styles.keyToggle} href={setup.otpauthUri}>
                  On this phone? Open in authenticator app
                </a>
              </>
            )}

            <form onSubmit={verify} className={base.form}>
              <div className={base.field}>
                <label htmlFor="mfa-code" className={base.label}>
                  6-digit code
                </label>
                <input
                  id="mfa-code"
                  className={`${base.input} ${styles.codeInput}`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  required
                />
              </div>
              {error && <div className={base.errorBox}>{error}</div>}
              <button type="submit" className={base.submitBtn} disabled={busy || code.length !== 6}>
                {busy ? <span className={base.spinner} /> : 'Turn on'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
