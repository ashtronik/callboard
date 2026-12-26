import type { Choice } from '../lib/ask'
import type { Answer, Match } from '../lib/bets'
import { sharesOn } from '../lib/held'
import { useHeld } from '../lib/useMatch'
import { useApp } from '../state'
import { BetDialog } from './BetCard'
import { QuickTrade } from './QuickTrade'

export interface Chosen { bet: Choice; amount: string; said: string; list: Answer<Match[]> | null }

/** The buy card for a bet that was typed. It is the same card as everywhere else, already filled in. */
export function ChosenBet({ chosen: { bet, amount, said, list }, onClose }: { chosen: Chosen; onClose: () => void }) {
  const { address } = useApp()
  const { held, changed } = useHeld(address)
  if (bet.kind === 'market') return <QuickTrade pick={{ m: bet.market, yes: bet.yes, title: bet.title.replace(/^No: /, ''), amount, said }} onClose={onClose} />
  const seed = list ? { match: bet.match, at: list.at, ahead: list.ahead } : undefined
  return <BetDialog pick={{ match: bet.match.id, pick: bet.bet.pick, yes: bet.yes, amount, said }} seed={seed} owned={sharesOn(held, bet.match.id, bet.bet.pick)} onClose={onClose} onDone={changed} />
}
