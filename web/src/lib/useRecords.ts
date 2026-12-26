import { useEffect, useState } from 'react'
import { loadRecords, type Records } from './record'

const EVERY = 60_000

/** Everyone's record. Null until read; keeps the last answer when a new one can't be read. */
export function useRecords(): { records: Records | null; down: boolean } {
  const [records, setRecords] = useState<Records | null>(null)
  const [down, setDown] = useState(false)
  useEffect(() => {
    let alive = true
    const read = () => loadRecords().then((r) => { if (alive) { setRecords(r); setDown(false) } }, () => { if (alive) setDown(true) })
    read()
    const t = setInterval(() => { if (!document.hidden) read() }, EVERY)
    window.addEventListener('online', read)
    return () => { alive = false; clearInterval(t); window.removeEventListener('online', read) }
  }, [])
  return { records, down }
}
