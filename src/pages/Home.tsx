import { History, KeyRound, Lock, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useVault } from '../context/VaultContext'
import PasswordList from '../components/PasswordList'
import AddPasswordForm from '../components/AddPasswordForm'
import MasterPasswordSetup from '../components/MasterPasswordSetup'
import MfaSetup from '../components/MfaSetup'
import styles from './Home.module.css'
import LockMark from '../components/LockMark'
import { siteColor } from '../components/siteColor'

const facts = [
  { icon: Lock, title: 'Encrypted in your browser', text: 'Each password is encrypted with AES-256-GCM before it is sent' },
  { icon: KeyRound, title: 'Only you hold the key', text: 'Your key comes from your master password through Argon2id. We never receive either' },
  { icon: ShieldCheck, title: 'A code for every view', text: 'Seeing or copying a password also needs a code from your authenticator app' },
  { icon: History, title: 'Version history', text: 'Up to 20 earlier versions of each entry, ready to restore' },
]

const preview = [
  { site: 'github.com', user: 'alex.dev', dots: '••••••••••' },
  { site: 'mail.google.com', user: 'alex@gmail.com', dots: '••••••••••••' },
  { site: 'netbanking', user: 'Customer ID 4471', dots: '•••••••••' },
]

export default function Home() {
  const { isGuest, handleLogin } = useAuth()
  const { lockState } = useVault()

  const showVaultGate = !isGuest && (lockState === 'locked' || lockState === 'no-settings')

  if (isGuest) {
    return (
      <main className={styles.main}>
        <section className={styles.hero}>
          <div>
            <h1 className={styles.heroTitle}>Your passwords, encrypted before they leave your browser</h1>
            <p className={styles.heroSub}>
              Keep every login in one place. Only your master password can open the vault, and it never leaves your
              device.
            </p>
            <button className={styles.heroCta} onClick={handleLogin}>
              Sign in to open your vault
            </button>
          </div>
          <div className={styles.preview} aria-hidden="true">
            <div className={styles.previewState}>
              <LockMark open={false} size={16} /> Vault locked
            </div>
            {preview.map((p) => (
              <div key={p.site} className={styles.previewRow}>
                <span className={styles.previewInitial} style={{ background: siteColor(p.site) }}>
                  {p.site.charAt(0).toUpperCase()}
                </span>
                <span className={styles.previewSite}>
                  {p.site}
                  <small>{p.user}</small>
                </span>
                <code>{p.dots}</code>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.features}>
          {facts.map((f) => (
            <div key={f.title} className={styles.featureCard}>
              <f.icon size={18} strokeWidth={1.5} />
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          ))}
        </section>
      </main>
    )
  }

  return (
    <main className={styles.main}>
      {lockState === 'mfa-setup' && <MfaSetup />}

      {showVaultGate && <MasterPasswordSetup mode={lockState === 'no-settings' ? 'setup' : 'unlock'} />}

      {lockState === 'unlocked' && (
        <div className={styles.content}>
          <PasswordList />
          <AddPasswordForm />
        </div>
      )}

      {lockState === 'checking' && (
        <div className={styles.checking}>
          <span className={styles.checkingSpinner} />
          <span>Checking your vault…</span>
        </div>
      )}

      {lockState === 'error' && (
        <div className={styles.checking}>
          <span>Could not reach the vault. Refresh the page and try again.</span>
        </div>
      )}
    </main>
  )
}
