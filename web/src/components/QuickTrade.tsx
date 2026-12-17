import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useApp } from '../state'
import { callboard, type Market } from '../lib/chain'
import { TradePanel } from './TradePanel'

export interface Pick { m: Market; yes: boolean; title: string; crest?: string }

/** Bottom sheet (dialog on desktop) to trade one outcome without leaving the list. */
export function QuickTrade({ pick, onClose }: { pick: Pick | null; onClose: () => void }) {
  const { address, refresh } = useApp()
  const [position, setPosition] = useState({ yes: 0n, no: 0n })

  useEffect(() => {
    if (!pick || !address) return
    let alive = true
    callboard().position({ id: pick.m.id, user: address }).then((t) => { if (alive) setPosition(t.result) }).catch(() => {})
    return () => { alive = false }
  }, [pick, address])

  useEffect(() => {
    if (!pick) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pick, onClose])

  // Portal to <body>: a transformed ancestor (page-in animation) would otherwise pin this "fixed" layer to the page, off screen.
  return createPortal(
    <AnimatePresence>
      {pick && (
        <motion.div key="qt" className="fixed inset-0 z-50 flex items-end justify-center bg-[#050912]/75 backdrop-blur-sm md:items-center"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-label={pick.title}
            className="w-full max-w-md rounded-t-2xl border border-border bg-card p-5 shadow-2xl md:rounded-2xl"
            initial={{ y: 60, opacity: 0.6 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start gap-3">
              {pick.crest && <img src={pick.crest} alt="" className="h-10 w-10 object-contain" />}
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold leading-snug">{pick.title}</h2>
                <Link to={`/m/${pick.m.id}`} onClick={onClose} className="text-[12px] text-text-2 hover:text-text hover:underline">Chart, rules and activity</Link>
              </div>
              <button onClick={onClose} aria-label="Close" className="rounded-md px-2 text-xl leading-none text-text-2 hover:text-text">×</button>
            </div>
            <TradePanel key={`${pick.m.id}-${pick.yes}`} m={pick.m} position={position} compact initialYes={pick.yes}
              onDone={() => { refresh(); onClose() }} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
