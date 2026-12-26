import { tradesChanged } from './lib/recent'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { createWallet, loadWallet, type Wallet } from './lib/wallet'
import { balanceOf, cachedMarkets, explainError, fetchMarket, fetchMarkets, txLink, type Market, accountExists, faucetWait, FRIENDBOT_HELP } from './lib/chain'
import { accountApi, ApiError, type Me } from './lib/account'
import { connectExternal, disconnectExternal, savedExternal, signWithExternal, type ExternalWallet } from './lib/externalWallet'
import { perform, type ActionArgs, type ActionName, type Signer } from './lib/actions'
import { mergeFresh, progress } from './lib/freshness'
import { placeBet, type Order, type Placed } from './lib/placeBet'
import { priceText } from './lib/betCard'
import { tusdDown } from './lib/format'
import { askAgainIn, TELL_AFTER, walletFor, type TradingWith } from './lib/tradingWallet'

interface Toast { id: number; kind: 'ok' | 'err'; text: string; href?: string; hrefLabel?: string }

interface AppState {
  /** Signed-in Callboard account (Google), or null. */
  me: Me | null
  meLoading: boolean
  external: ExternalWallet | null
  guest: Wallet | null
  tradingWith: TradingWith | null
  setTradingWith: (t: TradingWith) => void
  /** Address of the wallet currently trading (balances and positions are read for it). */
  address: string | null
  balance: bigint | null
  markets: Market[] | null
  marketsError: string | null
  busy: string | null
  /** Wall clock (ms), refreshed with the data so renders stay pure. */
  now: number
  signInOpen: boolean
  openSignIn: () => void
  closeSignIn: () => void
  signInWithGoogle: (credential: string) => Promise<void>
  devSignIn: (name: string) => Promise<void>
  signOut: () => Promise<void>
  startGuest: () => Promise<void>
  connectWallet: () => Promise<void>
  disconnectWallet: () => Promise<void>
  linkWallet: () => Promise<void>
  unlinkWallet: (address: string) => Promise<void>
  refresh: (force?: boolean) => Promise<void>
  /** Puts a market read directly from the chain into the shared list (one source of truth). */
  upsertMarket: (m: Market) => void
  refreshMe: () => Promise<void>
  faucet: () => Promise<void>
  /** Runs an action as the current trading wallet with a busy label and a result toast. */
  run: <N extends ActionName>(label: string, done: string | ((result: unknown) => string), name: N, args: ActionArgs[N]) => Promise<unknown | undefined>
  /**
   * Buys or sells one bet on a match. A refusal comes back instead of being
   * shown, so the card that asked can show it where the person is looking.
   */
  bet: (order: Order, title: string) => Promise<Placed | ApiError>
  toast: (t: Omit<Toast, 'id'>) => void
}

const Ctx = createContext<AppState | null>(null)

export function useApp() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp outside provider')
  return v
}

const TRADING_KEY = 'callboard.tradingWith'

export function AppProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [meLoading, setMeLoading] = useState(true)
  /** True until the server has said once whether somebody is signed in. */
  const [meUnknown, setMeUnknown] = useState(true)
  const [meFailures, setMeFailures] = useState(0)
  const [external, setExternal] = useState<ExternalWallet | null>(() => savedExternal())
  const [guest, setGuest] = useState<Wallet | null>(() => loadWallet())
  const [preferred, setPreferred] = useState<TradingWith | null>(() => localStorage.getItem(TRADING_KEY) as TradingWith | null)
  const [balance, setBalance] = useState<bigint | null>(null)
  // Last visit's markets render immediately; fresh data replaces them.
  const [markets, setMarkets] = useState<Market[] | null>(() => cachedMarkets())
  const [marketsError, setMarketsError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [toasts, setToasts] = useState<Toast[]>([])
  const [signInOpen, setSignInOpen] = useState(false)

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random()
    setToasts((xs) => [...xs, { ...t, id }])
    setTimeout(() => setToasts((xs) => xs.filter((x) => x.id !== id)), 6500)
  }, [])

  const tradingWith = walletFor(preferred, { me: !!me, unknown: meUnknown, external: !!external, guest: !!guest })

  const signer: Signer | null = useMemo(() => {
    if (tradingWith === 'app' && me) return { kind: 'app', address: me.appWallet }
    if (tradingWith === 'external' && external) {
      const address = external.address
      return {
        kind: 'external', address,
        local: { publicKey: address, signTransaction: async (xdr: string) => ({ signedTxXdr: await signWithExternal(xdr, address), signerAddress: address }) },
      }
    }
    if (tradingWith === 'guest' && guest) return { kind: 'guest', address: guest.publicKey, local: guest }
    return null
  }, [tradingWith, me, external, guest])
  const address = signer?.address ?? null

  const setTradingWith = useCallback((t: TradingWith) => {
    localStorage.setItem(TRADING_KEY, t)
    setPreferred(t)
  }, [])

  const refreshMe = useCallback(async () => {
    try {
      setMe(await accountApi.me())
      setMeUnknown(false)
      setMeLoading(false)
      setMeFailures(0)
    } catch {
      // "Could not ask" is not "signed out": keep what we know and ask again.
      setMeFailures((n) => n + 1)
    }
  }, [])
  useEffect(() => { refreshMe() }, [refreshMe])
  useEffect(() => {
    if (!meFailures) return
    if (meFailures === TELL_AFTER) {
      setMeLoading(false)
      toast({ kind: 'err', text: "We can't check your account right now. Trying again." })
    }
    const t = setTimeout(refreshMe, askAgainIn(meFailures))
    return () => clearTimeout(t)
  }, [meFailures, refreshMe, toast])

  // Background refreshes skip if one ran in the last 10 s: /api/markets is edge-cached
  // for 10 s, so an earlier request would only return the same data.
  const lastRefresh = useRef(0)
  const fresh = useRef(new Map<string, Market>())
  const upsertMarket = useCallback((m: Market) => {
    setMarkets((xs) => {
      if (!xs) return xs
      const i = xs.findIndex((x) => x.id === m.id)
      if (i < 0 || progress(m) < progress(xs[i])) return xs
      if (progress(m) === progress(xs[i]) && xs[i].pool_yes === m.pool_yes && xs[i].pool_no === m.pool_no) return xs
      fresh.current.set(String(m.id), m)
      const next = [...xs]
      next[i] = { ...m, rules: '', source: '' }
      return next
    })
  }, [])
  const refresh = useCallback(async (force = true) => {
    if (!force && Date.now() - lastRefresh.current < 10_000) return
    lastRefresh.current = Date.now()
    setNow(Date.now())
    try {
      const list = await fetchMarkets()
      setMarkets(mergeFresh(list, fresh.current))
      setMarketsError(null)
    } catch {
      setMarketsError('Could not reach Stellar testnet. Trying again.')
    }
  }, [])

  // Always about the wallet in use now: an action can start before its wallet exists, as a new guest's does.
  const shown = useRef(address)
  const refreshBalance = useCallback(async () => {
    const whose = shown.current
    if (!whose) return
    const found = await balanceOf(whose).catch(() => null)
    // A slow answer must not land on the next wallet, and a failed one says nothing new.
    if (found !== null && shown.current === whose) setBalance(found)
  }, [])

  // Refresh while the tab is visible; catch up as soon as it becomes visible.
  useEffect(() => {
    refresh()
    const t = setInterval(() => { if (!document.hidden) refresh(false) }, 20_000)
    const onVisible = () => { if (!document.hidden) refresh(false) }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible) }
  }, [refresh])
  useEffect(() => {
    shown.current = address
    setBalance(null)
    refreshBalance()
    const t = setInterval(() => { if (!document.hidden) refreshBalance() }, 20_000)
    return () => clearInterval(t)
  }, [address, refreshBalance])

  const afterSignIn = useCallback(async (r: { newAccount: boolean; granted: boolean }) => {
    await refreshMe()
    setTradingWith('app')
    setSignInOpen(false)
    toast({ kind: 'ok', text: r.newAccount || r.granted ? 'Welcome to Callboard. Your account starts with 1,000 tUSD.' : 'Signed in. Welcome back.' })
  }, [refreshMe, setTradingWith, toast])

  const signInWithGoogle = useCallback(async (credential: string) => {
    setBusy('Signing you in')
    try {
      await afterSignIn(await accountApi.signInWithGoogle(credential))
    } catch (e) {
      toast({ kind: 'err', text: e instanceof ApiError ? e.message : 'Google sign-in failed. Try again.' })
    } finally {
      setBusy(null)
    }
  }, [afterSignIn, toast])

  const devSignIn = useCallback(async (name: string) => {
    setBusy('Signing you in')
    try {
      await afterSignIn(await accountApi.devSignIn(name))
    } catch (e) {
      toast({ kind: 'err', text: e instanceof ApiError ? e.message : 'Sign-in failed.' })
    } finally {
      setBusy(null)
    }
  }, [afterSignIn, toast])

  const signOut = useCallback(async () => {
    try {
      await accountApi.signOut()
    } catch {
      toast({ kind: 'err', text: 'You are still signed in. Check your connection and sign out again.' })
      return
    }
    setMe(null)
    toast({ kind: 'ok', text: 'Signed out. Your balance and positions are kept with your account.' })
  }, [toast])

  const startGuest = useCallback(async () => {
    setBusy('Setting up your test wallet (step 1 of 2)')
    try {
      const w = guest ?? (await createWallet())
      setGuest(w)
      setTradingWith('guest')
      setSignInOpen(false)
      if ((await balanceOf(w.publicKey).catch(() => 0n)) === 0n) {
        setBusy('Adding 1,000 tUSD to your wallet (step 2 of 2)')
        await perform({ kind: 'guest', address: w.publicKey, local: w }, 'faucet', {})
        toast({ kind: 'ok', text: 'Guest wallet ready with 1,000 tUSD. It lives in this browser only.' })
      }
      refreshBalance()
    } catch (e) {
      toast({ kind: 'err', text: explainError(e) })
    } finally {
      setBusy(null)
    }
  }, [guest, setTradingWith, toast, refreshBalance])

  const connectWallet = useCallback(async () => {
    try {
      const w = await connectExternal()
      setExternal(w)
      setTradingWith('external')
      setSignInOpen(false)
      toast({ kind: 'ok', text: 'Wallet connected.' })
    } catch (e) {
      const msg = String((e as Error)?.message ?? '')
      if (!/closed|cancel|reject/i.test(msg)) toast({ kind: 'err', text: 'The wallet did not connect. Make sure it is unlocked and set to Testnet.' })
    }
  }, [setTradingWith, toast])

  const disconnectWallet = useCallback(async () => {
    await disconnectExternal()
    setExternal(null)
    toast({ kind: 'ok', text: 'Wallet disconnected.' })
  }, [toast])

  const linkWallet = useCallback(async () => {
    if (!me || !external) return
    setBusy('Waiting for your wallet to sign')
    try {
      const ch = await accountApi.linkChallenge(external.address)
      const signed = await signWithExternal(ch.xdr, external.address)
      setBusy('Linking your wallet')
      await accountApi.link(signed, ch.token)
      await refreshMe()
      toast({ kind: 'ok', text: 'Wallet linked to your Callboard account.' })
    } catch (e) {
      toast({ kind: 'err', text: e instanceof ApiError ? e.message : 'Linking was cancelled or failed.' })
    } finally {
      setBusy(null)
    }
  }, [me, external, refreshMe, toast])

  const unlinkWallet = useCallback(async (addr: string) => {
    setBusy('Unlinking wallet')
    try {
      await accountApi.unlink(addr)
      await refreshMe()
      toast({ kind: 'ok', text: 'Wallet unlinked.' })
    } catch (e) {
      toast({ kind: 'err', text: e instanceof ApiError ? e.message : 'Unlinking failed.' })
    } finally {
      setBusy(null)
    }
  }, [refreshMe, toast])

  const run: AppState['run'] = useCallback(async (label, done, name, args) => {
    if (!signer) {
      setSignInOpen(true)
      return undefined
    }
    setBusy(label)
    try {
      const { result, hash } = await perform(signer, name, args)
      toast({ kind: 'ok', text: typeof done === 'string' ? done : done(result), href: hash ? txLink(hash) : undefined })
      // Read the traded market straight from the chain so every page shows the new price now.
      const id = (args as { id?: bigint }).id
      if (typeof id === 'bigint') fetchMarket(id).then(upsertMarket).catch(() => {})
      tradesChanged()
      refresh()
      refreshBalance()
      // The edge cache can serve the pre-trade list for up to 10 s; refresh again after it expires.
      setTimeout(() => { refresh() }, 12_000)
      return result
    } catch (e) {
      console.error(e)
      if (e instanceof ApiError && e.status === 401) {
        setMe(null)
        setSignInOpen(true)
      }
      toast({ kind: 'err', text: explainError(e) })
      return undefined
    } finally {
      setBusy(null)
    }
  }, [signer, refresh, refreshBalance, toast, upsertMarket])

  const bet: AppState['bet'] = useCallback(async (order, title) => {
    if (!signer) {
      setSignInOpen(true)
      return new ApiError('Sign in to continue.', 401, 'signed_out')
    }
    setBusy(order.buy ? 'Placing your bet' : 'Selling your shares')
    try {
      const r = await placeBet(signer, order)
      const got = r.received === null || r.price === null ? null
        : order.buy ? `You bought ${tusdDown(r.received)} shares at ${priceText(r.price)}` : `You sold for ${tusdDown(r.received)} tUSD`
      toast({ kind: 'ok', text: `${got ?? (order.buy ? 'Your bet went through' : 'Your sale went through')}: ${title}.`, href: r.hash ? txLink(r.hash) : undefined })
      refreshBalance()
      return r
    } catch (e) {
      console.error(e)
      const known = e instanceof ApiError ? e : new ApiError(explainError(e), 0)
      if (known.status === 401) {
        setMe(null)
        setSignInOpen(true)
      }
      // A lost answer can still have moved money.
      if (known.code === 'unconfirmed') refreshBalance()
      return known
    } finally {
      setBusy(null)
    }
  }, [signer, refreshBalance, toast])

  const faucet = useCallback(async () => {
    if (!signer) {
      setSignInOpen(true)
      return
    }
    if (!(await accountExists(signer.address))) {
      toast({ kind: 'err', text: 'This wallet has no test XLM yet. Fund it on testnet first (Friendbot), then try again.', href: FRIENDBOT_HELP, hrefLabel: 'Fund with Friendbot' })
      return
    }
    const wait = await faucetWait(signer.address).catch(() => 0)
    if (wait > 0) {
      toast({ kind: 'err', text: `This wallet already got tUSD this hour. Try again in ${Math.ceil(wait / 60)} min.` })
      return
    }
    await run('Getting 1,000 tUSD', 'Added 1,000 tUSD to your wallet.', 'faucet', {})
  }, [signer, toast, run])

  const value = useMemo<AppState>(() => ({
    me, meLoading, external, guest, tradingWith, setTradingWith, address, balance, markets, marketsError, busy, now,
    signInOpen, openSignIn: () => setSignInOpen(true), closeSignIn: () => setSignInOpen(false),
    signInWithGoogle, devSignIn, signOut, startGuest, connectWallet, disconnectWallet, linkWallet, unlinkWallet,
    refresh, upsertMarket, refreshMe, faucet, run, bet, toast,
  }), [me, meLoading, external, guest, tradingWith, setTradingWith, address, balance, markets, marketsError, busy, now,
    signInOpen, signInWithGoogle, devSignIn, signOut, startGuest, connectWallet, disconnectWallet, linkWallet, unlinkWallet,
    refresh, upsertMarket, refreshMe, faucet, run, bet, toast])

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 top-3 z-[70] flex flex-col gap-2 lg:inset-x-auto lg:bottom-6 lg:left-6 lg:top-auto lg:w-[380px]" aria-live="polite">
        <AnimatePresence>
          {busy && (
            <motion.div key="busy" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              role="status" className="pointer-events-auto flex items-center gap-3 rounded-xl border border-border-hover bg-surface px-4 py-3 text-sm text-text shadow-lg">
              <span aria-hidden className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
              {busy}
            </motion.div>
          )}
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className={`pointer-events-auto rounded-lg px-4 py-3 text-sm shadow-lg ${t.kind === 'ok' ? 'bg-surface text-text ring-1 ring-yes/40' : 'bg-surface text-no ring-1 ring-no/40'}`}>
              {t.text}{' '}
              {t.href && <a className="font-semibold underline" href={t.href} target="_blank" rel="noreferrer">{t.hrefLabel ?? 'View transaction'}</a>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  )
}
