import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { useApp } from '../state'
import { useAssistant } from './Assistant'
import { shortAddr, tusdDown } from '../lib/format'
import { Logo } from './Logo'
import { Container, buttonPrimary, inputBase } from './ui'
import { IconBall, IconChat, IconMarkets, IconPlus, IconTrophy, IconWallet } from './icons'

const nav = [
  { to: '/markets', label: 'Markets', Icon: IconMarkets },
  { to: '/sports', label: 'Sports', Icon: IconBall },
  { to: '/create', label: 'Create', Icon: IconPlus },
  { to: '/portfolio', label: 'Portfolio', Icon: IconWallet },
  { to: '/leaderboard', label: 'Leaderboard', Icon: IconTrophy },
]

/** Desktop nav item: icon + label; the current page is a soft blue pill. */
const navItem = ({ isActive }: { isActive: boolean }) => clsx(
  'group inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[14px] font-medium transition-colors',
  isActive ? 'bg-brand-soft text-brand ring-1 ring-inset ring-border-hover' : 'text-text-2 hover:bg-elevated hover:text-text',
)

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
  // A very long name would push the header off the screen.
  const first = me?.user.name.split(' ')[0] || 'Account'
  const who = tradingWith === 'app' ? (first.length <= 16 ? first : 'Account') : tradingWith === 'external' ? shortAddr(address) : 'Guest'
  return (
    <Link to="/account" title={address}
      className="flex h-9 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 text-[13px] transition-colors hover:border-border-hover">
      <span><span className="num font-semibold">{balance === null ? '–' : tusdDown(balance)}</span> <span className="text-text-2">tUSD</span></span>
      <span className="hidden h-4 w-px bg-border lg:block" />
      {me?.user.picture && tradingWith === 'app'
        ? <img src={me.user.picture} alt="" className="h-6 w-6 shrink-0 rounded-full" referrerPolicy="no-referrer" />
        : <span className="hidden text-text-2 lg:inline">{who}</span>}
    </Link>
  )
}

function Search() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  return (
    <form role="search" className="hidden min-w-0 xl:block" onSubmit={(e) => { e.preventDefault(); nav(q.trim() ? `/markets?q=${encodeURIComponent(q.trim())}` : '/markets') }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets" aria-label="Search markets"
        className={clsx(inputBase, 'h-9 py-0 text-[13px]')} />
    </form>
  )
}

export function Header() {
  // A match belongs to Sports.
  const assistant = useAssistant()
  const inSports = useLocation().pathname.startsWith('/match/')
  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-surface">
      <Container className="flex h-14 items-center gap-3 lg:gap-6">
        <Link to="/" aria-label="Callboard home"><Logo /></Link>
        <nav className="hidden items-center gap-0.5 md:flex lg:gap-1" aria-label="Main">
          {nav.map(({ to, label, Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => navItem({ isActive: isActive || (inSports && to === '/sports') })}>
              {({ isActive }) => <><Icon size={16} className={clsx('hidden xl:block', isActive || (inSports && to === '/sports') ? 'text-brand' : 'text-muted group-hover:text-text-2')} />{label}</>}
            </NavLink>
          ))}
        </nav>
        {/* When the row is full the search box gives way, never the balance. */}
        <div className="ml-auto flex min-w-0 items-center gap-3">
          <Search />
          <button type="button" onClick={() => assistant()} aria-label="Open the assistant" className="hidden h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg bg-brand-strong px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-hover lg:inline-flex"><IconChat size={16} />Assistant</button>
          <AccountChip />
        </div>
      </Container>
      <nav className="grid grid-cols-[1fr_1fr_1fr_1fr_1.32fr] gap-0.5 px-2 pb-2 md:hidden" aria-label="Main mobile">
        {nav.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} end={to === '/'}
            className={({ isActive }) => clsx('flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[12px] font-medium transition-colors', isActive || (inSports && to === '/sports') ? 'bg-brand-soft text-brand ring-1 ring-inset ring-border-hover' : 'text-text-2')}>
            {({ isActive }) => <><Icon size={18} className={isActive || (inSports && to === '/sports') ? 'text-brand' : 'text-muted'} />{label}</>}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
