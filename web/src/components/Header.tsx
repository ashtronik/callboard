import { useState } from 'react'
import { Link, NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { useApp } from '../state'
import { shortAddr, tusd } from '../lib/format'
import { Logo } from './Logo'
import { Container, buttonPrimary, chip, inputBase } from './ui'

const nav = [
  { to: '/', label: 'Markets' },
  { to: '/sports', label: 'Sports' },
  { to: '/create', label: 'Create' },
  { to: '/portfolio', label: 'Portfolio' },
  { to: '/leaderboard', label: 'Leaderboard' },
]

function AccountChip() {
  const { me, tradingWith, address, balance, meLoading, openSignIn } = useApp()
  if (meLoading && !address) return <span className="h-9 w-24 animate-pulse rounded-lg bg-elevated" aria-hidden />
  if (!address) {
    return (
      <button onClick={openSignIn} className={clsx(buttonPrimary, 'h-9 px-3.5 py-0 text-[13px]')}>
        Sign in
      </button>
    )
  }
  const who = tradingWith === 'app' ? (me?.user.name.split(' ')[0] ?? 'Account') : tradingWith === 'external' ? shortAddr(address) : 'Guest'
  return (
    <Link to="/account" title={address}
      className="flex h-9 items-center gap-2.5 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 text-[13px] transition-colors hover:border-border-hover">
      <span><span className="num font-semibold">{balance === null ? '…' : tusd(balance)}</span> <span className="text-text-2">tUSD</span></span>
      <span className="hidden h-4 w-px bg-border lg:block" />
      {me?.user.picture && tradingWith === 'app'
        ? <img src={me.user.picture} alt="" className="h-6 w-6 rounded-full" referrerPolicy="no-referrer" />
        : <span className="hidden text-text-2 lg:inline">{who}</span>}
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
        className={clsx(inputBase, 'h-9 w-56 py-0 text-[13px]')} />
    </form>
  )
}

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur">
      <Container className="flex h-14 items-center gap-3 lg:gap-6">
        <Link to="/" aria-label="Callboard home"><Logo /></Link>
        <nav className="hidden items-center gap-0.5 md:flex lg:gap-1" aria-label="Main">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}
              className={({ isActive }) => chip(isActive)}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <Search />
          <AccountChip />
        </div>
      </Container>
      <nav className="flex justify-between gap-0.5 px-2 pb-2 md:hidden" aria-label="Main mobile">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}
            className={({ isActive }) => clsx('inline-flex h-9 items-center whitespace-nowrap rounded-full border px-2 text-[12.5px] font-medium transition-colors', isActive ? 'border-brand/25 bg-brand-soft text-brand' : 'border-transparent text-text-2')}>
            {n.label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
