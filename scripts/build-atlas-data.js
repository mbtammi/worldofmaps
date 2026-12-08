// Build-time data snapshot for the Atlas pages (run periodically, output committed).
//
//   node scripts/build-atlas-data.js
//
// Fetches real country-level values directly from the source APIs (server-side, no CORS /
// proxy needed) and writes one JSON per dataset to public/data/atlas/<id>.json plus an
// _index.json. The prerender step and the /atlas pages read these snapshots, so production
// builds stay fast and offline-deterministic (and the game stops depending on a live fetch).

import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { titleFor, descFor } from '../src/data/datasetMeta.js'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  WORLD_BANK_INDICATORS,
  OWID_DATASETS,
  getAllAvailableDatasets,
} from '../src/data/dataSources.js'
import { getFunFact } from '../src/data/funFacts.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = join(__dirname, '..', 'public', 'data', 'atlas')
mkdirSync(OUT_DIR, { recursive: true })

const YEAR = new Date().getFullYear() - 1 // last complete year
const RANGE_START = YEAR - 4
const MIN_COUNTRIES = 30 // skip sparse datasets to avoid thin pages
const CONCURRENCY = 6

const REST_KINDS = {
  'land-area': 'area',
  'languages-count': 'languages',
  'timezones-count': 'timezones',
}

// Titles and descriptions live in src/data/datasetMeta.js so the game and the atlas show
// the same name for the same dataset. See that file for why.

// World Bank "country/all" includes aggregates (World, regions, income groups). Build a set
// of real-country ISO3 codes so those rows never pollute the map or rankings.
let _countrySet = null
async function realCountryISO3() {
  if (_countrySet) return _countrySet
  const r = await fetch('https://api.worldbank.org/v2/country?format=json&per_page=400')
  const j = await r.json()
  _countrySet = new Set(
    (j[1] || [])
      .filter((c) => c.region?.value && c.region.value !== 'Aggregates')
      .map((c) => c.id),
  )
  return _countrySet
}

async function fetchWorldBank(indicator) {
  const countries = await realCountryISO3()
  const url = `https://api.worldbank.org/v2/country/all/indicator/${indicator}?format=json&per_page=4000&date=${RANGE_START}:${YEAR}`
  const r = await fetch(url)
  if (!r.ok) throw new Error(`WB HTTP ${r.status}`)
  const j = await r.json()
  if (!Array.isArray(j) || !Array.isArray(j[1])) throw new Error('WB bad format')
  const byCountry = new Map()
  for (const it of j[1]) {
    if (!it || it.value == null || !it.countryiso3code || !it.country?.value) continue
    const iso3 = it.countryiso3code
    if (!countries.has(iso3)) continue
    const yr = parseInt(it.date, 10)
    if (Number.isNaN(yr)) continue
    const cur = byCountry.get(iso3)
    if (!cur || yr > cur.year) {
      byCountry.set(iso3, {
        iso_a2: iso3.slice(0, 2),
        iso_a3: iso3,
        name: it.country.value,
        value: parseFloat(it.value),
        year: yr,
      })
    }
  }
  return [...byCountry.values()].filter((d) => d.name && !Number.isNaN(d.value))
}

let _restBase = null
async function fetchRestBase() {
  if (_restBase) return _restBase
  const r = await fetch(
    'https://restcountries.com/v3.1/all?fields=name,cca2,cca3,area,languages,timezones',
  )
  if (!r.ok) throw new Error(`REST HTTP ${r.status}`)
  _restBase = await r.json()
  return _restBase
}

async function fetchRest(kind) {
  const base = await fetchRestBase()
  const out = []
  for (const c of base) {
    if (!c?.cca3 || !c.name?.common) continue
    let v = null
    if (kind === 'area') v = typeof c.area === 'number' ? c.area : null
    else if (kind === 'languages') v = c.languages ? Object.keys(c.languages).length : null
    else if (kind === 'timezones') v = Array.isArray(c.timezones) ? c.timezones.length : null
    if (v == null || Number.isNaN(v) || v === 0) continue
    out.push({ iso_a2: c.cca2, iso_a3: c.cca3, name: c.name.common, value: v, year: YEAR })
  }
  return out
}

// Our World in Data — fetch the Grapher CSV directly (server-side, no CORS). CSV shape is
// always: Entity,Code,Year,<data column>. We take the latest non-null year per ISO3 country
// and reject Entity rows that aren't real countries (using the same real-country set as WB).
async function fetchOWIDGrapher(slug) {
  const countries = await realCountryISO3()
  const url = `https://ourworldindata.org/grapher/${slug}.csv`
  const r = await fetch(url)
  if (!r.ok) throw new Error(`OWID HTTP ${r.status} (slug: ${slug})`)
  const csv = await r.text()
  const lines = csv.split('\n').filter((l) => l.trim())
  if (lines.length < 2) throw new Error('Empty OWID CSV')
  const headers = lines[0].split(',').map((h) => h.trim())
  const entityIdx = headers.findIndex((h) => h.toLowerCase() === 'entity')
  const codeIdx = headers.findIndex((h) => h.toLowerCase() === 'code')
  const yearIdx = headers.findIndex((h) => h.toLowerCase() === 'year')
  if (entityIdx < 0 || codeIdx < 0 || yearIdx < 0) {
    throw new Error(`OWID columns missing (have: ${headers.join('|')})`)
  }
  // Find the data column robustly: scan columns after Year and pick the first one whose
  // sample rows are numeric. Some OWID CSVs append a trailing string annotation column
  // (e.g. "World region according to OWID") that would silently produce 0 countries if we
  // assumed the data lives in the last column.
  let dataIdx = -1
  const sampleRows = lines.slice(1, Math.min(80, lines.length))
  for (let col = yearIdx + 1; col < headers.length; col++) {
    let numericHits = 0
    for (const row of sampleRows) {
      const parts = row.split(',')
      if (parts.length <= col) continue
      const v = parts[col]
      if (v && v.trim() && !Number.isNaN(parseFloat(v))) numericHits++
    }
    if (numericHits >= 5) { dataIdx = col; break }
  }
  if (dataIdx < 0) {
    throw new Error(`OWID: no numeric data column found (headers: ${headers.join('|')})`)
  }
  const byCountry = new Map()
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',')
    if (parts.length <= dataIdx) continue
    const code = parts[codeIdx]
    if (!code || code.length !== 3 || !countries.has(code)) continue
    const yr = parseInt(parts[yearIdx], 10)
    if (Number.isNaN(yr)) continue
    const val = parseFloat(parts[dataIdx])
    if (Number.isNaN(val)) continue
    const cur = byCountry.get(code)
    if (!cur || yr > cur.year) {
      byCountry.set(code, {
        iso_a2: code.slice(0, 2),
        iso_a3: code,
        name: parts[entityIdx],
        value: val,
        year: yr,
      })
    }
  }
  return [...byCountry.values()]
}

function computeStats(data) {
  const sorted = [...data].sort((a, b) => b.value - a.value)
  const sum = data.reduce((acc, d) => acc + d.value, 0)
  return {
    count: data.length,
    max: { name: sorted[0].name, iso_a3: sorted[0].iso_a3, value: sorted[0].value },
    min: {
      name: sorted[sorted.length - 1].name,
      iso_a3: sorted[sorted.length - 1].iso_a3,
      value: sorted[sorted.length - 1].value,
    },
    avg: sum / data.length,
    year: Math.max(...data.map((d) => d.year || 0)),
  }
}

async function buildOne(d) {
  const id = d.id
  try {
    let data
    let source
    if (WORLD_BANK_INDICATORS[id]) {
      data = await fetchWorldBank(WORLD_BANK_INDICATORS[id])
      source = 'World Bank Open Data'
    } else if (REST_KINDS[id]) {
      data = await fetchRest(REST_KINDS[id])
      source = 'REST Countries'
    } else if (OWID_DATASETS[id]) {
      data = await fetchOWIDGrapher(OWID_DATASETS[id])
      source = 'Our World in Data'
    } else {
      return null
    }
    if (!data || data.length < MIN_COUNTRIES) {
      console.warn(`  ✗ ${id}: only ${data?.length || 0} countries (min ${MIN_COUNTRIES})`)
      return keepExisting(id, d, `only ${data?.length || 0} countries`)
    }
    const title = titleFor(id)
    const stats = computeStats(data)
    const out = {
      id,
      title,
      description: descFor(id),
      category: d.category,
      source,
      year: stats.year,
      stats,
      funFact: getFunFact(id, data, title),
      data: data.sort((a, b) => b.value - a.value),
    }
    writeFileSync(join(OUT_DIR, `${id}.json`), JSON.stringify(out))
    console.log(`  ✓ ${id}: ${data.length} countries (${source})`)
    return { id, title, category: d.category, count: data.length, year: stats.year }
  } catch (e) {
    console.warn(`  ✗ ${id}: ${e.message}`)
    return keepExisting(id, d, e.message)
  }
}

// A flaky upstream must not silently shrink the game. The index and the rotation allowlist
// are both rebuilt from scratch every run, so without this one timed-out fetch drops a
// perfectly good dataset out of the daily rotation until someone happens to rebuild again.
// A snapshot already on disk is real data that passed this same gate on an earlier run.
function keepExisting(id, d, reason) {
  const file = join(OUT_DIR, `${id}.json`)
  if (!existsSync(file)) return null
  try {
    const prev = JSON.parse(readFileSync(file, 'utf8'))
    if (!prev.data || prev.data.length < MIN_COUNTRIES) return null
    console.warn(`    ↳ keeping previous snapshot for ${id} (${prev.data.length} countries; fetch failed: ${reason})`)
    return { id, title: prev.title, category: prev.category ?? d.category, count: prev.data.length, year: prev.year }
  } catch {
    return null
  }
}

// Expanded Indicators are excluded wholesale because most of them are either a near-copy
// of a curated dataset or an absolute magnitude that renders as the same "big countries are
// big" map. These 36 earned a place by measurement rather than by name: at least 150 real
// countries, Spearman |rho| below 0.90 against every dataset already in the rotation and
// against each other, below 0.5 against total GDP so the map is not just country size, and
// a top value under 50x the median so one country cannot own the whole colour scale.
const PROMOTED_EXPANDED = new Set([
  'access-clean-fuels-cooking',
  'adolescent-fertility-rate',
  'agricultural-land-percent-land-area',
  'capital-formation-percent-gdp',
  'cause-communicable-mortality-percent',
  'cause-injury-mortality-percent',
  'dependency-ratio',
  'diabetes-prevalence-total',
  'education-completion-lower-secondary',
  'education-completion-primary',
  'female-population-percent',
  'government-consumption-percent-gdp',
  'high-technology-exports-percent-manufactured',
  'household-consumption-percent-gdp',
  'industry-value-added-percent-gdp',
  'labor-force-participation-female',
  'labor-force-participation-male',
  'marine-protected-areas-percent',
  'mental-health-proxy-suicide-rate',
  'military-expenditure-percent-gdp',
  'obesity-prevalence-female',
  'obesity-prevalence-male',
  'population-exposed-air-pm25-above-who',
  'prevalence-anemia-pregnant-women',
  'primary-enrollment-gross',
  'remittance-inflows-percent-gdp',
  'renewable-electricity-percent-total',
  'secondary-enrollment-gross',
  'services-value-added-percent-gdp',
  'terrestrial-protected-areas-percent-total',
  'threatened-fish-species',
  'threatened-mammal-species',
  'total-reserves-in-months-imports',
  'tuberculosis-detection-rate',
  'unemployment-youth-female',
  'unemployment-youth-male',
])

async function main() {
  const targets = getAllAvailableDatasets().filter(
    (d) =>
      (d.estimatedAvailability === 'high' || d.estimatedAvailability === 'medium') &&
      (d.category !== 'Expanded Indicators' || PROMOTED_EXPANDED.has(d.id)),
  )
  console.log(`Building atlas snapshots for ${targets.length} curated datasets...\n`)

  const queue = [...targets]
  const index = []
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length) {
        const d = queue.shift()
        const entry = await buildOne(d)
        if (entry) index.push(entry)
      }
    }),
  )

  index.sort((a, b) => a.title.localeCompare(b.title))
  writeFileSync(join(OUT_DIR, '_index.json'), JSON.stringify(index, null, 2))

  // Also emit the runtime-validated allowlist used by dailyChallenge.js to restrict
  // the rotation pool. Keeps the daily game from ever picking a dataset that will
  // fail the quality gate at runtime.
  const ids = index.map((d) => d.id).sort()
  const validBody =
    '// Auto-generated by scripts/build-atlas-data.js — do not edit by hand.\n' +
    '// Datasets that have passed the runtime quality gate (>=30 real countries,\n' +
    '// from World Bank / REST Countries) and have a snapshot in public/data/atlas/.\n' +
    '// Used by dailyChallenge.js to restrict the rotation pool to known-working datasets,\n' +
    '// so the daily game never picks a dataset that will fail the quality gate at runtime.\n\n' +
    'export const VALID_DATASET_IDS = [\n' +
    ids.map((id) => `  '${id}',`).join('\n') +
    '\n]\n'
  writeFileSync(join(__dirname, '..', 'src', 'data', 'validDatasets.js'), validBody)

  console.log(`\nAtlas data built: ${index.length}/${targets.length} datasets -> public/data/atlas/`)
  console.log(`Wrote src/data/validDatasets.js with ${ids.length} IDs (rotation allowlist)`)
}

main()
