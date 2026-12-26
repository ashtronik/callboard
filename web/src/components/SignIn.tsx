import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useApp } from '../state'
import { accountApi, loadGoogleIdentity } from '../lib/account'
import { LogoTile } from './Logo'
import { useDialog } from '../lib/useDialog'
import { prepareGuest } from '../lib/wallet'
import { IconArrowRight, IconSpark, IconWallet } from './icons'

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
      window.google.accounts.id.renderButton(ref.current, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', width: 320 })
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
  const [cfgFailed, setCfgFailed] = useState(false)
  const [devName, setDevName] = useState('alice')

  // Fund a guest test account in the background so "Try as a guest" is quick.
  useEffect(() => { if (signInOpen) prepareGuest() }, [signInOpen])

  useEffect(() => {
    if (signInOpen && !cfg && !cfgFailed) accountApi.config().then(setCfg).catch(() => setCfgFailed(true))
  }, [signInOpen, cfg, cfgFailed])

  const box = useRef<HTMLDivElement>(null)
  useDialog(box, signInOpen, closeSignIn)

  return createPortal(
    <AnimatePresence>
      {signInOpen && (
        <motion.div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#14294f]/45 md:items-center" onClick={closeSignIn}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="signin-title" onClick={(e) => e.stopPropagation()}
            className="panel-glow max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain outline-none rounded-t-2xl border border-border-hover md:rounded-2xl"
            initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} transition={{ duration: 0.2 }}>
            <div className="relative border-b border-border px-6 pb-5 pt-6">
              <button onClick={closeSignIn} aria-label="Close" className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-xl leading-none text-text-2 hover:bg-elevated hover:text-text">×</button>
              <LogoTile size={44} />
              <h2 id="signin-title" className="mt-4 text-[24px] font-bold tracking-[-0.02em]">Make your first <span className="text-brand">call</span></h2>
              <p className="mt-1.5 text-pretty text-[14px] text-text-2">Sign in and trade on sports, crypto, politics and more.</p>
              <div className="mt-4 flex flex-wrap gap-2 text-[12px] font-semibold">
                <span className="rounded-full bg-yes px-2.5 py-1 text-on-yes">1,000 tUSD to start</span>
                <span className="rounded-full bg-surface px-2.5 py-1 text-brand">Test money only</span>
              </div>
            </div>
            <div className="p-6">

            <section className="space-y-2">
              {cfgFailed ? (
                <p role="status" className="rounded-lg border border-border px-3 py-2 text-sm text-text-2">Google sign-in could not load. <button type="button" onClick={() => setCfgFailed(false)} className="min-h-9 font-semibold text-brand underline">Try again</button></p>
              ) : cfg === null ? (
                <div className="h-11 animate-pulse rounded-full bg-elevated" />
              ) : cfg.googleClientId ? (
                <GoogleButton clientId={cfg.googleClientId} onCredential={signInWithGoogle} />
              ) : (
                <p className="rounded-lg border border-border px-3 py-2 text-sm text-text-2">Google sign-in is not configured on this deployment yet.</p>
              )}
              {cfg?.devLogin && (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); devSignIn(devName) }}>
                  <input value={devName} onChange={(e) => setDevName(e.target.value)} aria-label="Test account name"
                    className="w-full rounded-md border border-border bg-elevated px-3 py-2 text-sm" />
                  <button disabled={!!busy} className="whitespace-nowrap rounded-md border border-border px-3 text-sm font-medium">Local test login</button>
                </form>
              )}
              <p className="text-xs text-text-2">First sign-in sets up your account on testnet and takes about 10 seconds. Your Callboard account comes with an app wallet that Callboard operates for you on testnet. Your Google email is never written on chain.</p>
            </section>

            <div className="my-5 flex items-center gap-3 text-xs text-text-2"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>

            <section className="grid gap-2">
              {[
                { on: connectWallet, Icon: IconWallet, title: 'Connect a Stellar wallet', sub: 'Varial (Freighter), xBull, Albedo, Lobstr, Hana and more. You sign every trade yourself.' },
                { on: startGuest, Icon: IconSpark, title: 'Try as a guest', sub: 'A test wallet kept in this browser only. Nothing to sign up for.' },
              ].map(({ on, Icon, title, sub }) => (
                <button key={title} onClick={on} disabled={!!busy}
                  className="group flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left text-sm transition-colors hover:border-brand/50 disabled:opacity-50">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><Icon size={20} /></span>
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="text-[13px] text-text-2">{sub}</span></span>
                  <IconArrowRight size={16} className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
                </button>
              ))}
            </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>, document.body)
}
