// One person's record: how often they were right, where, and their last bets.
import { priceShort } from '../lib/betCard'
import { config } from '../lib/config'
import { tusdDown, tusdSigned as signed } from '../lib/format'
import { against, profitOf, share, type TrackRecord } from '../lib/record'
import { Dialog } from './Dialog'

export function RecordDialog({ record: r, name, onClose }: { record: TrackRecord; name: string; onClose: () => void }) {
  const profit = profitOf(r), said = against(r)
  return (
    <Dialog title={name === 'You' ? 'Your track record' : `Track record of ${name}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-bg p-4">
        <span className="num text-[40px] font-bold leading-none text-brand">{share(r)}%</span>
        <span><b className="block">{r.right} of {r.done} right</b><span className="text-[13px] text-text-2">All finished bets</span></span>
        <span className="ml-auto text-right"><b className={`num block ${profit < 0n ? 'text-no' : 'text-yes'}`}>{signed(profit)}</b><span className="text-[13px] text-text-2">Profit, tUSD</span></span>
      </div>
      <p className="mt-3 text-[13.5px] text-text-2">{said && `${said} `}A bet counts as right when more money came back than went in.</p>
      <h3 className="mb-2 mt-5 text-[14px] font-semibold">{name === 'You' ? 'Where you are right' : 'Where they are right'}</h3>
      <ul className="space-y-2.5">
        {([['Matches', r.by.match], ['Players', r.by.player]] as const).map(([label, c]) => (
          <li key={label} className="grid grid-cols-[72px_1fr_72px] items-center gap-3 text-[13.5px]">
            <span>{label}</span>
            <span className="prob-track h-2 overflow-hidden rounded-full" aria-hidden><span className="block h-full rounded-full bg-brand-strong" style={{ width: `${share(c)}%` }} /></span>
            <span className="num text-right text-text-2">{c.done ? `${c.right} of ${c.done}` : 'None yet'}</span>
          </li>
        ))}
      </ul>
      <h3 className="mb-1 mt-5 text-[14px] font-semibold">Last bets</h3>
      <ul className="divide-y divide-border">
        {r.last.map((b) => (
          <li key={String(b.id)} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
            <span className="min-w-0">
              <span className="block break-words font-medium">{b.question}</span>
              <span className="num text-[12.5px] text-text-2">{b.held ? `${b.held.yes ? 'Yes' : 'No'} at ${priceShort(BigInt(b.held.price))}` : `Put in ${tusdDown(b.spent)}, got ${tusdDown(b.received)} back`}</span>
            </span>
            <b className={`num shrink-0 ${(b.held ? b.held.won : b.right) ? 'text-yes' : 'text-no'}`}>{b.held ? (b.held.won ? 'Won' : 'Lost') : signed(b.received - b.spent)}</b>
          </li>
        ))}
      </ul>
      <a className="mt-3 inline-block py-2 text-[13px] text-text-2 underline hover:text-text" href={`${config.explorer}/account/${r.who}`} target="_blank" rel="noreferrer">See this wallet on Stellar</a>
    </Dialog>
  )
}
