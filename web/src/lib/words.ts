// Reads the parts of a typed command that don't depend on any match: spelling,
// numbers written as words, goals lines and days.

/** Lower case, no accents, no punctuation except the signs a bet needs: . + - $ */
export const plain = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ø/g, 'o').replace(/[đð]/g, 'd').replace(/ı/g, 'i').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/æ/g, 'ae')
    .replace(/[’']s\b/g, '').replace(/[’']/g, '')
    .replace(/(\d),(?=\d{3})/g, '$1').replace(/(\d+(?:\.\d+)?)k\b/g, (_, n) => String(Math.round(Number(n) * 1000)))
    .replace(/[£€]/g, '$').replace(/[^a-z0-9.+$ -]+/g, ' ').replace(/\.(?!\d)/g, ' ')
    .replace(/([a-z0-9])-(?=[a-z])/g, '$1 ').replace(/-(?!\d)/g, ' ')
    .replace(/\s+/g, ' ').trim()

export const has = (text: string, words: string) => ` ${text} `.includes(` ${words} `)

const SMALL = 'one two three four five six seven eight nine'.split(' ')
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const FIXED: Record<string, number> = { fiver: 5, tenner: 10, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15 }
const THINGS = 'goals?|corners?|points?|pts|rebounds?|rebs?|boards|assists?|threes|3s|3 pointers?|three pointers?|shots?|cards?|bookings?'
/**
 * "a tenner", "twenty five" and "two hundred" as figures. One to four stay
 * words unless they count something, so "the bitcoin one" is not a number.
 */
export const figures = (text: string) => text
  .replace(new RegExp(`\\b(?:(an?|${SMALL.join('|')}) )?hundred\\b`, 'g'), (_, n) => String(100 * Math.max(1, SMALL.indexOf(n) + 1)))
  .replace(new RegExp(`\\b(${TENS.join('|')})(?: (${SMALL.join('|')}))?\\b`, 'g'), (_, t, u) => String(20 + 10 * TENS.indexOf(t) + (u ? SMALL.indexOf(u) + 1 : 0)))
  .replace(new RegExp(`\\b(${Object.keys(FIXED).join('|')})\\b`, 'g'), (w) => String(FIXED[w]))
  .replace(/\bthree pointers?\b/g, 'threes')
  .replace(new RegExp(`\\b(one|two|three|four)(?= (?:or more|or fewer|or less|plus|clear|first half|${THINGS})\\b)`, 'g'), (w) => String(SMALL.indexOf(w) + 1))
  .replace(/(?<=\b(?:by|scores?|scoring|over|under|than|least|most) )(one|two|three|four)\b/g, (w) => String(SMALL.indexOf(w) + 1))

export type Unit = 'goals' | 'corners' | 'points' | 'rebounds' | 'assists' | 'threes' | 'shots' | 'cards'
const unitOf = (word: string | undefined): Unit | null => {
  if (!word) return null
  if (/^(3|three|threes)/.test(word)) return 'threes'
  if (/^(reb|board)/.test(word)) return 'rebounds'
  if (/^(point|pts)/.test(word)) return 'points'
  if (/^(card|booking)/.test(word)) return 'cards'
  return (['goals', 'corners', 'assists', 'shots'] as const).find((u) => u.startsWith(word.slice(0, 4))) ?? null
}

export interface Line {
  /** Always a half, so a bet can't end level: "at least 3" is 2.5. */
  line: number
  over: boolean
  unit: Unit | null
  /** A bare count, "3 goals": at least that many for a player, unclear for a match. */
  bare: boolean
  text: string
}

const N = '(\\d+(?:\\.\\d+)?)'
const OF = `(?: (?:(?:total|match|game|more|first half|1st half) )*(${THINGS})(?: on (?:target|goal))?)?(?![\\w.])`
// "over 9.5 corners" and "corners over 9.5".
const SAID = new RegExp(`(?:\\b(${THINGS}) )?\\b(no more than|not more than|at most|fewer than|less than|under|below|no fewer than|no less than|at least|more than|over|above) ${N}${OF}`)
// Not "@0" or "#0": those are the marks who.ts leaves for teams and players.
const COUNT = new RegExp(`(?<![\\w.$@#-])${N}(\\+| or more| plus| or fewer| or less)?${OF}(\\+| or more| plus| or fewer| or less)?`)
const AWAY = new RegExp(`\\b(over|under)\\b(.*?)(?<![\\w.$@#-])(\\d+\\.5)(?![\\w.])`)

/** "under 3 goals", "at least 2.5" and "3+ corners" each name one side of one line. */
export function lineIn(text: string): Line | null {
  const said = SAID.exec(text)
  if (said) {
    const n = Number(said[3]), half = n % 1 === 0.5
    const over = /^(no fewer than|no less than|at least|more than|over|above)$/.test(said[2])
    const beyond = /^(no more than|not more than|at most|more than|over|above)$/.test(said[2])
    return { line: half ? n : beyond ? n + 0.5 : n - 0.5, over, unit: unitOf(said[4] ?? said[1]), bare: false, text: said[0] }
  }
  for (const m of text.matchAll(new RegExp(COUNT, 'g'))) {
    if (!m[2] && !m[3]) continue
    const n = Number(m[1])
    if (n % 1) continue
    // "3 or more goals" and "3 goals or more".
    const said = m[2] ?? m[4], fewer = / or (fewer|less)/.test(said ?? '')
    return { line: fewer ? n + 0.5 : n - 0.5, over: !fewer, unit: unitOf(m[3]), bare: !said, text: m[0].trim() }
  }
  // "the over in villa leeds 2.5"
  const away = AWAY.exec(text)
  return away && { line: Number(away[3]), over: away[1] === 'over', unit: null, bare: false, text: away[3] }
}

// ---------- days ----------

const DAYS = 'sunday monday tuesday wednesday thursday friday saturday'.split(' ')
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const MONTH_DAY = new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?(?![\\w.])`)
const DAY_MONTH = new RegExp(`(?<![\\w.])(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH}\\b`)

export interface When { from: number; to: number; text: string }
/** The day somebody named, in their own time zone. Tonight runs until 6 in the morning. */
export function whenIn(text: string, now: number): When | null {
  const day = (offset: number, hours = 0) => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, hours).getTime() }
  const span = (offset: number, words: string, late = 0): When => ({ from: day(offset), to: day(offset + 1, late), text: words })
  const near = /\b(tonight|today|tomorrow(?: (?:night|evening|afternoon|morning))?)\b/.exec(text)
  if (near) return near[1] === 'tonight' ? span(0, near[0], 6) : near[1] === 'today' ? span(0, near[0]) : span(1, near[0], /night|evening/.test(near[0]) ? 6 : 0)
  const named = new RegExp(`\\b(${DAYS.join('|')})\\b`).exec(text)
  if (named) return span((DAYS.indexOf(named[1]) - new Date(now).getDay() + 7) % 7, named[0])
  const md = MONTH_DAY.exec(text), dm = md ? null : DAY_MONTH.exec(text), boxing = /\bboxing day\b/.exec(text)
  const found = md ?? dm ?? boxing
  if (!found) return null
  const month = boxing && found === boxing ? 11 : MONTHS.indexOf((md ? md[1] : dm![2]).slice(0, 3))
  const date = boxing && found === boxing ? 26 : Number(md ? md[2] : dm![1])
  const today = new Date(now)
  // Dates are always ahead: "Jan 2" said in December is next year.
  const year = today.getFullYear() + (month < today.getMonth() - 1 ? 1 : 0)
  return { from: new Date(year, month, date).getTime(), to: new Date(year, month, date + 1).getTime(), text: found[0] }
}

// ---------- spelling ----------

/** One letter wrong, missing, added, or two swapped. */
export function near(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0
  while (i < a.length && a[i] === b[i]) i++
  while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j)
  return (x.length < 2 && y.length < 2) || (x.length === 2 && x === y[1] + y[0])
}
