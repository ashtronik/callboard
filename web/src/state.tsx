import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { createWallet, loadWallet, type Wallet } from './lib/wallet'
import { balanceOf, explainError, fetchMarkets, tusdToken, txLink, type Market } from './lib/chain'

interface Toast { id: number; kind: 'ok' | 'err'; text: string; href?: string }

interface AppState {
  wallet: Wallet | null
  balance: bigint | null
  markets: Market[] | null
  marketsError: string | null
  busy: string | null
  /** Wall clock (ms), refreshed with the data so renders stay pure. */
  now: number
  ensureWallet: () => Promise<Wallet>
  refresh: () => Promise<void>
  faucet: () => Promise<void>
  /** Runs a signed contract call with a busy label and a result toast. */
  run: <T>(label: string, done: string, fn: (w: Wallet) => Promise<{ result: T; hash?: string }>) => Promise<T | undefined>
  toast: (t: Omit<Toast, 'id'>) => void
}

const Ctx = createContext<AppState | null>(null)

export function useApp() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp outside provider')
  return v
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<Wallet | null>(() => loadWallet())
  const [balance, setBalance] = useState<bigint | null>(null)
  const [markets, setMarkets] = useState<Market[] | null>(null)
  const [marketsError, setMarketsError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [toasts, setToasts] = useState<Toast[]>([])

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random()
    setToasts((xs) => [...xs, { ...t, id }])
    setTimeout(() => setToasts((xs) => xs.filter((x) => x.id !== id)), 6500)
  }, [])

  const refresh = useCallback(async () => {
    setNow(Date.now())
    try {
      setMarkets(await fetchMarkets())
      setMarketsError(null)
    } catch {
      setMarketsError('Could not reach Stellar testnet. Retrying…')
    }
    if (wallet) setBalance(await balanceOf(wallet.publicKey).catch(() => null))
  }, [wallet])

  // A saved wallet with 0 tUSD (e.g. after a contract redeploy) gets its
  // starter 1,000 tUSD once per session.
  const [autoFauceted, setAutoFauceted] = useState(false)
  useEffect(() => {
    if (!wallet || balance !== 0n || autoFauceted) return
    setAutoFauceted(true)
    tusdToken(wallet).faucet({ to: wallet.publicKey })
      .then((tx) => tx.signAndSend())
      .then(() => balanceOf(wallet.publicKey).then(setBalance))
      .catch(() => {})
  }, [wallet, balance, autoFauceted])

  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 12_000)
    return () => clearInterval(t)
  }, [refresh])

  const ensureWallet = useCallback(async () => {
    if (wallet) return wallet
    setBusy('Creating your test wallet')
    try {
      const w = await createWallet()
      setWallet(w)
      // New wallets get their first 1,000 tUSD right away.
      const tx = await tusdToken(w).faucet({ to: w.publicKey })
      await tx.signAndSend()
      setBalance(await balanceOf(w.publicKey))
      toast({ kind: 'ok', text: 'Test wallet ready with 1,000 tUSD.' })
      return w
    } finally {
      setBusy(null)
    }
  }, [wallet, toast])

  const run: AppState['run'] = useCallback(async (label, done, fn) => {
    setBusy(label)
    try {
      const w = await ensureWallet()
      setBusy(label)
      const { result, hash } = await fn(w)
      toast({ kind: 'ok', text: done, href: hash ? txLink(hash) : undefined })
      refresh()
      return result
    } catch (e) {
      console.error(e)
      toast({ kind: 'err', text: explainError(e) })
      return undefined
    } finally {
      setBusy(null)
    }
  }, [ensureWallet, refresh, toast])

  const faucet = useCallback(async () => {
    await run('Getting tUSD', 'Added 1,000 tUSD to your wallet.', async (w) => {
      const sent = await (await tusdToken(w).faucet({ to: w.publicKey })).signAndSend()
      return { result: sent.result, hash: sent.sendTransactionResponse?.hash }
    })
  }, [run])

  const value = useMemo(
    () => ({ wallet, balance, markets, marketsError, busy, now, ensureWallet, refresh, faucet, run, toast }),
    [wallet, balance, markets, marketsError, busy, now, ensureWallet, refresh, faucet, run, toast],
  )

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        <AnimatePresence>
          {busy && (
            <motion.div key="busy" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="pointer-events-auto rounded-lg bg-board px-4 py-3 text-sm text-amber shadow-lg">
              {busy}…
            </motion.div>
          )}
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className={`pointer-events-auto rounded-lg px-4 py-3 text-sm shadow-lg ${t.kind === 'ok' ? 'bg-paper text-ink ring-1 ring-yes/40' : 'bg-no-soft text-no ring-1 ring-no/40'}`}>
              {t.text}{' '}
              {t.href && <a className="font-semibold underline" href={t.href} target="_blank" rel="noreferrer">View transaction</a>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  )
}
