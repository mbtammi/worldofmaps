// Serverless function: dailyStats
// Returns aggregated stats for a given dayIndex.
// Reads from Redis if configured (api/_redisClient.js picks REST or a rediss:// socket) else uses volatile memory.
// Response fields: plays, wins, firstTry, firstTryRate, avgGuesses, medianGuesses, histogram, avgDurationMs, datasetId, updatedAt.
// Histogram keys are numeric guess counts (1..n). No user-level data returned.

import { getRedis } from './_redisClient.js'

let memoryBuffer = [] // Should mirror submitResult's fallback; duplication acceptable for simplicity

export default async function handler(req, res) {
  try {
    const dayIndex = parseInt(req.query.dayIndex)
    if (Number.isNaN(dayIndex)) return res.status(400).json({ error: 'dayIndex required' })

    const redis = getRedis()
    if (redis) {
      const baseKey = `daily:${dayIndex}:stats`
      const data = await redis.hgetall(baseKey)
      // Funnel counters written by api/event.js. Kept in a separate hash so the game's own
      // stats payload stays unchanged for older clients.
      const events = await redis.hgetall(`daily:${dayIndex}:events`)
      const num = (v) => parseInt(v || '0', 10)
      const funnel = {
        starts: num(events.game_start),
        firstGuesses: num(events.game_first_guess),
        abandons: num(events.game_abandon),
        shares: num(events.share_click),
        challenges: num(events.challenge_click),
        hardModeOn: num(events.hard_mode_on),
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
