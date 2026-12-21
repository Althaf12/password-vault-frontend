/**
 * A steady colour for a login's tile, picked from its name so the same site always gets the
 * same colour. OKLCH keeps every hue at the same lightness, so white letters read on all of them.
 */
export function siteColor(name: string): string {
  // FNV-1a, then steps of the golden angle so similar names land on well-separated hues
  let hash = 0x811c9dc5
  for (const ch of name.trim().toLowerCase()) {
    hash ^= ch.codePointAt(0)!
    hash = Math.imul(hash, 0x01000193)
  }
  const hue = Math.round(((hash >>> 0) * 137.508) % 360)
  return `oklch(0.52 0.13 ${hue})`
}
