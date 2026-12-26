// What every pop-up needs: Esc closes the one on top, Tab stays inside it,
// and the keyboard goes back to where it was afterwards.
import { useEffect, useRef, type RefObject } from 'react'

const open: HTMLElement[] = []
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex="0"]'

export function useDialog(box: RefObject<HTMLElement | null>, isOpen: boolean, onClose: () => void) {
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => {
    const el = box.current
    if (!isOpen || !el) return
    const before = document.activeElement as HTMLElement | null
    open.push(el)
    // The box itself, not the amount field: on a phone that would open the keyboard over the card.
    el.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== el) return
      if (e.key === 'Escape') { close.current(); return }
      if (e.key !== 'Tab') return
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null)
      if (!all.length) { e.preventDefault(); return }
      const first = all[0], last = all[all.length - 1], at = document.activeElement
      if (e.shiftKey ? at === first || at === el : at === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus()
      } else if (!el.contains(at)) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      open.splice(open.indexOf(el), 1)
      if (before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [box, isOpen])
}
