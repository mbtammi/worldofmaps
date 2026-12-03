// The daily dataset comes from a seeded shuffle of the whole pool, so the pool's *size*
// decides every day's answer. Adding datasets therefore rewrites history: the archive starts
// showing maps nobody played, and a result someone shared stops matching the day it names.
//
// These are the days players had already seen when the pool grew from 88 to 125 on
// 2026-12-01: the 30-day archive window plus that day itself. They answer with what was
// actually on screen, whatever the pool does later.
//
// Day indices wrap at CHALLENGE_CONFIG.CYCLE_LENGTH_DAYS (365), so these 31 slots keep their
// pinned dataset when the cycle comes round again. That is the price of not rewriting the
// past, and it is 31 days out of 365.
//
// Append to this file the next time the pool grows. Never edit an existing entry.
export const PINNED_DAYS = {
  318: 'trade-goods-services-percent-gdp',
  319: 'tuberculosis-incidence',
  320: 'urban-population-growth',
  321: 'female-labor-force-participation',
  322: 'gdp-total',
  323: 'corruption-perception',
  324: 'cereal-yield',
  325: 'proportion-seats-held-women-parliament',
  326: 'democracy-index',
  327: 'livestock-production-index',
  328: 'patent-applications-nonresidents',
  329: 'land-area',
  330: 'population-largest-city',
  331: 'gross-savings',
  332: 'rail-lines',
  333: 'population-ages-0-14',
  334: 'timezones-count',
  335: 'fertilizer-consumption',
  336: 'exports-goods-services',
  337: 'population-growth',
  338: 'urban-population-living-slums',
  339: 'happiness-index',
  340: 'languages-count',
  341: 'researchers-rd-per-million',
  342: 'high-technology-exports',
  343: 'nurses-midwives',
  344: 'imports-goods-services',
  345: 'gni-per-capita',
  346: 'sanitation-access',
  347: 'fertility-rate',
  348: 'agriculture-value',
  // Added 2026-12-03, before the approachable pool grew from 14 to 44. Both days were played:
  // day 349 recorded 51 finished games and day 350 was live when the pins were written.
  349: 'electricity-consumption',
  350: 'cause-communicable-mortality-percent',
}
