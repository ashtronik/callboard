import { useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { IconChevronLeft, IconChevronRight } from './icons'

/**
 * A row of chips that can be wider than the screen. When it overflows, the
 * edge with more content fades out and an arrow button appears on that side,
 * so people can see there is more. It also scrolls by swipe, wheel, or mouse drag.
 */
export function ScrollRow({ children, label, className }: { children: ReactNode; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState({ left: false, right: false })
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setEdge({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', update); ro.disconnect() }
  }, [])

  const by = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.7, behavior: 'smooth' })
  const arrow = 'absolute top-1/2 z-10 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full border border-border-hover bg-elevated text-text shadow-lg transition-colors hover:border-brand hover:text-brand'

  return (
    <div className={clsx('relative min-w-0', className)}>
      <div ref={ref} role="tablist" aria-label={label}
        className={clsx('no-scrollbar flex cursor-grab items-center gap-1.5 overflow-x-auto active:cursor-grabbing',
          edge.left && edge.right ? 'fade-both' : edge.right ? 'fade-right' : edge.left ? 'fade-left' : '')}
        onPointerDown={(e) => { if (e.pointerType === 'mouse' && ref.current) drag.current = { x: e.clientX, left: ref.current.scrollLeft, moved: false } }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || !ref.current) return
          if (Math.abs(e.clientX - d.x) > 4) d.moved = true
          ref.current.scrollLeft = d.left - (e.clientX - d.x)
        }}
        onPointerUp={() => { setTimeout(() => { drag.current = null }, 0) }}
        onPointerLeave={() => { drag.current = null }}
        // A drag should not also click the chip under the pointer.
        onClickCapture={(e) => { if (drag.current?.moved) { e.stopPropagation(); e.preventDefault() } }}>
        {children}
      </div>
      {edge.left && <button type="button" aria-label={`Scroll ${label} left`} onClick={() => by(-1)} className={clsx(arrow, 'left-0')}><IconChevronLeft size={16} /></button>}
      {edge.right && <button type="button" aria-label={`Scroll ${label} right`} onClick={() => by(1)} className={clsx(arrow, 'right-0')}><IconChevronRight size={16} /></button>}
    </div>
  )
}
