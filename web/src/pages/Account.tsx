// Who is signed in, their wallets, and what they did in the last week.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { PageTitle, buttonPrimary } from '../components/ui'
import { loadMine, type Did } from '../lib/activity'
import { balanceOf, txLink } from '../lib/chain'
import { config } from '../lib/config'
import { externalNetwork } from '../lib/externalWallet'
import { shortAddr, tusdDown } from '../lib/format'
import { displayQuestion } from '../lib/groups'
import { clockTime } from '../lib/heldWords'
import { useApp } from '../state'
import type { TradingWith } from '../lib/tradingWallet'

const small = 'inline-flex min-h-9 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface px-3 text-[13px] font-semibold transition-colors hover:border-border-hover hover:bg-elevated disabled:cursor-default disabled:opacity-50'
const strong = 'inline-flex min-h-9 cursor-pointer items-center justify-center rounded-lg bg-brand-strong px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-default disabled:opacity-50'

function Address({ value }: { value: string }) {
  const [said, setSaid] = useState<string | null>(null)
  const copy = async () => {
    // Some browsers refuse to copy: then the whole address is there to select.
    const ok = await navigator.clipboard.writeText(value).then(() => true, () => false)
    setSaid(ok ? 'Copied' : 'Can’t copy')
    setTimeout(() => setSaid(null), 1_500)
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      <a className="num py-2 text-[14px] underline-offset-2 hover:underline" title={value} href={`${config.explorer}/account/${value}`} target="_blank" rel="noreferrer">{shortAddr(value)}</a>
      <button type="button" onClick={copy} aria-label={`Copy the address ${shortAddr(value)}`} className="min-h-9 cursor-pointer rounded-lg px-2 text-[13px] font-medium text-text-2 hover:bg-elevated hover:text-text"><span aria-live="polite">{said ?? 'Copy'}</span></button>
    </span>
  )
}

const Money = ({ units }: { units: bigint | undefined }) => <span className="num break-words text-[18px] font-semibold">{units === undefined ? '–' : tusdDown(units)} <span className="text-[14px] font-normal text-text-2">tUSD</span></span>

function WalletRow({ title, detail, address, balance, active, onUse, actions }: {
  title: string; detail: string; address: string; balance: bigint | undefined; active: boolean; onUse: () => void; actions?: ReactNode
}) {
  return (
    <div className={clsx('rounded-xl border bg-surface p-5', active ? 'border-brand' : 'border-border')}>
      <div className="flex flex-col gap-x-6 gap-y-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 font-semibold">{title}{active && <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[12px] font-semibold text-brand">Betting with this</span>}</h3>
          <p className="mt-0.5 max-w-[52ch] text-[14px] text-text-2">{detail}</p>
        </div>
        <Money units={balance} />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Address value={address} />
        <div className="flex flex-wrap gap-2">
          {!active && <button type="button" onClick={onUse} className={small}>Bet with this</button>}
          {actions}
        </div>
      </div>
    </div>
  )
}

export function Account() {
  const {
    me, meLoading, external, guest, tradingWith, setTradingWith, busy,
    openSignIn, signOut, connectWallet, disconnectWallet, linkWallet, unlinkWallet, faucet,
  } = useApp()
  const [balances, setBalances] = useState<Record<string, bigint | undefined>>({})
  const [network, setNetwork] = useState<string | null>(null)

  const addresses = useMemo(() => [...new Set([me?.appWallet, external?.address, guest?.publicKey, ...(me?.externalWallets ?? [])].filter((a): a is string => !!a))], [me, external, guest])

  useEffect(() => {
    let alive = true
    // A balance that can't be read is not a balance of nothing: the last one known stays.
    for (const a of addresses) balanceOf(a).then((b) => { if (alive) setBalances((old) => ({ ...old, [a]: b })) }, () => {})
    return () => { alive = false }
  }, [addresses, busy])
  useEffect(() => { if (external) externalNetwork().then(setNetwork, () => setNetwork(null)) }, [external])

  const linked = new Set(me?.externalWallets ?? [])
  const use = (t: TradingWith) => () => setTradingWith(t)
  const topUp = <button type="button" onClick={() => faucet()} disabled={!!busy} className={strong}>Get 1,000 tUSD</button>

  return (
    <div className="page-in mx-auto max-w-3xl space-y-8 px-4 py-8 md:px-6 md:py-10">
      <PageTitle title="Account" />
      {meLoading ? <div className="h-40 animate-pulse rounded-xl border border-border bg-card" role="status" aria-label="Loading your account" /> : (
        <>
          <section aria-labelledby="profile" className="rounded-xl border border-border bg-surface p-5">
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 id="profile" className="text-[18px] font-semibold">Profile</h2>
              {me && <button type="button" onClick={signOut} className={small}>Sign out</button>}
            </div>
            {me ? (
              <div className="flex min-w-0 items-center gap-3">
                <Picture src={me.user.picture} name={me.user.name} />
                <div className="min-w-0">
                  <p className="break-words font-semibold leading-snug">{me.user.name}</p>
                  <p className="text-[14px] text-text-2 [overflow-wrap:anywhere]">{me.user.provider === 'dev' ? 'For testing only' : me.user.email}</p>
                  <p className="text-[14px] text-text-2">Member since {new Date(me.createdAt * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[14px] text-text-2">You are not signed in. An account keeps your balance, bets and linked wallets on every device.</p>
                <button type="button" onClick={openSignIn} className={`${buttonPrimary} shrink-0`}>Sign in</button>
              </div>
            )}
          </section>

          <section aria-labelledby="wallets" className="space-y-3">
            <h2 id="wallets" className="text-[18px] font-semibold">Wallets</h2>
            {me && (
              <WalletRow title="Callboard wallet" active={tradingWith === 'app'} onUse={use('app')} address={me.appWallet} balance={balances[me.appWallet]}
                detail="Callboard runs this wallet for your account on Stellar testnet. Our server signs each bet after you press the button." />
            )}
            {external ? (
              <WalletRow title="Connected wallet" active={tradingWith === 'external'} onUse={use('external')} address={external.address} balance={balances[external.address]}
                detail={network && network !== config.networkPassphrase ? 'Your wallet is not on Testnet. Switch it to Testnet to bet.' : 'Only you hold the keys: you approve every bet in your wallet.'}
                actions={<>
                  {tradingWith === 'external' && topUp}
                  {me && !linked.has(external.address) && <button type="button" onClick={linkWallet} disabled={!!busy} className={small}>Link to account</button>}
                  <button type="button" onClick={disconnectWallet} className={small}>Disconnect</button>
                </>} />
            ) : (
              <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border-hover p-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[14px] text-text-2">Connect Varial (Freighter), xBull, Albedo, Lobstr, Hana or another Stellar wallet to bet with your own keys.</p>
                <button type="button" onClick={connectWallet} className={`${small} shrink-0`}>Connect wallet</button>
              </div>
            )}
            {guest && (
              <WalletRow title="Guest wallet" active={tradingWith === 'guest'} onUse={use('guest')} address={guest.publicKey} balance={balances[guest.publicKey]}
                detail="Kept in this browser only. Clearing the site’s data removes it." actions={tradingWith === 'guest' ? topUp : undefined} />
            )}
            {me && me.externalWallets.length > 0 && (
              <div className="rounded-xl border border-border bg-surface p-5">
                <h3 className="mb-1 font-semibold">Linked to your account</h3>
                <ul className="divide-y divide-border">
                  {me.externalWallets.map((w) => (
                    <li key={w} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5 text-[14px]">
                      <Address value={w} />
                      <span className="num text-text-2">{balances[w] === undefined ? '–' : tusdDown(balances[w])} tUSD</span>
                      <button type="button" onClick={() => unlinkWallet(w)} disabled={!!busy} aria-label={`Unlink ${shortAddr(w)}`} className={small}>Unlink</button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[13px] text-text-2">Linking proves the wallet is yours: you sign a message that can never move money. A wallet can belong to one Callboard account.</p>
              </div>
            )}
          </section>

          <Activity key={addresses.join()} addresses={addresses} />
        </>
      )}
    </div>
  )
}

function Picture({ src, name }: { src: string; name: string }) {
  const [broken, setBroken] = useState(false)
  if (src && !broken) return <img src={src} alt="" width={48} height={48} onError={() => setBroken(true)} className="size-12 shrink-0 rounded-full" referrerPolicy="no-referrer" />
  return <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-elevated font-semibold">{name.charAt(0).toUpperCase()}</span>
}

const EVERY = 30_000
/** Rows shown before "Show all". */
const FIRST = 12

function Activity({ addresses }: { addresses: string[] }) {
  const { markets, now } = useApp()
  const [did, setDid] = useState<Did[] | null>(null)
  const [down, setDown] = useState(false)
  const [all, setAll] = useState(false)
  const read = useCallback(() => { if (addresses.length) loadMine(addresses).then((d) => { setDid(d); setDown(false) }, () => setDown(true)) }, [addresses])
  useEffect(() => {
    read()
    const t = setInterval(() => { if (!document.hidden) read() }, EVERY)
    window.addEventListener('online', read)
    return () => { clearInterval(t); window.removeEventListener('online', read) }
  }, [read])

  const about = (d: Did) => {
    if (d.of === 'bet') return d.question ?? `Bet ${d.id}`
    const m = markets?.find((x) => x.id === d.id)
    return m ? displayQuestion(m) : `Market ${d.id}`
  }
  const note = (text: string) => <p role="status" className="p-5 text-[14px] text-text-2">{text}</p>
  return (
    <section aria-labelledby="activity" className="rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border px-5 py-2">
        <h2 id="activity" className="py-1 font-semibold">Last 7 days</h2>
        <Link to="/portfolio" className="py-2 text-[14px] font-semibold text-brand hover:underline">Portfolio</Link>
      </div>
      {!addresses.length ? note('Sign in or connect a wallet to see what you did.')
        : !did ? (down ? note('Your activity can’t be read right now. We keep trying.') : <div className="p-5" role="status" aria-label="Loading your activity"><div className="h-16 animate-pulse rounded-lg bg-elevated" /></div>)
        : !did.length ? note('Nothing yet. Your bets and payouts show here.')
        : (
          <ul className="divide-y divide-border">
            {did.slice(0, all ? undefined : FIRST).map((d) => (
              <li key={`${d.hash} ${d.of} ${d.id} ${d.kind} ${d.who}`} className="px-5 py-3 text-[14px]">
                <div className="flex items-baseline justify-between gap-3">
                  <span className={clsx('font-semibold', d.kind === 'trade' && (d.yes ? 'text-yes' : 'text-no'))}>{d.kind === 'paid' ? (d.amount ? 'Paid out' : 'Lost') : `${d.buy ? 'Bought' : 'Sold'} ${d.yes ? 'Yes' : 'No'}`}</span>
                  <span className="num text-right font-medium">{tusdDown(d.amount)} tUSD</span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words text-text-2">{d.of === 'market' ? <Link to={`/m/${d.id}`} className="hover:underline">{about(d)}</Link> : about(d)}</span>
                  <a className="-my-1.5 shrink-0 py-1.5 text-[13px] text-text-2 underline hover:text-text" aria-label={`${clockTime(d.time / 1000, now)}, see it on Stellar`} href={txLink(d.hash)} target="_blank" rel="noreferrer">{clockTime(d.time / 1000, now)}</a>
                </div>
              </li>
            ))}
          </ul>
        )}
      {did && !all && did.length > FIRST && <button type="button" onClick={() => setAll(true)} className="h-11 w-full cursor-pointer border-t border-border text-[14px] font-semibold text-brand hover:bg-elevated">Show all {did.length}</button>}
      {did && down && <p role="status" className="border-t border-border px-5 py-2.5 text-[13px] text-text-2">New activity can’t be read right now. We keep trying.</p>}
    </section>
  )
}
