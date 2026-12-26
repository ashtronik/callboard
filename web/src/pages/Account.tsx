import { displayQuestion } from '../lib/groups'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { useApp, type TradingWith } from '../state'
import { balanceOf, fetchTrades, txLink, type TradeEvent } from '../lib/chain'
import { externalNetwork } from '../lib/externalWallet'
import { config } from '../lib/config'
import { shortAddr, tusd, tusdDown } from '../lib/format'
import { PageTitle, buttonPrimary } from '../components/ui'

function Address({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="inline-flex items-center gap-2">
      <a className="num font-mono text-sm underline-offset-2 hover:underline" href={`${config.explorer}/account/${value}`} target="_blank" rel="noreferrer">{shortAddr(value)}</a>
      <button type="button" className="text-xs text-ink-soft hover:text-ink"
        onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  )
}

function WalletRow({ title, detail, address, balance, active, onUse, actions }: {
  title: string; detail: string; address: string; balance: bigint | null; active: boolean; onUse?: () => void; actions?: React.ReactNode
}) {
  return (
    <div className={clsx('flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between', active ? 'border-brand bg-surface' : 'border-line bg-surface')}>
      <div className="min-w-0">
        <p className="font-semibold">{title} {active && <span className="ml-2 rounded bg-yes px-1.5 py-0.5 text-xs font-bold text-on-yes">Trading</span>}</p>
        <p className="text-sm text-ink-soft">{detail}</p>
        <p className="mt-1"><Address value={address} /></p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="num text-lg font-semibold">{balance === null ? '…' : tusdDown(balance)} <span className="text-sm font-normal text-ink-soft">tUSD</span></span>
        {onUse && !active && <button onClick={onUse} className="rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:border-ink-soft">Trade with this</button>}
        {actions}
      </div>
    </div>
  )
}

export function Account() {
  const {
    me, meLoading, external, guest, tradingWith, setTradingWith, markets, busy,
    openSignIn, signOut, connectWallet, disconnectWallet, linkWallet, unlinkWallet, faucet,
  } = useApp()
  const [balances, setBalances] = useState<Record<string, bigint>>({})
  const [network, setNetwork] = useState<string | null>(null)
  const [activity, setActivity] = useState<TradeEvent[] | null>(null)

  const addresses = useMemo(() => [me?.appWallet, external?.address, guest?.publicKey, ...(me?.externalWallets ?? [])]
    .filter((a): a is string => !!a).filter((a, i, all) => all.indexOf(a) === i), [me, external, guest])

  useEffect(() => {
    let alive = true
    Promise.all(addresses.map(async (a) => [a, await balanceOf(a).catch(() => 0n)] as const))
      .then((xs) => { if (alive) setBalances(Object.fromEntries(xs)) })
    return () => { alive = false }
  }, [addresses, busy])

  useEffect(() => { if (external) externalNetwork().then(setNetwork) }, [external])

  useEffect(() => {
    if (!markets?.length || !addresses.length) return
    let alive = true
    const since = Math.min(...markets.map((m) => Number(m.created_at)))
    fetchTrades(undefined, since).then((t) => { if (alive) setActivity(t.filter((x) => addresses.includes(x.trader)).reverse().slice(0, 30)) })
      .catch(() => { if (alive) setActivity([]) })
    return () => { alive = false }
  }, [markets, addresses])

  const question = (id: bigint) => { const m = markets?.find((x) => x.id === id); return m ? displayQuestion(m) : `Market #${id}` }
  const linked = new Set(me?.externalWallets ?? [])
  const use = (t: TradingWith) => () => setTradingWith(t)

  if (meLoading) return <div className="mx-auto max-w-3xl px-4 py-10"><div className="h-40 animate-pulse rounded-xl border border-border bg-card" /></div>

  return (
    <div className="page-in mx-auto max-w-3xl space-y-8 px-4 py-10">
      <PageTitle title="Account" />

      <section aria-labelledby="profile" className="rounded-xl border border-line bg-paper p-5">
        <h2 id="profile" className="mb-3 text-lg font-semibold">Profile</h2>
        {me ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              {me.user.picture ? <img src={me.user.picture} alt="" className="h-12 w-12 rounded-full" referrerPolicy="no-referrer" /> : <span className="grid h-12 w-12 place-items-center rounded-full bg-chalk font-semibold">{me.user.name[0]}</span>}
              <div>
                <p className="font-semibold">{me.user.name}</p>
                <p className="break-all text-sm text-ink-soft">{me.user.email} · {me.user.provider === 'dev' ? 'Local test account' : 'Signed in with Google'}</p>
                <p className="text-xs text-ink-soft">Member since {new Date(me.createdAt * 1000).toLocaleDateString()}</p>
              </div>
            </div>
            <button onClick={signOut} className="rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:border-ink-soft">Sign out</button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink-soft">You are not signed in. A Callboard account keeps your balance, positions and linked wallets across devices.</p>
            <button onClick={openSignIn} className={buttonPrimary}>Sign in</button>
          </div>
        )}
      </section>

      <section aria-labelledby="wallets" className="space-y-3">
        <h2 id="wallets" className="text-lg font-semibold">Wallets</h2>
        {me && (
          <WalletRow title="Callboard app wallet" active={tradingWith === 'app'} onUse={use('app')} address={me.appWallet} balance={balances[me.appWallet] ?? null}
            detail="Operated by Callboard for your account on Stellar testnet (custodial). Trades are signed by our server after you click." />
        )}
        {external ? (
          <WalletRow title="Connected wallet" active={tradingWith === 'external'} onUse={use('external')} address={external.address} balance={balances[external.address] ?? null}
            detail={network && network !== config.networkPassphrase ? 'Your wallet is not on Testnet. Switch it to Testnet to trade.' : 'Self-custody: you approve every trade in your wallet.'}
            actions={<>
              {tradingWith === 'external' && <button onClick={() => faucet()} disabled={!!busy} className="rounded-md bg-yes px-3 py-1.5 text-sm font-semibold text-on-yes disabled:opacity-50">Get 1,000 tUSD</button>}
              {me && !linked.has(external.address) && <button onClick={linkWallet} disabled={!!busy} className="rounded-md bg-brand-strong px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Link to account</button>}
              <button onClick={disconnectWallet} className="rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:border-ink-soft">Disconnect</button>
            </>} />
        ) : (
          <div className="flex flex-col gap-3 rounded-xl border border-dashed border-line p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink-soft">Connect Varial (Freighter), xBull, Albedo, Lobstr, Hana or another Stellar wallet to trade with your own keys.</p>
            <button onClick={connectWallet} className="whitespace-nowrap rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:border-ink-soft">Connect wallet</button>
          </div>
        )}
        {me && me.externalWallets.length > 0 && (
          <div className="rounded-xl border border-line p-4">
            <p className="mb-2 text-sm font-semibold">Linked to your account</p>
            <ul className="space-y-2">
              {me.externalWallets.map((w) => (
                <li key={w} className="flex items-center justify-between gap-3 text-sm">
                  <Address value={w} />
                  <span className="num text-ink-soft">{balances[w] === undefined ? '…' : `${tusdDown(balances[w])} tUSD`}</span>
                  <button onClick={() => unlinkWallet(w)} disabled={!!busy} className="text-xs text-no hover:underline disabled:opacity-50">Unlink</button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-ink-soft">Linking proves you control the wallet (you sign a one-time message that can never be submitted). A wallet can belong to one Callboard account.</p>
          </div>
        )}
        {guest && (
          <WalletRow title="Guest wallet" active={tradingWith === 'guest'} onUse={use('guest')} address={guest.publicKey} balance={balances[guest.publicKey] ?? null}
            detail="Kept in this browser only. Clearing site data removes it."
            actions={tradingWith === 'guest' ? <button onClick={() => faucet()} disabled={!!busy} className="rounded-md bg-yes px-3 py-1.5 text-sm font-semibold text-on-yes disabled:opacity-50">Get 1,000 tUSD</button> : undefined} />
        )}
      </section>

      <section aria-labelledby="activity" className="rounded-xl border border-line bg-paper">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="activity" className="font-semibold">Activity</h2>
          <Link to="/portfolio" className="text-sm font-medium hover:underline">Portfolio</Link>
        </div>
        {activity === null ? <p className="p-5 text-sm text-ink-soft">{addresses.length ? 'Loading…' : 'Sign in or connect a wallet to see activity.'}</p>
          : activity.length === 0 ? <p className="p-5 text-sm text-ink-soft">No trades yet in the last 7 days.</p> : (
            <ul className="divide-y divide-line">
              {activity.map((t) => (
                <li key={t.txHash + t.shares} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-5 py-3 text-sm sm:grid-cols-[88px_1fr_auto_auto] sm:items-center">
                  <span className={clsx('font-semibold', t.yes ? 'text-yes' : 'text-no')}>{t.buy ? 'Bought' : 'Sold'} {t.yes ? 'Yes' : 'No'}</span>
                  <span className="num text-right font-medium sm:order-3">{tusd(t.amount)} tUSD</span>
                  <Link to={`/m/${t.id}`} className="min-w-0 truncate text-text-2 hover:underline sm:order-2 sm:text-text">{question(t.id)}</Link>
                  <a className="text-right text-xs text-ink-soft underline sm:order-4" href={txLink(t.txHash)} target="_blank" rel="noreferrer">{new Date(t.time).toLocaleDateString()}</a>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  )
}
