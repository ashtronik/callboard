import { Link } from 'react-router-dom'
import { buttonPrimary, buttonSecondary } from './ui'

/** For an address that leads nowhere. */
export function Missing({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <h1 className="display text-[30px] md:text-[38px]">{title}</h1>
      <p className="mt-2 text-text-2">{text}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link to="/markets" className={buttonPrimary}>See all markets</Link>
        <Link to="/sports" className={buttonSecondary}>See matches</Link>
      </div>
    </div>
  )
}
