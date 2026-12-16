import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AppProvider } from './state'
import { Header } from './components/Header'
import { SignInDialog } from './components/SignIn'
import { Home } from './pages/Home'
const MarketPage = lazy(() => import('./pages/MarketPage').then((m) => ({ default: m.MarketPage })))
const Create = lazy(() => import('./pages/Create').then((m) => ({ default: m.Create })))
const Portfolio = lazy(() => import('./pages/Portfolio').then((m) => ({ default: m.Portfolio })))
const Account = lazy(() => import('./pages/Account').then((m) => ({ default: m.Account })))
const Leaderboard = lazy(() => import('./pages/Leaderboard').then((m) => ({ default: m.Leaderboard })))
import { Sports } from './pages/Sports'
import { config } from './lib/config'
import { contractLink } from './lib/chain'

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Header />
        <SignInDialog />
        <main className="min-h-[70vh]">
          <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-10"><div className="h-64 animate-pulse rounded-2xl bg-paper" /></div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/sports" element={<Sports />} />
            <Route path="/m/:id" element={<MarketPage />} />
            <Route path="/create" element={<Create />} />
            <Route path="/portfolio" element={<Portfolio />} />
            <Route path="/leaderboard" element={<Leaderboard />} />
            <Route path="/account" element={<Account />} />
            <Route path="*" element={<p className="mx-auto max-w-6xl px-4 py-10">Page not found.</p>} />
          </Routes>
          </Suspense>
        </main>
        <footer className="mx-auto max-w-6xl px-4 py-10 text-xs text-ink-soft">
          <p>Callboard runs on Stellar testnet with tUSD, a test dollar with no value. Not audited.</p>
          <p className="mt-1">Contract: <a className="underline" href={contractLink(config.callboardId)} target="_blank" rel="noreferrer">{config.callboardId}</a></p>
        </footer>
      </AppProvider>
    </BrowserRouter>
  )
}
