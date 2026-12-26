import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { betReply, inTwo, MAX_COMMAND, type Act, type Reply } from '../lib/assist'
import type { Answer, Match } from '../lib/bets'
import { useCommand } from '../lib/useCommand'
import { useApp } from '../state'
import { Buttons } from './Assistant'
import { ChosenBet, type Chosen } from './ChosenBet'
import { Dialog } from './Dialog'
import { IconPencil } from './icons'
import { buttonPrimary } from './ui'

/** Type a bet in plain words, check it, then press Buy. It never places anything by itself. */
export function AskBar({ examples }: { examples: string[] }) {
  const { openSignIn } = useApp()
  const { read, price } = useCommand()
  const nav = useNavigate()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState<{ said: string; reply: Reply; list: Answer<Match[]> | null } | null>(null)
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const show = (said: string, reply: Reply, list: Answer<Match[]> | null) => {
    // One clear bet with an amount: straight to its card. "Did you mean this?" also has one button, but it is a question.
    const first = reply.buttons?.[0], only = first?.main ? first.act : null
    if (only?.kind === 'bet' && only.amount) { setAsked(null); setChosen({ bet: only.bet, amount: only.amount, said, list }) } else setAsked({ said, reply, list })
  }
  const run = async (said: string, answer: () => Promise<{ reply: Reply; list: Answer<Match[]> | null }>) => {
    if (busy) return
    setBusy(true)
    const got = await answer().catch(() => ({ reply: { text: 'That didn’t work. Try again in a moment.' }, list: null }))
    if (!alive.current) return
    setBusy(false)
    show(said, got.reply, got.list)
  }
  const go = (t: string) => { const said = t.trim().slice(0, MAX_COMMAND); if (said) void run(said, () => read(said)) }
  const act = (_: string, a: Act) => {
    if (!asked) return
    const { said, list } = asked
    if (a.kind === 'go') { setAsked(null); nav(a.to) }
    else if (a.kind === 'signin') { setAsked(null); openSignIn() }
    else if (a.kind === 'say') void run(said, () => read(a.text))
    else if (a.kind === 'price') void run(said, async () => ({ reply: await price(a.bet), list }))
    else show(said, betReply(a.bet, a.amount), list)
  }
  const [title, more] = asked ? inTwo(asked.reply.text) : ['', '']
  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); go(text) }} className="flex items-center gap-2 rounded-xl border border-border-hover bg-surface p-1.5 pl-4 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 min-[480px]:pl-[19px]">
        <IconPencil size={18} className="-ml-[3px] mr-[3px] shrink-0 text-brand" />
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_COMMAND} aria-label="Type a bet" placeholder="Type a bet" autoComplete="off" className="h-10 min-w-0 flex-1 bg-transparent text-[16px] placeholder:text-muted focus:outline-none md:text-[15px]" />
        <button disabled={busy} aria-busy={busy} className={`${buttonPrimary} h-10 shrink-0 px-3 py-0 disabled:cursor-default disabled:opacity-60 min-[430px]:px-4`}>{busy ? 'Checking' : <>Check<span className="hidden min-[430px]:inline">&nbsp;bet</span></>}</button>
      </form>
      <div className="mt-1.5 grid grid-cols-[26px_1fr] items-start pl-[17px] text-[13px] min-[480px]:pl-5">
        <span className="whitespace-nowrap leading-9 text-text-2">Try:</span>
        <div className="flex flex-col items-start min-[430px]:flex-row min-[430px]:flex-wrap min-[430px]:gap-x-3">
          {examples.map((x, i) => <button key={x} type="button" disabled={busy} onClick={() => { setText(x); go(x) }} className={`${i > 1 ? 'hidden min-[430px]:block' : ''} min-h-9 cursor-pointer rounded-md text-left font-medium text-brand hover:underline disabled:cursor-default`}>{x}</button>)}
        </div>
      </div>
      {asked && (
        <Dialog title={title} onClose={() => setAsked(null)}>
          {more && <p className="mb-3 text-pretty text-[14px] leading-relaxed text-text-2">{more}</p>}
          <p className="mb-4 break-words rounded-lg bg-bg px-3 py-2 text-[14px] text-text-2">You typed “{asked.said}”</p>
          {asked.reply.buttons ? <Buttons reply={asked.reply} off={busy} onPress={act} /> : <button type="button" className={buttonPrimary} onClick={() => setAsked(null)}>Type it again</button>}
        </Dialog>
      )}
      {chosen && <ChosenBet key={`${chosen.said} ${chosen.amount} ${chosen.bet.title}`} chosen={chosen} onClose={() => setChosen(null)} />}
    </div>
  )
}
