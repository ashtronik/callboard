import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../state'
import type { Kind } from '../lib/chain'
import { toUnits, tusd } from '../lib/format'
import { CATEGORIES } from '../lib/categories'
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { OutcomeHead, OutcomeRow, buttonPrimary, inputBase } from '../components/ui'
import { CategoryIcon, IconArrowRight, IconBallot, IconCoin, IconPlus } from '../components/icons'

const FEEDS = ['BTC', 'ETH', 'XLM', 'USDC'] as const

function defaultClose() {
  const d = new Date(Date.now() + 3 * 86400_000)
  d.setMinutes(0, 0, 0)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function Create() {
  const { run, busy, balance, now } = useApp()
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
    if (balance !== null && seedUnits > balance) return setError('Your balance is lower than the seed. Get 1,000 tUSD on the Account page first.')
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

  const field = clsx(inputBase, 'mt-1.5 h-11 rounded-xl bg-bg/60 focus:border-brand')
  const label = 'block text-[14px] font-medium'
  const hint = 'mt-1.5 block text-[12px] font-normal text-text-2'
  const earn = BigInt(exampleVolume) * 10_000_000n / 100n
  const done = [
    question.trim().length >= 8 && new Date(close).getTime() > now + 600_000,
    type === 'price' ? Number(strike) > 0 : rules.trim().length >= 20,
    seedUnits >= 100n * 10_000_000n,
  ]
  const steps = ['Question', 'Resolution', 'Liquidity']
  return (
    <div className="page-in mx-auto max-w-[1200px] px-4 py-8 md:px-6 md:py-10">
      <header className="panel-glow relative overflow-hidden rounded-3xl border border-border">
        <div className="grid items-center lg:grid-cols-[1.15fr_1fr]">
          <div className="relative z-10 p-6 md:p-9">
            <div className="flex items-center gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(140deg,#3d8bff,#1f4fc2)] text-white shadow-[0_10px_30px_-10px_rgb(47_123_255/0.9)]"><IconPlus size={24} /></span>
              <h1 className="display whitespace-nowrap text-[32px] md:text-[44px]">Open a market</h1>
            </div>
            <p className="mt-4 max-w-[52ch] text-[15px] text-text-2 md:text-[16px]">Ask a yes-or-no question about something that will be known soon. You seed the pool, people trade, and 1% of every trade goes to you.</p>
            <ol className="mt-6 flex flex-wrap items-center gap-2" aria-label="Progress">
              {steps.map((t, i) => (
                <li key={t} className="flex items-center gap-2">
                  <span className={clsx('flex h-9 items-center gap-2 rounded-full px-3 text-[13px] font-semibold ring-1 ring-inset transition-colors',
                    done[i] ? 'bg-yes/12 text-yes ring-yes/40' : 'bg-elevated/60 text-text-2 ring-border')}>
                    <span className={clsx('grid h-5 w-5 place-items-center rounded-full text-[11px]', done[i] ? 'bg-yes text-on-yes' : 'bg-border text-text-2')}>{done[i] ? '✓' : i + 1}</span>{t}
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
            <input className={clsx(field, 'h-12 text-[16px]')} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} placeholder="Will Arsenal beat Chelsea on Dec 26?" />
            <span className={hint}>Outcomes are YES and NO. Write it so one public fact settles it. <span className="num">{question.length}/200</span></span>
          </label>
          <fieldset>
            <legend className={label}>Category</legend>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {CATEGORIES.map((c) => (
                <button type="button" key={c} onClick={() => setCategory(c)} aria-pressed={category === c}
                  className={clsx('flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-[12px] font-semibold transition-colors',
                    category === c ? 'border-brand bg-brand-soft/60 text-text shadow-[0_0_0_1px_rgb(94_162_255/0.4),0_10px_24px_-14px_rgb(47_123_255/0.9)]' : 'border-border bg-bg/40 text-text-2 hover:border-border-hover hover:text-text')}>
                  <CategoryIcon category={c} size={32} />{c}
                </button>
              ))}
            </div>
          </fieldset>
          <label className={clsx(label, 'sm:max-w-xs')}>Trading closes
            <input type="datetime-local" className={field} value={close} onChange={(e) => setClose(e.target.value)} />
            <span className={hint}>Your local time. Close before the answer is known.</span>
          </label>
        </Section>

        <Section n={2} title="How it resolves" done={done[1]}>
          <fieldset>
            <legend className="sr-only">Resolution method</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice checked={type === 'event'} onChange={() => setType('event')} title="Community" icon={<IconBallot size={20} />}
                text="After close, anyone proposes the result with a bond; others can dispute it." />
              <Choice checked={type === 'price'} onChange={() => setType('price')} title="Price oracle" icon={<IconCoin size={20} />}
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
            <textarea className={clsx(inputBase, 'mt-1.5 min-h-28 rounded-xl bg-bg/60 focus:border-brand')} value={rules} onChange={(e) => setRules(e.target.value)} maxLength={1200}
              placeholder="Resolves YES if Arsenal win in regular time (90 minutes + stoppage). A draw or a Chelsea win resolves NO. If the match is postponed past Dec 31, it resolves Invalid." />
          </label>
          <label className={label}>Resolution source (link)
            <input className={field} value={source} onChange={(e) => setSource(e.target.value)} maxLength={300} placeholder="https://www.premierleague.com/fixtures" />
          </label>
        </Section>

        <Section n={3} title="Liquidity and opening price" done={done[2]}>
          <div>
            <label className={label} htmlFor="seed">Seed liquidity</label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="relative">
                <input id="seed" className={clsx(inputBase, 'num h-11 w-36 rounded-xl bg-bg/60 pr-14 text-[16px] font-semibold focus:border-brand')} inputMode="decimal" value={seed} onChange={(e) => setSeed(e.target.value.replace(/[^0-9.]/g, ''))} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-text-2">tUSD</span>
              </span>
              {['100', '250', '500', '1000'].map((v) => (
                <button type="button" key={v} onClick={() => setSeed(v)} aria-pressed={seed === v}
                  className={clsx('num h-9 cursor-pointer rounded-lg px-3 text-[13px] font-semibold ring-1 ring-inset transition-colors', seed === v ? 'bg-brand/15 text-brand ring-brand/50' : 'text-text-2 ring-border hover:text-text hover:ring-border-hover')}>{v}</button>
              ))}
            </div>
            <span className={hint}>Minimum 100. More liquidity means steadier prices. It comes back to you as shares when the market resolves.</span>
          </div>
          <div>
            <div className="flex items-end justify-between">
              <span className={label}>Opening chance</span>
              <span className="num flex gap-4 text-[22px] font-bold leading-none"><span className="text-yes">YES {odds}%</span><span className="text-no">NO {100 - odds}%</span></span>
            </div>
            <div className="relative mt-4 h-3 rounded-full" aria-hidden
              style={{ background: `linear-gradient(90deg,#07a94c,#18ec75 ${odds}%,#ff2e48 ${odds}%,#d0102a)`, boxShadow: '0 0 18px -6px rgb(94 162 255 / 0.6)' }} />
            <input type="range" min={5} max={95} value={odds} onChange={(e) => setOdds(Number(e.target.value))} aria-label="Opening chance of YES"
              className="odds-range -mt-3 w-full" />
            <span className={hint}>YES opens at {odds}¢ a share, NO at {100 - odds}¢. Pick what you honestly think; traders will move it.</span>
          </div>
        </Section>

        <div className="rounded-2xl border border-border bg-card p-5">
          {error && <p className="mb-3 rounded-lg bg-no-soft px-3 py-2 text-[13px] text-[#ffc2c9] ring-1 ring-no/50" role="alert">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-text-2">{done.every(Boolean) ? 'Ready. Opening costs your seed of ' : 'Finish the steps above. Opening costs your seed of '}<span className="num font-semibold text-text">{seed || 0} tUSD</span>.</p>
            <button disabled={!!busy} className={clsx(buttonPrimary, 'h-12 gap-2 px-8 text-[15px] shadow-[0_12px_30px_-10px_rgb(47_123_255/0.95)]')}>Open market <IconArrowRight size={16} /></button>
          </div>
        </div>
      </form>

      <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
        <div className="panel-glow relative overflow-hidden rounded-2xl border border-border-hover p-5">
          <p className="mb-4 flex items-center gap-2 text-[12px] font-semibold text-brand"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-yes" />Live preview</p>
          <div className="flex items-center gap-2.5">
            <CategoryIcon category={category} size={34} />
            <span className="text-[12px] font-medium text-text-2">{category} · {type === 'price' ? 'Oracle settled' : 'Community resolved'}</span>
          </div>
          <p className="mt-3 text-[17px] font-semibold leading-snug">{question.trim() || 'Your question appears here'}</p>
          <div className="mt-4 space-y-2.5">
            <OutcomeHead />
            <OutcomeRow label="Yes" pct={odds} tone="yes" lead={odds >= 50} />
            <OutcomeRow label="No" pct={100 - odds} tone="no" lead={odds < 50} />
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 text-[16px] font-semibold"><span className="grid h-8 w-8 place-items-center rounded-lg bg-gold/15 text-gold"><IconCoin size={18} /></span>What you earn</h2>
          <p className="mt-2 text-[13px] text-text-2">Every trade pays a 2% fee. Half goes to you the moment the trade happens.</p>
          <label className="mt-4 flex items-baseline justify-between text-[13px] text-text-2" htmlFor="vol">
            If your market trades <span className="num font-semibold text-text">{exampleVolume.toLocaleString()} tUSD</span>
          </label>
          <input id="vol" type="range" min={1000} max={250000} step={1000} value={exampleVolume}
            onChange={(e) => setExampleVolume(Number(e.target.value))} className="mt-2 w-full accent-[#ffc23d]" />
          <p className="mt-3 flex items-baseline justify-between rounded-xl bg-gold/10 px-3 py-2.5 text-[13px] text-text-2">
            you earn <span className="num text-[24px] font-bold text-gold">{tusd(earn)} tUSD</span>
          </p>
          <p className="mt-3 text-[12px] text-text-2">Your seed sits in the pool and comes back as shares after resolution; like any liquidity provider, you can end up with more or less than you put in.</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 text-[13px]">
          <h2 className="font-semibold">Good markets</h2>
          <ul className="mt-3 space-y-2 text-text-2">
            {['Have one clear answer that a public source will show.', 'Close before the answer is known.', 'Say what happens if the event is cancelled.'].map((t) => (
              <li key={t} className="flex gap-2.5"><span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-yes/15 text-[10px] text-yes">✓</span>{t}</li>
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
          done ? 'bg-yes text-[#03150d]' : 'bg-[linear-gradient(140deg,#3d8bff,#1f4fc2)] text-white shadow-[0_6px_18px_-6px_rgb(47_123_255/0.9)]')}>{done ? '✓' : n}</span>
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
      checked ? 'border-brand bg-brand-soft/60 shadow-[0_10px_24px_-14px_rgb(47_123_255/0.9)]' : 'border-border bg-bg/40 hover:border-border-hover')}>
      <input type="radio" className="sr-only" checked={checked} onChange={onChange} />
      <span aria-hidden className={clsx('grid h-10 w-10 shrink-0 place-items-center rounded-lg', checked ? 'bg-brand-strong text-white' : 'bg-elevated text-text-2')}>{icon}</span>
      <span>
        <span className="block text-[14px] font-semibold">{title}</span>
        <span className="block text-[13px] text-text-2">{text}</span>
      </span>
    </label>
  )
}

/** Header art: a market's price line rising, with what the creator earns from it. Uses the form's live odds. */
function CreateArt({ odds, earn, volume }: { odds: number; earn: string; volume: number }) {
  return (
    <div aria-hidden className="relative hidden h-full min-h-[260px] lg:block">
      <svg viewBox="0 0 480 280" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="ca-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3d7dff" stopOpacity=".35" /><stop offset="1" stopColor="#3d7dff" stopOpacity="0" /></linearGradient>
          <linearGradient id="ca-line" x1="0" x2="1"><stop offset="0" stopColor="#2563eb" stopOpacity=".3" /><stop offset=".7" stopColor="#5ea2ff" /><stop offset="1" stopColor="#9cdcff" /></linearGradient>
          <filter id="ca-glow"><feGaussianBlur stdDeviation="3.5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {Array.from({ length: 7 }, (_, i) => <line key={i} x1="0" x2="480" y1={20 + i * 40} y2={20 + i * 40} stroke="#6aa3ff" strokeOpacity=".07" />)}
        {[0.2, 0.3, 0.26, 0.4, 0.36, 0.5, 0.47, 0.6].map((h, i) => <rect key={i} x={40 + i * 52} y={260 - h * 220} width="24" height={h * 220} rx="4" fill="#3d7dff" opacity={0.06 + i * 0.02} />)}
        <path d="M20 230 L90 205 L150 215 L210 170 L270 180 L330 128 L390 138 L450 80 L450 280 L20 280Z" fill="url(#ca-area)" />
        <path d="M20 230 L90 205 L150 215 L210 170 L270 180 L330 128 L390 138 L450 80" fill="none" stroke="url(#ca-line)" strokeWidth="4" strokeLinejoin="round" filter="url(#ca-glow)" />
        <circle cx="450" cy="80" r="6" fill="#e8f2ff" filter="url(#ca-glow)" />
      </svg>
      <div className="absolute left-6 top-8 w-[230px] rounded-xl border border-border-hover/80 bg-card/90 p-3.5 backdrop-blur">
        <p className="text-[11px] font-semibold text-brand">Your market opens at</p>
        <div className="num mt-1.5 flex gap-3 text-[18px] font-bold"><span className="text-yes">YES {odds}%</span><span className="text-no">NO {100 - odds}%</span></div>
        <div className="mt-2 flex h-2 overflow-hidden rounded-full">
          <span className="bg-yes" style={{ width: `${odds}%` }} /><span className="flex-1 bg-no" />
        </div>
      </div>
      <div className="absolute bottom-8 right-6 rounded-xl border border-gold/40 bg-card/90 px-3.5 py-2.5 backdrop-blur">
        <p className="text-[11px] text-text-2">At {volume.toLocaleString()} tUSD traded you earn</p>
        <p className="num text-[20px] font-bold text-gold">{earn} tUSD</p>
      </div>
    </div>
  )
}
