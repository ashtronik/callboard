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

function AccountChip() {
  const { me, tradingWith, address, balance, meLoading, openSignIn } = useApp()
  if (meLoading && !address) return <span className="h-9 w-28 animate-pulse rounded-md bg-chalk" aria-hidden />
  if (!address) {
    return (
      <button onClick={openSignIn} className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper hover:bg-ink/90">
        Sign in
      </button>
    )
  }
  const label = tradingWith === 'app' ? (me?.user.name.split(' ')[0] ?? 'Account') : tradingWith === 'external' ? shortAddr(address) : 'Guest'
  return (
    <Link to="/account" className="flex items-center gap-2 whitespace-nowrap rounded-md border border-line bg-paper px-2.5 py-1.5 text-sm hover:border-ink-soft" title={address}>
      <span className="num font-semibold">{balance === null ? '…' : tusd(balance)}</span>
      <span className="text-ink-soft">tUSD</span>
      {me?.user.picture && tradingWith === 'app'
        ? <img src={me.user.picture} alt="" className="h-6 w-6 rounded-full" referrerPolicy="no-referrer" />
        : <span className="hidden text-ink-soft sm:inline">{label}</span>}
    </Link>
  )
}

export function Header() {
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
        <div className="ml-auto flex items-center gap-2"><AccountChip /></div>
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
