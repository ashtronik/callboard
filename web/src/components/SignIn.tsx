import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useApp } from '../state'
import { accountApi, loadGoogleIdentity } from '../lib/account'

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; auto_select?: boolean }) => void
          renderButton: (el: HTMLElement, o: Record<string, unknown>) => void
        }
      }
    }
  }
}

function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (c: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    loadGoogleIdentity().then(() => {
      if (!alive || !ref.current || !window.google) return
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => onCredential(r.credential) })
      window.google.accounts.id.renderButton(ref.current, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: 320 })
    }).catch(() => setFailed(true))
    return () => { alive = false }
  }, [clientId, onCredential])
  if (failed) return <p className="text-sm text-no">Google sign-in could not load. Check your connection or try a wallet.</p>
  return <div ref={ref} className="flex min-h-11 justify-center" />
}

/** Sign-in choices: Google account (recommended), a Stellar wallet, or a guest wallet. */
export function SignInDialog() {
  const { signInOpen, closeSignIn, signInWithGoogle, devSignIn, connectWallet, startGuest, busy } = useApp()
  const [cfg, setCfg] = useState<{ googleClientId: string; devLogin: boolean } | null>(null)
  const [devName, setDevName] = useState('alice')

  useEffect(() => {
    if (signInOpen && !cfg) accountApi.config().then(setCfg).catch(() => setCfg({ googleClientId: '', devLogin: false }))
  }, [signInOpen, cfg])

  useEffect(() => {
    if (!signInOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeSignIn() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [signInOpen, closeSignIn])

  return (
    <AnimatePresence>
      {signInOpen && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" onClick={closeSignIn}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby="signin-title" onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl border border-line bg-paper p-6 shadow-2xl md:rounded-2xl"
            initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} transition={{ duration: 0.2 }}>
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="signin-title" className="text-xl font-semibold">Sign in to Callboard</h2>
                <p className="mt-1 text-sm text-ink-soft">New accounts start with 1,000 tUSD on Stellar testnet. Test money only.</p>
              </div>
              <button onClick={closeSignIn} aria-label="Close" className="rounded-md px-2 text-xl leading-none text-ink-soft hover:text-ink">×</button>
            </div>

            <section className="space-y-2">
              {cfg === null ? (
                <div className="h-11 animate-pulse rounded-full bg-chalk" />
              ) : cfg.googleClientId ? (
                <GoogleButton clientId={cfg.googleClientId} onCredential={signInWithGoogle} />
              ) : (
                <p className="rounded-lg border border-line px-3 py-2 text-sm text-ink-soft">Google sign-in is not configured on this deployment yet.</p>
              )}
              {cfg?.devLogin && (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); devSignIn(devName) }}>
                  <input value={devName} onChange={(e) => setDevName(e.target.value)} aria-label="Test account name"
                    className="w-full rounded-md border border-line bg-chalk px-3 py-2 text-sm" />
                  <button disabled={!!busy} className="whitespace-nowrap rounded-md border border-line px-3 text-sm font-medium">Local test login</button>
                </form>
              )}
              <p className="text-xs text-ink-soft">First sign-in sets up your account on testnet and takes about 10 seconds. Your Callboard account comes with an app wallet that Callboard operates for you on testnet. Your Google email is never written on chain.</p>
            </section>

            <div className="my-5 flex items-center gap-3 text-xs text-ink-soft"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>

            <section className="grid gap-2">
              <button onClick={connectWallet} disabled={!!busy}
                className="rounded-lg border border-line px-4 py-3 text-left text-sm hover:border-ink-soft disabled:opacity-50">
                <span className="block font-semibold">Connect a Stellar wallet</span>
                <span className="text-ink-soft">Varial (Freighter), xBull, Albedo, Lobstr, Hana and more. You sign every trade yourself.</span>
              </button>
              <button onClick={startGuest} disabled={!!busy}
                className="rounded-lg border border-line px-4 py-3 text-left text-sm hover:border-ink-soft disabled:opacity-50">
                <span className="block font-semibold">Try as a guest</span>
                <span className="text-ink-soft">A test wallet kept in this browser only. No account, nothing to sign up for.</span>
              </button>
            </section>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
