import styles from './LockMark.module.css'

interface Props {
  open: boolean
  size?: number
}

/**
 * The vault's padlock. The shackle lifts and swings open when the vault is unlocked and drops
 * back when it locks, so the state change is seen, not only read.
 */
export default function LockMark({ open, size = 18 }: Props) {
  return (
    <svg
      className={`${styles.lock} ${open ? styles.open : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path className={styles.shackle} d="M8 11V7.5a4 4 0 0 1 8 0V11" />
      <rect className={styles.body} x="4.5" y="10.5" width="15" height="11" rx="2.5" />
      <path className={styles.keyhole} d="M12 15v2.5" />
    </svg>
  )
}
