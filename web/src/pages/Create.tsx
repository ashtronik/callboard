import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../state'
import { tusd } from '../lib/format'
import { CATEGORIES } from '../lib/categories'
import { FEEDS, MIN_SEED, amountTyped, faultsOf, marketArgs, type Draft, type Field } from '../lib/newMarket'
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { OutcomeHead, OutcomeRow, buttonPrimary, inputBase } from '../components/ui'
import { CategoryIcon, IconArrowRight, IconBallot, IconCoin, IconPlus } from '../components/icons'

/** A time as a datetime-local field wants it, in the person's own time zone. */
const localTime = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
const inThreeDays = () => localTime(new Date(Date.now() + 3 * 86_400_000).setMinutes(0, 0, 0))

export function Create() {
  const { address, run, busy, balance, now, faucet, openSignIn } = useApp()
  const nav = useNavigate()
  const [d, setDraft] = useState<Draft>(() => ({
    question: '', category: 'Sports', close: inThreeDays(), type: 'event', rules: '', source: '',
    feed: 'BTC', strike: '', above: true, seed: '200', odds: 50,
  }))
  const set = (part: Partial<Draft>) => setDraft((x) => ({ ...x, ...part }))
  const { question, category, close, type, rules, source, feed, strike, above, seed, odds } = d
  const [exampleVolume, setExampleVolume] = useState(10_000)
  // Faults show once somebody has tried to send, and go as soon as they are fixed.
  const [tried, setTried] = useState(false)
  const faults = faultsOf(d, balance, now)
  const fault = tried ? faults[0] : undefined
  const bad = (at: Field) => tried && faults.some((f) => f.at === at)
  const mark = (at: Field) => ({ id: at, 'aria-invalid': bad(at) || undefined, 'aria-describedby': bad(at) ? `${at}-fault` : undefined })
  const note = (at: Field) => bad(at) && <span id={`${at}-fault`} className="mt-1.5 block text-[13px] font-medium text-no">{faults.find((f) => f.at === at)!.text}</span>

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setTried(true)
    if (faults.length) return document.getElementById(faults[0].at)?.focus()
    if (!address) return openSignIn()
    const id = await run('Opening your market', 'Market is live. You earn 1% of every trade.', 'create_market', marketArgs(d))
    if (id !== undefined) nav(`/m/${id}`)
  }

  const field = clsx(inputBase, 'mt-1.5 h-11 rounded-xl bg-bg focus:border-brand aria-[invalid=true]:border-no')
  const label = 'block text-[14px] font-medium'
  const hint = 'mt-1.5 block text-[12px] font-normal text-text-2'
  const earn = BigInt(exampleVolume) * 10_000_000n / 100n
  const clear = (...at: Field[]) => !faults.some((f) => at.includes(f.at))
  const done = [clear('question', 'close'), clear('strike', 'rules', 'source'), clear('seed')]
  const steps = ['Question', 'Resolution', 'Liquidity']
  return (
    <div className="page-in mx-auto max-w-[1200px] px-4 py-8 md:px-6 md:py-10">
      <header className="panel-glow relative overflow-hidden rounded-3xl border border-border">
        <div className="grid items-center lg:grid-cols-[1.15fr_1fr]">
          <div className="relative z-10 p-6 md:p-9">
            <div className="flex items-center gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-strong text-white"><IconPlus size={24} /></span>
              <h1 className="display whitespace-nowrap text-[30px] md:text-[44px]">Open a market</h1>
            </div>
            <p className="mt-4 max-w-[52ch] text-[15px] text-text-2 md:text-[16px]">Ask a yes-or-no question about something that will be known soon. You seed the pool, people trade, and 1% of every trade goes to you.</p>
            <ol className="mt-6 flex items-center gap-1.5 max-[359px]:flex-wrap sm:gap-2" aria-label="Progress">
              {steps.map((t, i) => (
                <li key={t} className="flex items-center gap-2">
                  <span className={clsx('flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[12px] sm:h-9 sm:gap-2 sm:px-3 sm:text-[13px] font-semibold ring-1 ring-inset transition-colors',
                    done[i] ? 'bg-surface text-yes ring-yes/40' : 'bg-surface text-text-2 ring-border')}>
                    <span className={clsx('grid h-4 w-4 place-items-center rounded-full text-[12px] sm:h-5 sm:w-5 sm:text-[12px]', done[i] ? 'bg-yes text-on-yes' : 'bg-border text-text-2')}>{done[i] ? '✓' : i + 1}</span>{t}
                  </span>
                  {i < 2 && <span aria-hidden className="hidden h-px w-4 bg-border sm:block" />}
                </li>
              ))}
            </ol>
          </div>
          <CreateArt odds={odds} earn={tusd(earn, 0)} volume={exampleVolume} />
        </div>
      </header>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <form onSubmit={submit} noValidate className="space-y-5">
        <Section n={1} title="Your question" done={done[0]}>
          <label className={label}>Question
            <input className={clsx(field, 'h-12 text-[16px]')} {...mark('question')} value={question} onChange={(e) => set({ question: e.target.value })} maxLength={200} placeholder="Will Arsenal beat Chelsea?" />
            <span className={hint}>The answer is Yes or No. Write it so one public fact settles it. <span className="num">{question.length}/200</span></span>
            {note('question')}
          </label>
          <fieldset>
            <legend className={label}>Category</legend>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {CATEGORIES.map((c) => (
                <button type="button" key={c} onClick={() => set({ category: c })} aria-pressed={category === c}
                  className={clsx('flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-[12px] font-semibold transition-colors',
                    category === c ? 'border-brand bg-brand-soft/60 text-text' : 'border-border bg-bg text-text-2 hover:border-border-hover hover:text-text')}>
                  <CategoryIcon category={c} size={32} />{c}
                </button>
              ))}
            </div>
          </fieldset>
          <label className={clsx(label, 'sm:max-w-xs')}>Trading closes
            <input type="datetime-local" className={field} {...mark('close')} min={localTime(now)} value={close} onChange={(e) => set({ close: e.target.value })} />
            <span className={hint}>Your local time. Close before the answer is known.</span>
            {note('close')}
          </label>
        </Section>

        <Section n={2} title="How it resolves" done={done[1]}>
          <fieldset>
            <legend className="sr-only">Resolution method</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice checked={type === 'event'} onChange={() => set({ type: 'event' })} title="Community" icon={<IconBallot size={20} />}
                text="After close, anyone proposes the result with a bond; others can dispute it." />
              <Choice checked={type === 'price'} onChange={() => set({ type: 'price' })} title="Price oracle" icon={<IconCoin size={20} />}
                text="Settles itself from Reflector and RedStone prices at the close time." />
            </div>
          </fieldset>
          {type === 'price' && (
            <div className="grid gap-4 sm:grid-cols-3">
              <label className={label}>Asset
                <select className={field} value={feed} onChange={(e) => set({ feed: e.target.value as typeof feed })}>{FEEDS.map((f) => <option key={f}>{f}</option>)}</select>
              </label>
              <label className={label}>Yes if the price is
                <select className={field} value={above ? 'above' : 'below'} onChange={(e) => set({ above: e.target.value === 'above' })}><option value="above">above</option><option value="below">below</option></select>
              </label>
              <label className={label}>Price in US dollars
                <input className={field} {...mark('strike')} inputMode="decimal" maxLength={16} value={strike} onChange={(e) => set({ strike: amountTyped(e.target.value) })} placeholder="0.12" />
                {note('strike')}
              </label>
            </div>
          )}
          <label className={label}>Rules {type === 'price' && <span className="font-normal text-text-2">(filled in for you if left empty)</span>}
            <textarea className={clsx(inputBase, 'mt-1.5 min-h-40 rounded-xl sm:min-h-28 bg-bg focus:border-brand aria-[invalid=true]:border-no')} {...mark('rules')} value={rules} onChange={(e) => set({ rules: e.target.value })} maxLength={1200}
              placeholder="Yes if Arsenal win in regular time (90 minutes and stoppage). A draw or a Chelsea win is No. If the match is postponed past Dec 31, it is Invalid." />
            {note('rules')}
          </label>
          <label className={label}>Resolution source (link)
            <input className={field} {...mark('source')} value={source} onChange={(e) => set({ source: e.target.value })} maxLength={300} placeholder="premierleague.com/fixtures" />
            {note('source')}
          </label>
        </Section>

        <Section n={3} title="Liquidity and opening price" done={done[2]}>
          <div>
            <label className={label} htmlFor="seed">Seed liquidity</label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="relative w-full sm:w-auto">
                <input {...mark('seed')} maxLength={12} className={clsx(inputBase, 'num h-11 w-full rounded-xl sm:w-36 bg-bg pr-14 text-[16px] font-semibold focus:border-brand')} inputMode="decimal" value={seed} onChange={(e) => set({ seed: amountTyped(e.target.value) })} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-text-2">tUSD</span>
              </span>
              {['100', '250', '500', '1000'].map((v) => (
                <button type="button" key={v} onClick={() => set({ seed: v })} aria-pressed={seed === v}
                  className={clsx('num h-9 flex-1 cursor-pointer rounded-lg px-3 text-[13px] sm:flex-none font-semibold ring-1 ring-inset transition-colors', seed === v ? 'bg-brand/15 text-brand ring-brand/50' : 'text-text-2 ring-border hover:text-text hover:ring-border-hover')}>{v}</button>
              ))}
            </div>
            <span className={hint}>Minimum {MIN_SEED}. More liquidity means steadier prices. It comes back to you as shares when the market resolves.</span>
            {note('seed')}
          </div>
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className={label}>Opening chance</span>
              <span className="num flex gap-4 text-[18px] font-bold sm:text-[22px] leading-none"><span className="text-yes">Yes {odds}%</span><span className="text-no">No {100 - odds}%</span></span>
            </div>
            <div className="relative mt-4 h-3 rounded-full" aria-hidden
              style={{ background: `linear-gradient(90deg,var(--color-yes-bar) ${odds}%,var(--color-no-bar) ${odds}%)` }} />
            <input type="range" min={5} max={95} value={odds} onChange={(e) => set({ odds: Number(e.target.value) })} aria-label="Opening chance of Yes" aria-valuetext={`${odds}% Yes`}
              className="odds-range -mt-[24px] block w-full" />
            <span className={hint}>Yes opens at {odds}¢ a share, No at {100 - odds}¢. Pick what you honestly think; traders will move it.</span>
          </div>
        </Section>

        <div className="rounded-2xl border border-border bg-card p-5">
          {fault && (
            <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-no-soft px-3 py-2 text-[13px] text-no ring-1 ring-no/50">
              <span>{fault.text}</span>
              {fault.short && <button type="button" onClick={() => faucet()} disabled={!!busy} className="h-9 cursor-pointer rounded-lg bg-brand-strong px-3 font-semibold text-white disabled:opacity-50">Get 1,000 tUSD</button>}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-text-2">{done.every(Boolean) ? 'Ready. Opening costs your seed of ' : 'Finish the steps above. Opening costs your seed of '}<span className="num font-semibold text-text">{seed || 0} tUSD</span>.</p>
            <button disabled={!!busy} className={clsx(buttonPrimary, 'h-12 w-full gap-2 px-8 text-[15px] sm:w-auto')}>{address ? 'Open market' : 'Sign in to open it'} <IconArrowRight size={16} /></button>
          </div>
        </div>
      </form>

      <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
        <div className="panel-glow relative overflow-hidden rounded-2xl border border-border-hover p-5">
          <p className="mb-4 flex items-center gap-2 text-[12px] font-semibold text-brand"><span className="h-1.5 w-1.5 rounded-full bg-yes" />Live preview</p>
          <div className="flex items-center gap-2.5">
            <CategoryIcon category={category} size={34} />
            <span className="text-[12px] font-medium text-text-2">{category} · {type === 'price' ? 'Oracle settled' : 'Community resolved'}</span>
          </div>
          <p className="mt-3 break-words text-[17px] font-semibold leading-snug">{question.trim() || 'Your question appears here'}</p>
          <div className="mt-4 space-y-2.5">
            <OutcomeHead />
            <OutcomeRow label="Yes" pct={odds} tone="yes" lead={odds >= 50} />
            <OutcomeRow label="No" pct={100 - odds} tone="no" lead={odds < 50} />
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-[16px] font-semibold">What you earn</h2>
          <p className="mt-2 text-[13px] text-text-2">Every trade pays a 2% fee. Half goes to you the moment the trade happens.</p>
          <label className="mt-4 flex items-baseline justify-between text-[13px] text-text-2" htmlFor="vol">
            If your market trades <span className="num font-semibold text-text">{exampleVolume.toLocaleString()} tUSD</span>
          </label>
          <div className="mt-4 h-3 rounded-full" aria-hidden
            style={{ background: `linear-gradient(90deg,#2563eb ${((exampleVolume - 1000) / 249000) * 100}%,#e0ebff ${((exampleVolume - 1000) / 249000) * 100}%)` }} />
          <input id="vol" type="range" min={1000} max={250000} step={1000} value={exampleVolume}
            onChange={(e) => setExampleVolume(Number(e.target.value))} className="odds-range -mt-[24px] block w-full" />
          <p className="mt-3 flex items-baseline justify-between rounded-xl bg-gold/10 px-3 py-2.5 text-[13px] text-text-2">
            You earn <span className="num text-[24px] font-bold text-gold">{tusd(earn)} tUSD</span>
          </p>
          <p className="mt-3 text-[12px] text-text-2">Your seed sits in the pool and comes back as shares after resolution; like any liquidity provider, you can end up with more or less than you put in.</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 text-[13px]">
          <h2 className="font-semibold">Good markets</h2>
          <ul className="mt-3 space-y-2 text-text-2">
            {['Have one clear answer that a public source will show.', 'Close before the answer is known.', 'Say what happens if the event is cancelled.'].map((t) => (
              <li key={t} className="flex gap-2.5"><span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-yes/15 text-[12px] text-yes">✓</span>{t}</li>
            ))}
          </ul>
        </div>
      </aside>
      </div>
    </div>
  )
}

function Section({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <section className={clsx('rounded-2xl border bg-card p-5 transition-colors md:p-6', done ? 'border-yes/30' : 'border-border')}>
      <h2 className="mb-5 flex items-center gap-3 text-[18px] font-semibold">
        <span className={clsx('num grid h-8 w-8 place-items-center rounded-xl text-[14px] font-bold',
          done ? 'bg-yes text-on-yes' : 'bg-brand-strong text-white')}>{done ? '✓' : n}</span>
        {title}
        <span className="sr-only">{done ? '(complete)' : ''}</span>
      </h2>
      <div className="space-y-5">{children}</div>
    </section>
  )
}

/** A radio option as a card with an icon; selected = blue border and fill. */
function Choice({ checked, onChange, title, text, icon }: { checked: boolean; onChange: () => void; title: string; text: string; icon: ReactNode }) {
  return (
    <label className={clsx('flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand',
      checked ? 'border-brand bg-brand-soft/60' : 'border-border bg-bg hover:border-border-hover')}>
      <input type="radio" className="sr-only" checked={checked} onChange={onChange} />
      <span aria-hidden className={clsx('grid h-10 w-10 shrink-0 place-items-center rounded-lg', checked ? 'bg-brand-strong text-white' : 'bg-elevated text-text-2')}>{icon}</span>
      <span>
        <span className="block text-[14px] font-semibold">{title}</span>
        <span className="block text-[13px] text-text-2">{text}</span>
      </span>
    </label>
  )
}

/** Header art: the market as people will see it, with what it earns. Uses the form's live odds. */
function CreateArt({ odds, earn, volume }: { odds: number; earn: string; volume: number }) {
  return (
    <div aria-hidden className="hidden items-center justify-end p-8 lg:flex">
      <div className="w-full max-w-[380px] rounded-2xl border border-border bg-surface p-5">
        <p className="text-[13px] font-semibold text-text-2">Your market opens at</p>
        <div className="num mt-3 flex items-baseline gap-4 text-[28px] font-bold leading-none"><span className="text-yes">{odds}%</span><span className="text-no">{100 - odds}%</span><span className="ml-auto text-[12px] font-medium text-text-2">Yes · No</span></div>
        <div className="mt-3 flex h-1.5 gap-0.5 overflow-hidden rounded-full"><span className="bg-yes" style={{ width: `${odds}%` }} /><span className="flex-1 bg-no" /></div>
        <div className="mt-5 flex items-baseline justify-between border-t border-border pt-4">
          <p className="text-[13px] text-text-2">You earn at {volume.toLocaleString()} tUSD of bets</p>
          <p className="num whitespace-nowrap text-[24px] font-bold leading-none text-brand">{earn} tUSD</p>
        </div>
      </div>
    </div>
  )
}
