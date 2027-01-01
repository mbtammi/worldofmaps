import { useRef, useEffect, useState, useMemo } from 'react'
import Globe from 'react-globe.gl'
import { feature } from 'topojson-client'
import './GlobeView.css'

// `highlight` is a pair of iso_a3 codes ({ maxIso, minIso }) emphasised once a round ends,
// so the reveal lands on the map rather than only in a line of text below it.
function GlobeView({ dataset, showTooltips = false, highlight = null }) {
  const globeEl = useRef()
  const [globeSize, setGlobeSize] = useState({ width: 800, height: 600 })
  const [countries, setCountries] = useState([])
  const [globeImageUrl, setGlobeImageUrl] = useState(null)
  const [atmosphereColor, setAtmosphereColor] = useState('#4a90e2')
  const [backgroundColor, setBackgroundColor] = useState('rgba(0,0,0,0)')
  const [themeUpdateTrigger, setThemeUpdateTrigger] = useState(0)
  const [isLoading, setIsLoading] = useState(true)

  // Convert dataset to lookup object - memoized for performance
  const dataMap = useMemo(() => {
    if (!dataset?.data) return { 'US': 36, 'CN': 153, 'IN': 464 }
    
    const map = {}
    dataset.data.forEach(item => {
      // Only index keys the row actually has. Writing an undefined key lands on the literal
      // "undefined" property, which then matches every polygon that lacks that code.
      if (item.iso_a2) map[item.iso_a2] = item.value
      if (item.iso_a3) map[item.iso_a3] = item.value
      if (item.name) map[String(item.name).toLowerCase()] = item.value
    })
    return map
  }, [dataset])

  // The span the colour ramp is stretched across: the 5th to the 95th percentile of the day's
  // values, not the minimum to the maximum.
  //
  // Shading ran from zero to the largest value, which works only for an evenly spread dataset.
  // Most of these are not. One country carries most of the world's air passengers and most of
  // its patents, so every other country landed in the bottom colour and the globe came out a
  // single flat shade with nothing in it to read. Measured across the 125 atlas snapshots, 17
  // of them put 80% or more of all countries into one of 16 colour steps. Clipping both tails
  // leaves 1.
  //
  // The cost is deliberate: the top and bottom 5% each paint a single colour, so the map shows
  // that a country is at the extreme but no longer how far past everyone else it is. For a
  // puzzle that is read as a pattern, the pattern is worth more than the outlier's margin.
  //
  // Both ends are clipped rather than just the top because 9 datasets go negative (inflation,
  // net migration, the growth rates). Dividing those by a positive high alone drives every
  // country at or below zero into the same floor colour.
  const colorRange = useMemo(() => {
    const nums = (dataset?.data ?? [])
      .map(item => item.value)
      .filter(v => typeof v === 'number' && Number.isFinite(v))
      .sort((a, b) => a - b)
    if (!nums.length) return { lo: 0, hi: 1 }
    const at = (q) => nums[Math.min(nums.length - 1, Math.floor(q * (nums.length - 1)))]
    const lo = at(0.05)
    const hi = at(0.95)
    // Percentiles collapse when a dataset is tiny or nearly constant. Fall back to the full
    // span, and then to a unit span, so the ramp never divides by zero.
    if (hi > lo) return { lo, hi }
    const min = nums[0]
    const max = nums[nums.length - 1]
    return max > min ? { lo: min, hi: max } : { lo: min, hi: min + 1 }
  }, [dataset])

  // Update globe properties when theme changes
  useEffect(() => {
    const updateGlobeTheme = () => {
      const root = document.documentElement
      const computedStyle = getComputedStyle(root)
      
      // Get globe image URL (texture). If none provided, synthesize a flat texture using water color
      const themeGlobeUrl = computedStyle.getPropertyValue('--globeImageUrl').trim()
      const themeWaterColor = computedStyle.getPropertyValue('--globeWaterColor').trim() || '#E6F7FF'
      if (themeGlobeUrl === 'null' || !themeGlobeUrl) {
        // Create (or reuse cached) data URL for flat color texture to avoid black oceans
        try {
          const cacheKey = `__flat_globe_${themeWaterColor}`
          let flatUrl = sessionStorage.getItem(cacheKey)
          if (!flatUrl) {
            const canvas = document.createElement('canvas')
            canvas.width = 2
            canvas.height = 1
            const ctx = canvas.getContext('2d')
            // The sphere material is opaque, so a translucent fill bakes an alpha-only texture
            // that renders as a solid black ball over half the choropleth. Composite the theme
            // colour onto an opaque base first.
            ctx.fillStyle = '#16213e'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
            ctx.fillStyle = themeWaterColor
            ctx.fillRect(0, 0, canvas.width, canvas.height)
            flatUrl = canvas.toDataURL('image/png')
            sessionStorage.setItem(cacheKey, flatUrl)
          }
          setGlobeImageUrl(flatUrl)
        } catch (e) {
          setGlobeImageUrl(null)
        }
      } else {
        setGlobeImageUrl(themeGlobeUrl)
      }
      
      // Get atmosphere color
      const themeAtmosphereColor = computedStyle.getPropertyValue('--globeAtmosphereColor').trim()
      if (themeAtmosphereColor) {
        setAtmosphereColor(themeAtmosphereColor)
      }
      
      // Get background color (space / surrounding background or fallback water color behind sphere)
      if (themeWaterColor) setBackgroundColor(themeWaterColor)
      
      // Trigger theme update for color recalculation
      setThemeUpdateTrigger(prev => prev + 1)
    }
    
    updateGlobeTheme()
    
    // Listen for theme changes
    const observer = new MutationObserver(updateGlobeTheme)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    })
    
    return () => observer.disconnect()
  }, [])

  // Dynamic color scale based on CSS custom properties - optimized with theme support
  const getColor = useMemo(() => (value) => {
    if (value == null || Number.isNaN(value)) {
      // Get no-data color from CSS custom property
      const noDataColor = getComputedStyle(document.documentElement)
        .getPropertyValue('--noDataColor').trim() || '#4a5568'
      return noDataColor
    }
    
    // Clipped at both ends: a value outside the percentile span paints the colour of whichever
    // end it is past, never an out-of-range rgb() the browser has to interpret.
    const { lo, hi } = colorRange
    const normalized = Math.min(Math.max((value - lo) / (hi - lo), 0), 1)
    
    // Get theme colors from CSS custom properties
    const startColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--dataColorStart').trim() || 'rgb(100, 180, 120)'
    const endColor = getComputedStyle(document.documentElement)
      .getPropertyValue('--dataColorEnd').trim() || 'rgb(255, 100, 50)'
    
    // Parse RGB values
    const parseRGB = (rgbString) => {
      const match = rgbString.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/)
      return match ? [parseInt(match[1]), parseInt(match[2]), parseInt(match[3])] : [100, 180, 120]
    }
    
    const [r1, g1, b1] = parseRGB(startColor)
    const [r2, g2, b2] = parseRGB(endColor)
    
    // Interpolate between start and end colors
    const red = Math.floor(r1 + (normalized * (r2 - r1)))
    const green = Math.floor(g1 + (normalized * (g2 - g1)))
    const blue = Math.floor(b1 + (normalized * (b2 - b1)))
    
    return `rgb(${red}, ${green}, ${blue})`
  }, [colorRange, themeUpdateTrigger])

  // Load countries data - optimized for faster loading
  useEffect(() => {
    // Self-hosted world-atlas topology (110m) - no runtime CDN dependency
    fetch('/countries-110m.json')
      .then(res => res.json())
      .then(topology => {
        const countries = feature(topology, topology.objects.countries).features
        
        // Enrich with our data
        const enrichedCountries = countries.map((country, index) => {
          // Try different property names for country code
          const iso2 = country.properties.ISO_A2 || country.properties.iso_a2
          const iso3 = country.properties.ISO_A3 || country.properties.iso_a3
          const countryName = country.properties.NAME || country.properties.name || country.properties.NAME_EN || 'Unknown'
          
          // Try each join key in turn. `||` chaining would treat a genuine 0 as a miss.
          const value = [iso2, iso3, countryName.toLowerCase()]
            .map(k => (k ? dataMap[k] : undefined))
            .find(v => typeof v === 'number' && !Number.isNaN(v)) ?? null
          
          const color = getColor(value)
          
          return {
            ...country,
            value: value,
            color: color,
            countryCode: iso2 || iso3,
            countryName: countryName,
            iso3,
          }
        })
        
        // Dev log removed to prevent revealing data in production
        setCountries(enrichedCountries)
        setIsLoading(false)
      })
      .catch(error => {
        console.error('Error loading countries:', error)
        setIsLoading(false)
      })
      .catch(err => {
        console.error('Error loading countries:', err)
        setIsLoading(false)
      })
  }, [dataMap, getColor, themeUpdateTrigger])

  // Rough centroid of a country's largest ring — enough to aim the camera, and avoids
  // pulling in d3-geo for one calculation.
  const centroidOf = (feature) => {
    const geom = feature?.geometry
    if (!geom) return null
    const rings = geom.type === 'Polygon' ? [geom.coordinates[0]] : (geom.coordinates || []).map(p => p[0])
    let best = null
    for (const ring of rings) {
      if (Array.isArray(ring) && (!best || ring.length > best.length)) best = ring
    }
    if (!best?.length) return null
    let lng = 0
    let lat = 0
    for (const [x, y] of best) { lng += x; lat += y }
    return { lat: lat / best.length, lng: lng / best.length }
  }

  // Fly to the highest-value country when a round ends. A reveal the player cannot see is
  // not a reveal; the globe is usually showing the wrong hemisphere when the game finishes.
  useEffect(() => {
    if (!highlight?.maxIso || !countries.length || !globeEl.current) return
    const target = countries.find(c => c.iso3 === highlight.maxIso)
    const at = centroidOf(target)
    if (!at) return
    try {
      globeEl.current.controls().autoRotate = false
      globeEl.current.pointOfView({ lat: at.lat, lng: at.lng, altitude: 2.4 }, 1600)
      // Resume the idle spin once the camera has settled, so the globe doesn't freeze.
      const t = setTimeout(() => {
        try { globeEl.current.controls().autoRotate = true } catch { /* unmounted */ }
      }, 4200)
      return () => clearTimeout(t)
    } catch { /* camera control is cosmetic */ }
  }, [highlight, countries])

  // globe.gl only re-evaluates the polygon accessors when the data array identity changes,
  // so a new highlight needs a new array.
  const highlightedCountries = useMemo(
    () => (highlight ? countries.map(c => ({ ...c })) : countries),
    [countries, highlight],
  )

  // Handle window resize for responsive globe
  useEffect(() => {
    const handleResize = () => {
      setGlobeSize({
        width: window.innerWidth,
        height: window.innerHeight
      })
    }

    handleResize() // Set initial size
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Auto-rotate the globe
  useEffect(() => {
    if (globeEl.current) {
      // Set up auto-rotation
      globeEl.current.controls().autoRotate = true
      globeEl.current.controls().autoRotateSpeed = 0.3
      globeEl.current.controls().enableDamping = true
      globeEl.current.controls().dampingFactor = 0.1
      
      // Set initial camera position
  // Slightly further altitude for less zoomed-in initial view
  // globeEl.current.pointOfView({ altitude: 3.1 })
  globeEl.current.pointOfView({ altitude: 4.5 })
    }
  }, [])

  // Assign stable id to underlying canvas when available for sharing capture
  useEffect(() => {
    if (!globeEl.current) return
    const trySetId = () => {
      try {
        const renderer = globeEl.current.renderer && globeEl.current.renderer()
        const domEl = renderer && renderer.domElement
        if (domEl && !domEl.id) {
          domEl.id = 'world-globe-canvas'
        }
      } catch (_) {}
    }
    // Attempt now and after a couple animation frames
    trySetId()
    let raf1 = requestAnimationFrame(() => {
      trySetId()
      let raf2 = requestAnimationFrame(trySetId)
      return () => cancelAnimationFrame(raf2)
    })
    return () => cancelAnimationFrame(raf1)
  }, [themeUpdateTrigger, countries.length])

  return (
    <div className="globe-view-container globe-gradient-bg">
      {isLoading && (
        <div className="globe-loading">
          <div className="globe-spinner"></div>
          <p>Loading world data...</p>
          <div className="loading-progress">
            <div className="loading-dot"></div>
            <div className="loading-dot"></div>
            <div className="loading-dot"></div>
          </div>
        </div>
      )}
      <Globe
        key={`globe-${themeUpdateTrigger}`}
        ref={globeEl}
        width={globeSize.width}
        height={globeSize.height}
        backgroundColor={backgroundColor}
        animateIn={true}
        rendererConfig={{ preserveDrawingBuffer: true, antialias: true, alpha: true }}
        
        // Use theme-appropriate earth texture
        globeImageUrl={globeImageUrl}
        
        // Use polygons instead of choropleth
        polygonsData={highlightedCountries}
        polygonGeoJsonGeometry={d => d.geometry} // Extract just the geometry from the feature
        polygonCapColor={d => d.color}
        polygonSideColor={d => d.color}
        polygonStrokeColor={d => {
          if (!highlight) return 'rgba(255,255,255,0.15)'
          if (d.iso3 && d.iso3 === highlight.maxIso) return 'rgba(255, 245, 200, 0.95)'
          if (d.iso3 && d.iso3 === highlight.minIso) return 'rgba(160, 225, 255, 0.95)'
          return 'rgba(255,255,255,0.10)'
        }}
        // capCurvatureResolution is in angular DEGREES, so a bigger number is a coarser cap.
        // At the old 5° a large country's cap was tessellated crudely enough to sag below its
        // own outline; 1° costs a few thousand triangles and follows the sphere properly.
        // Altitude stays low so countries read as shaded regions rather than extruded blocks.
        // Note: `preserveDrawingBuffer` (needed for share-image capture) lets a screenshot read
        // the frame mid-draw, so screen captures of this globe show hatching that isn't on
        // screen. Judge rendering changes here in a live browser, not from a screenshot.
        polygonAltitude={d => {
          // Lift the two extremes clear of the surface so they read at a glance. The base
          // stays at the flat 0.005 the rest of the map uses.
          if (highlight && d.iso3 && (d.iso3 === highlight.maxIso || d.iso3 === highlight.minIso)) {
            return 0.06
          }
          return 0.005
        }}
        polygonCapCurvatureResolution={1}
        polygonLabel={showTooltips ? (d => {
          const name = d.countryName || d.properties?.NAME || 'Unknown'
          return `<b>${name}</b>`
        }) : undefined}
        
        // Styling
        showAtmosphere={true}
        atmosphereColor={atmosphereColor}
        atmosphereAltitude={0.15}
        
        // Interaction
        onGlobeReady={() => {
          // globe.gl lights the sphere with a strong directional light, which buries half the
          // choropleth in shadow — unreadable for a data map. Rebalance toward ambient so every
          // country is comparable, keeping a little directional for surface depth.
          try {
            globeEl.current?.scene()?.traverse(obj => {
              if (obj.isAmbientLight) obj.intensity = Math.PI * 1.15
              else if (obj.isDirectionalLight) obj.intensity = Math.PI * 0.12
            })
          } catch { /* lighting is cosmetic — never block the globe on it */ }
          setIsLoading(false)
          // Ensure canvas id after ready
          try {
            const renderer = globeEl.current?.renderer?.()
            const domEl = renderer?.domElement
            if (domEl && !domEl.id) domEl.id = 'world-globe-canvas'
            // Dev log removed - canvas capture info only needed in dev
          } catch(_) {}
        }}
      />
    </div>
  )
}

export default GlobeView