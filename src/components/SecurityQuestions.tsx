import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Copy, Check, Plus, Trash2 } from 'lucide-react'
import { useVault } from '../context/VaultContext'
import { isMfaCancelled, useMfa } from '../context/MfaContext'
import { addQuestionSet, getQuestionSet, listQuestionSets } from '../vault/vaultService'
import { copySecret } from '../vault/clipboard'
import type { SecurityQuestion, SecurityQuestionSetSummary, VaultEntry } from '../vault/types'
import SecretText from './SecretText'
import base from './EditPasswordModal.module.css'
import styles from './SecurityQuestions.module.css'

const MAX_QUESTIONS = 10
const HIDE_AFTER_MS = 30_000

const SUGGESTIONS = [
  'What was the name of your first pet?',
  'What city were you born in?',
  "What is your mother's maiden name?",
  'What was the name of your first school?',
  'What was the make of your first car?',
  'What is the name of the street you grew up on?',
  'What was your childhood nickname?',
  'In what city did your parents meet?',
]

interface Props {
  item: VaultEntry
}

/**
 * The security questions of one saved login. The whole set is one encrypted version: saving
 * changes creates a new version, even when the questions themselves change.
 */
export default function SecurityQuestions({ item }: Props) {
  const { encryptQuestions, decryptQuestions, bumpVaultVersion } = useVault()
  const { withMfa } = useMfa()
  const [versions, setVersions] = useState<SecurityQuestionSetSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [shown, setShown] = useState<{ version: number; questions: SecurityQuestion[] } | null>(null)
  const [opening, setOpening] = useState(false)
  const [editing, setEditing] = useState<SecurityQuestion[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listQuestionSets(item.vaultItemId)
      setVersions(list)
      setSelected((s) => s ?? list[0]?.versionNumber ?? null)
    } catch (err) {
      setError((err as Error).message || 'Could not load the security questions')
    } finally {
      setLoading(false)
    }
  }, [item.vaultItemId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list when the tab opens
    void load()
  }, [load])

  // Shown answers hide themselves again
  useEffect(() => {
    if (!shown) return
    const t = setTimeout(() => setShown(null), HIDE_AFTER_MS)
    return () => clearTimeout(t)
  }, [shown])

  const openVersion = async (version: number): Promise<SecurityQuestion[] | null> => {
    if (!item.itemUid) return null
    setOpening(true)
    setError(null)
    try {
      const set = await withMfa(
        (code) => getQuestionSet(item.vaultItemId, version, code),
        `Enter your authenticator code to see the security questions for ${item.details.title}`,
      )
      const questions = await decryptQuestions(item.itemUid, set)
      setShown({ version, questions })
      return questions
    } catch (err) {
      if (!isMfaCancelled(err)) setError((err as Error).message || 'Could not open these questions')
      return null
    } finally {
      setOpening(false)
    }
  }

  const startEditing = async () => {
    if (versions.length === 0) {
      setEditing([{ question: '', answer: '' }])
      return
    }
    // Start from the newest set, so a small change does not mean typing everything again
    const newest = versions[0].versionNumber
    const current = shown?.version === newest ? shown.questions : await openVersion(newest)
    if (current) setEditing(current.length ? current.map((q) => ({ ...q })) : [{ question: '', answer: '' }])
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing || !item.itemUid) return
    const cleaned = editing
      .map((q) => ({ question: q.question.trim(), answer: q.answer }))
      .filter((q) => q.question || q.answer)
    if (cleaned.some((q) => !q.question || !q.answer)) {
      setError('Each question needs an answer, and each answer a question')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const saved = await addQuestionSet(item.vaultItemId, await encryptQuestions(item.itemUid, cleaned))
      setEditing(null)
      setShown({ version: saved.versionNumber, questions: cleaned })
      setSelected(saved.versionNumber)
      await load()
      bumpVaultVersion()
    } catch (err) {
      setError((err as Error).message || 'Could not save the questions')
    } finally {
      setSaving(false)
    }
  }

  const copyAnswer = async (i: number, answer: string) => {
    try {
      await copySecret(answer)
      setCopied(i)
      setTimeout(() => setCopied((c) => (c === i ? null : c)), 2000)
    } catch {
      /* clipboard refused */
    }
  }

  if (!item.itemUid) {
    return (
      <div className={base.historyPanel}>
        <p className={base.noHistory}>Lock and unlock the vault once to upgrade this entry, then add its questions.</p>
      </div>
    )
  }

  // ── Editing ──────────────────────────────────────────────────────
  if (editing) {
    const update = (i: number, field: keyof SecurityQuestion, value: string) =>
      setEditing((list) => list && list.map((q, j) => (j === i ? { ...q, [field]: value } : q)))
    return (
      <form className={base.form} onSubmit={save}>
        <p className={styles.lead}>
          Saving creates version {(versions[0]?.versionNumber ?? 0) + 1}. Earlier versions stay in the history.
        </p>
        <datalist id="sq-suggestions">
          {SUGGESTIONS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        {editing.map((q, i) => (
          <fieldset key={i} className={styles.pair}>
            <legend className={styles.pairTitle}>
              Question {i + 1}
              {editing.length > 1 && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => setEditing((list) => list && list.filter((_, j) => j !== i))}
                  aria-label={`Remove question ${i + 1}`}
                >
                  <Trash2 size={16} strokeWidth={1.5} />
                </button>
              )}
            </legend>
            <input
              className={base.input}
              list="sq-suggestions"
              value={q.question}
              onChange={(e) => update(i, 'question', e.target.value)}
              placeholder="Question"
              maxLength={300}
              aria-label={`Question ${i + 1}`}
            />
            <input
              className={base.input}
              value={q.answer}
              onChange={(e) => update(i, 'answer', e.target.value)}
              placeholder="Answer"
              maxLength={300}
              autoComplete="off"
              aria-label={`Answer ${i + 1}`}
            />
          </fieldset>
        ))}
        {editing.length < MAX_QUESTIONS && (
          <button
            type="button"
            className={styles.addBtn}
            onClick={() => setEditing((list) => list && [...list, { question: '', answer: '' }])}
          >
            <Plus size={16} strokeWidth={1.5} />
            Add a question
          </button>
        )}
        {error && <div className={base.errorBox}>{error}</div>}
        <div className={base.formActions}>
          <button type="button" className={base.cancelBtn} onClick={() => setEditing(null)}>
            Cancel
          </button>
          <button type="submit" className={base.saveBtn} disabled={saving}>
            {saving ? <span className={base.spinner} /> : 'Save questions'}
          </button>
        </div>
      </form>
    )
  }

  // ── Viewing ──────────────────────────────────────────────────────
  const current = versions.find((v) => v.versionNumber === selected)
  return (
    <div className={base.historyPanel}>
      {loading && (
        <div className={base.historyLoading}>
          <span className={base.miniSpinner} />
          Loading…
        </div>
      )}

      {!loading && versions.length === 0 && (
        <div className={styles.empty}>
          <p>No security questions saved for this login</p>
          <button type="button" className={base.saveBtn} onClick={startEditing}>
            Add questions
          </button>
        </div>
      )}

      {!loading && versions.length > 0 && (
        <>
          <div className={styles.toolbar}>
            <select
              className={styles.select}
              value={selected ?? ''}
              onChange={(e) => {
                setSelected(Number(e.target.value))
                setShown(null)
              }}
              aria-label="Version"
            >
              {versions.map((v, i) => (
                <option key={v.versionNumber} value={v.versionNumber}>
                  Version {v.versionNumber}
                  {i === 0 ? ' (current)' : ''} · {new Date(v.createdAt).toLocaleDateString()}
                </option>
              ))}
            </select>
            <button type="button" className={base.cancelBtn} onClick={startEditing} disabled={opening}>
              Change
            </button>
          </div>

          {shown && shown.version === selected ? (
            shown.questions.length === 0 ? (
              <p className={base.noHistory}>This version has no questions.</p>
            ) : (
              <ol className={styles.list}>
                {shown.questions.map((q, i) => (
                  <li key={i} className={styles.item}>
                    <span className={styles.question}>{q.question}</span>
                    <div className={styles.answerRow}>
                      <SecretText value={q.answer} label={`Answer to: ${q.question}`} />
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => copyAnswer(i, q.answer)}
                        aria-label="Copy answer"
                        title={copied === i ? 'Copied, clears in 30 seconds' : 'Copy answer'}
                      >
                        {copied === i ? <Check size={16} strokeWidth={1.5} /> : <Copy size={16} strokeWidth={1.5} />}
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            )
          ) : (
            <div className={styles.empty}>
              <p>
                {current ? `Saved ${new Date(current.createdAt).toLocaleString()}` : ''}. The questions and answers are
                encrypted.
              </p>
              <button
                type="button"
                className={base.saveBtn}
                onClick={() => selected != null && openVersion(selected)}
                disabled={opening}
              >
                {opening ? <span className={base.spinner} /> : 'Show questions'}
              </button>
            </div>
          )}
        </>
      )}

      {error && <div className={base.historyError}>{error}</div>}
    </div>
  )
}
