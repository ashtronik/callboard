import { useState } from 'react'
import clsx from 'clsx'

/** Shares a market link: the native share sheet where available, otherwise copies it. */
export function ShareButton({ title, path, className }: { title: string; path: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  const url = `${window.location.origin}${path}`
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title, text: `${title} Make your call on Callboard.`, url }); return } catch (e) { if ((e as Error)?.name === 'AbortError') return }
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard blocked (permissions or insecure context): let the person copy it by hand.
      window.prompt('Copy this link:', url)
    }
  }
  return (
    <button type="button" onClick={share} className={clsx('min-h-9 cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-semibold', className)}>
      {copied ? 'Link copied' : 'Share'}
    </button>
  )
}
