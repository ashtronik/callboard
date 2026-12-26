import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { callboard, type Market } from '../lib/chain'
import { useApp } from '../state'
import { Dialog } from './Dialog'
import { TradePanel } from './TradePanel'

export interface Pick { m: Market; yes: boolean; title: string; amount?: string; /** What was typed to get here. */ said?: string }

/** Shown on a buy card that was opened by typing. */
export const Typed = ({ said }: { said: string }) => <p className="mb-4 break-words rounded-lg bg-bg px-3 py-2 text-[13.5px] text-text-2">You typed “{said}”. Nothing is placed until you press the button.</p>

/** Buys or sells one market in a pop-up, without leaving the list. */
export function QuickTrade({ pick: { m, yes, title, amount, said }, onClose }: { pick: Pick; onClose: () => void }) {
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
      {said && <Typed said={said} />}
      <TradePanel m={m} position={got && got.who === address ? got : { yes: 0n, no: 0n }} compact initialYes={yes} initialAmount={amount} onDone={onClose} />
    </Dialog>
  )
}
