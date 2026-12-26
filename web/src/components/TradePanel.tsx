import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { useApp } from '../state'
import { callboard, priceYesBps, type Market } from '../lib/chain'
import { cents, toUnits, tusdDown } from '../lib/format'

type Position = { yes: bigint; no: bigint }

/** `sellRequest` switches the panel to selling a held side (e.g. from the position card); `n` makes each request new. */
export function TradePanel({ m, position, onDone, compact = false, initialYes = true, initialAmount = '25', sellRequest }: { m: Market; position: Position; onDone: () => void; compact?: boolean; initialYes?: boolean; initialAmount?: string; sellRequest?: { yes: boolean; n: number } | null }) {
  const { run, busy, balance, now, faucet, tradingWith } = useApp()
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [yes, setYes] = useState(initialYes)
  const [amount, setAmountRaw] = useState(initialAmount)
  // "Max" sells exactly what is held; the box shows it rounded down so it never claims more than you own.
  const [maxMode, setMaxMode] = useState(false)
  const setAmount = (v: string) => { setMaxMode(false); setAmountRaw(v) }
  const floor2 = (u: bigint) => (Number(u - (u % 100_000n)) / 1e7).toFixed(2)
  const sellAll = (h: bigint) => { setAmountRaw(floor2(h)); setMaxMode(true) }
  const [failed, setFailed] = useState('')
  const [quoted, setQuoted] = useState<{ key: string; out: bigint; after: number } | null>(null)
  const key = `${side}|${yes}|${amount}|${maxMode}`
  // Show a quote only if it was made for exactly what is typed now (no stale numbers while a new one loads).
  const quote = quoted && quoted.key === key ? quoted : null
  const open = m.resolution.tag === 'Pending' && m.status.tag === 'Open' && Number(m.close_time) * 1000 > now
  const p = priceYesBps(m)
  const held = yes ? position.yes : position.no

  useEffect(() => {
    if (!sellRequest) return
    const h = sellRequest.yes ? position.yes : position.no
    setSide('sell'); setYes(sellRequest.yes); sellAll(h)
    // Only a new request should switch the panel, not position refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sellRequest?.n])

  useEffect(() => {
    let alive = true
    const units = maxMode && side === 'sell' ? held : (() => { try { return toUnits(amount) } catch { return 0n } })()
    if (units <= 0n) return
    const t = setTimeout(async () => {
      try {
        const cb = callboard()
        const r = side === 'buy'
          ? (await cb.quote_buy({ id: m.id, yes, amount: units })).result
          : (await cb.quote_sell({ id: m.id, yes, shares: units })).result
        if (alive) setQuoted({ key: `${side}|${yes}|${amount}|${maxMode}`, out: r[0], after: Number(r[1]) })
        if (alive) setFailed('')
      } catch { if (alive) { setQuoted(null); setFailed(`${side}|${yes}|${amount}|${maxMode}`) } }
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [amount, maxMode, held, side, yes, m.id, m.pool_yes, m.pool_no])

  const submit = async () => {
    const units = maxMode && side === 'sell' ? held : toUnits(amount)
    if (!quote) return
    const minOut = (quote.out * 98n) / 100n // 2% slippage allowance
    const done = side === 'buy'
      ? await run('Placing your order', (got) => `Bought ${tusdDown(BigInt(got as string | bigint))} ${yes ? 'Yes' : 'No'} shares.`, 'buy', { id: m.id, yes, amount: units, min_shares: minOut })
      : await run('Selling your shares', (got) => `Sold for ${tusdDown(BigInt(got as string | bigint))} tUSD.`, 'sell', { id: m.id, yes, shares: units, min_out: minOut })
    // After a refusal the form stays as it was, to try again.
    if (done !== undefined) onDone()
  }

  if (!open) return null
  const units = maxMode && side === 'sell' ? held : (() => { try { return toUnits(amount) } catch { return 0n } })()
  const short = side === 'sell' ? units > held : balance !== null && units > balance
  const pickSide = (s: 'buy' | 'sell') => {
    setSide(s)
    if (s === 'sell') {
      // Sell what you own: if only one side is held, that side is chosen for you.
      const y = position.yes > 0n && (position.no === 0n || yes) ? true : position.no > 0n ? false : yes
      setYes(y); sellAll(y ? position.yes : position.no)
    }
  }
  const avg = side === 'buy' && quote && quote.out > 0n ? Number(toUnits(amount)) / Number(quote.out) : null
  return (
    <div data-trade-panel={compact ? undefined : ''} className={clsx('rounded-xl bg-paper', compact ? '' : 'border border-border p-5 md:p-4')}>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-elevated p-1" role="tablist" aria-label="Buy or sell">
        {(['buy', 'sell'] as const).map((s) => (
          <button key={s} role="tab" aria-selected={side === s} onClick={() => pickSide(s)}
            className={clsx('h-9 cursor-pointer rounded-md text-sm font-semibold', side === s ? 'bg-surface text-text shadow-sm' : 'text-text-2 hover:text-text')}>{s === 'buy' ? 'Buy' : 'Sell'}</button>
        ))}
      </div>
      {side === 'buy' ? (
        <div className="mb-4 grid grid-cols-2 gap-2">
          <button onClick={() => setYes(true)} aria-pressed={yes}
            className={clsx('cursor-pointer rounded-xl py-3 text-sm font-bold ring-2 ring-inset transition-[background-color,box-shadow,transform] active:scale-[.98]', yes ? 'bg-yes text-on-yes ring-transparent' : 'bg-yes-soft text-yes ring-yes hover:bg-yes/15')}>
            Yes {cents(p)}¢ <span className="font-normal">· {cents(p)}%</span>
          </button>
          <button onClick={() => setYes(false)} aria-pressed={!yes}
            className={clsx('cursor-pointer rounded-xl py-3 text-sm font-bold ring-2 ring-inset transition-[background-color,box-shadow,transform] active:scale-[.98]', !yes ? 'bg-no text-on-no ring-transparent' : 'bg-no-soft text-no ring-no hover:bg-no/15')}>
            No {100 - cents(p)}¢ <span className="font-normal">· {100 - cents(p)}%</span>
          </button>
        </div>
      ) : position.yes === 0n && position.no === 0n ? (
        <p className="rounded-lg bg-surface px-4 py-6 text-center text-sm text-text-2 ring-1 ring-border">You don’t own shares in this market yet. Buy first, then sell them here any time before it closes.</p>
      ) : (
        <fieldset className="mb-4">
          <legend className="mb-2 text-sm font-medium">Your shares</legend>
          <div className="space-y-2">
            {([true, false] as const).filter((y) => (y ? position.yes : position.no) > 0n).map((y) => {
              const h = y ? position.yes : position.no
              const both = position.yes > 0n && position.no > 0n
              const on = yes === y
              const inner = (
                <>
                  <span className={clsx('rounded-md px-2 py-0.5 text-[12px] font-bold', y ? 'bg-yes text-on-yes' : 'bg-no text-on-no')}>{y ? 'Yes' : 'No'}</span>
                  <span className="num flex-1 text-left text-[15px] font-semibold">{tusdDown(h)} shares</span>
                  <span className="num text-[12px] text-text-2">{y ? cents(p) : 100 - cents(p)}¢ each</span>
                </>
              )
              return both ? (
                <button key={String(y)} type="button" onClick={() => { setYes(y); sellAll(h) }} aria-pressed={on}
                  className={clsx('flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-inset transition-colors', on ? 'bg-elevated ring-brand' : 'bg-surface ring-border hover:ring-border-hover')}>
                  <span aria-hidden className={clsx('grid h-4 w-4 place-items-center rounded-full border', on ? 'border-brand' : 'border-border-hover')}>{on && <span className="h-2 w-2 rounded-full bg-brand" />}</span>
                  {inner}
                </button>
              ) : (
                <div key={String(y)} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2.5 ring-1 ring-inset ring-border">{inner}</div>
              )
            })}
          </div>
        </fieldset>
      )}
      {(side === 'buy' || held > 0n) && (<>
      <label className="block text-sm font-medium" htmlFor="amt">{side === 'buy' ? 'Amount (tUSD)' : 'Shares to sell'}</label>
      <div className="mt-1 flex gap-2">
        <input id="amt" inputMode="decimal" value={amount} onChange={(e) => { const v = e.target.value.replace(/[^0-9.]/g, ''); if (/^\d{0,9}(\.\d{0,7})?$/.test(v)) setAmount(v) }}
          className="num min-w-0 flex-1 rounded-md bg-surface px-3 py-2 text-lg font-semibold ring-1 ring-border focus:outline-none focus:ring-2 focus:ring-brand" />
        {side === 'buy'
          ? [10, 50, 100].map((v) => <button key={v} onClick={() => setAmount(String(v))} className="min-w-10 cursor-pointer rounded-md px-2 text-sm text-text-2 ring-1 ring-border hover:text-text">{v}</button>)
          : <button onClick={() => sellAll(held)} aria-pressed={maxMode} className={clsx('cursor-pointer rounded-md px-3 text-sm font-semibold ring-1 transition-colors', maxMode ? 'bg-brand/15 text-brand ring-brand/50' : 'text-text-2 ring-border hover:text-text')}>Max</button>}
      </div>
      {side === 'sell' && (
        <div className="mt-3">
          <input type="range" min={0} max={100} step={1} aria-label="Share of your shares to sell"
            value={maxMode ? 100 : held > 0n ? Math.min(100, Math.round((Number(units) / Number(held)) * 100)) : 0}
            onChange={(e) => { const v = Number(e.target.value); if (v >= 100) sellAll(held); else setAmount(floor2((held * BigInt(v)) / 100n)) }}
            className="w-full accent-[#2563eb] h-9" />
          <div className="mt-1 flex justify-between text-[12px] text-text-2">
            {[25, 50, 75].map((v) => <button key={v} type="button" onClick={() => setAmount(floor2((held * BigInt(v)) / 100n))} className="h-9 min-w-10 cursor-pointer rounded hover:bg-elevated hover:text-text">{v}%</button>)}
            <button type="button" onClick={() => sellAll(held)} className="h-9 min-w-10 cursor-pointer rounded hover:bg-elevated hover:text-text">All</button>
          </div>
        </div>
      )}
      <dl className="mt-4 space-y-1 text-sm">
        {side === 'buy' ? (
          <>
            <div className="flex justify-between"><dt className="text-text-2">Shares you get</dt><dd className="num font-semibold">{quote ? tusdDown(quote.out) : '–'}</dd></div>
            <div className="flex justify-between"><dt className="text-text-2">Average price</dt><dd className="num">{avg ? `${(avg * 100).toFixed(1)}¢` : '–'}</dd></div>
            <div className="flex justify-between"><dt className="text-text-2">Payout if {yes ? 'Yes' : 'No'}</dt><dd className="num font-semibold text-yes">{quote ? `${tusdDown(quote.out)} tUSD` : '–'}</dd></div>
          </>
        ) : (
          <>
            <div className="flex justify-between"><dt className="text-text-2">You receive</dt><dd className="num font-semibold">{quote ? `${tusdDown(quote.out)} tUSD` : '–'}</dd></div>
          </>
        )}
        <div className="flex justify-between"><dt className="text-text-2">Yes price after</dt><dd className="num">{quote ? `${cents(quote.after)}¢` : '–'}</dd></div>
        <div className="flex justify-between"><dt className="text-text-2">Fee</dt><dd>2%, half goes to the creator</dd></div>
      </dl>
      <button onClick={submit} disabled={!!busy || !quote || quote.out <= 0n || short}
        className={clsx('mt-4 w-full cursor-pointer rounded-xl py-3.5 text-[15px] font-bold transition-[filter,transform] active:scale-[.98] disabled:opacity-50', yes ? 'bg-yes text-on-yes hover:brightness-95' : 'bg-no text-on-no hover:brightness-95')}>
        {side === 'buy' ? `Buy ${yes ? 'Yes' : 'No'}` : `Sell ${yes ? 'Yes' : 'No'} shares`}
      </button>
      </>)}
      {!short && failed === key && (side === 'buy' || held > 0n) && <p className="mt-2 text-center text-[13px] text-text-2" role="status">No price for this amount right now. Change it, or try again in a moment.</p>}
      {short && <p className="mt-2 text-center text-xs text-no" role="alert">{side === 'sell' ? `You hold ${floor2(held)} ${yes ? 'Yes' : 'No'} shares.` : 'Not enough tUSD.'}</p>}
      {short && side === 'buy' && tradingWith !== 'app' && (
        <button type="button" onClick={() => faucet()} disabled={!!busy} className="mx-auto mt-2 block h-9 cursor-pointer rounded-md bg-brand-strong px-3 text-[13px] font-semibold text-white disabled:opacity-50">Get 1,000 tUSD</button>
      )}
      {balance !== null && side === 'buy' && <p className="mt-2 text-center text-xs text-text-2">Balance: {tusdDown(balance)} tUSD</p>}
    </div>
  )
}

