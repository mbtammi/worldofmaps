import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react'
import { useParams, useLocation, useSearchParams, Link } from 'react-router-dom'
import { SITE_URL } from '../seo/routeMeta'
import GlobeView from './GlobeView'
import { getTodaysDataset, createGameState, processGuess, finalizeGame, guessBudgetFor } from '../data/gameManager'
import { hasPlayedToday, markTodayAsPlayed, getDatasetByDate, getDatasetIdForDate, getDateStringForDaysAgo, getTimeUntilReset } from '../data/dailyChallenge'
import { getLeaderboardData, getCalculatedStats, bucketForGuessCount, getVisitKind } from '../data/gameStats'
import StatsModal from './StatsModal'
import { submitGlobalResult, fetchDailyGlobalStats } from '../data/globalStatsClient'
import { GLOBAL_MIN_PLAYS } from '../data/globalComparison'
import { initializeTheme, getNextTheme, applyTheme, getCurrentTheme, getAllThemes } from '../data/themeManager'
import { generateShareText, copyTextToClipboard, tryWebShare } from '../data/shareUtils'
import FeatureRequestsModal from './FeatureRequestsModal'
import { hasNewFeaturesRemote } from '../data/featureRequestsRemote'
import Icon from './Icon'
import { haptic } from '../data/haptics'
import { useModalA11y } from '../data/useModalA11y'
import { trackEvent, trackAbandonOnExit } from '../data/events'
import SEO from './SEO'
import { ROUTE_META, dailyArchiveMeta } from '../seo/routeMeta'
import './DailyGame.css'

// Which funnel counter a visit reports itself as. Spelled out rather than built from the
// kind so every name the client can send is greppable here and in api/event.js's allowlist.
const VISIT_EVENTS = {
  new: 'start_new',
  replay_today: 'start_replay_today',
  return_recent: 'start_return_recent',
  return_lapsed: 'start_return_lapsed',
}

// Lazy load ShareSheet to improve initial page load performance
const ShareSheet = lazy(() => import('./ShareSheet'))

// Helper used by the archive banner: "2026-05-27" → "May 27, 2026".
const ARCHIVE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function formatArchiveDateLong(yyyyMmDd) {
  const parts = String(yyyyMmDd || '').split('-')
  if (parts.length !== 3) return yyyyMmDd
  const mi = parseInt(parts[1], 10) - 1
  if (isNaN(mi) || mi < 0 || mi > 11) return yyyyMmDd
  return `${ARCHIVE_MONTHS[mi]} ${parseInt(parts[2], 10)}, ${parts[0]}`
}

function DailyGame() {
  // When this component is mounted at /daily/:date or /challenge/:date, useParams returns the date.
  // /challenge/:date is an invite link — same date-pinned puzzle as /daily/:date, but framed as a
  // social challenge with the inviter's score visible via ?score=N&mode=hard query params.
  const { date: pastDate } = useParams()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const isPastDay = Boolean(pastDate)
  const isChallenge = isPastDay && location.pathname.startsWith('/challenge/')
  // Memoised because <SEO> keys its effect on these values and the builder returns a fresh
  // object each call. The countdown re-renders this component every second, and without this
  // the head tags would be rewritten on every one of those renders.
  const seoMeta = useMemo(() => dailyArchiveMeta(pastDate) || ROUTE_META['/'], [pastDate])
  const inviterScore = (() => {
    const s = parseInt(searchParams.get('score') || '', 10)
    return Number.isFinite(s) && s > 0 ? s : null
  })()
  const inviterHard = searchParams.get('mode') === 'hard'
  const [gameState, setGameState] = useState(null)
  const gameStateRef = useRef(null)
  useEffect(() => { gameStateRef.current = gameState }, [gameState])
  const [showTooltips, setShowTooltips] = useState(true)
  const [showMenu, setShowMenu] = useState(false)
  const [showInstructions, setShowInstructions] = useState(true)
  const [stats, setStats] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [currentTheme, setCurrentTheme] = useState('dark')
  const leftOptionsRef = useRef(null)
  const [alreadyPlayedModal, setAlreadyPlayedModal] = useState(false)
  const [progressLoaded, setProgressLoaded] = useState(false)
  // True only when today's saved progress was already finished when the page loaded.
  const [resumedComplete, setResumedComplete] = useState(false)
  const [globalAvg, setGlobalAvg] = useState(null)
  // Global play count for today, shown as social proof. Suppressed below a threshold so a
  // freshly-rolled day doesn't advertise "4 players".
  const [playsToday, setPlaysToday] = useState(null)
  // The whole /api/dailyStats payload for the day currently on screen, which the stats
  // modal needs beyond the average. Only ever set from a fetch for *this* day.
  const [globalStats, setGlobalStats] = useState(null)
  const [drawerCollapsed, setDrawerCollapsed] = useState(false)
  const drawerTouch = useRef({ startY: 0, lastY: 0, dragging: false })
  const [showHandlePulse, setShowHandlePulse] = useState(true)
  const [shareStatus, setShareStatus] = useState(null)
  const [showScrollHint, setShowScrollHint] = useState(false)
  const autoScrollRef = useRef({ active: false, userInteracted: false })
  const [shareSheetOpen, setShareSheetOpen] = useState(false)
  const [extremesLine, setExtremesLine] = useState(null)
  // iso_a3 of the highest and lowest country, handed to the globe so the reveal shows on
  // the map instead of only in a line of text.
  const [extremesIso, setExtremesIso] = useState(null)
  // Hints removed
  const [showWinToast, setShowWinToast] = useState(false)
  const [featureModalOpen, setFeatureModalOpen] = useState(false)
  const [featureHasNew, setFeatureHasNew] = useState(false)
  const [loadingSlowWarning, setLoadingSlowWarning] = useState(false)
  const [missedGuessToast, setMissedGuessToast] = useState(false)
  const [statsModalOpen, setStatsModalOpen] = useState(false)
  const [streakMilestoneToast, setStreakMilestoneToast] = useState(null)
  const [currentStreak, setCurrentStreak] = useState(0)
  const [yesterdayInfo, setYesterdayInfo] = useState(null)
  const [resetCountdown, setResetCountdown] = useState('')
  const closeAlreadyPlayed = useCallback(() => setAlreadyPlayedModal(false), [])
  const alreadyPlayedRef = useModalA11y(alreadyPlayedModal, closeAlreadyPlayed)
  // Hard mode (lazy init from localStorage so it's available on first render).
  // Toggling reloads the page so the new option count takes effect cleanly.
  const [hardMode] = useState(() => {
    try { return localStorage.getItem('worldofthemaps_hard_mode') === '1' } catch { return false }
  })
  const toggleHardMode = () => {
    trackEvent(hardMode ? 'hard_mode_off' : 'hard_mode_on', gameState?.dataset?.challengeInfo?.statsDay)
    try { localStorage.setItem('worldofthemaps_hard_mode', hardMode ? '0' : '1') } catch (_) {}
    window.location.reload()
  }

  useEffect(() => {
    async function checkNewFeatures() {
      try {
        const hasNew = await hasNewFeaturesRemote()
        setFeatureHasNew(hasNew)
      } catch (error) {
        console.warn('Failed to check for new features:', error)
      }
    }
    checkNewFeatures()
  }, [])

  // Visually hidden heading style (scoped) for SEO semantic structure without layout impact
  const HiddenHeading = () => (
    <h1 style={{
      position: 'absolute',
      width: '1px',
      height: '1px',
      padding: 0,
      margin: '-1px',
      overflow: 'hidden',
      clip: 'rect(0 0 0 0)',
      whiteSpace: 'nowrap',
      border: 0
    }}>Daily Geography & World Data Guessing Game</h1>
  )

  // Initialize theme on mount
  useEffect(() => {
    const theme = initializeTheme()
    setCurrentTheme(theme)
  }, [])

  // Load current daily streak on mount (uses the lapse-aware getDisplayedStreak).
  useEffect(() => {
    try {
      const calc = getCalculatedStats()
      setCurrentStreak(calc.displayedStreak || 0)
    } catch (_) { /* ignore */ }
  }, [])

  // Surface yesterday's dataset + global stats on the home page (today only, not in past-day mode).
  // Pulls from the same snapshot JSON the daily game uses + the daily-stats API we already call.
  // The CTA links to the past-days archive route we shipped in #3.
  useEffect(() => {
    if (isPastDay) return
    let cancelled = false
    ;(async () => {
      try {
        const ydDate = getDateStringForDaysAgo(1)
        // fullDayIndex, not cycleIndex: stats are keyed on the absolute day so that one key
        // means one date. See dailyChallenge.getAbsoluteDayIndex.
        const { id: ydId, fullDayIndex: ydStatsDay } = getDatasetIdForDate(ydDate)
        const [snapResp, gStats] = await Promise.all([
          fetch(`/data/atlas/${ydId}.json`),
          fetchDailyGlobalStats(ydStatsDay).catch(() => null),
        ])
        if (cancelled || !snapResp.ok) return
        const snapshot = await snapResp.json()
        if (cancelled) return
        setYesterdayInfo({
          date: ydDate,
          title: snapshot.title,
          avg: gStats && typeof gStats.avgGuesses === 'number'
            ? Math.round(gStats.avgGuesses * 10) / 10
            : null,
        })
      } catch (_) { /* silent */ }
    })()
    return () => { cancelled = true }
  }, [isPastDay])

  // Tick the countdown to the next daily reset. Only runs once the game is finished, which
  // is the only place it's rendered.
  useEffect(() => {
    if (!gameState?.isComplete) return
    const tick = () => {
      const { totalMs } = getTimeUntilReset()
      const s = Math.max(0, Math.floor(totalMs / 1000))
      const pad = (n) => String(n).padStart(2, '0')
      setResetCountdown(`${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [gameState?.isComplete])

  // Report games left in progress. Paired with game_start and the completion count from
  // submitResult, this gives the whole funnel: loaded -> started -> finished.
  useEffect(() => {
    const statsDay = gameState?.dataset?.challengeInfo?.statsDay
    if (isPastDay || statsDay == null) return
    return trackAbandonOnExit(
      statsDay,
      () => gameStateRef.current && !gameStateRef.current.isComplete && gameStateRef.current.guesses.length > 0,
    )
  }, [gameState?.dataset?.challengeInfo?.statsDay, isPastDay])

  // Extremes reveal. Driven by isComplete rather than the guess handler so it also appears
  // when a finished game is restored from localStorage on a reload.
  useEffect(() => {
    if (!gameState?.isComplete) return
    const rows = (gameState.dataset?.data || []).filter(d => typeof d.value === 'number')
    if (rows.length < 2) return
    let min = rows[0]
    let max = rows[0]
    for (const d of rows) {
      if (d.value < min.value) min = d
      if (d.value > max.value) max = d
    }
    setExtremesLine(`${max.name} highest, ${min.name} lowest`)
    if (max.iso_a3 && min.iso_a3) setExtremesIso({ maxIso: max.iso_a3, minIso: min.iso_a3 })
  }, [gameState?.isComplete, gameState?.dataset])

  // Remove handle pulse after a few seconds
  useEffect(()=>{
    const t = setTimeout(()=> setShowHandlePulse(false), 6000)
    return ()=> clearTimeout(t)
  },[])

  // Theme switching handler
  const handleThemeSwitch = () => {
    const nextTheme = getNextTheme(currentTheme)
    applyTheme(nextTheme)
    setCurrentTheme(nextTheme)
    setShowMenu(false)
  }

  // Hints removed

  // Initialize game on component mount
  useEffect(() => {
    const initializeGame = async () => {
      try {
        // Reset per-puzzle state, or a navigation between two date-pinned routes would
        // show the previous puzzle's board while the new one loads.
        setLoading(true)
        setGameState(null)
        setProgressLoaded(false)
        setLoadError(null)
        setExtremesLine(null)
        setExtremesIso(null)
        setResumedComplete(false)
        setAlreadyPlayedModal(false)
        
        // Set timeout to show slow loading warning after 15 seconds
        const slowLoadTimer = setTimeout(() => {
          if (loading) {
            setLoadingSlowWarning(true)
          }
        }, 15000)
        
        // Dev log removed - prevents answer spoilers in production
        
        const rawDataset = isPastDay
          ? await getDatasetByDate(pastDate)
          : await getTodaysDataset()

        // Clear the slow load timer once data is fetched
        clearTimeout(slowLoadTimer)

        // Hard mode (today only): trim dataset.options from 10 → 4 (3 wrong + 1 correct,
        // shuffled). The game's existing isComplete logic kicks in naturally because
        // wrong-guess elimination still reduces availableOptions toward 1.
        let dataset = rawDataset
        if (hardMode && !isPastDay && Array.isArray(rawDataset.options) && rawDataset.options.length > 4) {
          const correctAnswer = rawDataset.correctAnswers?.[0] || ''
          const idx = rawDataset.options.findIndex(o => o.toLowerCase() === correctAnswer.toLowerCase())
          if (idx >= 0) {
            const correctOpt = rawDataset.options[idx]
            const wrongs = rawDataset.options.filter((_, i) => i !== idx).slice(0, 3)
            const trimmed = [...wrongs, correctOpt]
            for (let i = trimmed.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1))
              ;[trimmed[i], trimmed[j]] = [trimmed[j], trimmed[i]]
            }
            dataset = { ...rawDataset, options: trimmed }
          }
        }
        
        // Dev log removed - prevents revealing dataset title in production
        
        const initialGameState = createGameState(dataset)

        // Attempt to load saved progress
        try {
          // Past-day plays use a date-keyed namespace so they never collide with today's saved progress.
          // Hard-mode plays get their own namespace too, so users can switch modes without losing state.
          const dayKey = isPastDay
            ? `worldofmaps_past_progress_${pastDate}`
            : `worldofmaps_daily_progress_${hardMode ? 'hard_' : ''}${dataset.challengeInfo?.dayIndex || 'unknown'}`
          const savedRaw = localStorage.getItem(dayKey)
          if (savedRaw) {
            const saved = JSON.parse(savedRaw)
            if (saved.datasetId === dataset.id) {
              // Rebuild game state
              const restored = {
                ...initialGameState,
                guesses: saved.guesses || [],
                isComplete: saved.isComplete || false,
                isWon: saved.isWon || false,
                availableOptions: saved.availableOptions || initialGameState.availableOptions,
                incorrectOptions: saved.incorrectOptions || [],
              }
              setGameState(restored)
              if (restored.isComplete && !isPastDay) {
                // Mark as played (in case) and show modal optionally
                markTodayAsPlayed()
                setResumedComplete(true)
              }
            } else {
              setGameState(initialGameState)
            }
          } else {
            setGameState(initialGameState)
          }
        } catch (e) {
          console.warn('Failed to restore saved progress', e)
          setGameState(initialGameState)
        } finally {
          setProgressLoaded(true)
        }
        
        // Stats & global averages now lazy-loaded after first paint (see effect below)
        
        if (!isPastDay) {
          trackEvent('game_start', dataset.challengeInfo?.statsDay, { once: true })
          // Alongside the start, not instead of it: the four buckets sum to starts, so the
          // split is readable and a miscount in either shows up as a mismatch.
          trackEvent(VISIT_EVENTS[getVisitKind()], dataset.challengeInfo?.statsDay, { once: true })
        } else trackEvent('archive_play', dataset.challengeInfo?.statsDay, { once: true })
      } catch (error) {
        console.error('DailyGame: Failed to initialize game:', error)
        setLoadError(error.message || 'Failed to load today\'s challenge. Please try again.')
      } finally {
        setLoading(false)
      }
    }
    
    initializeGame()
  }, [pastDate, isPastDay, hardMode])

  // Lightweight, low-contrast keyword support block for crawlers (kept out of main visual flow)
  const KeywordSupport = () => (
    <div aria-hidden="true" style={{
      position: 'absolute',
      left: '-9999px',
      top: 'auto',
      width: '1px',
      height: '1px',
      overflow: 'hidden'
    }}>
      Geography game daily challenge. World data quiz: population density, GDP per capita, life expectancy, forest coverage, renewable energy, internet users, global statistics puzzle.
    </div>
  )

  // Lazy-load stats and global averages after first paint / idle
  useEffect(() => {
    if (!gameState) return
    // Only load once if stats empty (or could refresh if desired)
    if (stats.length === 0) {
      const runIdle = (fn) => {
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          window.requestIdleCallback(fn, { timeout: 1200 })
        } else {
          setTimeout(fn, 120) // small delay to yield first paint
        }
      }
      runIdle(() => {
        try {
          const currentStats = getLeaderboardData(gameState.dataset)
          setStats(currentStats)
        } catch(e) { console.warn('Lazy stats load failed', e) }
        try {
          const statsDay = gameState.dataset?.challengeInfo?.statsDay
          if (statsDay != null) {
            const cacheKey = `worldofmaps_global_avg_${statsDay}`
            try {
              const cached = localStorage.getItem(cacheKey)
              if (cached) {
                const num = parseFloat(cached)
                if (!Number.isNaN(num)) setGlobalAvg(num)
              }
            } catch(_){/* ignore */}
            fetchDailyGlobalStats(statsDay).then(data => {
              if (data && typeof data.avgGuesses === 'number') {
                const rounded = Math.round(Number(data.avgGuesses) * 10) / 10
                if (!Number.isNaN(rounded)) {
                  setGlobalAvg(rounded)
                  try { localStorage.setItem(cacheKey, rounded.toString()) } catch(_){/* ignore */}
                }
              }
              if (data && typeof data.plays === 'number') setPlaysToday(data.plays)
              if (data) setGlobalStats(data)
            })
          }
        } catch(e) { /* ignore */ }
      })
    }
  }, [gameState, stats.length])

  // Auto-hide instructions after 10 seconds
  useEffect(() => {
    const timer = setTimeout(() => {
      setShowInstructions(false)
    }, 10000) // 10 seconds

    return () => clearTimeout(timer)
  }, [])

  const handleOptionSelect = (selectedOption) => {
    // Any explicit option selection should permanently cancel auto-scroll
    autoScrollRef.current.userInteracted = true
    autoScrollRef.current.active = false
    setShowScrollHint(false)
    if (gameState && !gameState.isComplete) {
      // Before processGuess, so it reflects the state this click acted on. game_start counts
      // page loads, so it is this event that says a real attempt began.
      if (gameState.guesses.length === 0 && !isPastDay) {
        trackEvent('game_first_guess', gameState.dataset?.challengeInfo?.statsDay, { once: true })
      }
      const newGameState = processGuess(gameState, selectedOption)
      
      // Show missed guess toast if guess was wrong
      if (!newGameState.isWon && newGameState.guesses.length > gameState.guesses.length) {
        haptic('wrong')
        setMissedGuessToast(true)
        setTimeout(() => setMissedGuessToast(false), 2500)
      }
      
      setGameState(newGameState)

      // Persist progress after each guess
      try {
        const dayIndex = gameState.dataset.challengeInfo?.dayIndex
        const dayKey = isPastDay
          ? `worldofmaps_past_progress_${pastDate}`
          : `worldofmaps_daily_progress_${hardMode ? 'hard_' : ''}${dayIndex}`
        const toSave = {
          datasetId: gameState.dataset.id,
          guesses: newGameState.guesses,
          isComplete: newGameState.isComplete,
          isWon: newGameState.isWon,
          availableOptions: newGameState.availableOptions,
          incorrectOptions: newGameState.incorrectOptions
        }
        localStorage.setItem(dayKey, JSON.stringify(toSave))
      } catch (e) {
        console.warn('Failed saving progress', e)
      }
      
      if (newGameState.isComplete) {
        // Past-day plays don't touch the daily streak/histogram or get submitted to global stats.
        finalizeGame(newGameState, { isDaily: !isPastDay })
        if (!isPastDay) markTodayAsPlayed()
        const updatedStats = getLeaderboardData(newGameState.dataset)
        setStats(updatedStats)
        if (!isPastDay) {
          // Refresh displayed streak + celebrate milestones (3, 7, 14, 30, 50, 100).
          const calc = getCalculatedStats()
          setCurrentStreak(calc.displayedStreak || 0)
          if (newGameState.isWon && [3, 7, 14, 30, 50, 100].includes(calc.displayedStreak)) {
            setTimeout(() => {
              haptic('milestone')
              setStreakMilestoneToast(calc.displayedStreak)
              setTimeout(() => setStreakMilestoneToast(null), 3500)
            }, 1600)
          }
        }
        if (newGameState.isWon) {
          haptic('win')
          setShowWinToast(true)
          setTimeout(()=> setShowWinToast(false), 3000)
        }
        // Refresh global average after submission (delayed to allow backend aggregation)
        const statsDay = newGameState.dataset.challengeInfo?.statsDay
        if (statsDay != null) {
          setTimeout(() => {
            fetchDailyGlobalStats(statsDay).then(data => {
              if (data && typeof data.avgGuesses === 'number') {
                const rounded = Math.round(Number(data.avgGuesses) * 10) / 10
                if (!Number.isNaN(rounded)) {
                  setGlobalAvg(rounded)
                  try { localStorage.setItem(`worldofmaps_global_avg_${statsDay}`, rounded.toString()) } catch(_){}
                }
              }
              if (data && typeof data.plays === 'number') setPlaysToday(data.plays)
              if (data) setGlobalStats(data)
            })
          }, 800)
        }
        // Don't submit past-day plays to global stats — they'd skew today's averages.
        if (!isPastDay) {
          try {
            submitGlobalResult({
              datasetId: newGameState.dataset.id,
              dayIndex: newGameState.dataset.challengeInfo?.statsDay,
              guessCount: newGameState.guesses.length,
              isWon: newGameState.isWon,
              durationMs: Date.now() - newGameState.startTime
            })
          } catch (e) {
            console.warn('Submit global result failed', e)
          }
        }
      }
    }
  }

  // What every share surface is handed. The inline button and the share sheet used to build
  // this separately, field for field, which is how the sheet ended up with no statsDay to
  // report against.
  const buildShareResult = () => ({
    isWon: gameState.isWon,
    guesses: gameState.guesses,
    guessCount: gameState.guesses.length,
    datasetTitle: gameState.dataset.title,
    dayIndex: gameState.dataset.challengeInfo?.dayIndex,
    statsDay: gameState.dataset.challengeInfo?.statsDay,
    challengeId: gameState.dataset.challengeInfo?.challengeId,
    durationMs: Date.now() - gameState.startTime,
    globalAvg: typeof globalAvg === 'number' ? globalAvg : null,
    dayDate: isPastDay ? pastDate : null,
    mode: hardMode ? 'hard' : 'normal',
  })

  // Share result handler
  const handleShare = async () => {
    if (!gameState || !gameState.isComplete) return
    const result = buildShareResult()
    // once per day, like the sheet's own events, so every share number counts players
    // rather than clicks and the surfaces can be compared with each other.
    trackEvent('share_click', gameState.dataset.challengeInfo?.statsDay, { once: true })

    // Everything below stays inside the click's user-activation window. The earlier version
    // awaited a 9:16 globe capture first, which bought about five seconds of silence and
    // spent the activation token, so the popup it then opened was blocked. ShareSheet
    // already builds that image for anyone who wants it.
    const text = generateShareText(result)
    if (await tryWebShare({ text })) {
      setShareStatus('shared-text')
      setTimeout(()=> setShareStatus(null), 3500)
      return
    }
    const copied = await copyTextToClipboard(text)
    setShareStatus(copied ? 'copied' : 'failed')
    setTimeout(()=> setShareStatus(null), 3500)
  }

  // Build + share a /challenge/<today-date> URL so the recipient sees the inviter's score.
  // Reuses the existing shareStatus pill for feedback. Spoiler-safe — never includes the title.
  const handleChallengeFriend = async () => {
    if (!gameState?.isComplete || isPastDay) return
    const todayDate = getDateStringForDaysAgo(0)
    const params = new URLSearchParams()
    if (gameState.isWon) params.set('score', String(gameState.guesses.length))
    if (hardMode) params.set('mode', 'hard')
    trackEvent('challenge_click', gameState.dataset.challengeInfo?.statsDay, { once: true })
    const qs = params.toString()
    const url = `${SITE_URL}/challenge/${todayDate}${qs ? '?' + qs : ''}`
    const ratingSize = guessBudgetFor(hardMode ? 4 : 10)
    const text = gameState.isWon
      ? `I solved today's World of Maps in ${gameState.guesses.length}/${ratingSize}${hardMode ? ' 🎯 Hard' : ''} — can you beat me?\n\n${url}`
      : `Today's World of Maps stumped me — can you crack it?\n\n${url}`
    setShareStatus('preparing')
    const shared = await tryWebShare({ text, title: 'World of Maps Challenge' })
    if (shared) {
      setShareStatus('shared-text')
      setTimeout(() => setShareStatus(null), 3500)
      return
    }
    const copied = await copyTextToClipboard(text)
    setShareStatus(copied ? 'copied' : 'failed')
    setTimeout(() => setShareStatus(null), 3500)
  }

  // Drawer gesture handlers (mobile only)
  useEffect(()=>{
    if (!leftOptionsRef.current) return
    const el = leftOptionsRef.current
    const isMobile = window.matchMedia('(max-width: 768px)').matches
    if (!isMobile) return

    const handleTouchStart = (e) => {
      const touch = e.touches[0]
      drawerTouch.current.startY = touch.clientY
      drawerTouch.current.lastY = touch.clientY
      drawerTouch.current.dragging = true
    }
    const handleTouchMove = (e) => {
      if (!drawerTouch.current.dragging) return
      const touch = e.touches[0]
      drawerTouch.current.lastY = touch.clientY
    }
    const handleTouchEnd = () => {
      if (!drawerTouch.current.dragging) return
      const delta = drawerTouch.current.lastY - drawerTouch.current.startY
      // If user swiped down enough, collapse; if swiped up enough, expand
      if (delta > 40) setDrawerCollapsed(true)
      else if (delta < -40) setDrawerCollapsed(false)
      drawerTouch.current.dragging = false
    }
    // Attach only to the handle area; we'll use a separate element for handle
    const handleEl = document.getElementById('drawer-handle-touch')
    if (handleEl) {
      handleEl.addEventListener('touchstart', handleTouchStart, { passive: true })
      handleEl.addEventListener('touchmove', handleTouchMove, { passive: true })
      handleEl.addEventListener('touchend', handleTouchEnd)
      handleEl.addEventListener('touchcancel', handleTouchEnd)
    }
    return ()=>{
      if (handleEl) {
        handleEl.removeEventListener('touchstart', handleTouchStart)
        handleEl.removeEventListener('touchmove', handleTouchMove)
        handleEl.removeEventListener('touchend', handleTouchEnd)
        handleEl.removeEventListener('touchcancel', handleTouchEnd)
      }
    }
  },[leftOptionsRef, drawerCollapsed])

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (showMenu && !event.target.closest('.menu-container')) {
        setShowMenu(false)
      }
    }
    
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showMenu])

  // On load after game state ready, if already played and game is complete show modal
  // (only applies to today's daily — past-day plays can be re-finished any time).
  useEffect(() => {
    if (!isPastDay && resumedComplete && hasPlayedToday()) {
      setAlreadyPlayedModal(true)
    }
  }, [resumedComplete, isPastDay])

  // Check for overflow and add class for scroll indicator
  useEffect(() => {
    if (leftOptionsRef.current && gameState && !gameState.isComplete) {
      const element = leftOptionsRef.current
      const hasOverflow = element.scrollHeight > element.clientHeight
      
      if (hasOverflow) {
        element.classList.add('has-overflow')
        setShowScrollHint(true)
        // Gentle auto scroll on mobile only first time
        const isMobile = window.matchMedia('(max-width: 768px)').matches
        if (isMobile && !autoScrollRef.current.active && !autoScrollRef.current.userInteracted) {
          autoScrollRef.current.active = true
          const step = () => {
            if (!autoScrollRef.current.active) return
            if (autoScrollRef.current.userInteracted) {
              autoScrollRef.current.active = false
              setShowScrollHint(false)
              return
            }
            element.scrollTop += 0.4
            const endReached = element.scrollTop + element.clientHeight >= element.scrollHeight - 4
            if (endReached) {
              autoScrollRef.current.active = false
              setTimeout(()=> setShowScrollHint(false), 1200)
              return
            }
            requestAnimationFrame(step)
          }
          requestAnimationFrame(step)
        }
      } else {
        element.classList.remove('has-overflow')
        setShowScrollHint(false)
      }
    }
  }, [gameState])

  // Cancel auto-scroll on user interaction
  useEffect(() => {
    const el = leftOptionsRef.current
    if (!el) return
    const cancel = () => { autoScrollRef.current.userInteracted = true; setShowScrollHint(false) }
    el.addEventListener('wheel', cancel, { passive: true })
    el.addEventListener('touchstart', cancel, { passive: true })
    el.addEventListener('mousedown', cancel)
    return () => {
      el.removeEventListener('wheel', cancel)
      el.removeEventListener('touchstart', cancel)
      el.removeEventListener('mousedown', cancel)
    }
  }, [])

  const guessesLeft = gameState?.maxGuesses
    ? Math.max(0, gameState.maxGuesses - gameState.guesses.length)
    : null

  // Show error if game failed to load
  if (loadError) {
    return (
      <div className="daily-game">
        <div className="loading">
          <div className="loading-globe"><Icon name="alert" /></div>
          <div>Unable to load today's challenge</div>
          <div className="loading-subtitle">{loadError}</div>
          <button 
            className="play-again-btn" 
            style={{marginTop: '20px'}}
            onClick={() => window.location.reload()}
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  // Show loading if game state isn't ready
  if (loading || !gameState || !progressLoaded) {
    return (
      <>
      <div className="daily-game">
        <div className="loading">
          <div className="loading-globe"><Icon name="globe" /></div>
          {isPastDay ? (
            <>
              <div>Daily Map · {formatArchiveDateLong(pastDate)}</div>
              <div className="loading-subtitle">Loading archived challenge…</div>
            </>
          ) : (
            <>
              <div>Loading today's data challenge...</div>
              <div className="loading-subtitle">Fetching live data from global sources</div>
            </>
          )}
          {loadingSlowWarning && (
            <div className="loading-slow-warning">
              <Icon name="clock" /> Taking longer than expected… Please hold on.
            </div>
          )}
        </div>
      </div>
      </>
    )
  }

  return (
    <>
    <SEO {...seoMeta} />
    <div className="daily-game">
      <HiddenHeading />
      <KeywordSupport />
      {/* Minimal mobile toast for win */}
      {showWinToast && (
        <div style={{position:'fixed',top:8,left:'50%',transform:'translateX(-50%)',background:'rgba(0,0,0,0.55)',backdropFilter:'blur(6px)',padding:'8px 16px',borderRadius:24,fontSize:'0.85em',zIndex:160,display:'flex',alignItems:'center',gap:8}}>
          <span style={{opacity:0.75,display:'flex',alignItems:'center',gap:6}}>
            <Icon name="check" /> {gameState?.dataset?.title}
          </span>
        </div>
      )}
      {/* Streak milestone toast */}
      {streakMilestoneToast && (
        <div style={{
          position: 'fixed',
          top: 56,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'linear-gradient(135deg, #ff7a18, #ffca1a)',
          color: '#0b2545',
          padding: '10px 20px',
          borderRadius: 28,
          fontSize: '0.95em',
          fontWeight: 700,
          zIndex: 165,
          boxShadow: '0 6px 20px rgba(255, 160, 60, 0.5)',
        }}>
          <Icon name="flame" /> {streakMilestoneToast}-day streak!
        </div>
      )}
      {/* Missed guess toast */}
      {missedGuessToast && (
        <div style={{position:'fixed',top:8,left:'50%',transform:'translateX(-50%)',background:'rgba(220,53,69,0.9)',backdropFilter:'blur(6px)',padding:'8px 16px',borderRadius:24,fontSize:'0.85em',zIndex:160,display:'flex',alignItems:'center',gap:8,animation:'slideDown 0.3s ease'}}>
          <span style={{opacity:0.85,display:'flex',alignItems:'center',gap:6}}>
            <Icon name="close" /> Try again!
          </span>
        </div>
      )}
      {alreadyPlayedModal && (
        <div style={{position:'fixed',top:0,left:0,right:0,bottom:0,display:'flex',alignItems:'center',justifyContent:'center',zIndex:200,background:'rgba(0,0,0,0.6)'}}>
          <div
            ref={alreadyPlayedRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="already-played-title"
            style={{background:'var(--glassBackground)',backdropFilter:'blur(12px)',border:'1px solid var(--glassBorder)',padding:'30px 35px',borderRadius:16,maxWidth:320,textAlign:'center'}}
          >
            <h2 id="already-played-title" style={{margin:'0 0 10px',fontSize:'1.3em'}}>{gameState.isWon ? 'You WON!' : 'Better luck tomorrow'}</h2>
            <p style={{fontSize:'0.9em',lineHeight:1.4,margin:'0 0 18px'}}>You already finished today’s map. Come back tomorrow or play other maps.</p>
            <div style={{display:'flex',flexDirection:'column',gap:10}}>
              <button className="play-again-btn" onClick={() => { window.location.href='/play' }}>Play More Maps</button>
              <button className="option-btn" onClick={() => setAlreadyPlayedModal(false)} style={{fontSize:'0.8em'}}>Close</button>
            </div>
          </div>
        </div>
      )}
      {/* Fullscreen Globe Background */}
      <GlobeView dataset={gameState.dataset} showTooltips={showTooltips} highlight={extremesIso} />
      
      {/* Top Left - Game Title */}
      <div className="top-left-title">
        worldofthemaps
      </div>

      {/* Challenge-mode banner — when somebody sent you a /challenge/:date link */}
      {isChallenge && (
        <div
          style={{
            position: 'fixed',
            top: 56,
            left: 16,
            zIndex: 110,
            background: 'rgba(11, 37, 69, 0.88)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(127, 209, 255, 0.55)',
            padding: '6px 12px',
            borderRadius: 999,
            fontSize: '0.78em',
            color: '#7fd1ff',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            maxWidth: '90vw',
          }}
        >
          <Icon name="send" /> You've been challenged
          {inviterScore != null && (
            <span style={{ color: '#cbd5e0' }}>
              · they solved in <strong style={{ color: '#fff' }}>{inviterScore}/{guessBudgetFor(inviterHard ? 4 : 10)}</strong>
              {inviterHard ? <Icon name="target" /> : null}
            </span>
          )}
        </div>
      )}
      {/* Archive-mode banner — only when replaying a past day (not from a challenge link) */}
      {isPastDay && !isChallenge && (
        <div
          style={{
            position: 'fixed',
            top: 56,
            left: 16,
            zIndex: 110,
            background: 'rgba(11, 37, 69, 0.85)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(255, 202, 26, 0.4)',
            padding: '6px 12px',
            borderRadius: 999,
            fontSize: '0.78em',
            color: '#ffca1a',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Icon name="calendar" /> Archive · {formatArchiveDateLong(pastDate)}
          <Link
            to="/archive"
            style={{ color: '#cbd5e0', textDecoration: 'underline', fontSize: '0.85em' }}
          >
            browse
          </Link>
        </div>
      )}
      
      {/* Game Instructions Header */}
      <div className={`game-instructions ${!showInstructions ? 'fade-out' : ''}`}>
        Which data map does this represent?
      </div>
      
      {/* Top Right - Controls */}
      <div className="top-right-controls">
        <button className="control-btn" aria-label="Home" title="Home" style={{fontSize: '1.2em', padding: '0'}} onClick={() => window.location.href = '/landing'}>
          <Icon name="home" />
        </button>
        <button className="control-btn" aria-label="Switch colour theme" title="Switch colour theme" onClick={handleThemeSwitch}>
          <Icon name={getAllThemes().find(t => t.id === currentTheme)?.icon || 'moon'} />
        </button>
        <button
          className="control-btn"
          onClick={() => setStatsModalOpen(true)}
          aria-label="Stats"
          title="Stats"
        >
          <Icon name="chart" />
        </button>
        <div className="menu-container">
          <button
            className="control-btn"
            aria-label="More options"
            aria-haspopup="menu"
            aria-expanded={showMenu}
            onClick={() => { setShowMenu(!showMenu); }}
            style={{position:'relative'}}
          >
            ⋯
            {featureHasNew && (
              <span style={{
                position:'absolute',
                top:2,
                right:3,
                width:10,
                height:10,
                borderRadius:'50%',
                background:'linear-gradient(135deg,#ff7a18,#ffca1a)',
                boxShadow:'0 0 6px rgba(255,160,60,0.8)',
                border:'1px solid rgba(255,255,255,0.7)'
              }} aria-label="New feature requests available" />
            )}
          </button>
          {showMenu && (
            <div className="dropdown-menu">
              <button 
                className="menu-item" 
                onClick={() => {
                  setShowTooltips(!showTooltips)
                  setShowMenu(false)
                }}
              >
                <Icon name="map" /> {showTooltips ? 'Hide Countries' : 'Show Countries'}
              </button>
              <button
                className="menu-item"
                onClick={toggleHardMode}
                title="Hard mode shows only 4 options (3 wrong + 1 correct)"
              >
                <Icon name="target" /> Hard mode: {hardMode ? 'On' : 'Off'}
              </button>
              <button
                className="menu-item"
                onClick={() => { setFeatureModalOpen(true); setFeatureHasNew(false); setShowMenu(false); }}
              >
                <Icon name="bell" /> Feature Requests
              </button>
            </div>
          )}
        </div>
      </div>
      
      {/* Right Middle - Leaderboard */}
      <div className="right-leaderboard">
        <h4>Game Stats</h4>
        {currentStreak > 0 && (
          <div
            className="stat-item"
            style={{ fontWeight: 700, color: '#ffca1a' }}
          >
            <span><Icon name="flame" /> Streak</span>
            <span>{currentStreak}</span>
          </div>
        )}
        {stats.map((stat, index) => (
          <div key={index} className="stat-item">
            <span>{stat.label}:</span>
            <span>{stat.value}</span>
          </div>
        ))}
        <div className="stat-item" style={{marginTop:6,borderTop:'1px solid rgba(255,255,255,0.1)',paddingTop:6}}>
          <span>Global Avg</span>
          <span>{globalAvg !== null ? globalAvg.toFixed(1) : '—'}</span>
        </div>
        {playsToday >= GLOBAL_MIN_PLAYS && (
          <div className="stat-item">
            <span>Played today</span>
            <span>{playsToday.toLocaleString()}</span>
          </div>
        )}
        <div className="legend-gradient"></div>
        {/* "Low" and "High", not "Min" and "Max": the ramp ends at the 5th and 95th
            percentiles, so the darkest and lightest countries are not the extremes of the
            data. See colorRange in GlobeView. */}
        <div className="legend-labels">
          <span>Low</span>
          <span>High</span>
        </div>
  <div style={{marginTop:4,fontSize:'0.65em',textAlign:'center',opacity:0.85}}>Gray = No data</div>
        {yesterdayInfo && !isPastDay && (
          <div
            style={{
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid rgba(255,255,255,0.1)',
              fontSize: '0.78em',
              lineHeight: 1.4,
            }}
          >
            <div style={{ opacity: 0.55, textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: '0.78em', marginBottom: 2 }}>
              Yesterday
            </div>
            <div style={{ fontWeight: 600 }}>{yesterdayInfo.title}</div>
            {yesterdayInfo.avg != null && (
              <div style={{ opacity: 0.7, fontSize: '0.88em' }}>
                Avg {yesterdayInfo.avg} guesses
              </div>
            )}
            <Link
              to={`/daily/${yesterdayInfo.date}`}
              style={{
                display: 'inline-block',
                marginTop: 6,
                color: '#7fd1ff',
                textDecoration: 'none',
                fontSize: '0.92em',
              }}
            >
              Play it →
            </Link>
          </div>
        )}
      </div>
      
      {/* Left Side - Game Options */}
      <div 
        className={`left-options ${drawerCollapsed ? 'drawer-collapsed' : ''} ${showHandlePulse ? 'drawer-pulse' : ''}`}
        ref={leftOptionsRef}
        onMouseDown={() => { autoScrollRef.current.userInteracted = true; autoScrollRef.current.active = false; setShowScrollHint(false) }}
        onTouchStart={() => { autoScrollRef.current.userInteracted = true; autoScrollRef.current.active = false; setShowScrollHint(false) }}
      >
        {/* Mobile drawer handle */}
        <button
          id="drawer-handle-touch"
            type="button"
            className="drawer-handle"
            aria-label={drawerCollapsed ? 'Expand options' : 'Collapse options'}
            onClick={()=> setDrawerCollapsed(!drawerCollapsed)}
        >
          <div className="drawer-handle-bar" />
        </button>
        {/* Hints removed */}
        
        {!gameState.isComplete && (
          !drawerCollapsed && (
            <>
              <div style={{
                fontSize: '0.9em',
                fontWeight: '600',
                marginBottom: '12px',
                textAlign: 'center',
                color: 'var(--textSecondary)',
                opacity: 0.9
              }}>
                Select the data this map represents:
              </div>
              {gameState.maxGuesses && (
                <div className="guess-pips" role="presentation">
                  {Array.from({ length: gameState.maxGuesses }, (_, i) => (
                    <span
                      key={i}
                      className={`guess-pip ${i < gameState.guesses.length ? 'guess-pip-used' : ''}`}
                    />
                  ))}
                </div>
              )}
              <div className="options-grid">
                {gameState.availableOptions.map((option) => (
                  <button
                    key={option}
                    className="option-btn"
                    onClick={() => handleOptionSelect(option)}
                    onTouchStart={() => { autoScrollRef.current.userInteracted = true; autoScrollRef.current.active = false; setShowScrollHint(false) }}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </>
          )
        )}
        {gameState.isComplete && (
          <div className="game-results">
            {gameState.isWon ? (
              <div className="win-message">
                <h2><Icon name="check" /> Correct!</h2>
                <p>The answer was: <strong>{gameState.dataset.title}</strong></p>
                <p className="fun-fact">{gameState.dataset.funFact}</p>
                {extremesLine && <p className="extremes-line">{extremesLine}</p>}
              </div>
            ) : (
              <div className="lose-message">
                <h2><Icon name="close" /> Game Over!</h2>
                <p>The answer was: <strong>{gameState.dataset.title}</strong></p>
                <p>{gameState.dataset.description}</p>
                {extremesLine && <p className="extremes-line">{extremesLine}</p>}
              </div>
            )}
            <div style={{display:'flex',flexDirection:'column',gap:8,marginTop:10}}>
              {/* The headline action, so it carries the headline styling. It used to be the
                  only unstyled button in the stack, sitting above a filled "Challenge a
                  friend", and it drew no clicks at all across 116 finished games. */}
              <button
                className="option-btn"
                style={{
                  background: 'rgba(127, 209, 255, 0.34)',
                  borderColor: 'rgba(127, 209, 255, 0.7)',
                  fontWeight: 600,
                }}
                onClick={handleShare}
              >
                <Icon name="share" /> Share result
              </button>
              {!isPastDay && (
                <button
                  className="option-btn"
                  style={{
                    background: 'rgba(127, 209, 255, 0.18)',
                    borderColor: 'rgba(127, 209, 255, 0.45)',
                  }}
                  onClick={handleChallengeFriend}
                >
                  <Icon name="send" /> Challenge a friend
                </button>
              )}
              <button className="option-btn" style={{background:'rgba(255,255,255,0.08)'}} onClick={()=> setShareSheetOpen(true)}>More Share Options</button>
              {/* Sits with the buttons it reports on. It used to render below the whole
                  keep-playing block, which on a short panel put it under the fold. */}
              {shareStatus && (
                <div style={{fontSize:'0.75em',opacity:0.9,textAlign:'center'}}>
                  {shareStatus === 'preparing' && 'Preparing…'}
                  {shareStatus === 'shared-text' && <><Icon name="check" /> Shared</>}
                  {shareStatus === 'copied' && <><Icon name="check" /> Copied to clipboard</>}
                  {shareStatus === 'failed' && <><Icon name="close" /> Share failed</>}
                </div>
              )}
            </div>

            {/* Below the share buttons, not above them. On a 390x844 phone the countdown's
                large clock pushed the first share button to y=856 in an 844px viewport, so
                the one action that grows the game started off screen. */}
            <div className="next-puzzle">
              <span className="next-puzzle-label">Next map in</span>
              <span className="next-puzzle-clock">{resetCountdown}</span>
            </div>

            {/* A first-time player who finishes their only puzzle used to be told to come back
                in 20 hours, with no way to keep playing. Free Play is unlimited and the archive
                holds 30 days; neither was reachable from here. */}
            <div className="keep-playing">
              <span className="keep-playing-label">Not done yet?</span>
              <div className="keep-playing-links">
                <Link to="/play" className="keep-playing-btn">
                  <Icon name="dice" /> Play a random map
                </Link>
                <Link to="/archive" className="keep-playing-btn">
                  <Icon name="calendar" /> Past 30 days
                </Link>
                <Link to="/year-mode" className="keep-playing-btn">
                  <Icon name="clock" /> Guess the year
                </Link>
              </div>
              <span className="keep-playing-note">None of these affect your daily streak.</span>
            </div>
          </div>
        )}
        
        {/* Previous guesses */}
        <div role="status" aria-live="polite" className="sr-only">
          {gameState.isComplete
            ? `${gameState.isWon ? 'Correct' : 'Game over'}. The answer was ${gameState.dataset.title}.`
            : gameState.guesses.length > 0
              ? `Not quite. ${guessesLeft} ${guessesLeft === 1 ? 'guess' : 'guesses'} left.`
              : ''}
        </div>
        {gameState.guesses.length > 0 && !drawerCollapsed && !gameState.isComplete && gameState.maxGuesses && (
          <div className="guesses-summary">
            <p className={guessesLeft <= 1 ? 'guesses-critical' : undefined}>
              {guessesLeft} {guessesLeft === 1 ? 'guess' : 'guesses'} left
            </p>
          </div>
        )}
        {showScrollHint && !drawerCollapsed && !gameState.isComplete && (
          <div style={{textAlign:'center',fontSize:'0.6em',opacity:0.55,marginTop:6}}>
            Scroll for more options ↓
          </div>
        )}
      </div>
    {shareSheetOpen && gameState?.isComplete && (
      <Suspense fallback={<div style={{position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.5)', color: 'white'}}>Loading share options...</div>}>
        <ShareSheet
          open={shareSheetOpen}
          onClose={()=> setShareSheetOpen(false)}
          result={buildShareResult()}
        />
      </Suspense>
    )}
    </div>
    <FeatureRequestsModal open={featureModalOpen} onClose={()=> setFeatureModalOpen(false)} />
    <StatsModal
      open={statsModalOpen}
      onClose={() => setStatsModalOpen(false)}
      currentGuessBucket={
        gameState?.isComplete && gameState.isWon
          ? bucketForGuessCount(gameState.guesses.length)
          : null
      }
      globalStats={globalStats}
      yourResult={
        gameState?.isComplete
          ? { guessCount: gameState.guesses.length, isWon: gameState.isWon }
          : null
      }
      periodLabel={isPastDay ? 'That day' : 'Today'}
      onShare={
        gameState?.isComplete
          ? () => { setStatsModalOpen(false); handleShare() }
          : null
      }
    />
    </>
  )
}

export default DailyGame