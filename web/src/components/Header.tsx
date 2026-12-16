import { Link, NavLink } from 'react-router-dom'
import clsx from 'clsx'
import { useApp } from '../state'
import { shortAddr, tusd } from '../lib/format'

const nav = [
  { to: '/', label: 'Markets' },
  { to: '/sports', label: 'Sports' },
  { to: '/create', label: 'Open a market' },
  { to: '/portfolio', label: 'Portfolio' },
  { to: '/leaderboard', label: 'Leaderboard' },
]

export function Header() {
  const { wallet, balance, ensureWallet, faucet, busy } = useApp()
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-chalk/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 md:gap-6">
        <Link to="/" className="flex items-center gap-2" aria-label="Callboard home">
          <span className="flap h-8 w-8 text-lg">C</span>
          <span className="display hidden text-2xl min-[400px]:inline">Callboard</span>
        </Link>
        <nav className="hidden gap-1 md:flex" aria-label="Main">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}
              className={({ isActive }) => clsx('rounded-md px-3 py-1.5 text-sm font-medium', isActive ? 'bg-ink text-paper' : 'text-ink-soft hover:text-ink')}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {wallet ? (
            <>
              <button onClick={faucet} disabled={!!busy}
                className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm font-medium text-ink-soft ring-1 ring-line hover:text-ink disabled:opacity-50"
                aria-label="Get 1,000 test dollars">
                <span className="sm:hidden">+ tUSD</span><span className="hidden sm:inline">Get tUSD</span>
              </button>
              <div className="whitespace-nowrap rounded-md bg-paper px-2.5 py-1.5 text-sm ring-1 ring-line" title={wallet.publicKey}>
                <span className="num font-semibold">{balance === null ? '…' : tusd(balance)}</span>
                <span className="text-ink-soft"> tUSD</span>
                <span className="ml-2 hidden text-ink-soft sm:inline">{shortAddr(wallet.publicKey)}</span>
              </div>
            </>
          ) : (
            <button onClick={() => ensureWallet()} disabled={!!busy}
              className="rounded-full bg-gradient-to-r from-sports to-stellar px-4 py-2 text-sm font-semibold text-paper shadow-md hover:brightness-110 disabled:opacity-50">
              Start with 1,000 test dollars
            </button>
          )}
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-4 pb-2 md:hidden" aria-label="Main mobile">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}
            className={({ isActive }) => clsx('whitespace-nowrap rounded-md px-3 py-1 text-sm', isActive ? 'bg-ink text-paper' : 'text-ink-soft')}>
            {n.label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
