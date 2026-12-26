// Who bought, sold and was paid on a match, straight from Stellar.
import { useCallback, useEffect, useState } from 'react'
import { loadActivity, type Did } from '../lib/activity'
import { sideNames } from '../lib/betCard'
import type { Match } from '../lib/bets'
import { txLink } from '../lib/chain'
import { shortAddr, tusdDown } from '../lib/format'
import { clockTime } from '../lib/heldWords'

const EVERY = 30_000
/** Stellar's public server keeps about seven days. */
const KEPT = 6 * 24 * 3600_000

/** `again` changes after the person's own bet, to read it a little later. */
export function MatchActivity({ match, now, again }: { match: Match; now: number; again: number }) {
  const [done, setDone] = useState<Did[] | null>(null)
  const [down, setDown] = useState(false)
  const read = useCallback(() => loadActivity(match.id).then((d) => { setDone(d); setDown(false) }, () => setDown(true)), [match.id])
  useEffect(() => {
    read()
    const t = setInterval(() => { if (!document.hidden) read() }, EVERY)
    return () => clearInterval(t)
  }, [read])
  useEffect(() => {
    if (!again) return
    const soon = [5_000, 12_000].map((ms) => setTimeout(read, ms))
    return () => soon.forEach(clearTimeout)
  }, [again, read])

  return (
    <section className="rounded-xl border border-border bg-card p-5 md:p-4">
      <h2 className="mb-2 font-semibold">Activity</h2>
      {!done ? (down ? <p role="status" className="text-[14px] text-text-2">Activity can’t be read right now. We keep trying.</p> : <div className="h-10 animate-pulse rounded-lg bg-bg" role="status" aria-label="Loading activity" />)
        : !done.length ? <p className="text-[14px] text-text-2">{now - match.kickoff * 1000 > KEPT ? 'Activity is kept for 7 days, so there is none left to show for this match.' : match.state === 'post' ? 'Nobody bet on this match.' : 'No bets on this match yet.'}</p>
        : (
          <ul className="divide-y divide-border text-[14px]">
            {done.map((d) => {
              const pick = match.bets.find((b) => b.id === d.id)?.pick ?? ''
              const side = sideNames(match, { pick })[d.yes ? 0 : 1]
              return (
                <li key={`${d.hash} ${d.kind} ${d.who} ${d.id}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
                  <div className="min-w-0">
                    <p><span className="font-medium">{shortAddr(d.who)}</span>{' '}
                      {d.kind === 'paid' ? <>was paid <span className="num font-semibold">{tusdDown(d.amount)} tUSD</span></>
                        : <>{d.buy ? 'bought' : 'sold'} <span className="num">{tusdDown(d.shares ?? 0n)}</span> <span className={d.yes ? 'font-semibold text-yes' : 'font-semibold text-no'}>{side}</span> for <span className="num">{tusdDown(d.amount)} tUSD</span></>}
                    </p>
                    {d.question && <p className="break-words text-[12.5px] text-text-2">{d.question}</p>}
                  </div>
                  <a className="-my-1 py-1 text-[12.5px] text-text-2 underline hover:text-text" href={txLink(d.hash)} target="_blank" rel="noreferrer">{clockTime(d.time / 1000, now)}</a>
                </li>
              )
            })}
          </ul>
        )}
    </section>
  )
}
