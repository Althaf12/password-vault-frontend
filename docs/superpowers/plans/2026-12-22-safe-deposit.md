# Safe deposit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Give Password Vault its safe-deposit identity. **Spec:** `docs/superpowers/specs/2026-12-22-safe-deposit-design.md`
**Tech:** React 19, CSS modules, `@fontsource-variable/space-grotesk`.

## Global Constraints
- No change to `src/vault/*` crypto, `VaultContext` logic, MFA flow or API calls.
- Search filters only already-decrypted metadata in memory; nothing new is sent or stored.

## Review Focus
- Search with no matches shows "No logins match" and a clear button.
- Site tile colour is stable for the same title and readable in both themes.
- Lock animation respects reduced motion; state text stays for screen readers.
- Phone (390 px): cards and search fit; no sideways scroll.
- Revealed password strip still scrolls for very long passwords.

Verification per task: `npm run build` clean; screenshots with mocked data in both themes.

### Task 1: Tokens and type — `src/index.css`, `src/main.tsx`
### Task 2: Lock signature — create `src/components/LockMark.tsx` (`{ open: boolean; size?: number }`, animated shackle), used in `src/components/Header.tsx`
### Task 3: Search and cards — `src/components/PasswordList.tsx` (search state, filter, site tile via `siteColor(name: string): string` in `src/components/siteColor.ts`), `PasswordList.module.css`
### Task 4: Shell and remaining pages restyle — Header, Sidebar, BottomNav, forms, Trash, AuditLog, Profile CSS
### Task 5: Run locally for the owner.
