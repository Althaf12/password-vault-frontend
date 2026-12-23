import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { LayoutGrid, LogOut, Moon, Sun, UserRound } from 'lucide-react'
import { MAIN_SITE_URL } from '../auth/config'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useVault } from '../context/VaultContext'
import BrandMark from './BrandMark'
import LockMark from './LockMark'
import styles from './Header.module.css'

const TITLES: Record<string, string> = {
  '/': 'Vault',
  '/trash': 'Trash',
  '/audit': 'Activity log',
  '/profile': 'Profile',
}

interface HeaderProps {
  isPhone?: boolean
  showBrand?: boolean
}

export default function Header({ isPhone = false, showBrand = false }: HeaderProps) {
  const { session, isGuest, handleLogin, handleLogout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { lockState, lock } = useVault()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const isUnlocked = lockState === 'unlocked'
  const isLocked = lockState === 'locked' || lockState === 'no-settings'
  const themeLabel = theme === 'dark' ? 'Use light theme' : 'Use dark theme'

  useEffect(() => {
    if (!menuOpen) return
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [menuOpen])

  useEffect(() => setMenuOpen(false), [location.pathname])

  return (
    <header className={`${styles.header} ${showBrand ? styles.capsule : ''}`}>
      <div className={styles.left}>
        {showBrand && (
          <Link to="/" className={styles.brand} aria-label="Password Vault">
            <BrandMark />
            {(isGuest || !isPhone) && <span>Password Vault</span>}
          </Link>
        )}
        {!isGuest && isPhone && (
          <h1 className={styles.title}>{TITLES[location.pathname] ?? 'Vault'}</h1>
        )}
      </div>

      <div className={styles.controls}>
        {!isGuest && (isUnlocked || isLocked) && (
          // One element for both states, so the shackle is seen to open and close
          <button
            className={`${styles.state} ${isUnlocked ? styles.isOpen : ''}`}
            onClick={isUnlocked ? lock : undefined}
            disabled={!isUnlocked}
            aria-label={isUnlocked ? 'Vault unlocked. Lock vault' : 'Vault locked'}
            title={isUnlocked ? 'Lock vault' : undefined}
          >
            <LockMark open={isUnlocked} />
            <span className={styles.stateLabel}>{isUnlocked ? 'Unlocked' : 'Locked'}</span>
            {isUnlocked && <span className={styles.stateAction}>Lock</span>}
          </button>
        )}

        <button className={styles.iconBtn} onClick={toggleTheme} title={themeLabel} aria-label={themeLabel}>
          {theme === 'dark' ? <Sun size={18} strokeWidth={1.5} /> : <Moon size={18} strokeWidth={1.5} />}
        </button>

        {isGuest ? (
          <button className={styles.signInBtn} onClick={handleLogin}>
            Sign in
          </button>
        ) : (
          <div className={styles.profile} ref={menuRef}>
            <button
              className={styles.avatar}
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Account menu"
              aria-expanded={menuOpen}
            >
              {session?.profileImageUrl ? (
                <img src={session.profileImageUrl} alt="" />
              ) : (
                (session?.username ?? '?').charAt(0).toUpperCase()
              )}
            </button>
            {menuOpen && (
              <div className={styles.menu} role="menu">
                {session?.username && (
                  <div className={styles.who}>
                    <strong>{session.username}</strong>
                    {session.email && <small>{session.email}</small>}
                  </div>
                )}
                <Link to="/profile" className={styles.menuItem} role="menuitem">
                  <UserRound size={16} strokeWidth={1.5} />
                  Profile
                </Link>
                <a href={MAIN_SITE_URL} className={styles.menuItem} role="menuitem">
                  <LayoutGrid size={16} strokeWidth={1.5} />
                  All Eternivity apps
                </a>
                <button className={styles.menuItem} onClick={handleLogout} role="menuitem">
                  <LogOut size={16} strokeWidth={1.5} />
                  Sign out
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  )
}
