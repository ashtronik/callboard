import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import clsx from 'clsx'

/** A price shown as split-flap tiles; each digit flips when it changes. */
export function SplitFlap({ value, size = 'md', suffix = '¢' }: { value: number; size?: 'sm' | 'md' | 'lg'; suffix?: string }) {
  const reduce = useReducedMotion()
  const chars = String(Math.max(0, Math.min(99, value))).padStart(2, ' ').split('')
  const dims = { sm: 'h-7 w-5 text-base', md: 'h-10 w-7 text-2xl', lg: 'h-16 w-11 text-5xl' }[size]
  return (
    <span className="inline-flex items-center gap-[3px]" aria-label={`${value} cents`}>
      {chars.map((c, i) => (
        <span key={i} className={clsx('flap overflow-hidden', dims)} aria-hidden>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={c}
              initial={reduce ? false : { rotateX: -90, opacity: 0 }}
              animate={{ rotateX: 0, opacity: 1 }}
              exit={reduce ? undefined : { rotateX: 90, opacity: 0 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              style={{ transformOrigin: '50% 50%' }}
            >
              {c === ' ' ? ' ' : c}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
      {suffix && <span className={clsx('ml-0.5 font-semibold text-ink-soft', size === 'lg' ? 'text-2xl' : 'text-sm')} aria-hidden>{suffix}</span>}
    </span>
  )
}
