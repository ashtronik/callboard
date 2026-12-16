import { useState } from 'react'
import { Link, NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { useApp } from '../state'
import { shortAddr, tusd } from '../lib/format'
import { Logo } from './Logo'
import { Container } from './ui'

const nav = [
  { to: '/', label: 'Markets' },
  { to: '/sports', label: 'Sports' },
  { to: '/create', label: 'Create' },
  { to: '/portfolio', label: 'Portfolio' },
  { to: '/leaderboard', label: 'Leaderboard' },
]

function AccountChip() {
  const { me, tradingWith, address, balance, meLoading, openSignIn } = useApp()
  if (meLoading && !address) return <span className="h-9 w-24 animate-pulse rounded-lg bg-card" aria-hidden />
  if (!address) {
    return (
      <button onClick={openSignIn} className="rounded-lg bg-text px-3.5 py-2 text-[13px] font-semibold text-bg transition-colors hover:bg-white">
        Sign in
      </button>
    )
  }
  const who = tradingWith === 'app' ? (me?.user.name.split(' ')[0] ?? 'Account') : tradingWith === 'external' ? shortAddr(address) : 'Guest'
  return (
    <Link to="/account" title={address}
      className="flex items-center gap-2.5 whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-1.5 text-[13px] transition-colors hover:border-border-hover">
      <span><span className="num font-semibold">{balance === null ? '…' : tusd(balance)}</span> <span className="text-text-2">tUSD</span></span>
      <span className="hidden h-4 w-px bg-border sm:block" />
      {me?.user.picture && tradingWith === 'app'
        ? <img src={me.user.picture} alt="" className="h-6 w-6 rounded-full" referrerPolicy="no-referrer" />
        : <span className="hidden text-text-2 sm:inline">{who}</span>}
    </Link>
  )
}

function Search() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  return (
    <form role="search" className="hidden lg:block" onSubmit={(e) => { e.preventDefault(); nav(q.trim() ? `/?q=${encodeURIComponent(q.trim())}` : '/') }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets" aria-label="Search markets"
        className="w-56 rounded-lg border border-border bg-surface px-3 py-1.5 text-[13px] text-text placeholder:text-muted focus:border-border-hover focus:outline-none" />
    </form>
  )
}

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/95 backdrop-blur">
      <Container className="flex h-14 items-center gap-6">
        <Link to="/" aria-label="Callboard home"><Logo /></Link>
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}
              className={({ isActive }) => clsx('rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors',
                isActive ? 'bg-elevated text-text' : 'text-text-2 hover:text-text')}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <Search />
          <AccountChip />
        </div>
      </Container>
      <nav className="no-scrollbar flex gap-1 overflow-x-auto px-4 pb-2 md:hidden" aria-label="Main mobile">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}
            className={({ isActive }) => clsx('whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium',
              isActive ? 'bg-elevated text-text' : 'text-text-2')}>
            {n.label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
