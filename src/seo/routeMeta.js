// Single source of truth for per-route SEO metadata.
// Consumed both by the <SEO> component (client-side, runtime tag updates) and by
// scripts/prerender.mjs (build-time, injects crawler-visible <head> tags into static HTML).
// Plain JS (no JSX) so the Node prerender script can import it directly.

export const SITE_URL = 'https://www.worldofthemaps.com'
export const DEFAULT_IMAGE = `${SITE_URL}/og-image.png`

export const ROUTE_META = {
  '/': {
    path: '/',
    title: 'World Map Game | Daily Geography & Data Guessing Puzzle',
    description:
      "Play today's free world map game: identify the real global dataset shaded on a 3D globe. A new daily geography puzzle every day.",
    keywords: [
      'world map game',
      'map game',
      'daily geography game',
      'map guessing game',
      'world data game',
      'geoguessr alternative',
    ],
  },
  '/landing': {
    path: '/landing',
    title: 'World Map Game | Daily Geography & Data Guessing Puzzle',
    description:
      'Play a free daily world map game. Guess real global datasets on an interactive 3D globe — like GeoGuessr meets Wordle for geography and world data.',
    keywords: [
      'world map game',
      'map game',
      'map games',
      'geography game',
      'daily geography game',
      'geoguessr alternative',
    ],
  },
  '/play': {
    path: '/play',
    title: 'Free Play | World of Maps Geography Game',
    description:
      'Play unlimited rounds of the World of Maps geography data game. Guess real global datasets visualized on a 3D globe — no daily limit.',
    keywords: [
      'free geography game',
      'unlimited map game',
      'world data quiz',
      'geography practice',
    ],
  },
  '/atlas': {
    path: '/atlas',
    title: 'World Data Atlas — Maps & Country Rankings | World of Maps',
    description:
      'Browse interactive world maps with full country rankings — GDP, population density, life expectancy, internet use, energy, the environment and more. Built on real open data.',
    keywords: [
      'world data atlas',
      'country rankings',
      'world maps by country',
      'gdp by country',
      'population density map',
    ],
  },
  '/year-mode': {
    path: '/year-mode',
    title: 'Guess the Year — Year Mode | World of Maps',
    description:
      'A daily geography puzzle with a twist: look at how the world map changes over time, then guess what year you\'re seeing. Internet usage went from 0% to 80%+ in 25 years — can you tell which year?',
    keywords: [
      'guess the year game',
      'historical world map',
      'geography time puzzle',
      'year mode world of maps',
    ],
  },
  '/archive': {
    path: '/archive',
    title: 'Daily Map Archive | World of Maps',
    description:
      'Catch up on past World of Maps daily challenges. Replay any map from the last 30 days — archive plays don\'t affect your daily streak.',
    keywords: ['daily map archive', 'past geography puzzles', 'world of maps archive'],
  },
  '/blog': {
    path: '/blog',
    title: 'Blog — World Data Stories & Rankings | World of Maps',
    description:
      'Rankings, explainers and stories built from real global data: the countries that lead and lag on GDP, life expectancy, energy, the environment and more.',
    keywords: ['world data blog', 'country rankings', 'geography facts', 'data stories'],
  },
  '/about': {
    path: '/about',
    title: 'About World of Maps | Daily Geography & Data Guessing Game',
    description:
      "World of Maps turns real global datasets into a daily 3D-globe guessing game. Learn how it works, our open-data sources, and who it's for.",
    keywords: [
      'about world of maps',
      'geography game',
      'world data game',
      'geoguessr alternative',
    ],
  },
  '/for-teachers': {
    path: '/for-teachers',
    title: 'World of Maps for Teachers — Free Daily Geography Warm-up',
    description:
      'A free 3-minute daily geography and data-literacy warm-up for your classroom. No accounts, no ads, no email collection. Real open data, ~85 datasets, includes a 10-minute lesson outline.',
    keywords: [
      'geography classroom resource',
      'free geography game for schools',
      'data literacy classroom',
      'geography teacher warm-up',
      'social studies daily map',
    ],
  },
  '/how-to-play': {
    path: '/how-to-play',
    title: 'How to Play | World of Maps Daily Geography Game',
    description:
      'Learn how to play World of Maps: read the shaded 3D globe, guess which real-world dataset it represents, and share your spoiler-free result.',
    keywords: [
      'how to play world of maps',
      'geography guessing game rules',
      'daily map game',
    ],
  },
}

const ARCHIVE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Head tags for a dated puzzle, /daily/<date> and /challenge/<date>.
//
// Both routes mount DailyGame, which used to hand <SEO> the homepage's entry. The effect that
// writes the tags runs on every mount, so an archive page served with its own prerendered
// title and canonical had both overwritten with the homepage's as soon as React hydrated, and
// told a rendering crawler it was a duplicate of '/'. prerender.mjs built the same strings
// separately, so the static HTML and the hydrated DOM disagreed about what the page was.
//
// A challenge link is the same puzzle as its daily page, reached with the inviter's score in
// the query string, so it points its canonical at the daily URL rather than claiming to be a
// page of its own.
//
// Returns null for anything that is not a real YYYY-MM-DD, so a hand-typed or malformed date
// falls back to the homepage entry instead of advertising a page that shows nothing.
export function dailyArchiveMeta(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10))
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const parsed = new Date(`${dateStr}T00:00:00Z`)
  if (isNaN(parsed.getTime()) || parsed.getUTCDate() !== d || parsed.getUTCMonth() + 1 !== m) return null
  const longDate = `${ARCHIVE_MONTHS[m - 1]} ${d}, ${y}`
  return {
    path: `/daily/${dateStr}`,
    title: `Daily Map \u00b7 ${longDate} | World of Maps`,
    description: `Replay the World of Maps daily map challenge from ${longDate}. Archive plays don't affect your daily streak \u2014 guess the global dataset behind the map.`,
    keywords: ['daily map', 'archive challenge', 'world of maps', longDate.toLowerCase()],
  }
}

// Routes that are static enough to prerender to crawler-visible HTML at build time.
// The game routes ('/', '/play') stay client-rendered (they need the browser + live data).
export const PRERENDER_ROUTES = ['/landing', '/about', '/how-to-play', '/for-teachers', '/atlas', '/blog', '/archive', '/year-mode']
