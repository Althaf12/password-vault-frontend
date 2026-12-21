import { useEffect, useRef, useState, type PointerEvent } from 'react'
import styles from './SecretText.module.css'

interface Props {
  value: string
  /** Accessible name, e.g. "Password for GitHub" */
  label?: string
  className?: string
}

/**
 * Shows a secret on one line that never cuts it off: long values scroll sideways. Drag with the
 * mouse or swipe on a phone to see every character; the fades show there is more on that side.
 */
export default function SecretText({ value, label = 'Password', className }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)
  const [edges, setEdges] = useState({ start: false, end: false })

  const measure = () => {
    const el = ref.current
    if (!el) return
    setEdges({ start: el.scrollLeft > 1, end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 })
  }

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.scrollLeft = 0
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [value])

  // Mouse drag scrolls; touch and pens use the browser's own swipe scrolling
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !ref.current) return
    drag.current = { x: e.clientX, left: ref.current.scrollLeft, moved: false }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || !ref.current) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) > 3) {
      d.moved = true
      ref.current.setPointerCapture(e.pointerId)
    }
    if (d.moved) ref.current.scrollLeft = d.left - dx
  }
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.moved && ref.current?.hasPointerCapture(e.pointerId)) {
      ref.current.releasePointerCapture(e.pointerId)
    }
    drag.current = null
  }

  return (
    <div
      className={`${styles.wrap} ${edges.start ? styles.fadeStart : ''} ${edges.end ? styles.fadeEnd : ''} ${className ?? ''}`}
    >
      <div
        ref={ref}
        className={styles.scroller}
        onScroll={measure}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        tabIndex={0}
        role="textbox"
        aria-readonly="true"
        aria-label={label}
        title={edges.end || edges.start ? 'Drag or swipe to see all of it' : undefined}
      >
        <code className={styles.text}>{value}</code>
      </div>
      {(edges.start || edges.end) && <span className={styles.count}>{[...value].length} chars</span>}
    </div>
  )
}
