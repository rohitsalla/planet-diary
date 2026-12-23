// One 3D stage shared by every experiment: camera, stars, labels, hover and clean-up.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Body } from '../engine/ephemeris'
import type { Catalog } from '../view/catalog'
import { Cine, corona, dress, globe, halo, lamp, milkyWay, ringMesh, SPACE, STAR_F, STAR_V, sunSurface, Textures } from '../view/cinema'

export type P3 = [number, number, number]
export interface Label { at: ArrayLike<number>; text: string; strong?: boolean; dy?: number }
export interface Tip { at: ArrayLike<number>; text: string; go?: () => void }
interface View { pos: P3; target?: P3; min?: number; max?: number; fov?: number; inside?: boolean; spin?: boolean }
interface LineOpts { width?: number; opacity?: number; dashed?: boolean; colors?: ArrayLike<number> }

export class Stage {
  root = new THREE.Group()
  labels: Label[] = []
  tips: Tip[] = []
  /** Called every frame; return true while something is still moving. */
  tick: ((dt: number) => boolean | void) | null = null
  /** Dragging on a flat plane (z = 0) instead of turning the camera, when it returns true. */
  onPlane: ((p: THREE.Vector3, phase: 'down' | 'move' | 'up') => boolean) | null = null
  /** Nearest point of a big cloud under the pointer. */
  cloud: { pos: Float32Array; text: (i: number) => string; go: (i: number) => void } | null = null
  /** Radius of an opaque globe at the origin that hides labels behind it. */
  solid = 0
  dirty = true
  readonly cam = new THREE.PerspectiveCamera(45, 1, 0.001, 5000)
  readonly sky = new THREE.Group()
  readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  private gl: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  readonly light = lamp()
  readonly tex = new Textures(() => { this.dirty = true })
  readonly cine: Cine
  /** Most pixels per CSS pixel, for scenes that are heavy to draw. */
  sharp = 2
  private way!: THREE.Mesh
  private stars!: THREE.Points
  private going = false
  private controls: OrbitControls
  private raf = 0
  private last = 0
  private ctx: CanvasRenderingContext2D
  private mouse: { x: number; y: number } | null = null
  private down = { x: 0, y: 0, plane: false }
  private hot: Tip | null = null
  private home: View = { pos: [0, -5, 3] }
  private inside = false
  private lineMats = new Set<LineMaterial>()
  private off: (() => void)[] = []

  constructor(private cv: HTMLCanvasElement, private over: HTMLCanvasElement, catalog: Catalog) {
    this.gl = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance', logarithmicDepthBuffer: true })
    this.gl.setClearColor(SPACE)
    this.cine = new Cine(this.gl, () => this.gl.render(this.scene, this.cam))
    this.ctx = over.getContext('2d')!
    this.cam.up.set(0, 0, 1)
    this.controls = new OrbitControls(this.cam, cv)
    Object.assign(this.controls, { enablePan: false, enableDamping: !this.calm, dampingFactor: 0.07, rotateSpeed: 0.6, autoRotateSpeed: 0.35 })
    this.controls.addEventListener('change', () => { this.dirty = true })
    this.scene.add(this.root, this.sky)
    const dirs = catalog.directions(2461000), p = new Float32Array(dirs.length * 3), c = new Float32Array(dirs.length * 3), z = new Float32Array(dirs.length)
    dirs.forEach((d, i) => {
      p.set(d, 3 * i)
      const s = catalog.stars[i], k = Math.min(1, Math.max(0.22, 1.05 - s.mag * 0.15))
      s.color.split(',').forEach((v, j) => { c[3 * i + j] = (Number(v) / 255) * k })
      z[i] = Math.max(1.5, 5.6 - s.mag * 0.85)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('size', new THREE.BufferAttribute(z, 1))
    this.stars = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { k: { value: 1 } }, vertexColors: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: STAR_V, fragmentShader: STAR_F }))
    this.stars.frustumCulled = false
    this.stars.renderOrder = -10
    this.stars.scale.setScalar(1500)
    this.way = milkyWay(this.tex.get, 0.8)
    this.way.scale.setScalar(1600)
    this.sky.add(this.way, this.stars)
    this.listen()
    this.raf = requestAnimationFrame(this.frame)
  }
  destroy() {
    cancelAnimationFrame(this.raf)
    this.off.forEach((f) => f())
    this.clear()
    this.controls.dispose()
    this.tex.destroy(); this.cine.destroy()
    for (const o of [this.way, this.stars]) { o.geometry.dispose(); (o.material as THREE.Material).dispose() }
    this.gl.dispose()
  }
  clear() {
    for (const o of [...this.root.children]) this.drop(o)
    this.labels = []; this.tips = []; this.tick = null; this.onPlane = null; this.cloud = null; this.hot = null
    this.sky.visible = true
    this.sky.quaternion.identity()
    this.starSize(1)
    this.light.lit.value = 0
    this.sharp = 2
    this.solid = 0
    this.cine.glow(0.45)
    this.galaxy(1)
    this.gl.setClearColor(SPACE)
    this.dirty = true
  }
  private starK = 1
  starSize(k: number) { this.starK = k; this.dirty = true }
  /** How strongly the Milky Way shows; 0 hides it, as in daylight. */
  galaxy(k: number) { this.way.visible = k > 0; (this.way.material as THREE.ShaderMaterial).uniforms.k.value = 0.8 * k; this.dirty = true }
  backdrop(hex: number) { this.gl.setClearColor(hex); this.dirty = true }
  drop(o: THREE.Object3D | null | undefined) {
    if (!o) return
    o.removeFromParent()
    o.traverse((x) => {
      const m = x as THREE.Mesh
      if ((m as unknown as THREE.Sprite).isSprite) { (m.material as THREE.Material).dispose(); return } // sprites share one geometry
      m.geometry?.dispose()
      const mat = m.material as THREE.Material | undefined
      if (mat) { this.lineMats.delete(mat as LineMaterial); mat.dispose() }
    })
    this.dirty = true
  }
  view(v: View) {
    this.home = v
    const c = this.controls
    this.inside = !!v.inside
    c.target.set(...(v.target ?? [0, 0, 0]))
    c.minDistance = 0; c.maxDistance = Infinity // so the first move is never clipped by the last experiment's limits
    this.cam.position.set(...v.pos)
    this.cam.fov = v.fov ?? 45
    c.enableZoom = !this.inside
    c.rotateSpeed = this.inside ? -0.32 : 0.6
    c.autoRotate = !!v.spin && !this.calm
    this.resize()
    c.update()
    if (!this.inside) { c.minDistance = v.min ?? 0.2; c.maxDistance = v.max ?? 500 }
    this.dirty = true
  }
  recentre() { this.view(this.home) }
  zoom(k: number) {
    if (this.inside) { this.cam.fov = Math.min(100, Math.max(12, this.cam.fov / k)); this.cam.updateProjectionMatrix() }
    else {
      const t = this.controls.target, d = this.cam.position.clone().sub(t)
      d.setLength(Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, d.length() / k)))
      this.cam.position.copy(t).add(d)
    }
    this.dirty = true
  }

  // ---- Things to put on the stage -------------------------------------------------
  add<T extends THREE.Object3D>(o: T): T { this.root.add(o); this.dirty = true; return o }
  ball(b: Body, r: number, at: ArrayLike<number> = [0, 0, 0], fine = false): THREE.Mesh {
    const m = b === 'sun' ? sunSurface(this.light) : globe(b, this.light), geo = new THREE.SphereGeometry(1, fine ? 128 : 48, fine ? 80 : 30).rotateX(Math.PI / 2)
    const o = new THREE.Mesh(geo, m), air = halo(b, this.light)
    o.scale.setScalar(r)
    o.position.set(at[0], at[1], at[2])
    if (b === 'sun') { this.tex.get('sun', (t) => { m.uniforms.map.value = t; m.uniforms.hasMap.value = 1 }); o.add(corona(this.light, 5)) } else dress(b, m, this.tex.get, fine)
    if (air) { const h = new THREE.Mesh(geo, air); h.scale.setScalar(1.12); o.add(h) }
    if (b === 'saturn') { const ring = ringMesh(this.light, this.tex.get); o.add(ring); o.rotation.x = 0.46 }
    return this.add(o)
  }
  /** Light the globes from a point (the Sun); without it they are lit evenly. */
  lamp(at: ArrayLike<number> = [0, 0, 0]) { this.light.lit.value = 1; this.light.sun.value.set(at[0], at[1], at[2]); this.dirty = true }
  line(pts: ArrayLike<number>, color: string | number, o: LineOpts = {}): Line2 {
    const g = new LineGeometry()
    g.setPositions(pts as number[])
    if (o.colors) g.setColors(o.colors as number[])
    const m = new LineMaterial({ color: o.colors ? 0xffffff : new THREE.Color(color).getHex(), vertexColors: !!o.colors, linewidth: o.width ?? 2, transparent: true, opacity: o.opacity ?? 1, depthWrite: false })
    if (o.dashed) { m.dashed = true; m.dashSize = 0.05; m.gapSize = 0.035 }
    m.resolution.set(this.cv.clientWidth, this.cv.clientHeight)
    this.lineMats.add(m)
    const l = new Line2(g, m)
    if (o.dashed) l.computeLineDistances()
    l.frustumCulled = false
    return this.add(l)
  }
  circle(r: number, color: string | number, o: LineOpts = {}, z = 0) {
    const p: number[] = []
    for (let i = 0; i <= 180; i++) { const a = (i / 90) * Math.PI; p.push(r * Math.cos(a), r * Math.sin(a), z) }
    return this.line(p, color, { width: 1.2, opacity: 0.45, ...o })
  }
  dots(pos: Float32Array, color: string, size: number, colors?: Float32Array) {
    const n = pos.length / 3, c = colors ?? new Float32Array(n * 3), k = new THREE.Color(color)
    if (!colors) for (let i = 0; i < n; i++) c.set([k.r, k.g, k.b], 3 * i)
    return this.add(dots(pos, c, new Float32Array(n).fill(size)))
  }
  /** A flat marker that always faces the viewer: a ring for predictions, a disc for the truth. */
  marker(at: ArrayLike<number>, color: string, px: number, hollow: boolean | 'thin' = false): THREE.Points {
    const o = this.dots(Float32Array.from([at[0], at[1], at[2]]), color, px)
    const m = o.material as THREE.ShaderMaterial
    m.uniforms.hollow.value = hollow === 'thin' ? 2 : hollow ? 1 : 0
    m.uniforms.flatten.value = 1
    m.blending = THREE.NormalBlending
    m.depthTest = false
    o.renderOrder = 5
    return o
  }
  /** Pulsing dots that sit on a globe and are hidden by it. */
  pins(rows: { at: ArrayLike<number>; color: string; px: number }[]) {
    const n = rows.length, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n * 2), k = new THREE.Color()
    rows.forEach((r, i) => { p.set([r.at[0], r.at[1], r.at[2]], 3 * i); k.set(r.color); c.set([k.r, k.g, k.b], 3 * i); s.set([r.px, (i * 0.37) % 1], 2 * i) })
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('hue', new THREE.BufferAttribute(c, 3)); g.setAttribute('sp', new THREE.BufferAttribute(s, 2))
    const m = new THREE.ShaderMaterial({ uniforms: { time: this.light.time, k: { value: Math.min(devicePixelRatio || 1, 2) } }, transparent: true, depthWrite: false,
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 hue; attribute vec2 sp; varying vec3 vC; varying float vP; uniform float k; void main(){ vC=hue; vP=sp.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=sp.x*2.4*k;
        #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec3 vC; varying float vP; uniform float time; void main(){
        #include <logdepthbuf_fragment>
        float d=length(gl_PointCoord-.5)*2., w=fract(time*.45+vP); float core=smoothstep(.36,.27,d), ring=smoothstep(.1,0.,abs(d-.3-.65*w))*(1.-w)*.9; float a=max(core,ring); if(a<.01) discard;
        gl_FragColor=vec4(vC*(core*1.6+.6),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` })
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 4
    return this.add(o)
  }
  move(o: THREE.Points, at: ArrayLike<number>) { const a = o.geometry.attributes.position as THREE.BufferAttribute; a.setXYZ(0, at[0], at[1], at[2]); a.needsUpdate = true; this.dirty = true }

  // ---- Pointer ------------------------------------------------------------------------
  private plane(e: PointerEvent): THREE.Vector3 | null {
    const r = new THREE.Raycaster(), w = this.cv.clientWidth, h = this.cv.clientHeight
    r.setFromCamera(new THREE.Vector2((e.offsetX / w) * 2 - 1, 1 - (e.offsetY / h) * 2), this.cam)
    return r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3())
  }
  private listen() {
    const { cv } = this
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { cv.addEventListener(k, f, o); this.off.push(() => cv.removeEventListener(k, f, o)) }
    // Capture phase, so a drag that belongs to the experiment never reaches the camera.
    on('pointerdown', (e) => {
      this.controls.autoRotate = false
      this.mouse = { x: e.offsetX, y: e.offsetY }
      this.down = { x: e.offsetX, y: e.offsetY, plane: false }
      const p = this.onPlane && this.plane(e)
      if (p && this.onPlane!(p, 'down')) { this.down.plane = true; this.controls.enabled = false; cv.setPointerCapture(e.pointerId) }
      this.dirty = true
    }, { capture: true })
    on('pointermove', (e) => {
      this.mouse = { x: e.offsetX, y: e.offsetY }
      if (this.down.plane) { const p = this.plane(e); if (p) this.onPlane?.(p, 'move') }
      this.dirty = true
    })
    const up = (e: PointerEvent) => {
      if (this.down.plane) { const p = this.plane(e); if (p) this.onPlane?.(p, 'up'); this.down.plane = false; this.controls.enabled = true }
      else if (e.type === 'pointerup' && Math.hypot(e.offsetX - this.down.x, e.offsetY - this.down.y) < 6) { this.mouse = { x: e.offsetX, y: e.offsetY }; this.hover(); this.hot?.go?.() }
    }
    on('pointerup', up)
    on('pointercancel', up)
    on('pointerleave', () => { this.mouse = null; this.dirty = true })
    on('wheel', (e) => { this.controls.autoRotate = false; if (this.inside) { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0012)) } }, { passive: false })
  }
  private project(v: ArrayLike<number>, out: THREE.Vector3): boolean {
    if (this.solid) {
      const c = this.cam.position, d = [v[0] - c.x, v[1] - c.y, v[2] - c.z], n = Math.hypot(d[0], d[1], d[2]), t = -(c.x * d[0] + c.y * d[1] + c.z * d[2]) / n
      if (t < n && c.lengthSq() - t * t < this.solid ** 2) return false
    }
    out.set(v[0], v[1], v[2]).project(this.cam)
    if (out.z > 1 || out.z < -1) return false
    out.x = ((out.x + 1) / 2) * this.cv.clientWidth
    out.y = ((1 - out.y) / 2) * this.cv.clientHeight
    return out.x > -6 && out.x < this.cv.clientWidth + 6 && out.y > -6 && out.y < this.cv.clientHeight + 6
  }
  private hover() {
    this.hot = null
    if (!this.mouse) return
    const v = new THREE.Vector3(), { x, y } = this.mouse
    let best = 20
    for (const t of this.tips) if (this.project(t.at, v)) { const d = Math.hypot(v.x - x, v.y - y); if (d < best) { best = d; this.hot = t } }
    const c = this.cloud
    if (c && !this.hot) {
      let near = 9, k = -1
      for (let i = 0; i < c.pos.length; i += 3) if (this.project([c.pos[i], c.pos[i + 1], c.pos[i + 2]], v)) { const d = Math.hypot(v.x - x, v.y - y); if (d < near) { near = d; k = i } }
      if (k >= 0) this.hot = { at: [c.pos[k], c.pos[k + 1], c.pos[k + 2]], text: c.text(k / 3), go: () => c.go(k / 3) }
    }
    this.cv.style.cursor = this.hot?.go ? 'pointer' : 'grab'
  }

  // ---- Frame --------------------------------------------------------------------------
  private resize() {
    const w = this.cv.clientWidth, h = this.cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2)
    if (!w || !h) return
    const px = this.cine.size(w, h, d, this.sharp)
    ;(this.stars.material as THREE.ShaderMaterial).uniforms.k.value = px * this.starK
    if (this.over.width !== Math.round(w * d) || this.over.height !== Math.round(h * d)) {
      this.over.width = Math.round(w * d); this.over.height = Math.round(h * d)
      this.dirty = true
    }
    // Keep the whole subject in view on tall, narrow screens.
    this.cam.zoom = this.inside ? 1 : Math.min(1, Math.max(0.5, (w / h) * 0.95))
    this.cam.aspect = w / h
    this.cam.updateProjectionMatrix()
    this.lineMats.forEach((m) => m.resolution.set(w, h))
  }
  private frame = (t: number) => {
    this.raf = requestAnimationFrame(this.frame)
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 0
    this.last = t
    this.resize()
    this.controls.update()
    if (this.tick?.(dt)) this.dirty = true
    if (!this.calm) this.light.time.value += dt
    if (!this.dirty) { this.going = false; return }
    this.dirty = false
    this.sky.position.copy(this.cam.position)
    this.cine.render(this.going)
    this.going = true
    this.hover()
    this.write()
  }
  private write() {
    const c = this.ctx, d = this.over.width / Math.max(1, this.over.clientWidth), v = new THREE.Vector3()
    c.setTransform(d, 0, 0, d, 0, 0)
    c.clearRect(0, 0, this.over.clientWidth, this.over.clientHeight)
    c.lineJoin = 'round'
    const put: [number, number, number, number][] = [], W = this.over.clientWidth, H = this.over.clientHeight
    const say = (text: string, x: number, y: number, strong: boolean) => {
      c.font = `${strong ? 600 : 450} 13px 'Instrument Sans Variable', system-ui, sans-serif`
      const w = c.measureText(text).width
      x = Math.max(4, Math.min(W - w - 4, x))
      if (y < 12 || y > H - 4 || put.some((b) => x < b[2] && x + w > b[0] && y - 12 < b[3] && y + 4 > b[1])) return
      put.push([x - 3, y - 12, x + w + 3, y + 4])
      c.strokeStyle = 'rgba(7,12,38,.85)'; c.lineWidth = 4; c.strokeText(text, x, y)
      c.fillStyle = strong ? '#edf0fd' : '#b7c2ec'; c.fillText(text, x, y)
    }
    for (const strong of [true, false]) for (const l of this.labels) if (!!l.strong === strong && l.text && this.project(l.at, v)) say(l.text, v.x + 10, v.y + 4 + (l.dy ?? 0), strong)
    if (this.hot && this.project(this.hot.at, v)) {
      const lines = this.hot.text.split('\n')
      c.font = `500 13px 'Instrument Sans Variable', system-ui, sans-serif`
      const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 20, h = lines.length * 18 + 12
      const x = Math.max(6, Math.min(W - w - 6, v.x + 14)), y = v.y - h - 12 < 6 ? v.y + 14 : v.y - h - 12
      c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(v.x, v.y, 8, 0, 7); c.stroke()
      c.fillStyle = '#eef1ff'; c.beginPath(); c.roundRect(x, y, w, h, 9); c.fill()
      c.fillStyle = '#111a48'
      lines.forEach((l, i) => c.fillText(l, x + 10, y + 21 + i * 18))
    }
  }
}

function dots(pos: Float32Array, col: Float32Array, size: Float32Array) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('size', new THREE.BufferAttribute(size, 1))
  const m = new THREE.ShaderMaterial({
    uniforms: { k: { value: Math.min(devicePixelRatio || 1, 2) }, hollow: { value: 0 }, flatten: { value: 0 } },
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float size; varying vec3 vC; uniform float k;
      void main(){ vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=size*k;
      #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vC; uniform float hollow; uniform float flatten;
      void main(){
      #include <logdepthbuf_fragment>
      float d=length(gl_PointCoord-.5)*2.; float a;
      if(flatten>.5){ a=smoothstep(1.,.86,d); if(hollow>.5) a*=smoothstep(.6,.74,d); if(hollow>1.5) a*=smoothstep(.84,.9,d); if(a<.02) discard; }
      else a=smoothstep(1.,.35,d);
      gl_FragColor=vec4(flatten>.5?vC:vC*a, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  })
  const p = new THREE.Points(g, m)
  p.frustumCulled = false
  return p
}
