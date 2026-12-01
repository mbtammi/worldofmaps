import { useEffect, useMemo, useState } from 'react'
import Icon from './Icon'
import { useModalA11y } from '../data/useModalA11y'
import { getCalculatedStats, GUESS_BUCKETS } from '../data/gameStats'
import { getTimeUntilReset } from '../data/dailyChallenge'
import { buildGlobalComparison } from '../data/globalComparison'
import './StatsModal.css'

// Renders the whole global half of the panel, or nothing. Every reason it might have
// nothing to say — no Redis, a day nobody finished, too thin a sample, a failed fetch —
// is already folded into comparison.available, so there is no placeholder or apology to
// render and the panel reads exactly as it did before the day had players.
function GlobalComparison({ comparison, periodLabel }) {
  if (!comparison.available) return null
  const { plays, avgGuesses, solvedPct, distribution, you } = comparison
  // A day where every bucket rounds down to 0% would otherwise divide by zero, and the
  // min-height baseline carries the row on its own.
  const maxPct = Math.max(1, ...distribution.map((d) => d.pct))
  const players = plays.toLocaleString()

  return (
    <div className="stats-global">
      <h3 className="stats-modal-section">{periodLabel} · {players} players</h3>
      <GlobalHeadline comparison={comparison} periodLabel={periodLabel} />

      <div className="stats-global-chart" aria-hidden="true">
        <div className="stats-global-columns">
          {distribution.map((d) => (
            <div key={d.bucket} className="stats-global-column">
              <span className="stats-global-track">
                <span
                  className={`stats-global-bar${d.bucket === you?.bucket ? ' stats-global-bar-you' : ''}`}
                  style={{ height: `${Math.round((d.pct / maxPct) * 100)}%` }}
                >
                  <span className="stats-global-pct">{d.pct}%</span>
                </span>
              </span>
            </div>
          ))}
        </div>
        <div className="stats-global-axis">
          {distribution.map((d) => (
            <span
              key={d.bucket}
              className={`stats-global-tick${d.bucket === you?.bucket ? ' stats-global-tick-you' : ''}`}
            >
              {d.bucket}
            </span>
          ))}
        </div>
      </div>

      <div className="stats-global-cells">
        <div className="stats-cell">
          <span className="stats-cell-value">{avgGuesses.toFixed(1)}</span>
          <span className="stats-cell-label">Avg guesses</span>
        </div>
        <div className="stats-cell">
          <span className="stats-cell-value">{solvedPct}%</span>
          <span className="stats-cell-label">Solved it</span>
        </div>
        <div className="stats-cell">
          <span className="stats-cell-value">{players}</span>
          <span className="stats-cell-label">Players</span>
        </div>
      </div>
    </div>
  )
}

function GlobalHeadline({ comparison, periodLabel }) {
  const { avgGuesses, solvedPct, you } = comparison
  const avg = <strong>{avgGuesses.toFixed(1)}</strong>

  if (!you) {
    return (
      <p className="stats-global-headline">
        Players are averaging {avg} guesses. <strong>{solvedPct}%</strong> have solved it.
      </p>
    )
  }
  if (!you.isWon) {
    return (
      <p className="stats-global-headline">
        You did not get it. <strong>{solvedPct}%</strong> of players did, in {avg} guesses on average.
      </p>
    )
  }
  return (
    <p className="stats-global-headline">
      You solved it in <strong>{you.guessCount}</strong> {you.guessCount === 1 ? 'guess' : 'guesses'}.{' '}
      {periodLabel}'s average is {avg}.
      {you.fasterThanPct != null && <> Faster than <strong>{you.fasterThanPct}%</strong> of players.</>}
    </p>
  )
}

// Wordle-style stats panel. Reads from gameStats (localStorage-backed). Highlights the bucket
// the current game landed in if provided. Optional Share button (shown only when there's a
// completed game to share — caller decides). globalStats is the raw /api/dailyStats payload
// the caller already fetched; the defaults keep the panel renderable on its own.
export default function StatsModal({
  open,
  onClose,
  currentGuessBucket = null,
  onShare = null,
  globalStats = null,
  yourResult = null,
  periodLabel = 'Today',
}) {
  const [stats, setStats] = useState(null)
  const [countdown, setCountdown] = useState(null)
  const dialogRef = useModalA11y(open, onClose)
  const comparison = useMemo(() => buildGlobalComparison(globalStats, yourResult), [globalStats, yourResult])

  useEffect(() => {
    if (!open) return
    setStats(getCalculatedStats())
    // Tick the countdown each minute while the modal is open.
    const tick = () => setCountdown(getTimeUntilReset())
    tick()
    const id = setInterval(tick, 30_000)
    return () => clearInterval(id)
  }, [open])

  if (!open) return null

  const s = stats || getCalculatedStats()
  const histogram = s.gamesWonByGuesses || {}
  const maxCount = Math.max(1, ...GUESS_BUCKETS.map((b) => histogram[b] || 0))
  const fastestSec = s.fastestMs != null ? Math.round(s.fastestMs / 1000) : null

  return (
    <div className="stats-modal-overlay" onClick={onClose} role="presentation">
      <div
        ref={dialogRef}
        className="stats-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Game statistics"
        aria-modal="true"
      >
        <button className="stats-modal-close" onClick={onClose} aria-label="Close stats">
          ×
        </button>
        <h2 className="stats-modal-title">Statistics</h2>

        <div className="stats-modal-summary">
          <div className="stats-cell">
            <span className="stats-cell-value">{s.totalGames || 0}</span>
            <span className="stats-cell-label">Played</span>
          </div>
          <div className="stats-cell">
            <span className="stats-cell-value">{s.winPercentage || 0}%</span>
            <span className="stats-cell-label">Win&nbsp;%</span>
          </div>
          <div className="stats-cell stats-cell-streak">
            <span className="stats-cell-value"><Icon name="flame" />&nbsp;{s.displayedStreak || 0}</span>
            <span className="stats-cell-label">Current streak</span>
          </div>
          <div className="stats-cell">
            <span className="stats-cell-value">{s.maxWinStreak || 0}</span>
            <span className="stats-cell-label">Max streak</span>
          </div>
        </div>

        <div className="stats-modal-secondary">
          <span>Avg guesses: <strong>{s.averageGuesses || '—'}</strong></span>
          {fastestSec != null && (
            <span>Fastest: <strong><Icon name="bolt" /> {fastestSec < 60 ? `${fastestSec}s` : `${Math.floor(fastestSec / 60)}m ${fastestSec % 60}s`}</strong></span>
          )}
        </div>

        <h3 className="stats-modal-section">Guess distribution</h3>
        {s.totalWins ? (
          <div className="stats-histogram">
            {GUESS_BUCKETS.map((b) => {
              const count = histogram[b] || 0
              const widthPct = Math.max(8, Math.round((count / maxCount) * 100))
              const isCurrent = b === currentGuessBucket
              return (
                <div key={b} className="stats-hist-row">
                  <span className="stats-hist-label">{b}</span>
                  <span className="stats-hist-track">
                    <span
                      className={`stats-hist-fill${isCurrent ? ' stats-hist-fill-current' : ''}`}
                      style={{ width: `${widthPct}%` }}
                    >
                      <span className="stats-hist-count">{count}</span>
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="stats-empty">Play a daily challenge to see your distribution.</p>
        )}

        <GlobalComparison comparison={comparison} periodLabel={periodLabel} />

        {countdown && (
          <div className="stats-modal-footer">
            <span className="stats-countdown-label">Next puzzle in</span>
            <span className="stats-countdown-value">
              {String(countdown.hours).padStart(2, '0')}h&nbsp;{String(countdown.minutes).padStart(2, '0')}m
            </span>
            {onShare && (
              <button className="stats-share-btn" onClick={onShare}>
                Share result
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
