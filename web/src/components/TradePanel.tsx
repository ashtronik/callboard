import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { useApp } from '../state'
import { callboard, priceYesBps, type Market } from '../lib/chain'
import { cents, toUnits, tusd } from '../lib/format'

type Position = { yes: bigint; no: bigint }

function hashOf(sent: { sendTransactionResponse?: { hash: string } }) {
  return sent.sendTransactionResponse?.hash
}

export function TradePanel({ m, position, onDone, compact = false, initialYes = true }: { m: Market; position: Position; onDone: () => void; compact?: boolean; initialYes?: boolean }) {
  const { run, busy, balance, now } = useApp()
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [yes, setYes] = useState(initialYes)
  const [amount, setAmount] = useState('25')
  const [quote, setQuote] = useState<{ out: bigint; after: number } | null>(null)
  const open = m.resolution.tag === 'Pending' && m.status.tag === 'Open' && Number(m.close_time) * 1000 > now
  const p = priceYesBps(m)
  const held = yes ? position.yes : position.no

  useEffect(() => {
    let alive = true
    const units = (() => { try { return toUnits(amount) } catch { return 0n } })()
    if (units <= 0n) { setQuote(null); return }
    const t = setTimeout(async () => {
      try {
        const cb = callboard()
        const r = side === 'buy'
          ? (await cb.quote_buy({ id: m.id, yes, amount: units })).result
          : (await cb.quote_sell({ id: m.id, yes, shares: units })).result
        if (alive) setQuote({ out: r[0], after: Number(r[1]) })
      } catch { if (alive) setQuote(null) }
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [amount, side, yes, m.id, m.pool_yes, m.pool_no])

  const submit = async () => {
    const units = toUnits(amount)
    if (!quote) return
    const minOut = (quote.out * 98n) / 100n // 2% slippage allowance
    if (side === 'buy') {
      await run('Placing your order', `Bought ${tusd(quote.out)} ${yes ? 'Yes' : 'No'} shares.`, async (w) => {
        const sent = await (await callboard(w).buy({ trader: w.publicKey, id: m.id, yes, amount: units, min_shares: minOut })).signAndSend()
        return { result: sent.result, hash: hashOf(sent) }
      })
    } else {
      await run('Selling your shares', `Sold for ${tusd(quote.out)} tUSD.`, async (w) => {
        const sent = await (await callboard(w).sell({ trader: w.publicKey, id: m.id, yes, shares: units, min_out: minOut })).signAndSend()
        return { result: sent.result, hash: hashOf(sent) }
      })
    }
    onDone()
  }

  if (!open) return null
  const avg = side === 'buy' && quote && quote.out > 0n ? Number(toUnits(amount)) / Number(quote.out) : null
  return (
    <div className={clsx('rounded-xl bg-paper', compact ? '' : 'p-4 ring-1 ring-line')}>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-chalk p-1" role="tablist" aria-label="Buy or sell">
        {(['buy', 'sell'] as const).map((s) => (
          <button key={s} role="tab" aria-selected={side === s} onClick={() => setSide(s)}
            className={clsx('rounded-md py-1.5 text-sm font-semibold capitalize', side === s ? 'bg-paper shadow-sm' : 'text-ink-soft')}>{s}</button>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <button onClick={() => setYes(true)} aria-pressed={yes}
          className={clsx('rounded-lg py-3 text-sm font-semibold ring-1 transition-colors', yes ? 'bg-yes text-paper ring-yes' : 'bg-yes-soft text-yes ring-transparent')}>
          Yes {cents(p)}¢
        </button>
        <button onClick={() => setYes(false)} aria-pressed={!yes}
          className={clsx('rounded-lg py-3 text-sm font-semibold ring-1 transition-colors', !yes ? 'bg-no text-paper ring-no' : 'bg-no-soft text-no ring-transparent')}>
          No {100 - cents(p)}¢
        </button>
      </div>
      <label className="block text-sm font-medium" htmlFor="amt">{side === 'buy' ? 'Amount (tUSD)' : 'Shares to sell'}</label>
      <div className="mt-1 flex gap-2">
        <input id="amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
          className="num w-full rounded-md bg-chalk px-3 py-2 text-lg font-semibold ring-1 ring-line" />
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
      <button onClick={submit} disabled={!!busy || !quote || quote.out <= 0n}
        className={clsx('mt-4 w-full rounded-lg py-3 text-sm font-semibold text-paper disabled:opacity-50', yes ? 'bg-yes' : 'bg-no')}>
        {side === 'buy' ? `Buy ${yes ? 'Yes' : 'No'}` : `Sell ${yes ? 'Yes' : 'No'}`}
      </button>
      {balance !== null && side === 'buy' && <p className="mt-2 text-center text-xs text-ink-soft">Balance: {tusd(balance)} tUSD</p>}
    </div>
  )
}

