import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { callboard, type Market } from '../lib/chain'
import { useApp } from '../state'
import { Dialog } from './Dialog'
import { TradePanel } from './TradePanel'

export interface Pick { m: Market; yes: boolean; title: string }

/** Buys or sells one market in a pop-up, without leaving the list. */
export function QuickTrade({ pick: { m, yes, title }, onClose }: { pick: Pick; onClose: () => void }) {
  const { address } = useApp()
  const [got, setGot] = useState<{ who: string; yes: bigint; no: bigint } | null>(null)
  useEffect(() => {
    if (!address) return
    let alive = true
    callboard().position({ id: m.id, user: address }).then((t) => { if (alive) setGot({ who: address, ...t.result }) }, () => {})
    return () => { alive = false }
  }, [m.id, address])
  return (
    <Dialog title={title} onClose={onClose} sub={<Link to={`/m/${m.id}`} onClick={onClose} className="hover:text-text hover:underline">Rules and activity</Link>}>
      <TradePanel m={m} position={got && got.who === address ? got : { yes: 0n, no: 0n }} compact initialYes={yes} onDone={onClose} />
    </Dialog>
  )
}
