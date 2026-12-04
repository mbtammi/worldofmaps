// Game Statistics Management
// Handles localStorage persistence for game stats

const STATS_KEY = 'worldofthemaps_stats'

// The guess histogram is bucketed 1..5 plus '6+', and both the bucket list and the >= 6
// threshold used to be written out at every read and write site. One copy had already
// drifted to `> 6`, which silently highlighted a bucket that does not exist. Everything
// that names a bucket goes through these.
export const GUESS_BUCKETS = ['1', '2', '3', '4', '5', '6+']
export const bucketForGuessCount = (n) => (n >= 6 ? '6+' : String(n))
const emptyGuessBuckets = () => Object.fromEntries(GUESS_BUCKETS.map((b) => [b, 0]))

// Built fresh on every call. As a single shared object its nested members (the guess
// histogram and the two per-dataset maps) were handed out by reference: getStats spreads
// one level deep, so every caller that did not already have stored stats received the *same*
// gamesWonByGuesses object and wrote its wins straight into the module default. One player
// finishing a game put a phantom win in the next fresh reader's histogram.
const createDefaultStats = () => ({
  totalGames: 0,
  totalWins: 0,
  totalGuesses: 0,
  winStreak: 0,
  maxWinStreak: 0,
  firstTryWins: 0,
  totalTimeMs: 0,
  fastestMs: null,
  hintsUsedTotal: 0,
  gamesWithHints: 0,
  gamesWonByGuesses: emptyGuessBuckets(),
  lastPlayedDate: null,
  playedToday: false,
  datasetStats: {}, // Track stats per dataset type (e.g., population)
  datasetIdStats: {} // Track stats per specific dataset id (e.g., population-density-2022)
})

// Get current stats from localStorage
export const getStats = () => {
  try {
    const stored = localStorage.getItem(STATS_KEY)
    if (stored) {
      const stats = JSON.parse(stored)
      // Merge with defaults to handle new properties
      return { ...createDefaultStats(), ...stats }
    }
  } catch (error) {
    console.error('Error loading stats:', error)
  }
  return createDefaultStats()
}

// Save stats to localStorage
export const saveStats = (stats) => {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats))
  } catch (error) {
    console.error('Error saving stats:', error)
  }
}

// Update stats after a game completion.
// Pass { isDaily: false } for Free Play so it doesn't pollute the daily streak / histogram.
export const updateStatsAfterGame = (gameResult, { isDaily = true } = {}) => {
  const {
    isWon,
    guessCount,
    datasetType,
    datasetTitle,
    datasetId,
    durationMs = 0,
    hintsRevealed = 0
  } = gameResult

  // Free Play is meant to be casual / unlimited — leave the daily counters and streak alone.
  // We still update per-dataset stats below so users can see their history per indicator.
  const stats = getStats()
  const today = new Date().toDateString()
  const yesterday = new Date(Date.now() - 86400000).toDateString()

  if (isDaily) {
    // Daily counters
    stats.totalGames += 1
    stats.totalGuesses += guessCount
    if (durationMs) {
      stats.totalTimeMs += durationMs
      if (stats.fastestMs === null || durationMs < stats.fastestMs) stats.fastestMs = durationMs
    }

    if (isWon) {
      stats.totalWins += 1
      // Streak continuity: only extend the streak if the previous play was today or yesterday.
      // Skipping one or more days resets the streak to 1 (today restarts it from scratch).
      const prev = stats.lastPlayedDate
      if (prev === today) {
        // Already counted today. A second win on the same date must not extend the streak —
        // the hard-mode toggle reloads into its own progress namespace, so the day's puzzle
        // can be replayed with the answer known.
      } else if (prev === yesterday || prev == null) {
        stats.winStreak += 1
      } else {
        stats.winStreak = 1
      }
      stats.maxWinStreak = Math.max(stats.maxWinStreak, stats.winStreak)
      if (guessCount === 1) stats.firstTryWins += 1

      // Track wins by guess count
      const guessKey = bucketForGuessCount(guessCount)
      stats.gamesWonByGuesses[guessKey] += 1
    } else {
      // Any daily loss resets the streak
      stats.winStreak = 0
    }

    stats.lastPlayedDate = today
    stats.playedToday = true
  }

  // Update dataset-specific stats
  if (!stats.datasetStats[datasetType]) {
    stats.datasetStats[datasetType] = {
      title: datasetTitle,
      played: 0,
      won: 0,
      totalGuesses: 0,
      guessHistogram: emptyGuessBuckets(),
      firstTryWins: 0,
      totalTimeMs: 0,
      fastestMs: null,
      hintsUsedTotal: 0,
      gamesWithHints: 0
    }
  }

  const datasetStat = stats.datasetStats[datasetType]
  datasetStat.played += 1
  datasetStat.totalGuesses += guessCount
  if (durationMs) {
    datasetStat.totalTimeMs += durationMs
    if (datasetStat.fastestMs === null || durationMs < datasetStat.fastestMs) datasetStat.fastestMs = durationMs
  }
  if (hintsRevealed) {
    datasetStat.hintsUsedTotal += hintsRevealed
    datasetStat.gamesWithHints += 1
  }
  if (isWon) {
    datasetStat.won += 1
    const gKey = bucketForGuessCount(guessCount)
    datasetStat.guessHistogram[gKey] += 1
    if (guessCount === 1) datasetStat.firstTryWins += 1
  }

  // Update per datasetId stats
  if (datasetId) {
    if (!stats.datasetIdStats[datasetId]) {
      stats.datasetIdStats[datasetId] = {
        title: datasetTitle,
        played: 0,
        won: 0,
        totalGuesses: 0,
        guessHistogram: emptyGuessBuckets(),
        firstTryWins: 0,
        totalTimeMs: 0,
        fastestMs: null,
        hintsUsedTotal: 0,
        gamesWithHints: 0
      }
    }
    const dsIdStat = stats.datasetIdStats[datasetId]
    dsIdStat.played += 1
    dsIdStat.totalGuesses += guessCount
    if (durationMs) {
      dsIdStat.totalTimeMs += durationMs
      if (dsIdStat.fastestMs === null || durationMs < dsIdStat.fastestMs) dsIdStat.fastestMs = durationMs
    }
    if (hintsRevealed) {
      dsIdStat.hintsUsedTotal += hintsRevealed
      dsIdStat.gamesWithHints += 1
    }
    if (isWon) {
      dsIdStat.won += 1
      const gKey = bucketForGuessCount(guessCount)
      dsIdStat.guessHistogram[gKey] += 1
      if (guessCount === 1) dsIdStat.firstTryWins += 1
    }
  }

  saveStats(stats)
  return stats
}

// Returns the streak the UI should display right now. If the user last played longer ago
// than yesterday, the stored streak has lapsed and we show 0 — even though winStreak still
// holds the old value until a new daily play overwrites it.
export const getDisplayedStreak = (stats = null) => {
  const s = stats || getStats()
  if (!s.lastPlayedDate || !s.winStreak) return 0
  const today = new Date().toDateString()
  const yesterday = new Date(Date.now() - 86400000).toDateString()
  if (s.lastPlayedDate === today || s.lastPlayedDate === yesterday) return s.winStreak
  return 0
}

// Calculate derived stats
export const getCalculatedStats = (stats = null) => {
  const currentStats = stats || getStats()
  const winPercentage = currentStats.totalGames > 0 
    ? Math.round((currentStats.totalWins / currentStats.totalGames) * 100)
    : 0
  const averageGuesses = currentStats.totalGames > 0
    ? Math.round((currentStats.totalGuesses / currentStats.totalGames) * 100) / 100
    : 0
  const firstTryRate = currentStats.totalWins ? +(currentStats.firstTryWins / currentStats.totalWins * 100).toFixed(1) : 0
  const avgTimeMs = currentStats.totalWins ? Math.round(currentStats.totalTimeMs / currentStats.totalWins) : null
  const hintUsageRate = currentStats.totalGames ? +(currentStats.gamesWithHints / currentStats.totalGames * 100).toFixed(1) : 0
  const medianGuesses = computeMedianFromHistogram(currentStats.gamesWonByGuesses, currentStats.totalWins)
  const displayedStreak = getDisplayedStreak(currentStats)
  return {
    ...currentStats,
    winPercentage,
    averageGuesses,
    firstTryRate,
    avgTimeMs,
    hintUsageRate,
    medianGuesses,
    displayedStreak,
  }
}

function computeMedianFromHistogram(hist, wins) {
  if (!wins) return null
  const expanded = []
  Object.entries(hist).forEach(([k,c]) => {
    const g = k === '6+' ? 6 : parseInt(k)
    for (let i=0;i<c;i++) expanded.push(g)
  })
  if (!expanded.length) return null
  expanded.sort((a,b)=>a-b)
  const mid = Math.floor(expanded.length/2)
  if (expanded.length % 2) return expanded[mid]
  return (expanded[mid-1] + expanded[mid]) / 2
}

/**
 * What kind of visit this is, judged from the date of the player's last finished game:
 * 'new' | 'replay_today' | 'return_recent' | 'return_lapsed'.
 *
 * This is the one retention signal the game can report without identifying anyone. Counting
 * visitors across days needs a durable per-person key, which the site does not have and does
 * not want; Vercel's analytics cannot do it either, because its visitor hash is reset daily
 * by design. But the browser already knows when it last finished a game, so each visit can
 * classify *itself* and be counted as a number. Nothing leaves the device but the bucket name.
 *
 * 'replay_today' is kept separate rather than folded into the returning buckets because it is
 * not a second player, it is the same one reloading — and game_start fires again on reload.
 * Keeping it apart means the four buckets sum to starts and can be read as a split.
 *
 * Parses the local-midnight convention lastPlayedDate is written with (toDateString above),
 * so someone who finishes at 23:00 and comes back at 09:00 counts as returning the next day.
 */
export const getVisitKind = () => {
  const last = getStats().lastPlayedDate
  if (!last) return 'new'
  const lastMs = new Date(last).getTime()
  if (Number.isNaN(lastMs)) return 'new'
  const startOfToday = new Date(new Date().toDateString()).getTime()
  const days = Math.round((startOfToday - lastMs) / (24 * 60 * 60 * 1000))
  if (days <= 0) return 'replay_today'
  if (days <= 2) return 'return_recent'
  return 'return_lapsed'
}

// Check if user has played today
export const hasPlayedToday = () => {
  const stats = getStats()
  const today = new Date().toDateString()
  return stats.lastPlayedDate === today && stats.playedToday
}

// Reset daily play flag (call at midnight or when new day's game is available)
export const resetDailyPlay = () => {
  const stats = getStats()
  stats.playedToday = false
  saveStats(stats)
}

// Get leaderboard-style data for display
export const getLeaderboardData = (dataset = null) => {
  const stats = getCalculatedStats()
  
  // Calculate data range from current dataset if provided
  let rangeText = '-'
  if (dataset && dataset.data && dataset.data.length > 0) {
    const values = dataset.data.map(item => item.value).filter(val => val != null && !isNaN(val))
    if (values.length > 0) {
      const minVal = Math.min(...values)
      const maxVal = Math.max(...values)
      
      // Format numbers nicely - show decimals only if needed
      const formatValue = (val) => {
        if (val >= 1000000) return `${Math.round(val / 100000) / 10}M`
        if (val >= 1000) return `${Math.round(val / 100) / 10}K`
        if (val % 1 === 0) return val.toString()
        return Math.round(val * 10) / 10
      }
      
      rangeText = `${formatValue(minVal)}-${formatValue(maxVal)}`
    }
  }
  
  return [
    // {
    //   label: 'Win Rate',
    //   value: `${stats.winPercentage}%`
    // },
    {
      label: 'Avg Guesses',
      value: stats.averageGuesses
    },
    {
      label: 'Data Range',
      value: rangeText
    },
    // {
    //   label: 'Win Streak',
    //   value: stats.winStreak
    // },
    // {
    //   label: 'Games Played',
    //   value: stats.totalGames
    // }
  ]
}

// Get game-specific statistics for current dataset
export const getGameSpecificStats = (dataset) => {
  if (!dataset) return []
  
  const stats = getStats()
  const datasetType = dataset.id.split('-')[0] // Extract type from ID like 'population-density-2023'
  const datasetStat = stats.datasetStats[datasetType]
  const datasetIdStat = stats.datasetIdStats[dataset.id]
  
  // If no stats for this dataset type yet, return default stats
  if (!datasetStat) {
    return [
      {
        label: 'Dataset',
        value: dataset.title
      },
      {
        label: 'Difficulty',
        value: 'New!'
      },
      {
        label: 'Your Attempts',
        value: '0'
      },
      {
        label: 'Success Rate',
        value: '-'
      }
    ]
  }
  
  const successRate = datasetStat.played > 0 ? Math.round((datasetStat.won / datasetStat.played) * 100) : 0
  const avgGuesses = datasetStat.played > 0 ? Math.round(datasetStat.totalGuesses / datasetStat.played * 10) / 10 : 0
  
  // Determine difficulty based on success rate and average guesses
  let difficulty = 'Medium'
  if (successRate >= 70) difficulty = 'Easy'
  else if (successRate <= 30) difficulty = 'Hard'
  
  return [
    {
      label: 'Dataset',
      value: dataset.title
    },
    {
      label: 'Difficulty',
      value: difficulty
    },
    {
      label: 'Your Attempts',
      value: datasetStat.played.toString()
    },
    {
      label: 'Success Rate',
      value: `${successRate}%`
    },
    {
      label: 'Avg Guesses',
      value: avgGuesses.toString()
    },
    ...(datasetIdStat ? [{
      label: 'Wins (Today)',
      value: datasetIdStat.won.toString()
    }] : [])
  ]
}

// Record per-dataset result externally (alt entry point)
export const recordDatasetResult = (datasetId, datasetTitle, isWon, guessCount) => {
  const datasetType = datasetId.split('-')[0]
  return updateStatsAfterGame({
    isWon,
    guessCount,
    datasetType,
    datasetTitle,
    datasetId
  })
}

// Retrieve stats for specific dataset id
export const getDatasetStats = (datasetId) => {
  const stats = getStats()
  return stats.datasetIdStats[datasetId] || null
}
// Export for debugging/admin
export const exportStats = () => {
  return getCalculatedStats()
}

// Clear all stats (for testing/reset)
export const clearStats = () => {
  localStorage.removeItem(STATS_KEY)
}

export default {
  getStats,
  saveStats,
  updateStatsAfterGame,
  recordDatasetResult,
  getDatasetStats,
  getCalculatedStats,
  hasPlayedToday,
  resetDailyPlay,
  getLeaderboardData,
  getGameSpecificStats,
  exportStats,
  clearStats
}