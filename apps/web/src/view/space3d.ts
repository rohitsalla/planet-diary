// The interactive 3D scene: orbits you can fly around, and the sky as seen from a planet.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { ACCENT, ALL, BODIES, ORBITING } from '../bodies'
import type { Body, Ephemeris } from '../engine/ephemeris'
import { AU, cross, DEG, dot, lonLat, norm, wrap180, type Vec } from '../engine/sky'
import type { Catalog } from './catalog'
import { drawGlobe, drawMoon, drawSun, fit, label, type Ctx } from './draw'
import { lookAt, type Snapshot } from './snapshot'
import { Track } from './track'

export interface SceneOptions {
  view: 'space' | 'sky'
  selected: Body; observer: Body; follow: boolean
  trueDistances: boolean; trueSizes: boolean; constellations: boolean
  against: string // constellation behind the selected body
  rate: number // playback speed, days per second
}

const MU = 1.32712440041e11 * 86400 ** 2 // Sun, km^3/day^2
const SQUEEZE = 0.42
const TAU = 2 * Math.PI
const ORBIT_N = 220
const SIGHT_N = 100
/** Enlarged radii in scene units (1 unit is 1 AU at Earth's distance). */
const BIG: Record<Body, number> = {
  sun: 0.17, mercury: 0.026, venus: 0.046, earth: 0.05, moon: 0.014, mars: 0.036,
  jupiter: 0.15, saturn: 0.122, uranus: 0.088, neptune: 0.086, pluto: 0.022,
}
/** Pole right ascension and declination, prime meridian at J2000 and spin per day (IAU WGCCRE), degrees. */
const SPIN: Record<Body, [number, number, number, number]> = {
  sun: [286.13, 63.87, 84.176, 14.1844], mercury: [281.0103, 61.4155, 329.5988, 6.1385108],
  venus: [272.76, 67.16, 160.2, -1.4813688], earth: [0, 90, 190.147, 360.9856235],
  moon: [269.9949, 66.5392, 38.3213, 13.17635815], mars: [317.269, 54.433, 176.05, 350.891982],
  jupiter: [268.057, 64.495, 284.95, 870.536], saturn: [40.589, 83.537, 38.9, 810.7939024],
  uranus: [257.311, -15.175, 203.81, -501.1600928], neptune: [299.36, 43.46, 249.978, 541.1397757],
  pluto: [132.993, -6.163, 302.695, 56.3625225],
}
const AIR: Partial<Record<Body, [number, number]>> = { earth: [0x5fa8ff, 1], venus: [0xffe2a8, 0.7], mars: [0xff9a6a, 0.35], jupiter: [0xffd9ae, 0.35], saturn: [0xffe7b8, 0.3], uranus: [0xa8f4f4, 0.6], neptune: [0x7f9dff, 0.7] }

const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** Start a line at a globe's surface rather than its centre. */
const leave = (p: Vec, to: Vec, r: number): Vec => {
  const d = Math.hypot(to[0] - p[0], to[1] - p[1], to[2] - p[2])
  return d > r * 1.02 ? ([0, 1, 2].map((i) => p[i] + ((to[i] - p[i]) / d) * r * 1.02) as Vec) : p
}
const mixLog = (a: number, b: number, t: number) => Math.exp(mix(Math.log(a), Math.log(b), t))

/** A screen-space line of fixed length whose points and colours can change every frame. */
class FatLine {
  readonly mesh: Line2
  readonly material: LineMaterial
  private p: Float32Array
  private c: Float32Array
  constructor(private n: number, width: number) {
    const g = new LineGeometry()
    g.setPositions(new Float32Array(n * 3))
    g.setColors(new Float32Array(n * 3))
    this.material = new LineMaterial({ vertexColors: true, linewidth: width, transparent: true, depthWrite: false,
      // Keep the brighter value where segments overlap, so joints don't show as beads.
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })
    this.mesh = new Line2(g, this.material)
    this.mesh.frustumCulled = false
    this.p = (g.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.array as Float32Array
    this.c = (g.attributes.instanceColorStart as THREE.InterleavedBufferAttribute).data.array as Float32Array
  }
  private put(a: Float32Array, i: number, x: number, y: number, z: number) {
    if (i < this.n - 1) { a[i * 6] = x; a[i * 6 + 1] = y; a[i * 6 + 2] = z }
    if (i > 0) { a[i * 6 - 3] = x; a[i * 6 - 2] = y; a[i * 6 - 1] = z }
  }
  at(i: number, v: ArrayLike<number>) { this.put(this.p, i, v[0], v[1], v[2]) }
  tint(i: number, r: number, g: number, b: number) { this.put(this.c, i, r, g, b) }
  commit(colors = false) {
    ;(this.mesh.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.needsUpdate = true
    if (colors) (this.mesh.geometry.attributes.instanceColorStart as THREE.InterleavedBufferAttribute).data.needsUpdate = true
  }
}

export function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')!, g = x.createRadialGradient(128, 128, 0, 128, 128, 128)
  g.addColorStop(0, 'rgba(255,236,190,1)'); g.addColorStop(0.13, 'rgba(255,214,140,.62)'); g.addColorStop(0.3, 'rgba(255,176,92,.2)')
  g.addColorStop(0.6, 'rgba(255,150,80,.05)'); g.addColorStop(1, 'rgba(255,140,70,0)')
  x.fillStyle = g; x.fillRect(0, 0, 256, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const AIR_VERT = `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vN; varying vec3 vP; varying vec3 vL; uniform vec3 sun;
void main(){
  vec4 w = modelMatrix * vec4(position,1.); vec4 mv = viewMatrix * w;
  vN = normalize(normalMatrix * normal); vP = -mv.xyz;
  vL = (viewMatrix * vec4(normalize(sun - modelMatrix[3].xyz), 0.)).xyz;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`
const AIR_FRAG = `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vN; varying vec3 vP; varying vec3 vL; uniform vec3 color; uniform float power;
void main(){
  #include <logdepthbuf_fragment>
  float rim = clamp(dot(-normalize(vN), normalize(vP)) / .45, 0., 1.);
  float lit = clamp(dot(-normalize(vN), -normalize(vL)) * .8 + .55, 0., 1.);
  gl_FragColor = vec4(color * pow(rim, 2.6) * lit * power, 1.);
}`

export class Space3D {
  dirty = true
  private gl: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private back = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(42, 1, 0.001, 1e4)
  private backCam = new THREE.PerspectiveCamera(42, 1, 0.1, 1000)
  private controls: OrbitControls
  private balls = {} as Record<Body, THREE.Mesh>
  private airs: { mat: THREE.ShaderMaterial }[] = []
  private glow: THREE.Sprite
  private light = new THREE.PointLight(0xfff2dc, 3.1, 0, 0)
  private orbits = {} as Record<Body, FatLine>
  private sight = new FatLine(SIGHT_N, 1.9)
  private starGeo = new THREE.BufferGeometry()
  private starMat: THREE.ShaderMaterial
  private lines: THREE.LineSegments
  private pairs: number[] = []
  private decade = NaN
  private tinted: Body | null = null

  private origin: Vec = [0, 0, 0]
  private flight: { from: Vec; dist0: number; dist1: number; t: number; dur: number } | null = null
  private focusKey = ''
  private power = SQUEEZE
  private sizeT = 0
  private morphing = false
  private clock = performance.now()
  private touched = false

  private skyLon = 0
  private skyLat = 0
  private skyFov = 62
  private skyHeld = false
  private skyKey = ''
  private track: Track
  private fingers = new Map<number, { x: number; y: number }>()
  private travel = 0
  private view: SceneOptions['view'] = 'space'
  private spots: { body: Body; x: number; y: number; r: number }[] = []
  private off: (() => void)[] = []

  constructor(private cv: HTMLCanvasElement, private over: HTMLCanvasElement, private catalog: Catalog, eph: Ephemeris,
    private pick: (b: Body, fly: boolean) => void, private calm: boolean) {
    this.gl = new THREE.WebGLRenderer({ canvas: cv, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' })
    this.gl.autoClear = false
    this.gl.setClearColor(0x070c26)
    this.track = new Track(eph, () => { this.dirty = true })
    for (const c of [this.cam, this.backCam]) c.up.set(0, 0, 1)
    this.cam.position.set(4.2, -8.2, 5.4)
    this.controls = new OrbitControls(this.cam, cv)
    Object.assign(this.controls, { enablePan: false, enableDamping: !calm, dampingFactor: 0.07, rotateSpeed: 0.62, zoomSpeed: 0.8, autoRotate: !calm, autoRotateSpeed: 0.22 })
    this.controls.addEventListener('change', () => { this.dirty = true })

    const loader = new THREE.TextureLoader()
    const tex = (name: string, use: (t: THREE.Texture) => void) =>
      loader.load(new URL(`tex/${name}.webp`, document.baseURI).href, (t) => {
        t.colorSpace = THREE.SRGBColorSpace
        t.anisotropy = 4
        use(t)
        this.dirty = true
      })
    const ball = new THREE.SphereGeometry(1, 64, 40).rotateX(Math.PI / 2) // north along +z, map centre along +x
    for (const b of ALL) {
      const flat = new THREE.Color(BODIES[b].color)
      const mat = b === 'sun' ? new THREE.MeshBasicMaterial({ color: 0xffd98a }) : new THREE.MeshStandardMaterial({ color: flat, roughness: 1, metalness: 0 })
      const m = (this.balls[b] = new THREE.Mesh(ball, mat))
      m.matrixAutoUpdate = true
      this.scene.add(m)
      if (b !== 'pluto') tex(b, (t) => { mat.map = t; mat.color.set(b === 'sun' ? 0xfff0cc : 0xffffff); mat.needsUpdate = true })
      const air = AIR[b]
      if (air) {
        const am = new THREE.ShaderMaterial({
          uniforms: { color: { value: new THREE.Color(air[0]) }, power: { value: air[1] }, sun: { value: this.light.position } },
          vertexShader: AIR_VERT, fragmentShader: AIR_FRAG, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        })
        const shell = new THREE.Mesh(ball, am)
        shell.scale.setScalar(1.12)
        m.add(shell)
        this.airs.push({ mat: am })
      }
    }
    const ring = new THREE.RingGeometry(1.24, 2.33, 128, 1)
    const pos = ring.attributes.position, uv = ring.attributes.uv
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) - 1.24) / 1.09, 0.5)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xcdbb94, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false })
    this.balls.saturn.add(new THREE.Mesh(ring, ringMat))
    tex('ring', (t) => { ringMat.map = t; ringMat.color.set(0xe6dcc4); ringMat.opacity = 0.95; ringMat.needsUpdate = true })

    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
    this.scene.add(this.glow, this.light, new THREE.AmbientLight(0x9fb2f0, 0.5))
    for (const b of ORBITING) { this.orbits[b] = new FatLine(ORBIT_N, 1.5); this.scene.add(this.orbits[b].mesh) }
    this.scene.add(this.sight.mesh)

    const n = catalog.stars.length, col = new Float32Array(n * 3), size = new Float32Array(n)
    catalog.stars.forEach((s, i) => {
      const k = Math.min(1, Math.max(0.3, 1.12 - s.mag * 0.15))
      s.color.split(',').forEach((v, j) => (col[i * 3 + j] = (Number(v) / 255) * k))
      size[i] = Math.max(1.7, 6.4 - s.mag * 0.98)
    })
    this.starGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    this.starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    this.starGeo.setAttribute('size', new THREE.BufferAttribute(size, 1))
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { k: { value: 1 } }, vertexColors: true, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float size; varying vec3 vC; uniform float k; void main(){ vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=size*k; }',
      fragmentShader: 'varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.0,d); gl_FragColor=vec4(vC*(a*a*1.5+smoothstep(.45,.2,d)*.5),1.); }',
    })
    const pts = new THREE.Points(this.starGeo, this.starMat)
    pts.frustumCulled = false
    for (const [, seg] of catalog.lines) this.pairs.push(...seg)
    const lg = new THREE.BufferGeometry()
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pairs.length * 3), 3))
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x8ea6f2, transparent: true, opacity: 0.32, depthTest: false }))
    this.lines.frustumCulled = false
    this.back.add(this.lines, pts)
    this.listen()
  }

  private listen() {
    const { cv } = this
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      cv.addEventListener(k, f, o)
      this.off.push(() => cv.removeEventListener(k, f))
    }
    on('pointerdown', (e) => {
      if (!this.fingers.size) this.travel = 0
      this.fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
      if (this.view === 'sky') cv.setPointerCapture(e.pointerId)
      this.touched = true
      this.controls.autoRotate = false
    })
    on('pointermove', (e) => {
      const p = this.fingers.get(e.pointerId)
      if (!p) { cv.style.cursor = this.hit(e.offsetX, e.offsetY) ? 'pointer' : 'grab'; return }
      const dx = e.offsetX - p.x, dy = e.offsetY - p.y
      this.travel += Math.abs(dx) + Math.abs(dy)
      if (this.view === 'sky' && this.travel > 5) {
        const perPx = this.skyFov / Math.max(1, cv.clientHeight)
        if (this.fingers.size === 1) {
          this.skyHeld = true
          this.skyLon += (dx * perPx) / Math.max(0.25, Math.cos(this.skyLat / DEG))
          this.skyLat = Math.min(88, Math.max(-88, this.skyLat + dy * perPx))
        } else {
          const o = [...this.fingers].find(([id]) => id !== e.pointerId)![1]
          this.zoomSky(Math.hypot(p.x - o.x, p.y - o.y) / Math.max(1, Math.hypot(e.offsetX - o.x, e.offsetY - o.y)))
        }
        this.dirty = true
      }
      p.x = e.offsetX; p.y = e.offsetY
    })
    const up = (e: PointerEvent) => {
      this.fingers.delete(e.pointerId)
      if (e.type !== 'pointerup' || this.travel > 6) return
      const b = this.hit(e.offsetX, e.offsetY)
      if (b) this.pick(b, false)
    }
    on('pointerup', up)
    on('pointercancel', up)
    on('dblclick', (e) => { const b = this.hit(e.offsetX, e.offsetY); if (b) this.pick(b, true) })
    on('wheel', (e) => {
      this.touched = true
      this.controls.autoRotate = false
      if (this.view === 'sky') { e.preventDefault(); this.zoomSky(Math.exp(e.deltaY * 0.0012)) }
    }, { passive: false })
  }
  destroy() {
    this.off.forEach((f) => f())
    this.controls.dispose()
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const t = m.material as THREE.Material | undefined; t?.dispose?.() })
    this.gl.dispose()
  }
  private zoomSky(k: number) { this.skyFov = Math.min(95, Math.max(8, this.skyFov * k)); this.dirty = true }
  zoomBy(k: number) {
    this.touched = true
    this.controls.autoRotate = false
    if (this.view === 'sky') return this.zoomSky(1 / k)
    const d = this.cam.position.length()
    this.flight = { from: this.origin, dist0: d, dist1: Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, d / k)), t: this.flight?.t ?? 1, dur: 0.35 }
    if (this.flight.t >= 1) this.flight = { ...this.flight, t: 0 }
    this.dirty = true
  }
  recentre() { this.skyHeld = false; this.skyFov = 62; this.focusKey = ''; this.dirty = true }

  private hit(x: number, y: number): Body | null {
    let best: Body | null = null, d = 20
    for (const s of this.spots) {
      const q = Math.max(0, Math.hypot(s.x - x, s.y - y) - s.r)
      if (q < d || (q === 0 && d === 0)) { d = q; best = s.body }
    }
    return best
  }

  private place(km: ArrayLike<number>): Vec {
    const x = km[0] / AU, y = km[1] / AU, z = km[2] / AU, r = Math.hypot(x, y, z)
    const g = r > 1e-12 ? r ** (this.power - 1) : 0
    return [x * g, y * g, z * g]
  }
  private size(b: Body): number { return mixLog(BIG[b], BODIES[b].radiusKm / AU, this.sizeT) }

  private setStars(jd: number) {
    const d = this.catalog.decade(jd)
    if (d === this.decade) return
    this.decade = d
    const dirs = this.catalog.directions(jd)
    const p = this.starGeo.attributes.position as THREE.BufferAttribute, l = this.lines.geometry.attributes.position as THREE.BufferAttribute
    dirs.forEach((v, i) => p.setXYZ(i, v[0] * 100, v[1] * 100, v[2] * 100))
    this.pairs.forEach((s, i) => { const v = dirs[s]; l.setXYZ(i, v[0] * 100, v[1] * 100, v[2] * 100) })
    p.needsUpdate = l.needsUpdate = true
  }

  /** Draws one frame. `dirty` stays true while something is still moving. */
  draw(s: Snapshot, o: SceneOptions) {
    const now = performance.now(), dt = Math.min(0.1, (now - this.clock) / 1000)
    this.clock = now
    this.dirty = false
    this.view = o.view
    const f = fit(this.over)
    if (!f) return
    const { ctx, w, h, dpr } = f
    ctx.clearRect(0, 0, w, h)
    if (this.gl.getPixelRatio() !== dpr) this.gl.setPixelRatio(dpr)
    const have = this.gl.getSize(new THREE.Vector2())
    if (have.x !== w || have.y !== h) this.gl.setSize(w, h, false)
    this.cam.aspect = this.backCam.aspect = w / h
    this.starMat.uniforms.k.value = dpr * Math.min(1.15, Math.max(0.85, Math.min(w, h) / 620)) * (o.view === 'sky' ? 1.75 : 1.3)
    this.setStars(s.jd)
    this.controls.enabled = o.view === 'space'
    this.lines.visible = o.constellations || o.view === 'sky'
    this.gl.clear()
    if (o.view === 'sky') this.drawSky(ctx, s, o, w, h, dt)
    else this.drawSpace(ctx, s, o, w, h, dt)
  }

  // ---- Space ----------------------------------------------------------------
  private drawSpace(ctx: Ctx, s: Snapshot, o: SceneOptions, w: number, h: number, dt: number) {
    // Slide between compressed and true distances, and between enlarged and true sizes.
    const goP = o.trueDistances ? 1 : SQUEEZE, goS = o.trueSizes ? 1 : 0
    const slide = (v: number, to: number, speed: number) => (this.calm ? to : Math.abs(to - v) <= speed * dt ? to : v + Math.sign(to - v) * speed * dt)
    this.power = slide(this.power, goP, 0.7)
    this.sizeT = slide(this.sizeT, goS, 1.3)
    this.morphing = this.power !== goP || this.sizeT !== goS

    this.cam.fov = 42 + 16 * s.travelling
    const tan = Math.tan(this.cam.fov / 2 / DEG)
    const focus = o.follow ? o.selected : 'sun'
    const aim = this.focusPoint(s, focus, o)
    const key = [focus, o.trueDistances, o.trueSizes, w > h].join()
    const rf = o.trueSizes ? BODIES[focus].radiusKm / AU : BIG[focus]
    const overview = ((o.trueDistances ? 1.8 : 4.3) / Math.tan(21 / DEG)) * Math.max(0.74, Math.min(1.75, (0.86 * h) / w))
    this.controls.minDistance = rf * 1.35
    this.controls.maxDistance = o.trueDistances ? 160 : 34
    if (key !== this.focusKey) {
      const first = this.focusKey === '' && !this.touched
      this.focusKey = key
      this.flight = { from: [...this.origin], dist0: this.cam.position.length(), dist1: focus === 'sun' ? overview : rf * (focus === 'earth' ? 9 : focus === 'saturn' ? 9 : 6.2), t: 0, dur: this.calm || first ? 0.001 : 1.5 }
    }
    if (this.flight) {
      const fl = this.flight
      fl.t = Math.min(1, fl.t + dt / fl.dur)
      const e = ease(fl.t)
      this.origin = [0, 1, 2].map((i) => mix(fl.from[i], aim[i], e)) as Vec
      this.cam.position.setLength(mixLog(fl.dist0, fl.dist1, e))
      if (fl.t >= 1) this.flight = null
    } else this.origin = aim
    this.controls.update()
    const dist = this.cam.position.length()
    this.cam.near = dist * 1e-3
    this.cam.far = 1e4
    this.cam.updateProjectionMatrix()
    this.cam.updateMatrixWorld()
    this.backCam.fov = this.cam.fov
    this.backCam.quaternion.copy(this.cam.quaternion)
    this.backCam.updateProjectionMatrix()

    const O = this.origin
    const local = (km: ArrayLike<number>): Vec => { const p = this.place(km); return [p[0] - O[0], p[1] - O[1], p[2] - O[2]] }
    const V = new THREE.Vector3()
    const forward = this.cam.getWorldDirection(new THREE.Vector3())
    const depthOf = (p: ArrayLike<number>) => (p[0] - this.cam.position.x) * forward.x + (p[1] - this.cam.position.y) * forward.y + (p[2] - this.cam.position.z) * forward.z
    const screen = (p: ArrayLike<number>): [number, number, number] => {
      V.set(p[0], p[1], p[2]).project(this.cam)
      return [((V.x + 1) / 2) * w, ((1 - V.y) / 2) * h, depthOf(p)]
    }
    const radius = (b: Body, depth: number) => {
      const px = (2 * tan * Math.max(0, depth)) / h
      return Math.max(this.size(b), mix(Math.max(2.6, BODIES[b].px * 0.78), b === 'sun' ? 1.8 : 1.15, this.sizeT) * px)
    }

    const spots: { body: Body; x: number; y: number; r: number; z: number }[] = []
    const where = {} as Record<Body, Vec>, rad = {} as Record<Body, number>
    for (const b of ALL) {
      const m = this.balls[b]
      let p = local(s.state[b])
      if (b === 'moon') p = this.moonSpot(s, where.earth, rad.earth, p)
      const z = depthOf(p), r = radius(b, z)
      where[b] = p; rad[b] = r
      m.position.set(p[0], p[1], p[2])
      m.scale.setScalar(r)
      this.orient(m, b, s.jd, o.rate)
      const [x, y] = screen(p)
      if (z > 0) spots.push({ body: b, x, y, z, r: (r / z / (2 * tan)) * h })
    }
    this.light.position.set(...where.sun)
    this.glow.position.set(...where.sun)
    this.glow.scale.setScalar(rad.sun * mix(9, 11, this.sizeT))
    this.airs.forEach(({ mat }) => (mat.uniformsNeedUpdate = true))

    const calm = 1 - s.travelling
    if (this.tinted !== o.selected) {
      this.tinted = o.selected
      for (const b of ORBITING) {
        const hot = b === o.selected, c = hot ? [1, 0.7, 0.33] : BODIES[b].rgb.map((v, i) => (v / 255) * 0.5 + [0.5, 0.58, 0.9][i] * 0.5)
        for (let i = 0; i < ORBIT_N; i++) {
          const k = (hot ? 0.16 : 0.07) + (1 - i / (ORBIT_N - 1)) ** 1.8 * (hot ? 0.78 : 0.42)
          this.orbits[b].tint(i, c[0] * k, c[1] * k, c[2] * k)
        }
        this.orbits[b].material.linewidth = hot ? 2.1 : 1.4
        this.orbits[b].commit(true)
      }
    }
    for (const b of ORBITING) {
      const line = this.orbits[b]
      line.mesh.visible = this.orbitPoints(s.state[b], (i, p) => {
        const q = local(p)
        if (i === 1) line.at(0, leave(where[b], q, rad[b]))
        line.at(i, q)
      })
      line.commit()
    }
    this.sight.mesh.visible = o.selected !== o.observer && calm > 0.03
    let end: [number, number] | null = null
    if (this.sight.mesh.visible) {
      const from = s.state[o.observer], { u, km } = lookAt(s, o.selected, o.observer)
      const near = Math.floor(SIGHT_N * 0.45)
      for (let i = 0; i < SIGHT_N; i++) {
        const past = Math.max(0, (i - near) / (SIGHT_N - 1 - near))
        const d = i <= near ? (km * i) / near : km + 400 * AU * past ** 3.4
        let p = local([from[0] + u[0] * d, from[1] + u[1] * d, from[2] + u[2] * d])
        // The Moon is drawn away from its true spot, so send its line to where it is drawn.
        if ((o.selected === 'moon' || o.observer === 'moon') && i <= near) p = [0, 1, 2].map((j) => mix(where[o.observer][j], where[o.selected][j], i / near)) as Vec
        if (i === 1) this.sight.at(0, leave(where[o.observer], p, rad[o.observer]))
        if (i === near) p = leave(where[o.selected], where[o.observer], rad[o.selected])
        this.sight.at(i, p)
        const k = i <= near ? 0.8 : 0.34 * (1 - past) ** 1.2
        this.sight.tint(i, k, k * 0.68, k * 0.3)
        if (i > near) {
          const [x, y, z] = screen(p)
          if (z > 0 && x > 70 && x < w - 150 && y > (x < Math.min(560, w * 0.75) ? 270 : 70) && y < h - 70) end = [x, y]
        }
      }
      for (let i = 0; calm < 1 && i < SIGHT_N; i++) this.sight.tint(i, 0, 0, 0)
      this.sight.commit(true)
    }

    this.gl.render(this.back, this.backCam)
    this.gl.clearDepth()
    this.gl.render(this.scene, this.cam)

    if (o.constellations) this.constellationNames(ctx, s.jd, this.backCam, w, h)
    this.spots = spots.sort((a, b) => b.z - a.z)
    this.spaceLabels(ctx, spots, o, w, h)
    const sel = spots.find((p) => p.body === o.selected)
    if (end && sel && o.against && !s.travelling && Math.hypot(end[0] - sel.x, end[1] - sel.y) > sel.r + 70)
      label(ctx, `towards ${o.against}`, end[0], end[1] + 14, 'rgba(255,207,144,.95)', 12.5, 500)
    if (o.trueDistances && !this.flight && !this.morphing) this.scaleBar(ctx, h / (2 * tan * dist), w, h)
    if (this.flight || this.morphing || this.controls.autoRotate) this.dirty = true
  }

  private focusPoint(s: Snapshot, b: Body, o: SceneOptions): Vec {
    const p = this.place(s.state[b])
    if (b !== 'moon' || (o.trueDistances && o.trueSizes)) return p
    const e = this.place(s.state.earth)
    const q = this.moonSpot(s, [0, 0, 0], this.size('earth'), [p[0] - e[0], p[1] - e[1], p[2] - e[2]])
    return [e[0] + q[0], e[1] + q[1], e[2] + q[2]]
  }
  /** With enlarged globes the true Moon would sit inside Earth, so keep its direction and widen the gap. */
  private moonSpot(s: Snapshot, earth: Vec, rEarth: number, real: Vec): Vec {
    const d = [0, 1, 2].map((i) => s.state.moon[i] - s.state.earth[i]), n = norm(d) || 1
    const gap = Math.max(rEarth * 2.7, Math.hypot(real[0] - earth[0], real[1] - earth[1], real[2] - earth[2]))
    return [0, 1, 2].map((i) => earth[i] + (d[i] / n) * gap) as Vec
  }

  private orient(m: THREE.Object3D, b: Body, jd: number, rate: number) {
    const [ra, dec, w0, wd] = SPIN[b]
    // Fast playback would strobe the surface, so past a few turns a second it just rolls slowly.
    const spin = Math.abs(rate) > 0.2 ? (performance.now() / 1000) * 9 * Math.sign(wd) : (w0 + wd * (jd - 2451545)) % 360
    const q = new THREE.Quaternion(), t = new THREE.Quaternion()
    const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1)
    q.setFromAxisAngle(X, -23.4392911 / DEG)
    q.multiply(t.setFromAxisAngle(Z, (ra + 90) / DEG)).multiply(t.setFromAxisAngle(X, (90 - dec) / DEG)).multiply(t.setFromAxisAngle(Z, spin / DEG))
    m.quaternion.copy(q)
  }

  /** The ellipse a body is following right now, starting at the body and running backwards. */
  private orbitPoints(st: number[], put: (i: number, p: Vec) => void): boolean {
    const r = st.slice(0, 3), v = st.slice(3), rn = norm(r), hv = cross(r, v), vxh = cross(v, hv)
    const e: Vec = [vxh[0] / MU - r[0] / rn, vxh[1] / MU - r[1] / rn, vxh[2] / MU - r[2] / rn]
    const ec = norm(e), a = 1 / (2 / rn - dot(v, v) / MU)
    if (!(a > 0) || ec < 1e-9 || norm(v) === 0) return false
    const P = e.map((x) => x / ec), hn = norm(hv), Q = cross(hv.map((x) => x / hn), P), b = a * Math.sqrt(1 - ec * ec)
    const E0 = Math.atan2(dot(r, Q) / b, dot(r, P) / a + ec)
    for (let i = 0; i < ORBIT_N; i++) {
      const E = E0 - (i / (ORBIT_N - 1)) ** 1.25 * TAU, c = a * (Math.cos(E) - ec), q = b * Math.sin(E)
      put(i, [P[0] * c + Q[0] * q, P[1] * c + Q[1] * q, P[2] * c + Q[2] * q])
    }
    return true
  }

  private spaceLabels(ctx: Ctx, spots: { body: Body; x: number; y: number; r: number }[], o: SceneOptions, w: number, h: number) {
    const taken: number[][] = []
    const order = [...spots].sort((a, b) => Number(b.body === o.selected) - Number(a.body === o.selected) || BODIES[b.body].px - BODIES[a.body].px)
    const earth = spots.find((p) => p.body === 'earth')
    for (const { body, x, y, r } of order) {
      if (x < -r || y < -r || x > w + r || y > h + r) continue
      const hot = body === o.selected
      if (body === 'sun' && !hot && r < 26) { taken.push([x - r, y - r, x + r, y + r]); continue }
      if (body === 'moon' && !hot && earth && earth.r < 12) continue
      const reach = body === 'saturn' && r > 5 ? r * 1.5 : r
      if (hot && r < Math.min(w, h) * 0.2) { ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, (body === 'saturn' ? r * 2.35 : r) + 6, 0, 7); ctx.stroke() }
      const ly = Math.min(h - 14, y + reach + (hot ? 19 : 12)), lw = BODIES[body].name.length * 3.7 + 4
      const box = [x - lw, ly - 8, x + lw, ly + 8]
      if (!hot && taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue
      taken.push(box)
      label(ctx, BODIES[body].name, x, ly, hot ? ACCENT : 'rgba(222,229,252,.92)', 13, hot ? 650 : 500)
    }
  }

  private scaleBar(ctx: Ctx, pxPerAu: number, w: number, h: number) {
    const max = Math.min(140, w * 0.32) / pxPerAu, p = 10 ** Math.floor(Math.log10(max))
    const n = [5, 2, 1].map((m) => m * p).find((v) => v <= max)!
    const x = w - 20 - n * pxPerAu, y = h - 16, km = n * AU
    ctx.strokeStyle = 'rgba(210,219,250,.85)'; ctx.lineWidth = 1.3
    ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x, y); ctx.lineTo(w - 20, y); ctx.lineTo(w - 20, y - 5); ctx.stroke()
    const text = km >= 1e6 ? `${Number((km / 1e6).toPrecision(3)).toLocaleString('en')} million km` : `${Number(km.toPrecision(3)).toLocaleString('en')} km`
    label(ctx, n >= 0.01 ? `${Number(n.toPrecision(1))} AU, ${text}` : text, w - 20, y - 15, 'rgba(222,229,252,.95)', 12, 500, 'right')
  }

  // ---- Sky ------------------------------------------------------------------
  private toScreen(u: ArrayLike<number>, cam: THREE.PerspectiveCamera, w: number, h: number): [number, number] | null {
    const v = new THREE.Vector3(u[0], u[1], u[2]).multiplyScalar(100).applyMatrix4(cam.matrixWorldInverse)
    if (v.z > -1) return null
    v.applyMatrix4(cam.projectionMatrix)
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]
  }

  private drawSky(ctx: Ctx, s: Snapshot, o: SceneOptions, w: number, h: number, dt: number) {
    const look = new Map<Body, Vec>()
    for (const b of ALL) if (b !== o.observer) look.set(b, lookAt(s, b, o.observer).u)
    const goal = look.get(o.selected === o.observer ? 'sun' : o.selected)!
    const [glon, glat] = lonLat(goal), key = o.selected + o.observer
    if (key !== this.skyKey) { if (!this.skyKey) { this.skyLon = glon; this.skyLat = glat } this.skyKey = key; this.skyHeld = false }
    if (!this.skyHeld) {
      const k = this.calm ? 1 : 1 - Math.exp(-dt * 5), dl = wrap180(glon - this.skyLon), db = glat - this.skyLat
      this.skyLon += dl * k; this.skyLat += db * k
      if (Math.abs(dl) + Math.abs(db) > 0.02) this.dirty = true
    }
    const cam = this.backCam, cl = Math.cos(this.skyLat / DEG)
    cam.fov = this.skyFov
    cam.position.set(0, 0, 0)
    cam.lookAt(cl * Math.cos(this.skyLon / DEG), cl * Math.sin(this.skyLon / DEG), Math.sin(this.skyLat / DEG))
    cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
    this.gl.render(this.back, cam)

    // The ecliptic, the road all the planets keep close to.
    ctx.strokeStyle = 'rgba(170,188,246,.38)'; ctx.setLineDash([2, 6]); ctx.lineWidth = 1.2
    ctx.beginPath()
    let pen = false
    for (let a = 0; a <= 360; a += 2) {
      const p = this.toScreen([Math.cos(a / DEG), Math.sin(a / DEG), 0], cam, w, h)
      if (!p || Math.abs(p[0]) > 4 * w) { pen = false; continue }
      if (pen) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1])
      pen = true
    }
    ctx.stroke(); ctx.setLineDash([])
    this.constellationNames(ctx, s.jd, cam, w, h)
    if (!s.travelling)
      for (const p of this.track.get(s.jd, o.selected, o.observer)) {
        const q = this.toScreen(p.u, cam, w, h)
        if (!q) continue
        ctx.fillStyle = `rgba(255,180,84,${Track.alpha(p, s.jd, o.selected)})`
        ctx.beginPath(); ctx.arc(q[0], q[1], p.jd <= s.jd ? 2 : 1.4, 0, 7); ctx.fill()
      }
    const sunU = look.get('sun')
    this.spots = []
    const grow = Math.min(1.9, Math.max(0.85, (62 / this.skyFov) ** 0.45))
    const order = [...look.keys()].sort((a, b) => Number(b === 'sun') - Number(a === 'sun') || Number(a === o.selected) - Number(b === o.selected))
    for (const b of order) {
      const p = this.toScreen(look.get(b)!, cam, w, h)
      if (!p || p[0] < -250 || p[1] < -250 || p[0] > w + 250 || p[1] > h + 250) continue
      const [x, y] = p, r = (b === 'sun' ? 17 : b === 'moon' ? 13 : 3.4 + BODIES[b].px * 0.4) * grow
      const q = sunU && this.toScreen(sunU, cam, w, h)
      if (b === 'sun') drawSun(ctx, x, y, r, 11)
      else if (b === 'moon' && o.observer === 'earth' && sunU) {
        // Nudge towards the Sun along the great circle to get the bright limb's direction.
        const m = look.get(b)!, t = this.toScreen([0, 1, 2].map((i) => m[i] + (sunU[i] - m[i] * dot(m, sunU)) * 0.01), cam, w, h) ?? q ?? [x + 1, y]
        drawMoon(ctx, x, y, r, (1 - dot(m, sunU)) / 2, Math.atan2(t[1] - y, t[0] - x))
      } else drawGlobe(ctx, b, x, y, r, 0, 0)
      this.spots.push({ body: b, x, y, r })
      if (b === o.selected) { ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 7, 0, 7); ctx.stroke() }
      label(ctx, BODIES[b].name, x, y + r + (b === o.selected ? 20 : 13), b === o.selected ? ACCENT : '#e6ebfd', 13.5, b === o.selected ? 650 : 550)
    }
  }

  private constellationNames(ctx: Ctx, jd: number, cam: THREE.PerspectiveCamera, w: number, h: number) {
    cam.updateMatrixWorld()
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
    const dirs = this.catalog.directions(jd)
    for (const [id, seg] of this.catalog.lines) {
      const m: Vec = [0, 0, 0]
      for (const i of seg) for (let j = 0; j < 3; j++) m[j] += dirs[i][j]
      const n = norm(m)
      if (!n) continue
      const p = this.toScreen(m.map((v) => v / n), cam, w, h)
      if (p && p[0] > 40 && p[0] < w - 40 && p[1] > 20 && p[1] < h - 20) label(ctx, this.catalog.constellationName(id), p[0], p[1], 'rgba(160,180,240,.66)', 12, 500)
    }
    for (const [i, name] of this.catalog.names) {
      const p = this.toScreen(dirs[i], cam, w, h)
      if (p && this.view === 'sky' && p[0] > 0 && p[0] < w) label(ctx, name, p[0] + 9, p[1], 'rgba(214,221,248,.75)', 11.5, 450, 'left')
    }
  }
}
