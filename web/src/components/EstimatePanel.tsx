import { useEffect, useState } from 'react'
import clsx from 'clsx'
import type { Market } from '../lib/chain'
import { priceYesBps } from '../lib/chain'

interface Snapshot { m: string; t: number; o: string; p: Record<string, number>; mp?: Record<string, number>; bp?: Record<string, number>; bn?: number; s?: number; v?: number }
interface Current {
  method: string; probability: number; asOf: number; outcomes: Record<string, number>
  signals: { label: string; value: string }[]; sources: { name: string; url: string }[]; note?: string
}
interface EstimateData { outcome: string; labels: Record<string, string>; opening: Snapshot | null; current: Current | null; reason?: string }

const METHOD: Record<string, string> = {
  'football-elo-poisson': 'Statistical model: Elo ratings + Poisson goals',
  'football-elo-poisson+bookmakers': 'Statistical model + bookmaker consensus',
  'basketball-elo': 'Statistical model: Elo ratings',
  'basketball-elo+bookmakers': 'Statistical model + bookmaker consensus',
  'price-lognormal': 'Volatility model (lognormal)',
  'curated-evidence': 'Researched evidence',
}

const pct = (x: number) => `${Math.round(x * 100)}%`
const day = (t: number) => new Date(t * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

/**
 * Callboard's estimate next to the live market price, with the evidence. The
 * estimate explains where the opening price came from; trading sets the price.
 */
/** Keyed by market id by the parent, so a new market starts from a fresh state. */
export function EstimatePanel({ m }: { m: Market }) {
  const [data, setData] = useState<EstimateData | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let live = true
    fetch(`/api/estimate?id=${m.id}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: EstimateData) => { if (live) setData(d) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [m.id])

  const market = Number(priceYesBps(m)) / 10_000
  if (failed) return null
  if (!data) {
    return <section aria-label="Callboard estimate" className="rounded-xl border border-border bg-card p-4"><div className="h-16 animate-pulse rounded bg-elevated" /></section>
  }
  const c = data.current
  const opening = data.opening?.p?.[data.outcome]
  const subject = data.outcome === 'yes' ? 'YES' : data.labels[data.outcome]
  const signals = c?.signals ?? []
  const shown = open ? signals : signals.slice(0, 4)

  return (
    <section aria-label="Callboard estimate" className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-4 p-4">
        <div className="min-w-0">
          <h2 className="font-semibold">Callboard estimate</h2>
          <p className="mt-0.5 text-[13px] text-text-2">{c ? METHOD[c.method] ?? c.method : 'No model for this market'}</p>
        </div>
        <dl className="flex gap-6 text-right">
          {c && (
            <div>
              <dt className="text-[12px] text-text-2">Estimate for {subject}</dt>
              <dd className="num text-[24px] font-bold leading-tight text-brand">{pct(c.probability)}</dd>
            </div>
          )}
          <div>
            <dt className="text-[12px] text-text-2">Market price now</dt>
            <dd className="num text-[24px] font-bold leading-tight">{pct(market)}</dd>
          </div>
        </dl>
      </div>

      {!c && data.reason && <p className="border-t border-border px-4 py-3 text-[13px] text-text-2">{data.reason}</p>}

      {c && signals.length > 0 && (
        <div className="border-t border-border px-4 py-3">
          <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-text-2">Key signals</h3>
          <dl className="space-y-2 text-[13px]">
            {shown.map((s) => (
              <div key={s.label} className="grid gap-x-4 sm:grid-cols-[200px_1fr]">
                <dt className="text-text-2">{s.label}</dt>
                <dd className="num min-w-0 break-words">{s.value}</dd>
              </div>
            ))}
          </dl>
          {signals.length > 4 && (
            <button type="button" onClick={() => setOpen(!open)} className="mt-2 text-[13px] font-medium text-brand hover:underline">
              {open ? 'Show fewer signals' : `Show all ${signals.length} signals and sources`}
            </button>
          )}
          {open && (
            <div className="mt-3 space-y-1 text-[12px] text-text-2">
              {c.sources.map((s) => (
                <p key={s.name}>Source: {s.url ? <a className="underline hover:text-text" href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}</p>
              ))}
              {c.note && <p>{c.note}</p>}
            </div>
          )}
        </div>
      )}

      <div className={clsx('border-t border-border px-4 py-3 text-[12px] text-text-2')}>
        {opening !== undefined
          ? <>Opened at <span className="num font-medium text-text">{pct(opening)}</span> on {day(data.opening!.t)} from this estimate (recorded on chain){data.opening!.bn ? `, with ${data.opening!.bn} bookmakers in the blend` : ''}. Since then, trading sets the price.</>
          : <>The market price comes from trading, not from this estimate. {c ? 'This estimate is computed from the sources above and may differ from the price the market opened at.' : ''}</>}
        {' '}Estimates can be wrong; they are evidence, not a promise.
      </div>
    </section>
  )
}
