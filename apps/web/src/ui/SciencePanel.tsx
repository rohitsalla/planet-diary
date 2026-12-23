import { BODIES } from '../bodies'
import { astrometric, AU, lonLat } from '../engine/sky'
import { isCivil } from '../engine/time'
import { runtime, status, useTick } from '../runtime'
import { useStore } from '../store'

const km = (v: number) => Math.round(v).toLocaleString('en')
export function SciencePanel() {
  const t = useTick()
  const sel = useStore((s) => s.selected), obs = useStore((s) => s.observer)
  const m = runtime.eph.manifest
  const ok = !t.travelling && runtime.eph.ready(t.jd)
  const s = ok ? runtime.eph.state(sel, t.jd, new Float64Array(6)) : null
  const sky = ok && sel !== obs ? astrometric(runtime.eph, sel, t.jd, obs) : null
  const [ra, dec] = sky ? lonLat(sky.u) : [0, 0]
  const row = m.groups.p.concat(m.groups.m).find((b) => b.name === (sel === 'earth' ? 'emb' : sel))
  return (
    <div className="pane science">
      <h2>Behind the numbers</h2>
      <p>{status(t.jd).why}.</p>
      <dl>
        <dt>Instant</dt><dd>JD {t.jd.toFixed(5)} TDB</dd>
        <dt>Body</dt><dd>{BODIES[sel].target}</dd>
        {s && <><dt>From the Sun, km</dt><dd>x {km(s[0])}<br />y {km(s[1])}<br />z {km(s[2])}</dd>
          <dt>Speed</dt><dd>{(Math.hypot(s[3], s[4], s[5]) / 86400).toFixed(3)} km/s</dd></>}
        {sky && <><dt>Direction from {BODIES[obs].name}</dt><dd>RA {(ra / 15).toFixed(4)} h<br />Dec {dec.toFixed(4)}°</dd><dt>Distance</dt><dd>{(sky.km / AU).toFixed(6)} AU</dd></>}
        <dt>Packing error</dt><dd>{row ? `under ${row.max_error_km} km` : 'none'}</dd>
      </dl>
      <h3>What you are looking at</h3>
      <ul>
        <li>Positions are read from {m.model}, JPL’s long-span planetary model, repacked so a browser can load it. The axes are the ICRF. The repacked copy stays within 0.5 km of the original from 1900 to 7058.</li>
        <li>That is how closely we follow the model, not how well anyone knows the year 7026. JPL’s own uncertainty grows with time.</li>
        <li>Mars and the outer planets are the balance points of each planet with its moons.</li>
        <li>Sky directions include light travel time and are seen from the centre of the Earth. The Moon can sit up to 1° away from where you see it.</li>
        <li>Stars drift with their catalogued motion in a straight line. Constellation borders stay fixed.</li>
        <li>The drawn orbits are the ellipse each body is following at that instant.</li>
        <li>Dates after 2035 use TDB, because nobody can know future leap seconds or time zones. {isCivil(t.jd) ? '' : 'You are in that range now.'}</li>
        <li>While you jump between dates the planets swing round for effect. That moment is illustrative; both ends are exact. Surface maps and globe spin are illustrative too.</li>
      </ul>
      <h3>Sources</h3>
      <ul>
        <li><a href="https://ssd.jpl.nasa.gov/doc/de440_de441.html">JPL DE441</a> (Park et al. 2021), checked against <a href="https://ssd.jpl.nasa.gov/horizons/">JPL Horizons</a></li>
        <li>Yale Bright Star Catalogue, 5th edition (Hoffleit &amp; Warren 1991)</li>
        <li>Constellation lines from <a href="https://github.com/ofrohn/d3-celestial">d3-celestial</a> (BSD), borders from Roman 1987 via <a href="https://rhodesmill.org/skyfield/">Skyfield</a></li>
        <li>Planet surface maps by <a href="https://www.solarsystemscope.com/textures/">Solar System Scope</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, resized</li>
        <li>Nearby stars in the lab from the <a href="https://github.com/astronexus/HYG-Database">HYG database</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, trimmed to 130 light-years; cities from <a href="https://www.geonames.org/">GeoNames</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></li>
        <li>Milky Way: <a href="https://svs.gsfc.nasa.gov/4851">NASA/Goddard Scientific Visualization Studio</a>. Deep-sky objects: <a href="https://github.com/mattiaverga/OpenNGC">OpenNGC</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, trimmed</li>
        <li>Ancient coastlines from <a href="https://gws.gplates.org/">GPlates</a> (Merdith et al. 2021), <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Black-hole mergers from <a href="https://gwosc.org/">GWOSC</a>, star brightness from NASA’s Kepler, spectra and images from SDSS and 2MASS.</li>
        <li>New supernovae from <a href="https://alerce.science/">ALeRCE</a>, copied once a day. Eclipses checked against <a href="https://eclipse.gsfc.nasa.gov/">NASA’s catalogues</a>.</li>
        <li>Live lab pages read NOAA, USGS, NASA, CelesTrak and Launch Library directly from your browser. Each names its source and how fresh it is.</li>
        <li>Leap seconds from IERS via IANA, earlier clock offsets from USNO</li>
      </ul>
      <p className="quiet small">Data pack {m.pack_sha256.slice(0, 12)}, built {m.built.slice(0, 10)}.</p>
    </div>
  )
}
