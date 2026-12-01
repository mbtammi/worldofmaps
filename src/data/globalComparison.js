// Folds the /api/dailyStats payload into the one shape the stats panel's global section
// renders. That endpoint has four observed shapes: no Redis configured (what production
// serves today), Redis up but nobody has finished the day yet, a healthy day, and a failed
// fetch that carries nothing but { avgGuesses: null }. Three of the four hand back numbers
// that are real but meaningless, so they all collapse into { available: false } and the
// section renders nothing at all. There is deliberately no third state for the caller to
// get wrong.
import { GUESS_BUCKETS, bucketForGuessCount } from './gameStats.js'

// Below this many recorded plays the day's numbers read as noise rather than a comparison.
// Also gates the "Played today" social-proof row, which is the same judgement call.
export const GLOBAL_MIN_PLAYS = 20

// The global histogram is keyed by raw guess count (1..50) and counts losses as well as
// wins, so these entries are the only honest basis for both the bucket fold and the
// "faster than" share. Anything that is not a positive count under a positive integer key
// is dropped rather than trusted.
function histogramEntries(histogram) {
  if (!histogram || typeof histogram !== 'object') return []
  return Object.entries(histogram)
    .map(([key, count]) => [Number(key), Number(count)])
    .filter(([guesses, count]) => Number.isInteger(guesses) && guesses >= 1 && Number.isFinite(count) && count > 0)
}

const sumCounts = (entries) => entries.reduce((total, [, count]) => total + count, 0)

// The feature's whole safety story, in one predicate. A day with no Redis behind it, a day
// nobody has finished, a three-play sample and a failed fetch are all equally unshowable.
const isComparable = (payload, entries) =>
  Boolean(payload) &&
  typeof payload === 'object' &&
  payload.storage === 'redis' &&
  Number.isFinite(payload.plays) &&
  payload.plays >= GLOBAL_MIN_PLAYS &&
  sumCounts(entries) > 0 &&
  Number.isFinite(payload.avgGuesses)

function buildYou(you, entries, pctOfPlays) {
  if (!you || typeof you !== 'object') return null
  const guessCount = Number(you.guessCount)
  if (!Number.isInteger(guessCount) || guessCount < 1) return null
  const bucket = bucketForGuessCount(guessCount)

  // A loss has nothing to brag about, and "faster than 0% of players" reads worse than
  // silence, so both land on null instead of a number the caller has to special-case.
  if (!you.isWon) return { bucket, guessCount, isWon: false, fasterThanPct: null }
  const slower = sumCounts(entries.filter(([guesses]) => guesses > guessCount))
  const share = pctOfPlays(slower)
  return { bucket, guessCount, isWon: true, fasterThanPct: share > 0 ? share : null }
}

/**
 * @returns {{available: false}} | {{
 *   available: true,
 *   plays: number,
 *   avgGuesses: number,
 *   solvedPct: number,
 *   distribution: Array<{bucket: string, count: number, pct: number}>,
 *   you: null | { bucket: string, guessCount: number, isWon: boolean, fasterThanPct: number|null }
 * }}
 */
export function buildGlobalComparison(payload, you = null) {
  try {
    const entries = histogramEntries(payload && payload.histogram)
    if (!isComparable(payload, entries)) return { available: false }

    const plays = payload.plays
    const pctOfPlays = (count) => Math.round((count / plays) * 100)

    const byBucket = new Map(GUESS_BUCKETS.map((bucket) => [bucket, 0]))
    for (const [guesses, count] of entries) {
      const bucket = bucketForGuessCount(guesses)
      byBucket.set(bucket, byBucket.get(bucket) + count)
    }

    const wins = Number.isFinite(payload.wins) ? payload.wins : 0

    return {
      available: true,
      plays,
      avgGuesses: Math.round(payload.avgGuesses * 10) / 10,
      solvedPct: pctOfPlays(wins),
      distribution: GUESS_BUCKETS.map((bucket) => {
        const count = byBucket.get(bucket)
        return { bucket, count, pct: pctOfPlays(count) }
      }),
      you: buildYou(you, entries, pctOfPlays),
    }
  } catch {
    return { available: false }
  }
}
