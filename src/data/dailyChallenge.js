// Daily Challenge System
// Manages daily dataset rotation with timezone-aware switching

import { getAllAvailableDatasets } from './dataSources.js'
import { fetchDataset } from './dataFetcher.js'
import { VALID_DATASET_IDS } from './validDatasets.js'
import { PINNED_DAYS } from './pinnedDays.js'
import { devLog, warnLog, errorLog } from '../utils/logger.js'

// Mock localStorage for Node.js environments
const storage = typeof localStorage !== 'undefined' ? localStorage : {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  key: () => null,
  length: 0
}

// Challenge configuration
const CHALLENGE_CONFIG = {
  // What time (UTC) should the daily challenge reset?
  // Daily reset time: 07:00 Helsinki time.
  // Finland is UTC+2 (standard) / UTC+3 (DST). For simplicity we fix to 05:00 UTC which maps to 07:00 during standard time
  // and 08:00 during DST. If exact 07:00 local time across DST is required, we'd need to compute Europe/Helsinki offset.
  RESET_HOUR_UTC: 5,
  
  // How many days should we cycle through before repeating?
  CYCLE_LENGTH_DAYS: 365,
  
  // Seed for reproducible randomization
  RANDOM_SEED: 'worldofmaps2025',
  
  // Fallback datasets if API fails
  // Curated diverse fallback datasets (ordered). We rotate starting point daily for variety while remaining deterministic.
  FALLBACK_DATASETS: [
    'population-density',      // Demographic
    'gdp-per-capita',          // Economic
    'life-expectancy',         // Health
    'internet-users',          // Technology / access
    'forest-coverage',         // Environmental
    'unemployment-rate',       // Labor
    'co2-emissions'            // Climate (may be proxy / alt indicators when coverage low)
  ]
}

// Simple seeded random number generator (Linear Congruential Generator)
function seededRandom(seed) {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    const char = seed.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash // Convert to 32-bit integer
  }
  
  return function() {
    hash = ((hash * 1103515245) + 12345) & 0x7fffffff
    return hash / 0x7fffffff
  }
}

// Shuffle array using seeded random (Fisher-Yates shuffle)
function seededShuffle(array, seed) {
  const shuffled = [...array]
  const rng = seededRandom(seed)
  
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  
  return shuffled
}

// Which slot of the rotation today is: 0..CYCLE_LENGTH_DAYS-1. This is the number that picks
// the map and that the player sees as "Day N". It repeats every year by design, so it is the
// wrong key for anything that records history — use getAbsoluteDayIndex for that.
export function getCurrentDayIndex() {
  const rawIndex = getAbsoluteDayIndex()
  // Use modulo cycle length with positive normalization
  const cycleIndex = ((rawIndex % CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS) + CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS) % CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS
  return cycleIndex
}

// Days since the Unix epoch, counted from RESET_HOUR_UTC and never wrapped.
// Formula: floor( (nowUTC - resetHourUTC)/MS_PER_DAY ). Computing it from UTC rather than
// parsing a date string means the day rolls over at exactly RESET_HOUR_UTC regardless of the
// player's timezone or DST.
//
// getCurrentDayIndex() wraps at CYCLE_LENGTH_DAYS, which is right for picking a map and
// wrong for recording anything: cycle index 350 means 2026-12-03 and 2027-12-03 and every
// 3rd of December after that. Stats and funnel counters are keyed on this instead, so one
// key is always one calendar day and the series can be sorted.
//
// The two number spaces cannot collide. A cycle index is 0..364; an absolute index passed
// 20000 in 2024 and only grows. That is what lets the counters written under cycle keys
// before 2026-12-04 stay readable rather than needing a migration.
export function getAbsoluteDayIndex() {
  const MS_PER_HOUR = 60 * 60 * 1000
  const MS_PER_DAY = 24 * MS_PER_HOUR
  const nowUtcMs = Date.now() // JS Date.now is UTC-based epoch ms
  const shifted = nowUtcMs - (CHALLENGE_CONFIG.RESET_HOUR_UTC * MS_PER_HOUR)
  return Math.floor(shifted / MS_PER_DAY)
}

// Featured dataset weighting configuration (can be tuned)
const WEIGHTING_CONFIG = {
  ENABLED: (typeof process !== 'undefined' && process.env.WOM_WEIGHTED_ROTATION === 'true') || true, // default on; override with env
  FEATURED_FRACTION: 0.7, // 70% of days from the featured pool
  // Curated high-approachability / broad-interest datasets (keep list modest)
  FEATURED_DATASETS: [
    'population-density',
    // People, money, work
    'population-total',
    'population-growth',
    'population-ages-65',
    'gdp-per-capita',
    'gdp-total',
    'unemployment-rate',
    'inflation-rate',
    'land-area',
    // Life and health
    'life-expectancy',
    'infant-mortality',
    'maternal-mortality',
    'fertility-rate',
    'birth-rate',
    'death-rate',
    'healthcare-expenditure',
    'physicians-density',
    'hospital-beds',
    'diabetes-prevalence-total',
    'obesity-prevalence-male',
    'obesity-prevalence-female',
    'alcohol-consumption',
    'mental-health-proxy-suicide-rate',
    // Connectivity
    'internet-users',
    'mobile-subscriptions',
    'fixed-broadband',
    // Land and energy
    'forest-coverage',
    'renewable-energy',
    'agricultural-land-percent-land-area',
    // Schooling
    'literacy-rate',
    'education-expenditure',
    'tertiary-enrollment',
    // Infrastructure
    'electricity-access',
    'water-access',
    'sanitation-access',
    'urban-population',
    'urban-population-percent',
    // Society and state
    'corruption-perception',
    'democracy-index',
    'press-freedom',
    'happiness-index',
    'military-expenditure-percent-gdp',
    // Quiz-friendly trivia
    'timezones-count',
    'languages-count',
  ]
}

// Get the dataset ID for a specific day with optional weighted rotation logic
function getDatasetForDay(dayIndex) {
  const availableDatasets = getAllAvailableDatasets()
  // First filter by the catalog's availability metadata, then intersect with the
  // runtime-validated allowlist (datasets whose live World Bank / REST Countries
  // fetch actually passes the quality gate — generated by scripts/build-atlas-data.js
  // into src/data/validDatasets.js). Falls back to availability-only if the allowlist
  // is empty (e.g. the atlas snapshot hasn't been run yet).
  const availFiltered = availableDatasets.filter(d => d.estimatedAvailability === 'high' || d.estimatedAvailability === 'medium')
  const validSet = new Set(VALID_DATASET_IDS)
  const suitableDatasets = validSet.size > 0
    ? availFiltered.filter(d => validSet.has(d.id))
    : availFiltered

  if (suitableDatasets.length === 0) {
    warnLog('No suitable datasets found, using fallback')
    return CHALLENGE_CONFIG.FALLBACK_DATASETS[dayIndex % CHALLENGE_CONFIG.FALLBACK_DATASETS.length]
  }

  // A day players have already seen answers with what they saw, not with whatever the
  // current pool shuffles to. Checked against the live pool so a pinned dataset that later
  // fails the quality gate falls through to the normal rotation instead of 404ing.
  const pinned = PINNED_DAYS[dayIndex]
  if (pinned && suitableDatasets.some((d) => d.id === pinned)) return pinned

  // Helper to get the dataset for a given day index (original logic)
  function _getDatasetForDayIndex(idx) {
    if (!WEIGHTING_CONFIG.ENABLED) {
      const poolSize = suitableDatasets.length
      const cycleNumber = Math.floor(idx / poolSize)
      const positionInCycle = idx % poolSize
      const shuffleSeed = `${CHALLENGE_CONFIG.RANDOM_SEED}_cycle${cycleNumber}`
      const shuffled = seededShuffle(suitableDatasets, shuffleSeed)
      const chosen = shuffled[positionInCycle]
      devLog(`(Unweighted) Day ${idx}: cycle ${cycleNumber}, pos ${positionInCycle}/${poolSize}, dataset: ${chosen.id}`)
      return chosen.id
    }

    const featuredSet = new Set(WEIGHTING_CONFIG.FEATURED_DATASETS)
    const featuredPool = []
    const exploratoryPool = []
    for (const ds of suitableDatasets) {
      if (featuredSet.has(ds.id)) featuredPool.push(ds)
      else exploratoryPool.push(ds)
    }
    if (featuredPool.length === 0 || exploratoryPool.length === 0) {
      const poolSize = suitableDatasets.length
      const cycleNumber = Math.floor(idx / poolSize)
      const positionInCycle = idx % poolSize
      const shuffleSeed = `${CHALLENGE_CONFIG.RANDOM_SEED}_cycle${cycleNumber}`
      const shuffled = seededShuffle(suitableDatasets, shuffleSeed)
      const chosen = shuffled[positionInCycle]
      devLog(`(Fallback-unweighted) Day ${idx}: dataset ${chosen.id}`)
      return chosen.id
    }
    // New UNIQUE weighted permutation logic (no duplication):
    // We create a single-cycle ordering that front-loads featured datasets roughly according to FEATURED_FRACTION
    // but never repeats any dataset within that cycle.
    const totalPool = suitableDatasets.length
    const cycleNumber = Math.floor(idx / totalPool)
    const seedBase = `${CHALLENGE_CONFIG.RANDOM_SEED}_wperm${cycleNumber}`
    const shuffledFeatured = seededShuffle(featuredPool, seedBase + '_F')
    const shuffledExploratory = seededShuffle(exploratoryPool, seedBase + '_E')
    const pattern = []
    let fPtr = 0, ePtr = 0
    let fPlaced = 0, ePlaced = 0
    // A fraction the featured pool cannot sustain spends it early: at 0.7 with 14 featured in
    // a 125-day cycle, every featured dataset was placed by about position 20 and the
    // remaining 105 days were an undifferentiated lottery. Day 348 landed there and 20 of its
    // 37 players burned all five guesses. Capping the fraction at what the pool can actually
    // cover spreads the approachable days across the whole cycle instead.
    const targetFrac = Math.min(WEIGHTING_CONFIG.FEATURED_FRACTION, featuredPool.length / totalPool)
    for (let pos = 0; pos < totalPool; pos++) {
      // Expected featured count up to this position (1-based for expectation)
      const expectedFeatured = Math.round((pos + 1) * targetFrac)
      const canTakeFeatured = fPtr < shuffledFeatured.length
      const canTakeExploratory = ePtr < shuffledExploratory.length
      let takeFeatured = false
      if (canTakeFeatured && canTakeExploratory) {
        // If we are behind the expected featured count, take featured
        if (fPlaced < expectedFeatured) takeFeatured = true
        else takeFeatured = false
      } else if (canTakeFeatured) {
        takeFeatured = true
      } else if (canTakeExploratory) {
        takeFeatured = false
      }
      if (takeFeatured) {
        pattern.push(shuffledFeatured[fPtr++])
        fPlaced++
      } else {
        pattern.push(shuffledExploratory[ePtr++])
        ePlaced++
      }
    }
    // Sanity: ensure pattern length == totalPool & uniqueness
    if (pattern.length !== totalPool || new Set(pattern.map(p=>p.id)).size !== totalPool) {
      warnLog('Weighted permutation degeneracy detected; reverting to simple unified shuffle.')
      const unified = seededShuffle(suitableDatasets, seedBase + '_fallback')
      const positionInCycleFallback = ((idx % totalPool) + totalPool) % totalPool
      return unified[positionInCycleFallback].id
    }
    // JS % keeps the sign of the dividend, so a negative idx indexes off the front of the
    // array and yields undefined. Reachable every time a cycle wraps (idx - 1 === -1).
    const positionInCycle = ((idx % totalPool) + totalPool) % totalPool
    const chosen = pattern[positionInCycle]
    devLog(`(WeightedUnique) Day ${idx}: cycle ${cycleNumber}, pos ${positionInCycle}/${totalPool}, featuredPlaced=${fPlaced}, exploratoryPlaced=${ePlaced}, dataset=${chosen.id}`)
    return chosen.id
  }

  // Prevent same dataset two days in a row
  const todayId = _getDatasetForDayIndex(dayIndex)
  const yesterdayId = _getDatasetForDayIndex(dayIndex === 0 ? CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS - 1 : dayIndex - 1)
  if (todayId === yesterdayId && suitableDatasets.length > 1) {
    // Find the next dataset in the pattern that is not yesterday's
    for (let offset = 1; offset < suitableDatasets.length; offset++) {
      const altId = _getDatasetForDayIndex(dayIndex + offset)
      if (altId !== yesterdayId) {
        warnLog(`Prevented repeat: '${todayId}' was yesterday, using '${altId}' instead.`)
        return altId
      }
    }
    // Fallback: if all are the same (shouldn't happen), return todayId
    return todayId
  }
  return todayId
}

// Get today's dataset
export async function getTodaysDataset() {
  const todayIndex = getCurrentDayIndex()
  const datasetId = getDatasetForDay(todayIndex)

  // Daily rollover handling: when the computed day index changes, clear stale per-day progress keys.
  try {
    const lastIndexRaw = storage.getItem('worldofmaps_last_day_index')
    const lastIndex = lastIndexRaw != null ? parseInt(lastIndexRaw) : null
    if (lastIndex !== null && lastIndex !== todayIndex) {
      // Purge previous daily progress + cached global averages for cleanliness
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i)
        if (!k) continue
        if (k.startsWith('worldofmaps_daily_progress_') || k.startsWith('worldofmaps_global_avg_')) {
          try { storage.removeItem(k) } catch(_) {}
        }
      }
    }
    storage.setItem('worldofmaps_last_day_index', todayIndex.toString())
  } catch (e) {
    // Non-fatal; continue silently
  }

  devLog(`Today's challenge (day ${todayIndex}): primary '${datasetId}'`)

  const attemptIds = []
  const tried = new Set()

  // Build deterministic fallback rotation starting index based on dayIndex
  const fb = CHALLENGE_CONFIG.FALLBACK_DATASETS
  const rotate = todayIndex % fb.length
  const rotatedFallbacks = fb.slice(rotate).concat(fb.slice(0, rotate))

  // Ensure primary attempted first then rotatedFallbacks (excluding duplicates)
  const ordered = [datasetId, ...rotatedFallbacks.filter(id => id !== datasetId)]

  let lastError = null
  for (const id of ordered) {
    if (tried.has(id)) continue
    tried.add(id)
    try {
      devLog(`Attempting dataset '${id}' (order position ${attemptIds.length + 1}/${ordered.length})`)
      // Pass dayIndex to fetchDataset for deterministic option generation
      const raw = await fetchDataset(id, todayIndex)
      const ds = { ...raw }
      ds.challengeInfo = {
        dayIndex: todayIndex,
        // What the player sees ("Day 350") and what gets recorded are deliberately different
        // numbers: dayIndex wraps every 365 days, statsDay never does. See getAbsoluteDayIndex.
        statsDay: getAbsoluteDayIndex(),
        challengeDate: new Date().toISOString().split('T')[0],
        nextResetTime: getNextResetTime(),
        challengeId: `${id}-d${todayIndex}`,
        attemptedOrder: ordered,
        primaryId: datasetId
      }
      devLog(`Selected dataset '${id}' for day ${todayIndex} (primary was '${datasetId}', attempts: ${attemptIds.length + 1})`)
      return ds
    } catch (e) {
      lastError = e
      attemptIds.push(`${id}: ${e.message}`)
      warnLog(`Dataset '${id}' failed (${e.message}). Trying next fallback...`)
    }
  }

  errorLog(`All dataset attempts failed for day ${todayIndex}:`, attemptIds)
  throw new Error('Unable to load today\'s challenge. Please try again later.')
}

// Get the next reset time
function getNextResetTime() {
  // Build the reset instant in UTC directly. The previous version started from *local*
  // midnight tomorrow and then overwrote the UTC hour, which keeps the UTC calendar date —
  // so for any timezone where local midnight lands on a different UTC day, the result was a
  // time in the past and the countdown ran negative.
  const now = new Date()
  const next = new Date(now)
  next.setUTCHours(CHALLENGE_CONFIG.RESET_HOUR_UTC, 0, 0, 0)
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1)
  return next
}

// Get time until next reset (for display purposes)
export function getTimeUntilReset() {
  const now = new Date()
  const nextReset = getNextResetTime()
  const diff = nextReset.getTime() - now.getTime()
  
  const hours = Math.floor(diff / (1000 * 60 * 60))
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
  
  return { hours, minutes, totalMs: diff }
}

// Preview upcoming datasets (for admin/debug purposes)
export function getUpcomingDatasets(days = 7) {
  const currentDay = getCurrentDayIndex()
  const upcoming = []
  
  for (let i = 0; i < days; i++) {
    const dayIndex = (currentDay + i) % CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS
    const datasetId = getDatasetForDay(dayIndex)
    const date = new Date()
    date.setDate(date.getDate() + i)
    
    upcoming.push({
      dayIndex,
      date: date.toISOString().split('T')[0],
      datasetId,
      isToday: i === 0
    })
  }
  
  return upcoming
}

// Check if user has played today
export function hasPlayedToday() {
  const todayIndex = getCurrentDayIndex()
  const lastPlayedDay = storage.getItem('worldofmaps_last_played_day')
  
  return lastPlayedDay && parseInt(lastPlayedDay) === todayIndex
}

// Mark today as played
export function markTodayAsPlayed() {
  const todayIndex = getCurrentDayIndex()
  storage.setItem('worldofmaps_last_played_day', todayIndex.toString())
}

// Get dataset by specific date (for past-day archive plays).
// Returns the dataset with challengeInfo populated so DailyGame can read isPast / challengeDate.
export async function getDatasetByDate(dateString) {
  const targetDate = new Date(dateString + 'T00:00:00Z')
  if (isNaN(targetDate.getTime())) throw new Error(`Invalid date: ${dateString}`)

  const epochStart = new Date('1970-01-01T00:00:00Z')
  const fullDayIndex = Math.floor((targetDate.getTime() - epochStart.getTime()) / (1000 * 60 * 60 * 24))
  const cycleIndex = ((fullDayIndex % CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS) + CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS) % CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS

  const datasetId = getDatasetForDay(cycleIndex)
  const dataset = await fetchDataset(datasetId, cycleIndex)
  return {
    ...dataset,
    challengeInfo: {
      dayIndex: cycleIndex,
      // fullDayIndex is already the absolute day this date maps to, so an archive play
      // records against the day its puzzle belongs to rather than a wrapped cycle slot.
      statsDay: fullDayIndex,
      challengeDate: dateString,
      challengeId: `${datasetId}-d${fullDayIndex}`,
      primaryId: datasetId,
      isPast: true,
    },
  }
}

// Lightweight rotation lookup: given a YYYY-MM-DD string, return the dataset id (and cycle
// index) that maps to that date — without doing any network fetch. Used by the home page's
// "Yesterday's reveal" feature to surface the previous day's dataset title + stats.
export function getDatasetIdForDate(dateString) {
  const targetDate = new Date(dateString + 'T00:00:00Z')
  if (isNaN(targetDate.getTime())) throw new Error(`Invalid date: ${dateString}`)
  const epochStart = new Date('1970-01-01T00:00:00Z')
  const fullDayIndex = Math.floor((targetDate.getTime() - epochStart.getTime()) / (1000 * 60 * 60 * 24))
  const cycleIndex = ((fullDayIndex % CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS) + CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS) % CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS
  return { id: getDatasetForDay(cycleIndex), cycleIndex, fullDayIndex }
}

// Returns a YYYY-MM-DD string for the date that maps to a given days-since-epoch offset from today.
// daysAgo=0 returns today's UTC date; positive integers return past dates. Used by the archive page
// and the prerender script to enumerate past-day URLs.
export function getDateStringForDaysAgo(daysAgo) {
  const ms =
    Date.now() -
    CHALLENGE_CONFIG.RESET_HOUR_UTC * 60 * 60 * 1000 -
    daysAgo * 24 * 60 * 60 * 1000
  const d = new Date(ms)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Admin function to force refresh today's dataset
export function forceRefreshToday() {
  const todayIndex = getCurrentDayIndex()
  const cacheKey = `worldofmaps_data_daily_${todayIndex}`
  storage.removeItem(cacheKey)
  console.log('Forced refresh of today\'s dataset')
}

// Get dataset history - which datasets have been used in a date range
export function getDatasetHistory(startDayIndex, endDayIndex) {
  const history = []
  const seenDatasets = new Set()
  
  for (let i = startDayIndex; i <= endDayIndex; i++) {
    const datasetId = getDatasetForDay(i)
    const date = new Date()
    date.setDate(date.getDate() + (i - getCurrentDayIndex()))
    
    history.push({
      dayIndex: i,
      date: date.toISOString().split('T')[0],
      datasetId,
      isFirstOccurrence: !seenDatasets.has(datasetId)
    })
    
    seenDatasets.add(datasetId)
  }
  
  return {
    history,
    uniqueDatasetsUsed: seenDatasets.size,
    totalDays: endDayIndex - startDayIndex + 1
  }
}

// Get statistics about dataset rotation
export function getRotationStats() {
  const availableDatasets = getAllAvailableDatasets()
  const suitableDatasets = availableDatasets.filter(dataset => 
    dataset.estimatedAvailability === 'high' || dataset.estimatedAvailability === 'medium'
  )
  
  const poolSize = suitableDatasets.length
  const currentDay = getCurrentDayIndex()
  const currentCycle = Math.floor(currentDay / poolSize)
  const positionInCycle = currentDay % poolSize
  const daysUntilNewCycle = poolSize - positionInCycle
  
  return {
    totalAvailableDatasets: poolSize,
    currentCycle: currentCycle,
    positionInCycle: positionInCycle,
    daysUntilNewCycle: daysUntilNewCycle,
    guaranteedUniqueDays: poolSize,
    datasetList: suitableDatasets.map(d => d.id)
  }
}

export default {
  getTodaysDataset,
  getCurrentDayIndex,
  getTimeUntilReset,
  getUpcomingDatasets,
  hasPlayedToday,
  markTodayAsPlayed,
  getDatasetByDate,
  forceRefreshToday,
  getDatasetHistory,
  getRotationStats
}