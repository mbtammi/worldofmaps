// Serverless function: event
//
// Counts a handful of named funnel events per day. Deliberately tiny: Vercel's custom events
// need a Pro team, and the one thing we could not see was how many people load the game and
// never finish it — api/submitResult.js only fires on completion.
//
// Storage: one Redis hash per day (`daily:<absoluteDay>:events`), one counter per event name.
// The key is the absolute day, not the 365-day rotation index, so a key names one calendar
// day and the series can be ordered. See dailyChallenge.getAbsoluteDayIndex.
// No identifiers, no payloads, no per-user rows — just counters, same privacy posture as
// submitResult. Falls back to an in-memory tally when Redis is not configured (local dev).
//
// Event names are allow-listed. The endpoint is public and unauthenticated, so without a
// fixed list any caller could write arbitrary fields into the hash.

import { getRedis } from './_redisClient.js'

const EVENTS = [
  'game_start', // daily game finished loading and is playable. A page load, not an attempt:
                // it fires for a visitor who never guesses, and again when someone who
                // already finished reloads the page.
  'game_first_guess', // the player actually committed a guess. The honest denominator.
  // How each start classifies itself, from the date of that browser's last finished game.
  // One of these fires with every game_start, so the four sum to starts. Still counters:
  // the browser decides its own bucket and sends a name, never anything identifying.
  'start_new', // no finished game on this device before
  'start_replay_today', // already finished today — a reload, not another player
  'start_return_recent', // last finished 1-2 days ago; the daily habit is intact
  'start_return_lapsed', // last finished 3+ days ago; won back
  'game_abandon', // left with a game in progress (beacon on page hide)
  'share_click', // the result panel's own Share button
  'challenge_click',
  // The share sheet behind "More Share Options", which reported nothing at all while
  // share_click sat at zero for five days. Zero shares and shares we could not see looked
  // identical. One share_to_<key> per target in ShareSheet's shareTargets: the name is built
  // from that key, so a new target without a line here is rejected as unknown.
  'share_sheet_open', // opened the sheet, the denominator for everything below
  'share_sheet_system', // the OS share sheet
  'share_sheet_copy', // copied the result text
  'share_sheet_image', // saved the story image, so the destination is unknowable
  'share_to_whatsapp',
  'share_to_twitter',
  'share_to_telegram',
  'share_to_reddit',
  'share_to_facebook',
  'hard_mode_on',
  'hard_mode_off',
  'archive_play',
  'year_start',
  'year_submit',
]

let memoryTally = {} // volatile fallback, reset on cold start

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  try {
    // sendBeacon posts a Blob, so the body may arrive as a string rather than parsed JSON.
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
    const { name, dayIndex } = body

    if (!EVENTS.includes(name)) return res.status(400).json({ error: 'Unknown event' })
    const day = parseInt(dayIndex, 10)
    if (!Number.isFinite(day)) return res.status(400).json({ error: 'dayIndex required' })

    const redis = getRedis()
    if (redis) {
      await redis.hincrby(`daily:${day}:events`, name, 1)
    } else {
      memoryTally[day] = memoryTally[day] || {}
      memoryTally[day][name] = (memoryTally[day][name] || 0) + 1
    }
    return res.status(200).json({ ok: true })
  } catch (e) {
    console.error('event error', e)
    return res.status(500).json({ error: 'Server error' })
  }
}

export { EVENTS }
