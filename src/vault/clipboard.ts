/** How long a copied password stays on the clipboard. */
export const CLIPBOARD_CLEAR_MS = 30_000

let pending: ReturnType<typeof setTimeout> | undefined

/**
 * Copies a secret and empties the clipboard again after 30 seconds, so a password does not
 * linger for other apps or pages to read. A newer copy restarts the timer.
 */
export async function copySecret(text: string): Promise<void> {
  await navigator.clipboard.writeText(text)
  if (pending) clearTimeout(pending)
  pending = setTimeout(() => {
    pending = undefined
    // Browsers refuse clipboard writes while the page is in the background; that is fine.
    navigator.clipboard.writeText('').catch(() => {})
  }, CLIPBOARD_CLEAR_MS)
}
