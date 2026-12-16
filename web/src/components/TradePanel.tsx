import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { useApp } from '../state'
import { callboard, priceYesBps, type Market } from '../lib/chain'
import { cents, toUnits, tusd } from '../lib/format'

type Position = { yes: bigint; no: bigint }

/** `sellRequest` switches the panel to selling a held side (e.g. from the position card); `n` makes each request new. */
export function TradePanel({ m, position, onDone, compact = false, initialYes = true, sellRequest }: { m: Market; position: Position; onDone: () => void; compact?: boolean; initialYes?: boolean; sellRequest?: { yes: boolean; n: number } | null }) {
  const { run, busy, balance, now } = useApp()
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [yes, setYes] = useState(initialYes)
  const [amount, setAmount] = useState('25')
  const [quoted, setQuoted] = useState<{ key: string; out: bigint; after: number } | null>(null)
  const key = `${side}|${yes}|${amount}`
  // Show a quote only if it was made for exactly what is typed now (no stale numbers while a new one loads).
  const quote = quoted && quoted.key === key ? quoted : null
  const open = m.resolution.tag === 'Pending' && m.status.tag === 'Open' && Number(m.close_time) * 1000 > now
  const p = priceYesBps(m)
  const held = yes ? position.yes : position.no

  useEffect(() => {
    if (!sellRequest) return
    const h = sellRequest.yes ? position.yes : position.no
    setSide('sell'); setYes(sellRequest.yes); setAmount((Number(h) / 1e7).toFixed(2))
    // Only a new request should switch the panel, not position refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sellRequest?.n])

  useEffect(() => {
    let alive = true
    const units = (() => { try { return toUnits(amount) } catch { return 0n } })()
    if (units <= 0n) return
    const t = setTimeout(async () => {
      try {
        const cb = callboard()
        const r = side === 'buy'
          ? (await cb.quote_buy({ id: m.id, yes, amount: units })).result
          : (await cb.quote_sell({ id: m.id, yes, shares: units })).result
        if (alive) setQuoted({ key: `${side}|${yes}|${amount}`, out: r[0], after: Number(r[1]) })
      } catch { if (alive) setQuoted(null) }
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [amount, side, yes, m.id, m.pool_yes, m.pool_no])

  const submit = async () => {
    const units = toUnits(amount)
    if (!quote) return
    const minOut = (quote.out * 98n) / 100n // 2% slippage allowance
    if (side === 'buy') {
      await run('Placing your order', `Bought ${tusd(quote.out)} ${yes ? 'Yes' : 'No'} shares.`, 'buy', { id: m.id, yes, amount: units, min_shares: minOut })
    } else {
      await run('Selling your shares', `Sold for ${tusd(quote.out)} tUSD.`, 'sell', { id: m.id, yes, shares: units, min_out: minOut })
    }
    onDone()
  }

  if (!open) return null
  const units = (() => { try { return toUnits(amount) } catch { return 0n } })()
  const short = side === 'sell' ? units > held : balance !== null && units > balance
  const pickSide = (s: 'buy' | 'sell') => {
    setSide(s)
    if (s === 'sell') setAmount((Number(held) / 1e7).toFixed(2))
  }
  const avg = side === 'buy' && quote && quote.out > 0n ? Number(toUnits(amount)) / Number(quote.out) : null
  return (
    <div data-trade-panel={compact ? undefined : ''} className={clsx('rounded-xl bg-paper', compact ? '' : 'p-4 ring-1 ring-line')}>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-elevated p-1" role="tablist" aria-label="Buy or sell">
        {(['buy', 'sell'] as const).map((s) => (
          <button key={s} role="tab" aria-selected={side === s} onClick={() => pickSide(s)}
            className={clsx('rounded-md py-1.5 text-sm font-semibold capitalize', side === s ? 'bg-surface text-text shadow-sm' : 'text-ink-soft hover:text-text')}>{s}</button>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <button onClick={() => setYes(true)} aria-pressed={yes}
          className={clsx('cursor-pointer rounded-xl py-3 text-sm font-bold ring-2 ring-inset transition-[background-color,box-shadow,transform] active:scale-[.98]', yes ? 'bg-yes text-on-yes ring-white/70 shadow-[0_8px_24px_-8px_rgb(24_236_117/0.9)]' : 'bg-yes/15 text-yes ring-yes hover:bg-yes/25')}>
          Yes {cents(p)}¢ <span className="font-normal opacity-80">· {cents(p)}%</span>
        </button>
        <button onClick={() => setYes(false)} aria-pressed={!yes}
          className={clsx('cursor-pointer rounded-xl py-3 text-sm font-bold ring-2 ring-inset transition-[background-color,box-shadow,transform] active:scale-[.98]', !yes ? 'bg-no text-on-no ring-white/70 shadow-[0_8px_24px_-8px_rgb(255_46_72/0.9)]' : 'bg-no/15 text-no ring-no hover:bg-no/25')}>
          No {100 - cents(p)}¢ <span className="font-normal opacity-80">· {100 - cents(p)}%</span>
        </button>
      </div>
      <label className="block text-sm font-medium" htmlFor="amt">{side === 'buy' ? 'Amount (tUSD)' : 'Shares to sell'}</label>
      <div className="mt-1 flex gap-2">
        <input id="amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
          className="num w-full rounded-md bg-surface px-3 py-2 text-lg font-semibold ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-brand" />
        {side === 'buy'
          ? [10, 50, 100].map((v) => <button key={v} onClick={() => setAmount(String(v))} className="rounded-md px-2 text-sm text-ink-soft ring-1 ring-line hover:text-ink">{v}</button>)
          : <button onClick={() => setAmount((Number(held) / 1e7).toFixed(2))} className="rounded-md px-2 text-sm text-ink-soft ring-1 ring-line hover:text-ink">Max</button>}
      </div>
      <dl className="mt-4 space-y-1 text-sm">
        {side === 'buy' ? (
          <>
            <div className="flex justify-between"><dt className="text-ink-soft">Shares you get</dt><dd className="num font-semibold">{quote ? tusd(quote.out) : '–'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Average price</dt><dd className="num">{avg ? `${(avg * 100).toFixed(1)}¢` : '–'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Payout if {yes ? 'Yes' : 'No'}</dt><dd className="num font-semibold text-yes">{quote ? `${tusd(quote.out)} tUSD` : '–'}</dd></div>
          </>
        ) : (
          <>
            <div className="flex justify-between"><dt className="text-ink-soft">You hold</dt><dd className="num">{tusd(held)} {yes ? 'Yes' : 'No'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">You receive</dt><dd className="num font-semibold">{quote ? `${tusd(quote.out)} tUSD` : '–'}</dd></div>
          </>
        )}
        <div className="flex justify-between"><dt className="text-ink-soft">Yes price after</dt><dd className="num">{quote ? `${cents(quote.after)}¢` : '–'}</dd></div>
        <div className="flex justify-between text-xs text-ink-soft"><dt>Fee</dt><dd>2%, half goes to the creator</dd></div>
      </dl>
      <button onClick={submit} disabled={!!busy || !quote || quote.out <= 0n || short}
        className={clsx('mt-4 w-full cursor-pointer rounded-xl py-3.5 text-[15px] font-bold transition-[filter,transform] active:scale-[.98] disabled:opacity-50', yes ? 'bg-yes text-on-yes shadow-[0_10px_28px_-10px_rgb(24_236_117/0.95)] hover:brightness-110' : 'bg-no text-on-no shadow-[0_10px_28px_-10px_rgb(255_46_72/0.95)] hover:brightness-110')}>
        {side === 'buy' ? `Buy ${yes ? 'Yes' : 'No'}` : `Sell ${yes ? 'Yes' : 'No'}`}
      </button>
      {short && <p className="mt-2 text-center text-xs text-no" role="alert">{side === 'sell' ? `You hold ${tusd(held)} ${yes ? 'Yes' : 'No'} shares.` : 'Not enough tUSD.'}</p>}
      {balance !== null && side === 'buy' && <p className="mt-2 text-center text-xs text-ink-soft">Balance: {tusd(balance)} tUSD</p>}
    </div>
  )
}

