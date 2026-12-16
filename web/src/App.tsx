import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AppProvider } from './state'
import { Header } from './components/Header'
import { Home } from './pages/Home'
import { MarketPage } from './pages/MarketPage'
import { Create } from './pages/Create'
import { Portfolio } from './pages/Portfolio'
import { Leaderboard } from './pages/Leaderboard'
import { Sports } from './pages/Sports'
import { config } from './lib/config'
import { contractLink } from './lib/chain'

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Header />
        <main className="min-h-[70vh]">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/sports" element={<Sports />} />
            <Route path="/m/:id" element={<MarketPage />} />
            <Route path="/create" element={<Create />} />
            <Route path="/portfolio" element={<Portfolio />} />
            <Route path="/leaderboard" element={<Leaderboard />} />
            <Route path="*" element={<p className="mx-auto max-w-6xl px-4 py-10">Page not found.</p>} />
          </Routes>
        </main>
        <footer className="mx-auto max-w-6xl px-4 py-10 text-xs text-ink-soft">
          <p>Callboard runs on Stellar testnet with tUSD, a test dollar with no value. Not audited.</p>
          <p className="mt-1">Contract: <a className="underline" href={contractLink(config.callboardId)} target="_blank" rel="noreferrer">{config.callboardId}</a></p>
        </footer>
      </AppProvider>
    </BrowserRouter>
  )
}
