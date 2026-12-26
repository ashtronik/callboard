// The assistant: a panel where somebody types what to do. It sets things up and
// answers questions. Buying and selling always take the person's own press.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { betReply, HELP, MAX_COMMAND, type Act, type Reply } from '../lib/assist'
import type { Answer, Match } from '../lib/bets'
import { useCommand } from '../lib/useCommand'
import { useDialog } from '../lib/useDialog'
import { examplesFrom } from '../lib/home'
import { matchesSoFar } from '../lib/useMatch'
import { useApp } from '../state'
import { ChosenBet, type Chosen } from './ChosenBet'
import { IconChat } from './icons'
import { OptionLabel, SectionHeader, buttonPrimary } from './ui'

const commandsFor = (team: string) => [
  ['Place a bet', `10 on ${team} to win`], ['Check a price', `Price of ${team} to win`],
  ['Sell a bet', 'Sell my bet'], ['See your money', 'My balance'],
] as const

const Ctx = createContext<(say?: string) => void>(() => {})
/** Opens the assistant; with a command, it answers that command straight away. */
export const useAssistant = () => useContext(Ctx)

/** `reply` is null while the answer is being worked out. `who`: the account it was asked with. */
interface Line { id: number; you: string; /** The command that led here, when `you` is only the choice that was pressed. */ typed: string; reply: Reply | null; list: Answer<Match[]> | null; who: string | null }

export function AssistantProvider({ children }: { children: ReactNode }) {
  const { address, openSignIn } = useApp()
  const { read, price } = useCommand()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const count = useRef(0)
  // Nothing of one account stays on screen for the next one.
  const mine = lines.filter((l) => l.who === null || l.who === address)
  const busy = mine.some((l) => !l.reply)

  const add = async (you: string, typed: string, answer: () => Promise<{ reply: Reply; list: Answer<Match[]> | null }>) => {
    const id = ++count.current
    setLines((xs) => [...xs, { id, you, typed, reply: null, list: null, who: address }])
    const got = await answer().catch(() => ({ reply: { text: 'That didn’t work. Try again in a moment.' }, list: null }))
    setLines((xs) => xs.map((l) => (l.id === id ? { ...l, ...got } : l)))
  }
  const say = (t: string) => {
    const said = t.trim().slice(0, MAX_COMMAND)
    if (!said || busy) return
    setText('')
    void add(said, said, () => read(said))
  }
  const act = (label: string, a: Act, from: Line) => {
    if (busy) return
    if (a.kind === 'go') { setOpen(false); nav(a.to) }
    else if (a.kind === 'signin') { setOpen(false); openSignIn() }
    else if (a.kind === 'say') void add(label, from.typed, () => read(a.text))
    else if (a.kind === 'price') void add(label, from.typed, async () => ({ reply: await price(a.bet), list: from.list }))
    else {
      // Without an amount, or with too much, it asks again.
      const next = betReply(a.bet, a.amount)
      if (a.amount && next.buttons?.[0]?.main) setChosen({ bet: a.bet, amount: a.amount, said: from.typed, list: from.list })
      else void add(label, from.typed, async () => ({ reply: next, list: from.list }))
    }
  }

  return (
    <Ctx.Provider value={(t) => { setOpen(true); if (t) say(t) }}>
      {children}
      {/* Phones and tablets: a bar along the bottom. Laptops: the button in the top bar. Neither sits on top of text.
          It stays under the open panel, so the keyboard can go back to it. */}
      <div className="fixed inset-x-0 bottom-0 z-[35] border-t border-border bg-surface px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 md:px-6 lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="Open the assistant"
          className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-strong text-[14px] font-semibold text-white transition-colors hover:bg-brand-hover">
          <IconChat size={20} />Assistant
        </button>
      </div>
      {open && <Panel lines={mine} busy={busy} text={text} onText={setText} onSay={say} onAct={act} onClose={() => setOpen(false)} />}
      {chosen && <ChosenBet key={`${chosen.said} ${chosen.amount} ${chosen.bet.title}`} chosen={chosen} onClose={() => setChosen(null)} />}
    </Ctx.Provider>
  )
}

function Panel({ lines, busy, text, onText, onSay, onAct, onClose }: {
  lines: Line[]; busy: boolean; text: string; onText: (t: string) => void; onSay: (t: string) => void; onAct: (label: string, a: Act, from: Line) => void; onClose: () => void
}) {
  const box = useRef<HTMLElement>(null), input = useRef<HTMLInputElement>(null), last = useRef<HTMLLIElement>(null)
  const [team] = useState(() => examplesFrom(matchesSoFar(), Date.now()).team)
  useDialog(box, true, onClose)
  // On a phone this would open the keyboard over the examples.
  useEffect(() => { if (window.matchMedia('(min-width: 1024px)').matches) input.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => { last.current?.scrollIntoView({ block: 'nearest' }) }, [lines.length, busy])
  return (
    <div className="fixed inset-0 z-[45] flex items-end justify-center bg-[#14294f]/45 md:items-center lg:pointer-events-none lg:items-start lg:justify-end lg:bg-transparent lg:pr-[max(1.5rem,calc((100vw-1200px)/2+1.5rem))] lg:pt-16" onClick={onClose}>
      <section ref={box} tabIndex={-1} role="dialog" aria-label="Assistant" onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto flex max-h-[85dvh] w-full flex-col rounded-t-2xl border border-border-hover bg-card shadow-xl outline-none md:max-h-[min(620px,calc(100dvh-6rem))] md:w-[440px] md:rounded-2xl lg:w-[400px]">
        <header className="flex items-center justify-between border-b border-border py-2 pl-5 pr-3">
          <h2 className="text-[17px] font-semibold">Assistant</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 cursor-pointer place-items-center rounded-lg text-xl leading-none text-text-2 hover:bg-elevated hover:text-text">×</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
          <p className="text-pretty text-[14px] text-text-2">{HELP} You always press the last button.</p>
          {lines.length === 0 && (
            <ul className="mt-4 space-y-2">
              {commandsFor(team).map(([title, c]) => <li key={c}><CommandButton title={title} say={c} onClick={() => onSay(c)} /></li>)}
            </ul>
          )}
          <ul className="space-y-3" aria-live="polite">
            {lines.map((l, i) => (
              <li key={l.id} ref={i === lines.length - 1 ? last : undefined} className="scroll-mb-5 space-y-3 first:mt-4">
                <p className="ml-auto w-fit max-w-[85%] break-words rounded-2xl bg-brand-soft px-3.5 py-2 text-[14px] font-medium">{l.you}</p>
                {!l.reply ? <p className="text-[14px] text-text-2">One moment</p> : (
                  <div>
                    <p className="text-pretty break-words text-[14px] leading-relaxed">{l.reply.text.replace(/(\d) tUSD/g, '$1\u00a0tUSD')}</p>
                    {l.reply.buttons && <Buttons reply={l.reply} off={busy} onPress={(label, a) => onAct(label, a, l)} />}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); onSay(text) }} className="flex gap-2 border-t border-border px-5 py-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <input ref={input} value={text} onChange={(e) => onText(e.target.value)} maxLength={MAX_COMMAND} aria-label="Tell the assistant what to do" placeholder="Type what to do" autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-lg border border-border-hover bg-surface px-3 text-[16px] placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 md:text-[15px]" />
          <button disabled={busy} className={clsx(buttonPrimary, 'h-11 py-0 disabled:cursor-default disabled:opacity-50')}>Send</button>
        </form>
      </section>
    </div>
  )
}

/** The choices under an answer. Amounts sit side by side; everything else gets its own line. */
export function Buttons({ reply, off = false, onPress }: { reply: Reply; off?: boolean; onPress: (label: string, a: Act) => void }) {
  const all = reply.buttons ?? [], amounts = all.every((b) => !b.main && b.label.length < 9)
  return (
    <div className={clsx('mt-2 gap-2', amounts ? 'grid grid-cols-2 min-[360px]:grid-cols-4' : 'flex flex-col items-stretch')}>
      {all.map((b, i) => (
        <button key={`${i} ${b.label}`} type="button" disabled={off} onClick={() => onPress(b.label, b.act)}
          className={b.main ? clsx(buttonPrimary, 'h-10 py-0 disabled:cursor-default')
            : clsx('min-h-10 cursor-pointer break-words rounded-lg border border-border px-3 py-2 text-[14px] font-medium transition-colors hover:border-brand hover:bg-brand-soft disabled:cursor-default', amounts ? 'whitespace-nowrap px-1 text-center' : 'text-left')}><OptionLabel text={b.label} /></button>
      ))}
    </div>
  )
}

function CommandButton({ title, say, onClick, card = false }: { title: string; say: string; onClick: () => void; card?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={clsx('flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-card text-left transition-colors hover:border-brand hover:bg-brand-soft',
        card ? 'px-5 py-3 lg:flex-col lg:items-start lg:justify-start lg:gap-1 lg:py-4' : 'px-3.5 py-2.5')}>
      <span className="whitespace-nowrap text-[14px] font-semibold">{title}</span>
      <span className="min-w-0 text-right text-[13px] font-medium text-brand lg:text-left">{say}</span>
    </button>
  )
}

/** Home: what the assistant does. Each one opens it with that command. */
export function AssistantSection({ team }: { team: string }) {
  const say = useAssistant()
  return (
    <section aria-label="Assistant" className="pb-10">
      <SectionHeader title="Tell the assistant" sub="It sets things up. You press the last button." />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:gap-3">
        {commandsFor(team).map(([title, c]) => <CommandButton key={c} card title={title} say={c} onClick={() => say(c)} />)}
      </div>
    </section>
  )
}
