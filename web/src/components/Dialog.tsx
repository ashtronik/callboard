import { useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from '../lib/useDialog'

/** The one pop-up frame. Closes with ×, Esc or a click outside. A sheet from the bottom on phones. */
export function Dialog({ title, lead, sub, onClose, children }: {
  title: string; /** A crest or shirt before the title. */ lead?: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  useDialog(box, true, onClose)
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#14294f]/45 md:items-center" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className="sheet-in max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border border-border bg-card p-5 shadow-xl outline-none md:rounded-2xl">
        <div className="mb-4 flex items-start gap-3">
          {lead}
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-[18px] font-semibold leading-snug">{title}</h2>
            {sub && <div className="mt-0.5 text-[13px] text-text-2">{sub}</div>}
          </div>
          <button onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg text-xl leading-none text-text-2 hover:bg-elevated hover:text-text">×</button>
        </div>
        {children}
      </div>
    </div>, document.body)
}
