import { useState, useEffect, useCallback, useRef } from 'react'
import { useVault } from '../context/VaultContext'
import { isMfaCancelled, useMfa } from '../context/MfaContext'
import { listVaultItems, deleteVaultItem, getVersion } from '../vault/vaultService'
import type { VaultEntry } from '../vault/types'
import EditPasswordModal, { type ActiveTab } from './EditPasswordModal'
import SecretText from './SecretText'
import styles from './PasswordList.module.css'
import { copySecret } from '../vault/clipboard'
import { siteColor } from './siteColor'

type ViewMode = 'grid' | 'list'
type EditState = { item: VaultEntry; tab: ActiveTab } | null

/** A revealed password hides itself again after this long. */
const REVEAL_MS = 30_000

export default function PasswordList() {
  const { vaultVersion, decryptPassword, openEntry, bumpVaultVersion } = useVault()
  const { withMfa } = useMfa()
  const [items, setItems] = useState<VaultEntry[]>([])
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const hideTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try { return (localStorage.getItem('vault-view') as ViewMode) || 'grid' } catch { return 'grid' }
  })

  const [editState, setEditState] = useState<EditState>(null)

  // revealed[vaultItemId] = decrypted plaintext or null while loading
  const [revealed, setRevealed] = useState<Record<number, string | null>>({})
  const [revealLoading, setRevealLoading] = useState<Record<number, boolean>>({})
  const [copied, setCopied] = useState<Record<number, boolean>>({})

  const switchView = (mode: ViewMode) => {
    setViewMode(mode)
    try { localStorage.setItem('vault-view', mode) } catch {}
  }
  const fetchItems = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await listVaultItems()
      setItems(await Promise.all(data.map(openEntry)))
    } catch (err) {
      setError((err as Error).message || 'Failed to load vault items')
    } finally {
      setLoading(false)
    }
  }, [openEntry])

  useEffect(() => {
    fetchItems()
    // clear revealed passwords on refresh
    setRevealed({})
    setRevealLoading({})
  }, [fetchItems, vaultVersion])

  // Hide everything that is shown when the list goes away
  useEffect(() => {
    const timers = hideTimers.current
    return () => Object.values(timers).forEach(clearTimeout)
  }, [])

  const hide = (id: number) => {
    clearTimeout(hideTimers.current[id])
    delete hideTimers.current[id]
    setRevealed((prev) => { const n = { ...prev }; delete n[id]; return n })
  }

  /** Fetches and decrypts the current password; the server asks for an authenticator code. */
  const fetchPassword = async (item: VaultEntry, purpose: string) => {
    const detail = await withMfa(
      (code) => getVersion(item.vaultItemId, item.currentVersion, code),
      `Enter your authenticator code to ${purpose} the password for ${item.details.title}`,
    )
    return decryptPassword(detail, item.itemUid)
  }

  const showError = (err: unknown) => {
    if (isMfaCancelled(err)) return
    setNotice((err as Error).message || 'Could not open this password')
    setTimeout(() => setNotice(null), 5000)
  }

  const toggleReveal = async (item: VaultEntry) => {
    const id = item.vaultItemId
    if (revealed[id] !== undefined) {
      hide(id)
      return
    }
    setRevealLoading((prev) => ({ ...prev, [id]: true }))
    try {
      const plain = await fetchPassword(item, 'see')
      setRevealed((prev) => ({ ...prev, [id]: plain }))
      hideTimers.current[id] = setTimeout(() => hide(id), REVEAL_MS)
    } catch (err) {
      showError(err)
    } finally {
      setRevealLoading((prev) => { const n = { ...prev }; delete n[id]; return n })
    }
  }

  const copyPassword = async (item: VaultEntry) => {
    const id = item.vaultItemId
    try {
      const plain = revealed[id] ?? (await fetchPassword(item, 'copy'))
      await copySecret(plain)
      setCopied((prev) => ({ ...prev, [id]: true }))
      setTimeout(() => setCopied((prev) => { const n = { ...prev }; delete n[id]; return n }), 2000)
    } catch (err) {
      showError(err)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm('Move this item to trash?')) return
    try {
      await deleteVaultItem(id)
      bumpVaultVersion()
    } catch (err) {
      alert((err as Error).message || 'Failed to delete item')
    }
  }

  if (loading) {
    return (
      <div className={styles.loading}>
        <span className={styles.loadingSpinner} />
        <span>Loading vault…</span>
      </div>
    )
  }

  if (error) {
    return (
      <div className={styles.errorState}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
        {error}
        <button onClick={fetchItems} className={styles.retryBtn}>Retry</button>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className={styles.empty}>
        <div className={styles.emptyIcon}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <p>No passwords saved yet</p>
        <span className={styles.emptyHint}>Add your first password using the form below</span>
      </div>
    )
  }

  const q = query.trim().toLowerCase()
  const shown = q
    ? items.filter((i) =>
        [i.details.title, i.details.username, i.details.websiteUrl].some((v) => v && v.toLowerCase().includes(q)),
      )
    : items

  return (
    <section className={styles.section}>
      <div className={styles.headingRow}>
        <h2 className={styles.heading}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
          </svg>
          Saved passwords
        </h2>
        <span className={styles.count}>{q ? `${shown.length} of ${items.length}` : items.length}</span>
        <div className={styles.viewToggle}>
          <button
            className={`${styles.viewBtn} ${viewMode === 'grid' ? styles.viewBtnActive : ''}`}
            onClick={() => switchView('grid')}
            title="Grid view"
            aria-label="Grid view"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
          </button>
          <button
            className={`${styles.viewBtn} ${viewMode === 'list' ? styles.viewBtnActive : ''}`}
            onClick={() => switchView('list')}
            title="List view"
            aria-label="List view"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" />
              <line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      <div className={styles.search}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by site, username or link"
          aria-label="Search logins"
          autoComplete="off"
          spellCheck={false}
        />
        {query && (
          <button className={styles.clearSearch} onClick={() => setQuery('')} aria-label="Clear search" title="Clear search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>

      {q && shown.length === 0 && (
        <div className={styles.noMatch}>
          <p>No logins match “{query.trim()}”</p>
          <button onClick={() => setQuery('')}>Clear search</button>
        </div>
      )}

      {notice && (
        <div className={styles.notice} role="alert">
          {notice}
        </div>
      )}

      <div className={`${styles.grid} ${viewMode === 'list' ? styles.listView : ''}`}>
        {shown.map((item) => {
          const isRevealed = revealed[item.vaultItemId] !== undefined
          const isRevLoading = revealLoading[item.vaultItemId]
          const isCopied = copied[item.vaultItemId]

          return (
            <div key={item.vaultItemId} className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.serviceIcon} style={{ background: siteColor(item.details.title || '?') }} aria-hidden="true">
                  {(item.details.title || '?').charAt(0).toUpperCase()}
                </div>
                <div className={styles.serviceInfo}>
                  <h3 className={styles.serviceName}>{item.details.title}</h3>
                  <span className={styles.username}>{item.details.username || item.details.websiteUrl || '—'}</span>
                </div>
                <div className={styles.cardActions}>
                  <button
                    className={styles.editBtn}
                    onClick={() => setEditState({ item, tab: 'edit' })}
                    title="Edit"
                    aria-label={`Edit ${item.details.title}`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                  </button>
                  <button
                    className={styles.copyBtn}
                    onClick={() => copyPassword(item)}
                    title={isCopied ? 'Copied, clears in 30 seconds' : 'Copy password'}
                    aria-label="Copy password"
                  >
                    {isCopied ? (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                    )}
                  </button>
                  <button
                    className={styles.deleteBtn}
                    onClick={() => handleDelete(item.vaultItemId)}
                    title="Move to trash"
                    aria-label={`Delete ${item.details.title}`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                      <path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                    </svg>
                  </button>
                </div>
              </div>

              {safeUrl(item.details.websiteUrl) && (
                <a
                  href={safeUrl(item.details.websiteUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.websiteLink}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" />
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                  </svg>
                  {item.details.websiteUrl.replace(/^https?:\/\//, '')}
                </a>
              )}

              <div className={`${styles.passwordRow} ${isRevealed ? styles.passwordRowRevealed : ''}`}>
                {isRevealed && !isRevLoading ? (
                  <SecretText value={revealed[item.vaultItemId] ?? ''} label={`Password for ${item.details.title}`} />
                ) : (
                  <code className={styles.passwordText}>{isRevLoading ? '…' : '••••••••••••'}</code>
                )}
                <button
                  className={styles.toggleBtn}
                  onClick={() => toggleReveal(item)}
                  title={isRevealed ? 'Hide' : 'Reveal'}
                  aria-label={isRevealed ? 'Hide password' : 'Reveal password'}
                  disabled={isRevLoading}
                >
                  {isRevLoading ? (
                    <span className={styles.miniSpinner} />
                  ) : isRevealed ? (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>

              <div className={styles.cardMeta}>
                <button
                  className={styles.versionHistoryBtn}
                  onClick={() => setEditState({ item, tab: 'history' })}
                  title="View version history"
                  aria-label="View version history"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                  </svg>
                  <span className={styles.versionBadge}>v{item.currentVersion}</span>
                </button>
                {item.currentQuestionsVersion != null && (
                  <button
                    className={styles.versionHistoryBtn}
                    onClick={() => setEditState({ item, tab: 'questions' })}
                    title="Security questions"
                  >
                    Security questions
                  </button>
                )}
                <span className={styles.metaDate}>
                  {new Date(item.updatedAt).toLocaleDateString()}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      {editState && (
        <EditPasswordModal
          item={editState.item}
          initialTab={editState.tab}
          onClose={() => setEditState(null)}
          onSaved={() => {
            bumpVaultVersion()
            setEditState(null)
          }}
        />
      )}
    </section>
  )
}

/** Only http(s) links are shown as links; anything else (javascript:, data:) is not clickable. */
function safeUrl(url: string): string | undefined {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined
  } catch {
    return undefined
  }
}
