/** A keyhole on a deep blue tile: the vault's flat mark. */
export default function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="6" fill="var(--accent)" />
      <circle cx="12" cy="10" r="3" fill="var(--on-accent)" />
      <path d="M10.6 12h2.8l.8 6h-4.4z" fill="var(--on-accent)" />
    </svg>
  )
}
