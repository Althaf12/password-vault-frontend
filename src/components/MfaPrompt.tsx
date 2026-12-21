import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ShieldCheck } from 'lucide-react'
import { recoverMfa } from '../vault/vaultService'
import styles from './MfaPrompt.module.css'

export interface PromptState {
  reason: string
  error?: string
  busy: boolean
}

interface Props {
  state: PromptState
  onSubmit: (code: string) => void
  onCancel: () => void
}

/** Asks for the 6-digit code from the "Eternivity Password Vault" entry in an authenticator app. */
export default function MfaPrompt({ state, onSubmit, onCancel }: Props) {
  const [code, setCode] = useState('')
  const [mode, setMode] = useState<'code' | 'recovery'>('code')
  const [recovery, setRecovery] = useState('')
  const [recoveryError, setRecoveryError] = useState<string | null>(null)
  const [recovering, setRecovering] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // A new error means the last code was refused: clear it for the next try
  useEffect(() => {
    if (state.error) {
      setCode('')
      inputRef.current?.focus()
    }
  }, [state.error])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const submitCode = (e: FormEvent) => {
    e.preventDefault()
    if (code.length === 6) onSubmit(code)
  }

  const submitRecovery = async (e: FormEvent) => {
    e.preventDefault()
    setRecoveryError(null)
    setRecovering(true)
    try {
      await recoverMfa(recovery)
      // The authenticator is gone; reloading shows the setup screen for a new one
      window.location.reload()
    } catch (err) {
      setRecoveryError((err as Error).message || 'That recovery code did not work')
      setRecovering(false)
    }
  }

  return (
    <div className={styles.overlay} onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="mfa-title">
        <div className={styles.icon}>
          <ShieldCheck size={20} strokeWidth={1.5} />
        </div>

        {mode === 'code' ? (
          <>
            <h2 id="mfa-title" className={styles.title}>Authenticator code</h2>
            <p className={styles.sub}>{state.reason}</p>
            <form onSubmit={submitCode} className={styles.form}>
              <input
                ref={inputRef}
                className={styles.code}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                aria-label="6-digit code"
                autoFocus
                disabled={state.busy}
              />
              {state.error && <p className={styles.error}>{state.error}</p>}
              <div className={styles.actions}>
                <button type="button" className={styles.secondary} onClick={onCancel}>
                  Cancel
                </button>
                <button type="submit" className={styles.primary} disabled={code.length !== 6 || state.busy}>
                  {state.busy ? <span className={styles.spinner} /> : 'Confirm'}
                </button>
              </div>
            </form>
            <p className={styles.hint}>
              Use the Eternivity Password Vault entry in your authenticator app. A code works for 30 seconds.
            </p>
            <button type="button" className={styles.link} onClick={() => setMode('recovery')}>
              Lost your authenticator? Use a recovery code
            </button>
          </>
        ) : (
          <>
            <h2 id="mfa-title" className={styles.title}>Use a recovery code</h2>
            <p className={styles.sub}>
              This removes your current authenticator. You will set up a new one straight away, before any password is
              shown.
            </p>
            <form onSubmit={submitRecovery} className={styles.form}>
              <input
                className={styles.recovery}
                value={recovery}
                onChange={(e) => setRecovery(e.target.value.toUpperCase())}
                placeholder="XXXXX-XXXXX"
                aria-label="Recovery code"
                autoComplete="off"
                autoFocus
              />
              {recoveryError && <p className={styles.error}>{recoveryError}</p>}
              <div className={styles.actions}>
                <button type="button" className={styles.secondary} onClick={() => setMode('code')}>
                  Back
                </button>
                <button type="submit" className={styles.primary} disabled={recovery.trim().length < 10 || recovering}>
                  {recovering ? <span className={styles.spinner} /> : 'Use code'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
