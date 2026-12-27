import { lazy, Suspense, useLayoutEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { AppProvider } from './state'
import { AssistantProvider } from './components/Assistant'
import { Header } from './components/Header'
import { SignInDialog } from './components/SignIn'
import { Missing } from './components/Missing'
import { Container } from './components/ui'
import { LogoMark } from './components/Logo'
import { Home } from './pages/Home'
import { Markets } from './pages/Markets'
import { Sports } from './pages/Sports'
import { config } from './lib/config'
import { contractLink } from './lib/chain'
import { shortAddr } from './lib/format'
import { movedTo } from './lib/sections'

const MarketPage = lazy(() => import('./pages/MarketPage').then((m) => ({ default: m.MarketPage })))
const MatchPage = lazy(() => import('./pages/MatchPage').then((m) => ({ default: m.MatchPage })))
const Create = lazy(() => import('./pages/Create').then((m) => ({ default: m.Create })))
const Portfolio = lazy(() => import('./pages/Portfolio').then((m) => ({ default: m.Portfolio })))
const Account = lazy(() => import('./pages/Account').then((m) => ({ default: m.Account })))
const Leaderboard = lazy(() => import('./pages/Leaderboard').then((m) => ({ default: m.Leaderboard })))

/** A new page starts at its top. Going back is left to the browser, which returns to the same place. */
function StartAtTop() {
  const { pathname } = useLocation(), how = useNavigationType()
  useLayoutEffect(() => { if (how !== 'POP') window.scrollTo(0, 0) }, [pathname, how])
  return null
}

/** Addresses shared before markets and sports had their own pages still work. */
function OldLinks() {
  const { pathname, search } = useLocation(), to = movedTo(pathname, new URLSearchParams(search))
  return to && <Navigate to={to} replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AssistantProvider>
        <StartAtTop />
        <OldLinks />
        <Header />
        <SignInDialog />
        <main className="min-h-[70vh] pb-16">
          <Suspense fallback={<Container className="py-10"><div className="h-64 animate-pulse rounded-xl bg-elevated" /></Container>}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/markets" element={<Markets />} />
              <Route path="/markets/:cat" element={<Markets />} />
              <Route path="/sports" element={<Sports />} />
              <Route path="/sports/:league" element={<Sports />} />
              <Route path="/match/:id" element={<MatchPage />} />
              <Route path="/m/:id" element={<MarketPage />} />
              <Route path="/create" element={<Create />} />
              <Route path="/portfolio" element={<Portfolio />} />
              <Route path="/leaderboard" element={<Leaderboard />} />
              <Route path="/account" element={<Account />} />
              <Route path="*" element={<Container className="py-10"><Missing title="This page does not exist" text="The address may have a typing mistake in it, or the page has moved." /></Container>} />
            </Routes>
          </Suspense>
        </main>
        <footer className="border-t border-border bg-surface">
          <Container className="flex flex-col gap-4 pb-20 pt-8 text-[12px] text-text-2 md:flex-row md:items-center md:justify-between lg:pb-8">
            <div className="flex items-center gap-3">
              <LogoMark size={22} accent={false} />
              <p>Callboard runs on Stellar testnet with tUSD, our test dollar.</p>
            </div>
            <p className="shrink-0 whitespace-nowrap pl-[34px] md:pl-0">
              Contract <a className="num underline-offset-2 hover:underline" href={contractLink(config.callboardId)} target="_blank" rel="noreferrer">{shortAddr(config.callboardId)}</a>
            </p>
          </Container>
        </footer>
        </AssistantProvider>
      </AppProvider>
    </BrowserRouter>
  )
}
