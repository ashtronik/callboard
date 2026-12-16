import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../state'
import type { Kind } from '../lib/chain'
import { toUnits, tusd } from '../lib/format'
import { CATEGORIES } from '../lib/categories'
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { OutcomeHead, OutcomeRow, PageTitle, buttonPrimary, chip, inputBase } from '../components/ui'

const FEEDS = ['BTC', 'ETH', 'XLM', 'USDC'] as const

function defaultClose() {
  const d = new Date(Date.now() + 3 * 86400_000)
  d.setMinutes(0, 0, 0)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function Create() {
  const { run, busy, balance } = useApp()
  const nav = useNavigate()
  const [question, setQuestion] = useState('')
  const [category, setCategory] = useState<string>('Sports')
  const [close, setClose] = useState(defaultClose())
  const [rules, setRules] = useState('')
  const [source, setSource] = useState('')
  const [type, setType] = useState<'event' | 'price'>('event')
  const [feed, setFeed] = useState<(typeof FEEDS)[number]>('BTC')
  const [strike, setStrike] = useState('')
  const [above, setAbove] = useState(true)
  const [seed, setSeed] = useState('200')
  const [odds, setOdds] = useState(50)
  const [error, setError] = useState<string | null>(null)

  const seedUnits = (() => { try { return toUnits(seed) } catch { return 0n } })()
  const [exampleVolume, setExampleVolume] = useState(10_000)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const closeSec = Math.floor(new Date(close).getTime() / 1000)
    if (question.trim().length < 8) return setError('Write the question in full, e.g. “Will Arsenal beat Chelsea on Dec 26?”')
    if (closeSec < Date.now() / 1000 + 600) return setError('The close time must be at least 10 minutes from now.')
    if (seedUnits < 100n * 10_000_000n) return setError('Seed liquidity must be at least 100 tUSD.')
    if (balance !== null && seedUnits > balance) return setError('Your balance is lower than the seed. Use Get tUSD first.')
    let kind: Kind = { tag: 'Event', values: undefined }
    let finalRules = rules.trim()
    if (type === 'price') {
      const s = Number(strike)
      if (!(s > 0)) return setError('Enter the strike price in US dollars.')
      // Reflector prices use 14 decimals.
      const strikeUnits = BigInt(Math.round(s * 1e6)) * 100_000_000n
      kind = { tag: 'Price', values: [{ asset: feed, strike: strikeUnits, above }] }
      if (!finalRules) finalRules = `Resolves YES if the Reflector ${feed}/USD price at the close time is ${above ? 'above' : 'below'} $${s.toLocaleString('en-US')}, cross-checked with RedStone. If no fresh price is available within 12 hours of close, the market resolves Invalid.`
    } else if (finalRules.length < 20) {
      return setError('Describe exactly how YES and NO are decided, so nobody can argue later.')
    }
    const id = await run('Opening your market', 'Market is live. You earn 1% of every trade.', 'create_market', {
      question: question.trim(), category, rules: finalRules, source: source.trim(),
      close_time: BigInt(closeSec), kind, seed: seedUnits, yes_bps: BigInt(odds * 100),
    })
    if (id !== undefined) nav(`/m/${id}`)
  }

  const field = clsx(inputBase, 'mt-1.5')
  const label = 'block text-[14px] font-medium'
  const hint = 'mt-1.5 block text-[12px] font-normal text-text-2'
  const earn = BigInt(exampleVolume) * 10_000_000n / 100n
  return (
    <div className="page-in mx-auto grid max-w-[1200px] gap-10 px-4 py-10 md:px-6 lg:grid-cols-[1fr_340px]">
      <form onSubmit={submit} noValidate>
        <PageTitle title="Open a market" sub="Ask a yes-or-no question about something that will be known soon. You seed the pool, people trade on it, and 1% of every trade goes to you." />

        <Section n={1} title="Market basics">
          <label className={label}>Question
            <input className={field} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} placeholder="Will Arsenal beat Chelsea on Dec 26?" />
            <span className={hint}>Outcomes are YES and NO. Write it so one public fact settles it.</span>
          </label>
          <fieldset>
            <legend className={label}>Category</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button type="button" key={c} onClick={() => setCategory(c)} aria-pressed={category === c}
                  className={category === c ? chip(true) : chip(false).replace('border-transparent', 'border-border')}>
                  {c}
                </button>
              ))}
            </div>
          </fieldset>
          <label className={clsx(label, 'sm:max-w-xs')}>Trading closes
            <input type="datetime-local" className={field} value={close} onChange={(e) => setClose(e.target.value)} />
            <span className={hint}>Your local time. Close before the answer is known.</span>
          </label>
        </Section>

        <Section n={2} title="Resolution">
          <fieldset>
            <legend className={label}>How it resolves</legend>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
              <Choice checked={type === 'event'} onChange={() => setType('event')} title="Community"
                text="After close, anyone proposes the result with a bond; others can dispute it." />
              <Choice checked={type === 'price'} onChange={() => setType('price')} title="Price oracle"
                text="Settles itself from Reflector and RedStone prices at the close time." />
            </div>
          </fieldset>
          {type === 'price' && (
            <div className="grid gap-4 sm:grid-cols-3">
              <label className={label}>Asset
                <select className={field} value={feed} onChange={(e) => setFeed(e.target.value as typeof feed)}>{FEEDS.map((f) => <option key={f}>{f}</option>)}</select>
              </label>
              <label className={label}>YES if price is
                <select className={field} value={above ? 'above' : 'below'} onChange={(e) => setAbove(e.target.value === 'above')}><option value="above">above</option><option value="below">below</option></select>
              </label>
              <label className={label}>Strike (USD)
                <input className={field} inputMode="decimal" value={strike} onChange={(e) => setStrike(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.12" />
              </label>
            </div>
          )}
          <label className={label}>Rules {type === 'price' && <span className="font-normal text-text-2">(filled in for you if left empty)</span>}
            <textarea className={clsx(field, 'min-h-28')} value={rules} onChange={(e) => setRules(e.target.value)} maxLength={1200}
              placeholder="Resolves YES if Arsenal win in regular time (90 minutes + stoppage). A draw or a Chelsea win resolves NO. If the match is postponed past Dec 31, it resolves Invalid." />
          </label>
          <label className={label}>Resolution source (link)
            <input className={field} value={source} onChange={(e) => setSource(e.target.value)} maxLength={300} placeholder="https://www.premierleague.com/fixtures" />
          </label>
        </Section>

        <Section n={3} title="Liquidity and opening price">
          <div className="grid gap-6 sm:grid-cols-2">
            <label className={label}>Seed liquidity (tUSD)
              <input className={field} inputMode="decimal" value={seed} onChange={(e) => setSeed(e.target.value.replace(/[^0-9.]/g, ''))} />
              <span className={hint}>Minimum 100. More liquidity means steadier prices. It comes back to you as shares when the market resolves.</span>
            </label>
            <label className={label}>Opening chance of YES: <span className="num">{odds}%</span>
              <input type="range" min={5} max={95} value={odds} onChange={(e) => setOdds(Number(e.target.value))} className="mt-4 w-full accent-[#2f6fe8]" />
              <span className={hint}>YES opens at {odds}¢ a share, NO at {100 - odds}¢.</span>
            </label>
          </div>
        </Section>

        <div className="mt-8 border-t border-border pt-6">
          {error && <p className="mb-3 rounded-lg bg-no-soft px-3 py-2 text-[13px] text-no" role="alert">{error}</p>}
          <button disabled={!!busy} className={clsx(buttonPrimary, 'px-7 py-3')}>Open market</button>
        </div>
      </form>

      <aside className="space-y-8 lg:sticky lg:top-20 lg:self-start">
        <div>
          <p className="mb-2 text-[13px] font-semibold text-text-2">Preview</p>
          <div className="space-y-4 rounded-xl border border-border bg-card p-5">
            <p className="text-[12px] font-medium text-text-2">{category} <span className="text-muted">· {type === 'price' ? 'Oracle settled' : 'Community resolved'}</span></p>
            <p className="text-[16px] font-semibold leading-snug">{question.trim() || 'Your question appears here'}</p>
            <div className="space-y-2.5">
              <OutcomeHead />
              <OutcomeRow label="Yes" pct={odds} tone="yes" />
              <OutcomeRow label="No" pct={100 - odds} tone="no" />
            </div>
          </div>
        </div>
        <div className="border-t border-border pt-6">
          <h2 className="text-[16px] font-semibold">What you earn</h2>
          <p className="mt-1 text-[13px] text-text-2">Every trade pays a 2% fee. Half goes to you the moment the trade happens.</p>
          <label className="mt-4 flex items-baseline justify-between text-[13px] text-text-2" htmlFor="vol">
            If your market trades <span className="num font-semibold text-text">{exampleVolume.toLocaleString()} tUSD</span>
          </label>
          <input id="vol" type="range" min={1000} max={250000} step={1000} value={exampleVolume}
            onChange={(e) => setExampleVolume(Number(e.target.value))} className="mt-2 w-full accent-[#2f6fe8]" />
          <p className="mt-2 flex items-baseline justify-between text-[13px] text-text-2">
            you earn <span className="num text-[20px] font-bold text-brand">{tusd(earn)} tUSD</span>
          </p>
          <p className="mt-3 text-[12px] text-text-2">Your seed sits in the pool and comes back as shares after resolution; like any liquidity provider, you can end up with more or less than you put in.</p>
        </div>
        <div className="border-t border-border pt-6 text-[13px]">
          <h2 className="font-semibold">Good markets</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-text-2">
            <li>Have one clear answer that a public source will show.</li>
            <li>Close before the answer is known.</li>
            <li>Say what happens if the event is cancelled.</li>
          </ul>
        </div>
      </aside>
    </div>
  )
}

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="mt-8 border-t border-border pt-6">
      <h2 className="mb-4 flex items-center gap-2.5 text-[17px] font-semibold">
        <span className="num grid h-6 w-6 place-items-center rounded-full bg-elevated text-[12px] font-semibold text-text-2">{n}</span>{title}
      </h2>
      <div className="space-y-5">{children}</div>
    </section>
  )
}

/** A radio option as a card: one selected look (green border, soft fill, filled dot). */
function Choice({ checked, onChange, title, text }: { checked: boolean; onChange: () => void; title: string; text: string }) {
  return (
    <label className={clsx('flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand',
      checked ? 'border-brand bg-brand-soft' : 'border-border bg-surface hover:border-border-hover')}>
      <input type="radio" className="sr-only" checked={checked} onChange={onChange} />
      <span aria-hidden className={clsx('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border', checked ? 'border-brand' : 'border-border-hover')}>
        {checked && <span className="h-2 w-2 rounded-full bg-brand-strong" />}
      </span>
      <span>
        <span className="block text-[14px] font-semibold">{title}</span>
        <span className="block text-[13px] text-text-2">{text}</span>
      </span>
    </label>
  )
}
