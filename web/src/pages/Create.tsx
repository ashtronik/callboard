import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../state'
import { callboard, sendWithRetry, type Kind } from '../lib/chain'
import { toUnits, tusd } from '../lib/format'
import { CATEGORIES, CATEGORY_COLOR } from '../lib/categories'
import { SplitFlap } from '../components/SplitFlap'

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
    const id = await run('Opening your market', 'Market is live. You earn 1% of every trade.', (w) =>
      sendWithRetry(() => callboard(w).create_market({
        creator: w.publicKey, question: question.trim(), category, rules: finalRules, source: source.trim(), group: '', image: '',
        close_time: BigInt(closeSec), kind, seed: seedUnits, yes_bps: BigInt(odds * 100),
      })))
    if (id !== undefined) nav(`/m/${id}`)
  }

  const field = 'mt-1 w-full rounded-md bg-paper px-3 py-2 ring-1 ring-line'
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[1fr_320px]">
      <form onSubmit={submit} className="space-y-5">
        <div>
          <h1 className="display text-5xl">Open a market</h1>
          <p className="mt-2 max-w-prose text-ink-soft">Ask a yes-or-no question about something that will be known soon. You seed the pool, people trade on it, and 1% of every trade goes to you.</p>
        </div>
        <label className="block text-sm font-medium">Question
          <input className={field} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} placeholder="Will Arsenal beat Chelsea on Dec 26?" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset>
            <legend className="text-sm font-medium">Category</legend>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button type="button" key={c} onClick={() => setCategory(c)} aria-pressed={category === c}
                  className="rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition-colors"
                  style={category === c ? { background: CATEGORY_COLOR[c], color: '#fff', borderColor: 'transparent', boxShadow: 'none' } : { color: CATEGORY_COLOR[c], background: '#fff' }}>
                  {c}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-medium">Trading closes
            <input type="datetime-local" className={field} value={close} onChange={(e) => setClose(e.target.value)} />
          </label>
        </div>
        <fieldset>
          <legend className="text-sm font-medium">How it resolves</legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            <label className={`cursor-pointer rounded-lg p-3 ring-1 ${type === 'event' ? 'bg-paper ring-ink' : 'ring-line'}`}>
              <input type="radio" className="sr-only" checked={type === 'event'} onChange={() => setType('event')} />
              <span className="font-semibold">Community</span>
              <span className="block text-sm text-ink-soft">After close, anyone proposes the result with a bond; others can dispute it.</span>
            </label>
            <label className={`cursor-pointer rounded-lg p-3 ring-1 ${type === 'price' ? 'bg-paper ring-ink' : 'ring-line'}`}>
              <input type="radio" className="sr-only" checked={type === 'price'} onChange={() => setType('price')} />
              <span className="font-semibold">Price oracle</span>
              <span className="block text-sm text-ink-soft">Settles itself from Reflector and RedStone prices at the close time.</span>
            </label>
          </div>
        </fieldset>
        {type === 'price' && (
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-medium">Asset
              <select className={field} value={feed} onChange={(e) => setFeed(e.target.value as typeof feed)}>{FEEDS.map((f) => <option key={f}>{f}</option>)}</select>
            </label>
            <label className="block text-sm font-medium">YES if price is
              <select className={field} value={above ? 'above' : 'below'} onChange={(e) => setAbove(e.target.value === 'above')}><option value="above">above</option><option value="below">below</option></select>
            </label>
            <label className="block text-sm font-medium">Strike (USD)
              <input className={field} inputMode="decimal" value={strike} onChange={(e) => setStrike(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.12" />
            </label>
          </div>
        )}
        <label className="block text-sm font-medium">Rules {type === 'price' && <span className="font-normal text-ink-soft">(filled in for you if left empty)</span>}
          <textarea className={`${field} min-h-28`} value={rules} onChange={(e) => setRules(e.target.value)} maxLength={1200}
            placeholder="Resolves YES if Arsenal win in regular time (90 minutes + stoppage). A draw or a Chelsea win resolves NO. If the match is postponed past Dec 31, it resolves Invalid." />
        </label>
        <label className="block text-sm font-medium">Resolution source (link)
          <input className={field} value={source} onChange={(e) => setSource(e.target.value)} maxLength={300} placeholder="https://www.premierleague.com/fixtures" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">Seed liquidity (tUSD)
            <input className={field} inputMode="decimal" value={seed} onChange={(e) => setSeed(e.target.value.replace(/[^0-9.]/g, ''))} />
            <span className="mt-1 block text-xs font-normal text-ink-soft">Minimum 100. More liquidity means steadier prices. You get it back as shares when the market resolves.</span>
          </label>
          <label className="block text-sm font-medium">Opening chance of yes: <span className="num">{odds}%</span>
            <input type="range" min={5} max={95} value={odds} onChange={(e) => setOdds(Number(e.target.value))} className="mt-3 w-full accent-[#14213d]" />
          </label>
        </div>
        {error && <p className="text-sm text-no" role="alert">{error}</p>}
        <button disabled={!!busy} className="rounded-full bg-gradient-to-r from-sports via-stellar to-culture px-7 py-3 font-semibold text-paper shadow-md hover:brightness-110 disabled:opacity-50">Open market</button>
      </form>
      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div>
          <p className="mb-2 text-sm font-semibold text-ink-soft">Preview</p>
          <div className="rounded-2xl bg-paper p-4 shadow-[0_1px_0_#dfe2f1,0_8px_24px_-12px_rgba(18,21,58,.18)]">
            <div className="mb-2 flex items-center gap-2 text-xs text-ink-soft">
              <span className="rounded-full px-2 py-0.5 font-semibold text-paper" style={{ background: CATEGORY_COLOR[category] }}>{category}</span>
              <span>{type === 'price' ? 'Settles from oracles' : 'Community resolved'}</span>
            </div>
            <p className="text-[15px] font-semibold leading-snug">{question.trim() || 'Your question appears here'}</p>
            <div className="mt-4 flex items-center gap-2">
              <SplitFlap value={odds} size="sm" />
              <span className="text-xs text-ink-soft">chance of yes</span>
            </div>
          </div>
        </div>
        <div className="rounded-2xl bg-board p-5 text-paper shadow-md">
          <h2 className="display text-2xl text-amber">What you earn</h2>
          <p className="mt-1 text-sm text-paper/80">Every trade pays a 2% fee. Half goes to you the moment the trade happens.</p>
          <label className="mt-4 block text-sm text-paper/70" htmlFor="vol">If your market trades</label>
          <p className="num text-3xl font-semibold">{exampleVolume.toLocaleString()} tUSD</p>
          <input id="vol" type="range" min={1000} max={250000} step={1000} value={exampleVolume}
            onChange={(e) => setExampleVolume(Number(e.target.value))} className="mt-2 w-full accent-[#ffc53d]" />
          <p className="mt-3 text-sm text-paper/70">you earn</p>
          <p className="num text-4xl font-bold text-amber">{tusd(BigInt(exampleVolume) * 10_000_000n / 100n)} tUSD</p>
          <p className="mt-4 text-xs text-paper/60">Your seed sits in the pool and comes back as shares after resolution; like any liquidity provider, you can end up with more or less than you put in.</p>
        </div>
        <div className="rounded-2xl bg-paper p-4 text-sm shadow-[0_1px_0_#dfe2f1]">
          <h2 className="font-semibold">Good markets</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">
            <li>Have one clear answer that a public source will show.</li>
            <li>Close before the answer is known.</li>
            <li>Say what happens if the event is cancelled.</li>
          </ul>
        </div>
      </aside>
    </div>
  )
}
