import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import type { ApiRequestError } from '../auth/httpClient'
import MfaPrompt, { type PromptState } from '../components/MfaPrompt'

/** Thrown when the user closes the code dialog. Callers treat it as "do nothing". */
export class MfaCancelled extends Error {
  constructor() {
    super('Cancelled')
  }
}

export function isMfaCancelled(err: unknown): boolean {
  return err instanceof MfaCancelled
}

interface MfaContextValue {
  /**
   * Runs `action` with an authenticator code: the one entered in the last 30 seconds, or a new one
   * asked for in a dialog. A wrong code keeps the dialog open with the server's message.
   */
  withMfa: <T>(action: (code: string) => Promise<T>, reason?: string) => Promise<T>
  /** Drops the remembered code (on lock or sign-out). */
  forgetCode: () => void
}

/** How long an entered code is reused without asking again (the owner's choice: one TOTP step). */
const REUSE_MS = 30_000

const MfaContext = createContext<MfaContextValue | undefined>(undefined)

type Pending = { resolve: (code: string) => void; reject: (err: unknown) => void }

export function MfaProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<PromptState | null>(null)
  const cached = useRef<{ code: string; until: number } | null>(null)
  const pending = useRef<Pending | null>(null)
  // One request for a code at a time; a second reveal waits for the first and reuses its code
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const forgetCode = useCallback(() => {
    cached.current = null
  }, [])

  const ask = useCallback((reason: string, error?: string) => {
    return new Promise<string>((resolve, reject) => {
      pending.current = { resolve, reject }
      setPrompt({ reason, error, busy: false })
    })
  }, [])

  const close = useCallback(() => {
    pending.current = null
    setPrompt(null)
  }, [])

  const run = useCallback(
    async <T,>(action: (code: string) => Promise<T>, reason: string): Promise<T> => {
      let error: string | undefined
      for (;;) {
        const remembered = cached.current && cached.current.until > Date.now() ? cached.current.code : null
        const code = remembered ?? (await ask(reason, error))
        if (!remembered) {
          cached.current = { code, until: Date.now() + REUSE_MS }
          setPrompt((p) => (p ? { ...p, busy: true, error: undefined } : p))
        }
        try {
          const result = await action(code)
          close()
          return result
        } catch (e) {
          const err = e as ApiRequestError
          if (err.code === 'MFA_INVALID' || err.code === 'MFA_REQUIRED') {
            cached.current = null
            // A remembered code that just expired is not the user's mistake: ask without blame
            error = remembered ? 'That code has expired. Enter the current one' : err.message
            continue
          }
          cached.current = null
          close()
          if (err.code === 'MFA_NOT_ENROLLED') {
            // The authenticator was removed (for example with a recovery code in another tab)
            window.location.reload()
          }
          throw e
        }
      }
    },
    [ask, close],
  )

  const withMfa = useCallback(
    <T,>(action: (code: string) => Promise<T>, reason = 'Enter the code from your authenticator app to continue') => {
      const next = queue.current.then(
        () => run(action, reason),
        () => run(action, reason),
      )
      queue.current = next.catch(() => undefined)
      return next
    },
    [run],
  )

  const submit = (code: string) => pending.current?.resolve(code)
  const cancel = () => {
    pending.current?.reject(new MfaCancelled())
    close()
  }

  return (
    <MfaContext.Provider value={{ withMfa, forgetCode }}>
      {children}
      {prompt && <MfaPrompt state={prompt} onSubmit={submit} onCancel={cancel} />}
    </MfaContext.Provider>
  )
}

export function useMfa(): MfaContextValue {
  const ctx = useContext(MfaContext)
  if (!ctx) throw new Error('useMfa must be used inside <MfaProvider>')
  return ctx
}
