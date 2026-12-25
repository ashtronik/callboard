// Team-name matching shared by the keeper, the estimate engine and the web API.
// Feeds spell teams differently ("Man Utd", "Manchester United FC"), so names
// are compared in a normalized form.

export function norm(s) {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace('man utd', 'manchester united').replace('man city', 'manchester city')
    .replace("nott'm forest", 'nottingham forest').replace('spurs', 'tottenham hotspur')
    .replace('wolves', 'wolverhampton').replace('koln', 'cologne')
    .replace(/\b(and|fc|cf|afc|rcd|ca|ud|sd|rc|r|club|de|1|sv|tsg|vfl|vfb|ssc|ac|as|us|bc|fsv)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

/** True if two team names refer to the same team. */
export function sameTeam(a, b) {
  const x = norm(a), y = norm(b)
  if (x === y) return true
  return x.length > 3 && y.length > 3 && (x.includes(y) || y.includes(x))
}
