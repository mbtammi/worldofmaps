// Serverless function: dailyStats
// Returns aggregated stats for a given dayIndex.
// Reads from Redis if configured (api/_redisClient.js picks REST or a rediss:// socket) else uses volatile memory.
// Response fields: plays, wins, firstTry, firstTryRate, avgGuesses, medianGuesses, histogram, avgDurationMs, datasetId, updatedAt.
// Histogram keys are numeric guess counts (1..n). No user-level data returned.

import { getRedis } from './_redisClient.js'

let memoryBuffer = [] // Should mirror submitResult's fallback; duplication acceptable for simplicity

// Counters written before 2026-12-04 were keyed on the 365-day rotation index, which repeats
// every year and so cannot carry a date. They are keyed on the absolute day now (see
// dailyChallenge.getAbsoluteDayIndex). For the days that straddle the change, read both keys
// and add them: every write landed in exactly one of the two, so the sum cannot double count.
// A cycle index is 0..364 and an absolute index is five digits, so the two never name the
// same key, and this whole path stops doing anything once the window is behind us.
const LEGACY_CYCLE_KEYS_UNTIL_DAY = 20791 // 2026-12-04, the day absolute keys went live
const CYCLE_LENGTH_DAYS = 365

async function readDayHash(redis, dayIndex, suffix) {
  const current = (await redis.hgetall(`daily:${dayIndex}:${suffix}`)) || {}
  const legacyDay = ((dayIndex % CYCLE_LENGTH_DAYS) + CYCLE_LENGTH_DAYS) % CYCLE_LENGTH_DAYS
  // legacyDay === dayIndex means the caller passed a cycle index, so there is nothing older
  // to merge and reading again would count the same hash twice.
  if (dayIndex > LEGACY_CYCLE_KEYS_UNTIL_DAY || legacyDay === dayIndex) return current

  const legacy = (await redis.hgetall(`daily:${legacyDay}:${suffix}`)) || {}
  const merged = { ...legacy }
  for (const [k, v] of Object.entries(current)) {
    if (k === 'datasetId') merged[k] = v
    else if (k === 'updatedAt') merged[k] = String(Math.max(parseInt(v || '0', 10), parseInt(legacy[k] || '0', 10)))
    else merged[k] = String(parseInt(v || '0', 10) + parseInt(legacy[k] || '0', 10))
  }
  return merged
}

export default async function handler(req, res) {
  try {
    const dayIndex = parseInt(req.query.dayIndex)
    if (Number.isNaN(dayIndex)) return res.status(400).json({ error: 'dayIndex required' })

    const redis = getRedis()
    if (redis) {
      const data = await readDayHash(redis, dayIndex, 'stats')
      // Funnel counters written by api/event.js. Kept in a separate hash so the game's own
      // stats payload stays unchanged for older clients.
      const events = await readDayHash(redis, dayIndex, 'events')
      const num = (v) => parseInt(v || '0', 10)
      const funnel = {
        starts: num(events.game_start),
        firstGuesses: num(events.game_first_guess),
        // How the day's starts split by what the browser last did. These four add up to
        // starts; startReplayToday is the reload share, so starts minus it is closer to the
        // number of distinct loads than starts alone.
        startNew: num(events.start_new),
        startReplayToday: num(events.start_replay_today),
        startReturnRecent: num(events.start_return_recent),
        startReturnLapsed: num(events.start_return_lapsed),
        abandons: num(events.game_abandon),
        shares: num(events.share_click),
        challenges: num(events.challenge_click),
        // The share sheet's own numbers. sheetOpens is the denominator: opens far above the
        // sum of the rest means players go looking for a way to share and leave without one.
        sheetOpens: num(events.share_sheet_open),
        sheetSystem: num(events.share_sheet_system),
        sheetCopy: num(events.share_sheet_copy),
        sheetImage: num(events.share_sheet_image),
        shareWhatsapp: num(events.share_to_whatsapp),
        shareTwitter: num(events.share_to_twitter),
        shareTelegram: num(events.share_to_telegram),
        shareReddit: num(events.share_to_reddit),
        shareFacebook: num(events.share_to_facebook),
        hardModeOn: num(events.hard_mode_on),
        // Collected since hard mode shipped and never reported, so the on count alone looked
        // like adoption when it is really toggles in one direction.
        hardModeOff: num(events.hard_mode_off),
        archivePlays: num(events.archive_play),
        yearStarts: num(events.year_start),
        yearSubmits: num(events.year_submit),
      }
      // A day with starts but no finished games still has a story to tell - that is the
      // abandonment case - so the funnel goes out even when the stats hash is empty.
      if (!Object.keys(data).length) {
        return res.status(200).json({
          dayIndex,
          plays: 0,
          wins: 0,
          histogram: {},
          avgGuesses: null,
          funnel,
          completionRate: (funnel.firstGuesses || funnel.starts) ? 0 : null,
          completionBasis: funnel.firstGuesses ? 'first_guess' : 'page_load',
          storage: 'redis',
          transport: redis.transport,
        })
      }
      const plays = parseInt(data.plays || '0')
      const wins = parseInt(data.wins || '0')
      const firstTry = parseInt(data.firstTry || '0')
      const durationTotal = parseInt(data.durationTotal || '0')

      // Build histogram
      const histogram = {}
      let sum = 0
      for (let k in data) {
        if (k.startsWith('g_')) {
          const g = parseInt(k.slice(2))
            histogram[g] = parseInt(data[k])
            sum += g * histogram[g]
        }
      }
      const avgGuesses = plays > 0 ? +(sum / plays).toFixed(2) : null

      // Median calculation from histogram
      let median = null
      if (plays > 0) {
        const sorted = Object.keys(histogram).map(n=>parseInt(n)).sort((a,b)=>a-b)
        let cumulative = 0
        const mid = plays / 2
        for (const g of sorted) {
          cumulative += histogram[g]
          if (cumulative >= mid) { median = g; break }
        }
      }

      return res.status(200).json({
        dayIndex,
        datasetId: data.datasetId || null,
        plays,
        wins,
        firstTry,
        firstTryRate: wins ? +(firstTry / wins * 100).toFixed(1) : 0,
        avgGuesses,
        medianGuesses: median,
        histogram,
        avgDurationMs: (plays && durationTotal) ? Math.round(durationTotal / plays) : null,
        updatedAt: data.updatedAt ? parseInt(data.updatedAt) : null,
        funnel,
        // Of the players who committed a guess, how many finished. Measured against
        // game_start this read as 52%, but that denominator counts page loads, including a
        // finisher reloading, so it understated completion by an unknown margin. Days before
        // game_first_guess shipped have no firstGuesses, so they keep the old basis and stay
        // comparable with what was reported at the time.
        completionRate: funnel.firstGuesses
          ? +((plays / funnel.firstGuesses) * 100).toFixed(1)
          : funnel.starts
            ? +((plays / funnel.starts) * 100).toFixed(1)
            : null,
        completionBasis: funnel.firstGuesses ? 'first_guess' : 'page_load',
        storage: 'redis',
        transport: redis.transport,
      })
    }

    // In-memory fallback: a per-lambda buffer that empties on every cold start and is not
    // shared between the function that writes and the one that reads. Fine for local dev,
    // useless in production - and indistinguishable from "nobody played" unless it says so.
    const filtered = memoryBuffer.filter(r => r.dayIndex === dayIndex)
    if (!filtered.length) return res.status(200).json({ dayIndex, plays: 0, wins: 0, histogram: {}, avgGuesses: null, storage: 'memory' })
    const plays = filtered.length
    const wins = filtered.filter(r => r.winFlag).length
    const histogram = {}
    let sum = 0
    let firstTry = 0
    filtered.forEach(r => {
      histogram[r.g] = (histogram[r.g] || 0) + 1
      sum += r.g
      if (r.winFlag && r.g === 1) firstTry++
    })
    const avgGuesses = +(sum / plays).toFixed(2)
    return res.status(200).json({ dayIndex, plays, wins, histogram, avgGuesses, firstTry, firstTryRate: wins ? +(firstTry / wins * 100).toFixed(1) : 0, storage: 'memory' })
  } catch (e) {
    console.error('dailyStats error', e)
    return res.status(500).json({ error: 'Server error' })
  }
}
