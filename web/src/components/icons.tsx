// Callboard icon set: 24px line icons (1.8 stroke) plus a few filled marks.
// Drawn here so the app needs no icon dependency.
import type { ReactNode, SVGProps } from 'react'

type P = SVGProps<SVGSVGElement> & { size?: number }

function Svg({ size = 18, children, ...rest }: P & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      {children}
    </svg>
  )
}

export const IconMarkets = (p: P) => <Svg {...p}><path d="M3 3v18h18" /><path d="m7 14 4-4 3 3 5-6" /></Svg>
export const IconBall = (p: P) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="m12 7 4 3-1.5 4.5h-5L8 10z" /><path d="M12 3v4M16 10l4.5-1.5M14.5 14.5l2.5 4M9.5 14.5 7 18.5M8 10 3.5 8.5" /></Svg>
export const IconPlus = (p: P) => <Svg {...p}><rect x="3" y="3" width="18" height="18" rx="5" /><path d="M12 8v8M8 12h8" /></Svg>
export const IconWallet = (p: P) => <Svg {...p}><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18a1 1 0 0 1 1 1v2" /><path d="M3 7.5v10A2.5 2.5 0 0 0 5.5 20H20a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5.5A2.5 2.5 0 0 1 3 7.5Z" /><circle cx="16.5" cy="14.5" r="1.2" fill="currentColor" /></Svg>
export const IconTrophy = (p: P) => <Svg {...p}><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" /><path d="M12 13v4M8.5 20h7M10 17h4" /></Svg>
export const IconFlame = (p: P) => <Svg {...p}><path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.6-5.6 3.9-8.3.5 1.8 1.6 3 2.9 3.6.2-2.6 1.4-4.9 3.2-6.6.1 3.3 4 5.9 4 10 0 4.4-3.2 7.5-7.5 7.5Z" /></Svg>
export const IconArrowRight = (p: P) => <Svg {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>
export const IconChevronLeft = (p: P) => <Svg {...p}><path d="m15 6-6 6 6 6" /></Svg>
export const IconChevronRight = (p: P) => <Svg {...p}><path d="m9 6 6 6-6 6" /></Svg>
export const IconSpark = (p: P) => <Svg {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></Svg>
export const IconBallot = (p: P) => <Svg {...p}><path d="M4 13h16v7H4z" /><path d="m8 9 3 3 5-6" /><path d="M7 13V5h10v8" /></Svg>
export const IconCoin = (p: P) => <Svg {...p}><ellipse cx="12" cy="6.5" rx="7" ry="2.8" /><path d="M5 6.5v5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-5" /><path d="M5 11.5v5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-5" /></Svg>
export const IconChip = (p: P) => <Svg {...p}><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9.5 9.5h5v5h-5zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></Svg>
export const IconDevice = (p: P) => <Svg {...p}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></Svg>
export const IconPencil = (p: P) => <Svg {...p}><path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19 4 20ZM14.5 6l3.5 3.5" /></Svg>
export const IconChat = (p: P) => <Svg {...p}><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><path d="M8 9h8M8 12.5h5" /></Svg>
export const IconBriefcase = (p: P) => <Svg {...p}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18" /></Svg>
export const IconFilm = (p: P) => <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></Svg>
export const IconGlobe = (p: P) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" /></Svg>
export const IconStar = (p: P) => <Svg {...p}><path d="M12 2.5l2.4 6.1 6.6.4-5.1 4.2 1.7 6.4L12 16l-5.6 3.6 1.7-6.4L3 9l6.6-.4z" /></Svg>
export const IconGoogle = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8Z" />
    <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z" />
    <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8z" />
    <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4Z" />
  </svg>
)

const CATEGORY_ICON: Record<string, (p: P) => ReactNode> = {
  Politics: IconBallot, Sports: IconBall, Crypto: IconCoin, AI: IconChip, Technology: IconDevice, Tech: IconDevice,
  Business: IconBriefcase, Culture: IconFilm, World: IconGlobe, Stellar: IconStar,
}

/** Tinted tile per category, so a card says what it is about at a glance. */
const CATEGORY_TINT: Record<string, string> = {}

/** Recognizable coin marks for the assets Callboard prices. */
export function AssetLogo({ asset, size = 36 }: { asset: string; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 32 32', role: 'img' as const, 'aria-label': asset }
  if (asset === 'BTC') return (
    <svg {...common}><circle cx="16" cy="16" r="16" fill="#f7931a" />
      <text x="16" y="22.5" textAnchor="middle" fontSize="19" fontWeight="800" fill="#fff" fontFamily="system-ui" transform="rotate(14 16 16)">₿</text></svg>
  )
  if (asset === 'ETH') return (
    <svg {...common}><circle cx="16" cy="16" r="16" fill="#627eea" />
      <path d="M16 4.5v8.6l7.2 3.2z" fill="#fff" fillOpacity=".6" /><path d="M16 4.5 8.8 16.3l7.2-3.2z" fill="#fff" />
      <path d="M16 21.9v5.6l7.2-10z" fill="#fff" fillOpacity=".6" /><path d="M16 27.5v-5.6l-7.2-4.4z" fill="#fff" />
      <path d="m16 20.6 7.2-4.3-7.2-3.2z" fill="#fff" fillOpacity=".2" /><path d="m8.8 16.3 7.2 4.3v-7.5z" fill="#fff" fillOpacity=".6" /></svg>
  )
  if (asset === 'USDC') return (
    <svg {...common}><circle cx="16" cy="16" r="16" fill="#2775ca" />
      <path d="M12.5 7.6a9 9 0 0 0 0 16.8M19.5 7.6a9 9 0 0 1 0 16.8" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      <text x="16" y="21" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff" fontFamily="system-ui">$</text></svg>
  )
  if (asset === 'XLM') return (
    <svg {...common}><circle cx="16" cy="16" r="16" fill="#0b0e14" />
      <path d="M22.6 9.9A8 8 0 0 0 9.2 19.3" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M9.4 22.1a8 8 0 0 0 13.4-9.4" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6 18.6 26 9.4M6 22.6 26 13.4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" /></svg>
  )
  return null
}

export function CategoryIcon({ category, size = 36, img, asset }: { category: string; size?: number; img?: string; asset?: string | null }) {
  if (asset && ['BTC', 'ETH', 'XLM', 'USDC'].includes(asset)) return <span className="shrink-0 rounded-full"><AssetLogo asset={asset} size={size} /></span>
  const Icon = CATEGORY_ICON[category] ?? IconMarkets
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl ${CATEGORY_TINT[category] ?? 'bg-brand-soft text-brand'}`} style={{ width: size, height: size }}>
      {img ? <img src={img} alt="" className="object-contain" style={{ width: size * 0.62, height: size * 0.62 }} /> : <Icon size={Math.round(size * 0.5)} />}
    </span>
  )
}

/** Gold / silver / bronze trophy, filled, for ranks 1–3. */
export const METAL = [
  { name: 'Gold', b: '#e2ab33', c: '#c08a1c', ink: '#4a3200' },
  { name: 'Silver', b: '#b3bfcf', c: '#8f9db1', ink: '#27364d' },
  { name: 'Bronze', b: '#cb8550', c: '#a96735', ink: '#43200a' },
]
export function Trophy({ rank, size = 40, plain = false }: { rank: 1 | 2 | 3; size?: number; plain?: boolean }) {
  const m = METAL[rank - 1]
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${m.name} trophy`}>
      <path d="M14 8h20v10a10 10 0 0 1-20 0z" fill={m.b} />
      <path d="M14 11H8a7 7 0 0 0 7.5 8M34 11h6a7 7 0 0 1-7.5 8" fill="none" stroke={m.b} strokeWidth="3" strokeLinecap="round" />
      <path d="M21 27h6v7h-6z" fill={m.c} />
      <path d="M15 34h18a2 2 0 0 1 2 2v4H13v-4a2 2 0 0 1 2-2Z" fill={m.b} />
      <path d="M19 12.5c1 0 1.5 6 4 8" fill="none" stroke="#fff" strokeOpacity="0" strokeWidth="1.6" strokeLinecap="round" />
      {!plain && <text x="24" y="21" textAnchor="middle" fontSize="9" fontWeight="800" fill={m.ink} fontFamily="Geist Variable, system-ui">{rank}</text>}
    </svg>
  )
}

/**
 * Identicon: a 5×5 mirrored pixel pattern in two colors derived from the
 * address, so each trader has a stable, recognizable face.
 */
function hashOf(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
export function Avatar({ address, size = 40, ring }: { address: string; size?: number; ring?: string }) {
  // People with a name get their initials; plain wallet addresses keep the pattern.
  const initials = /^[A-Z][a-z]+ [A-Z]\.$/.test(address) ? address[0] + address.split(' ')[1][0] : null
  const h = hashOf(address)
  const hue = 206 + (h % 12), hue2 = hue + 4
  const cells: [number, number][] = []
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) {
    // The lowest bit of this hash is nearly the same for every address, so a higher one decides.
    if (((hashOf(address + x + ':' + y) >>> 13) & 1) === 1) { cells.push([x, y]); if (x < 2) cells.push([4 - x, y]) }
  }
  return (
    <span className="avatar-ring grid shrink-0 place-items-center overflow-hidden rounded-full"
      style={{ width: size, height: size, background: `hsl(${hue} 78% 91%)`, ['--ring' as string]: ring ?? '#d2dff6' }}>
      {initials ? <span className="font-bold leading-none text-brand" style={{ fontSize: size * 0.36 }}>{initials}</span> : <svg viewBox="-1 -1 7 7" width={size * 0.62} height={size * 0.62} aria-hidden>
        {cells.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" rx="0.18" fill={`hsl(${hue2} 72% 50%)`} />)}
      </svg>}
    </span>
  )
}
