// The shared look: HDR rendering with bloom, and materials for the Sun, planets, rings, stars and Milky Way.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { BODIES } from '../bodies'
import type { Body } from '../engine/ephemeris'

export const SPACE = 0x02040c
// Leaves everything but highlights untouched, then rolls those off towards white without shifting their hue.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
  'vec3 CustomToneMapping( vec3 color ) { float p=max(color.r,max(color.g,color.b)); if(p<.72) return color; float q=1.-.0784/(p-.44); color*=q/p; return mix(vec3(q),color,1./(.11*(p-q)+1.)); }')
const LINEAR = (c: THREE.ColorRepresentation) => new THREE.Color(c)

// ---- Picture pipeline ---------------------------------------------------------------------
export type Quality = 'auto' | 'full' | 'light'
/** Every open picture switches at once. */
export function setQuality(q: Quality) { try { localStorage.setItem('graphics', q) } catch { /* private window: lasts until the page closes */ } dispatchEvent(new Event('graphics')) }
export const quality = (): Quality => { try { const q = localStorage.getItem('graphics'); return q === 'full' || q === 'light' ? q : 'auto' } catch { return 'auto' } }
/** Three.js converts the clear colour for whichever target is bound when it is set, so set it again after binding. */
const hue = new THREE.Color()
const again = (gl: THREE.WebGLRenderer) => gl.setClearColor(gl.getClearColor(hue), gl.getClearAlpha())
class Draw extends Pass {
  constructor(private draw: () => void) { super(); this.needsSwap = false }
  render(gl: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) { gl.setRenderTarget(this.renderToScreen ? null : read); again(gl); this.draw() }
}
export class Cine {
  /** 2: bloom at full sharpness. 1: bloom, fewer pixels. 0: no bloom. Drops by itself when frames take too long. */
  level = 0
  private composer: EffectComposer | null = null
  private bloom: UnrealBloomPass | null = null
  private slow = 0
  private seen = 0
  private last = 0
  private w = 0
  private h = 0
  private r = 0
  constructor(private gl: THREE.WebGLRenderer, private draw: () => void) {
    gl.toneMapping = THREE.CustomToneMapping
    this.choose()
    addEventListener('graphics', this.choose)
  }
  private choose = () => {
    const x = this.gl.extensions
    this.level = quality() === 'light' || (!x.has('EXT_color_buffer_float') && !x.has('EXT_color_buffer_half_float')) ? 0 : 2
    this.seen = this.slow = this.last = 0
    this.free()
  }
  private build() {
    const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.level === 2 ? 4 : 0 })
    this.composer = new EffectComposer(this.gl, t)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.6, 1)
    this.composer.addPass(new Draw(this.draw)); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass())
    this.w = 0
  }
  glow(strength: number, radius = 0.6) { this.want = [strength, radius] }
  private want: [number, number] = [0.45, 0.6]
  /** Sizes everything; `most` caps the pixels per CSS pixel for very heavy scenes. Returns the ratio in use. */
  size(w: number, h: number, dpr: number, most = 2): number {
    const r = Math.min(dpr, most, [1, 1.25, 2][this.level])
    if (w === this.w && h === this.h && r === this.r) return r
    this.w = w; this.h = h; this.r = r
    this.gl.setPixelRatio(r); this.gl.setSize(w, h, false)
    if (this.composer) { this.composer.setPixelRatio(r); this.composer.setSize(w, h) }
    return r
  }
  /** `going`: the previous frame asked for this one, so the gap between them is drawing time. */
  render(going: boolean): boolean {
    const now = performance.now()
    if (going && this.last && quality() === 'auto' && !document.hidden) {
      const ms = now - this.last
      if (ms < 2000) { this.slow += (Math.min(ms, 400) - this.slow) / Math.min(++this.seen, 24) }
      if (this.level && this.seen > 24 && this.slow > 48) { this.level--; this.seen = 0; this.slow = 0; this.free() }
    }
    this.last = now
    if (!this.level) { this.gl.setRenderTarget(null); again(this.gl); this.draw(); return false }
    if (!this.composer) { const { w, h, r } = this; this.build(); if (w) this.size(w, h, r) }
    ;[this.bloom!.strength, this.bloom!.radius] = this.want
    this.composer!.render()
    return true
  }
  private free() { this.composer?.passes.forEach((p) => p.dispose()); this.composer?.renderTarget1.dispose(); this.composer?.renderTarget2.dispose(); this.composer?.dispose(); this.composer = null; this.w = 0 }
  destroy() { removeEventListener('graphics', this.choose); this.free() }
}

// ---- Shader pieces ----------------------------------------------------------------------------
export const NOISE = `
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }`
const HEAD_V = `#include <common>
#include <logdepthbuf_pars_vertex>
`
const HEAD_F = `#include <common>
#include <logdepthbuf_pars_fragment>
`
const TAIL_F = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`
/** Shared by every globe in one scene. */
export interface Lamp { sun: { value: THREE.Vector3 }; lit: { value: number }; amb: { value: number }; time: { value: number } }
export const lamp = (): Lamp => ({ sun: { value: new THREE.Vector3() }, lit: { value: 1 }, amb: { value: 0.012 }, time: { value: 0 } })

const GLOBE_V = `${HEAD_V}
varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec2 vU; varying vec3 vC;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=modelMatrix[3].xyz; vO=position; vU=uv;
  vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w;
  #include <logdepthbuf_vertex>
}`
const GLOBE_F = `${HEAD_F}
varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec2 vU; varying vec3 vC;
uniform sampler2D map, night, clouds, ring; uniform float hasMap, isEarth, hasRing, lit, amb, time, airK; uniform vec3 tint, sun, air; uniform mat4 modelMatrix;
void main(){
  #include <logdepthbuf_fragment>
  vec3 N=normalize(vN), V=normalize(cameraPosition-vW), L=normalize(sun-vC+vec3(1e-6,0.,0.));
  float n=dot(N,L), face=clamp(dot(N,V),0.,1.);
  vec3 a=hasMap>.5?texture2D(map,vU).rgb*tint:tint;
  float cl=0.;
  if(isEarth>.5){
    vec2 cu=vec2(fract(vU.x-time*.0006),vU.y);
    cl=smoothstep(.12,.95,texture2D(clouds,cu).r);
    float sea=smoothstep(1.15,1.7,a.b/max(a.r,.004));
    a=mix(a*1.12,vec3(.93),cl*.92);
    vec3 H=normalize(L+V); a+=lit*sea*(1.-cl)*max(n,0.)*(pow(max(dot(N,H),0.),90.)*vec3(1.6,1.35,1.)+pow(max(dot(N,H),0.),14.)*.07);
  }
  float d=.5*(n+sqrt(n*n+.009))*.98;
  if(hasRing>.5){
    vec3 l=normalize(L*mat3(modelMatrix)); float s=-vO.z/(abs(l.z)<1e-4?1e-4:l.z);
    if(s>0.){ float r=length(vO.xy+l.xy*s); if(r>1.24&&r<2.33) d*=1.-.82*texture2D(ring,vec2((r-1.24)/1.09,.5)).a; }
  }
  vec3 c=a*(amb+1.3*d);
  if(airK>0.) c+=air*airK*(pow(1.-face,3.2)*(.12+1.1*smoothstep(-.18,.55,n)));
  if(isEarth>.5){
    c+=vec3(1.,.36,.12)*.16*exp(-pow((n-.03)/.085,2.))*(.35+cl);
    c+=texture2D(night,vU).rgb*vec3(1.35,1.05,.68)*3.*smoothstep(.06,-.16,n)*(1.-.75*cl);
  }
  c=mix(a*(.5+.62*face),c,lit);
  gl_FragColor=vec4(c,1.);${TAIL_F}}`
const blank = (() => { let t: THREE.DataTexture | null = null; return () => { if (!t) { t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true } return t } })()
const AIR: Partial<Record<Body, [number, number]>> = { earth: [0x5fa8ff, 1], venus: [0xffdf9e, 0.55], mars: [0xff9a6a, 0.3], jupiter: [0xffd9ae, 0.22], saturn: [0xffe7b8, 0.22], uranus: [0xa8f4f4, 0.5], neptune: [0x6f92ff, 0.65] }
export const hasAir = (b: Body) => AIR[b]
export function globe(b: Body, l: Lamp): THREE.ShaderMaterial {
  const e = AIR[b]
  return new THREE.ShaderMaterial({
    uniforms: { ...l, map: { value: blank() }, night: { value: blank() }, clouds: { value: blank() }, ring: { value: blank() }, hasMap: { value: 0 }, isEarth: { value: 0 }, hasRing: { value: 0 }, tint: { value: LINEAR(BODIES[b].color) }, air: { value: LINEAR(e?.[0] ?? 0) }, airK: { value: e?.[1] ?? 0 } },
    vertexShader: GLOBE_V, fragmentShader: GLOBE_F,
  })
}
export type GetTex = (name: string, use: (t: THREE.Texture) => void) => void
/** Loads the surface; `fine` adds the detailed Earth. */
export function dress(b: Body, m: THREE.ShaderMaterial, tex: GetTex, fine = false) {
  const u = m.uniforms
  if (b === 'pluto') return
  tex(b, (t) => { if (u.hasMap.value) return; u.map.value = t; u.hasMap.value = 1; u.tint.value = LINEAR(0xffffff) })
  if (b === 'saturn') tex('ring', (t) => { u.ring.value = t; u.hasRing.value = 1 })
  if (b === 'earth') {
    tex('night', (n) => tex('clouds', (c) => { u.night.value = n; u.clouds.value = c; c.wrapS = THREE.RepeatWrapping; u.isEarth.value = 1 }))
    if (fine) tex('earth_hd', (t) => { u.map.value = t; u.hasMap.value = 1; u.tint.value = LINEAR(0xffffff) })
  }
}
/** Glow around the edge of a globe with air; a child of the globe, scaled up. */
export function halo(b: Body, l: Lamp): THREE.ShaderMaterial | null {
  const e = AIR[b]
  if (!e) return null
  return new THREE.ShaderMaterial({
    uniforms: { ...l, color: { value: LINEAR(e[0]) }, power: { value: e[1] } }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${HEAD_V}varying vec3 vN; varying vec3 vW; varying vec3 vC; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=modelMatrix[3].xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w;
    #include <logdepthbuf_vertex>
    }`,
    fragmentShader: `${HEAD_F}varying vec3 vN; varying vec3 vW; varying vec3 vC; uniform vec3 color, sun; uniform float power, lit;
    void main(){
      #include <logdepthbuf_fragment>
      vec3 N=normalize(vN); float rim=clamp(dot(-N,normalize(cameraPosition-vW))/.45,0.,1.);
      float s=clamp(dot(N,normalize(sun-vC+vec3(1e-6,0.,0.)))*.85+.4,0.,1.);
      vec3 c=mix(color,vec3(1.,.5,.25),.55*(1.-smoothstep(.1,.5,s))*step(.02,s));
      gl_FragColor=vec4(c*pow(rim,3.2)*mix(.5,s*1.15,lit)*power,1.);${TAIL_F}}`,
  })
}
export function ringMesh(l: Lamp, tex: GetTex): THREE.Mesh {
  const g = new THREE.RingGeometry(1.24, 2.33, 180, 1), pos = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) - 1.24) / 1.09, 0.5)
  const m = new THREE.ShaderMaterial({
    uniforms: { ...l, map: { value: blank() } }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `${HEAD_V}varying vec3 vO; varying vec2 vU; varying vec3 vC; varying vec3 vW; void main(){ vO=position; vU=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=modelMatrix[3].xyz; gl_Position=projectionMatrix*viewMatrix*w;
    #include <logdepthbuf_vertex>
    }`,
    fragmentShader: `${HEAD_F}varying vec3 vO; varying vec2 vU; varying vec3 vC; varying vec3 vW; uniform sampler2D map; uniform vec3 sun; uniform float lit; uniform mat4 modelMatrix;
    void main(){
      #include <logdepthbuf_fragment>
      vec4 t=texture2D(map,vU); vec3 l=normalize(normalize(sun-vC+vec3(1e-6,0.,0.))*mat3(modelMatrix)); float b=dot(vO,l), d=sqrt(max(0.,dot(vO,vO)-b*b));
      float shade=b<0.?smoothstep(.96,1.04,d):1.;
      vec3 v=normalize((cameraPosition-vW)*mat3(modelMatrix)); float same=v.z*l.z>0.?1.:.45;
      gl_FragColor=vec4(t.rgb*vec3(1.05,1.,.9)*mix(1.,(.05+1.1*shade)*same,lit),t.a*.96);${TAIL_F}}`,
  })
  tex('ring', (t) => { m.uniforms.map.value = t })
  return new THREE.Mesh(g, m)
}
/** A restless surface: granules, bright patches and a darker edge. Illustrative, not today's Sun. */
export function sunSurface(l: Lamp): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...l, map: { value: blank() }, hasMap: { value: 0 }, heat: { value: LINEAR(0xffffff) } },
    vertexShader: GLOBE_V,
    fragmentShader: `${HEAD_F}varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec2 vU; uniform sampler2D map; uniform float time, hasMap; uniform vec3 heat;${NOISE}
    void main(){
      #include <logdepthbuf_fragment>
      vec3 p=normalize(vO); float mu=clamp(dot(normalize(vN),normalize(cameraPosition-vW)),0.,1.), t=time*.05;
      vec3 q=p*5.+vec3(fbm(p*4.+t),fbm(p*4.-t+7.),fbm(p*4.+3.))*1.4;
      float big=fbm(q+t*.6), fine=fbm(p*34.+vec3(0.,0.,t*3.)+big*2.);
      float g=.2+1.15*big+.5*(fine-.5);
      if(hasMap>.5) g*=.72+.5*texture2D(map,vU).r;
      vec3 c=mix(vec3(.75,.09,.004),vec3(1.,.36,.05),smoothstep(.3,.72,g)); c=mix(c,vec3(1.,.74,.36),smoothstep(.68,1.05,g));
      c*=heat*(.5+.5*pow(mu,.6))*(.85+.95*g); c+=heat*vec3(1.,.42,.1)*pow(1.-mu,3.)*.9;
      gl_FragColor=vec4(c,1.);${TAIL_F}}`,
  })
}
/** Streamers around the Sun, always facing the viewer. Radius 1 in its own space is the Sun's edge. */
export function corona(l: Lamp, reach = 6, heat: THREE.ColorRepresentation = 0xffc27a): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...l, reach: { value: reach }, heat: { value: LINEAR(heat) }, power: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${HEAD_V}varying vec2 vP; uniform float reach; void main(){ vP=position.xy*reach; float s=length(modelMatrix[0].xyz); vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.); mv.xy+=vP*s; gl_Position=projectionMatrix*mv;
    #include <logdepthbuf_vertex>
    }`,
    fragmentShader: `${HEAD_F}varying vec2 vP; uniform float time, reach, power; uniform vec3 heat;${NOISE}
    void main(){
      #include <logdepthbuf_fragment>
      float r=length(vP), e=max(r-.94,0.); if(r>reach) discard;
      vec2 a=vP/max(r,1e-4); float s=fbm(vec3(a*2.6,r*.22-time*.035)), f=fbm(vec3(a*9.,r*.5-time*.06));
      float k=.8*exp(-e*4.2)+.2*exp(-e*1.05)*(.2+3.4*s*s)*(.55+.9*f)+.014*exp(-e*.4);
      k*=smoothstep(reach,reach*.35,r)*smoothstep(.9,1.,r+.03);
      gl_FragColor=vec4(heat*k*1.25*power,1.);${TAIL_F}}`,
  })
  const o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)
  o.frustumCulled = false
  o.renderOrder = 1
  return o
}
/** The real Milky Way (NASA's star-survey map), placed by direction in J2000 ecliptic axes. */
export const GALAXY = `
vec3 galaxy(sampler2D m, vec3 d){
  vec3 q=vec3(d.x,.9174821*d.y-.3977772*d.z,.3977772*d.y+.9174821*d.z);
  return texture2D(m,vec2(fract(.5-atan(q.y,q.x)/6.2831853),.5+asin(clamp(q.z,-1.,1.))/3.14159265)).rgb; }`
export function milkyWay(tex: GetTex, strength = 1): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: blank() }, k: { value: strength } }, side: THREE.BackSide, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, // not marked transparent, so it is drawn before the globes
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; uniform sampler2D map; uniform float k;${GALAXY}
    void main(){ vec3 c=galaxy(map,normalize(vD)); gl_FragColor=vec4(c*(.25+c)*k*vec3(.95,.98,1.1),1.);${TAIL_F}}`,
  })
  tex('milkyway', (t) => { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; m.uniforms.map.value = t })
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m)
  o.renderOrder = -20
  o.frustumCulled = false
  return o
}
/** Points for stars. Colours arrive as plain sRGB and are made linear here; the brightest exceed 1 so they bloom. */
export const STAR_V = 'attribute float size; varying vec3 vC; uniform float k; void main(){ vC=pow(color,vec3(2.2)); vC*=1.+smoothstep(4.4,6.8,size)*1.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=size*k; }'
export const STAR_F = `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,0.,d); gl_FragColor=vec4(vC*(a*a*a*2.+smoothstep(.42,.1,d)*.9),1.);${TAIL_F}}`
/** Loads each texture once per scene. */
export class Textures {
  private got = new Map<string, { t: THREE.Texture | null; wait: ((t: THREE.Texture) => void)[] }>()
  constructor(private ready: () => void) {}
  get = (name: string, use: (t: THREE.Texture) => void, fail?: () => void) => {
    const g = this.got.get(name)
    if (g?.t) return use(g.t)
    if (g) { g.wait.push(use); return }
    const e = { t: null as THREE.Texture | null, wait: [use] }
    this.got.set(name, e)
    new THREE.TextureLoader().load(new URL(`tex/${name}.webp`, document.baseURI).href, (t) => {
      t.colorSpace = name === 'clouds' || name === 'continents' ? THREE.NoColorSpace : THREE.SRGBColorSpace
      t.anisotropy = 8
      e.t = t
      e.wait.forEach((f) => f(t))
      this.ready()
    }, undefined, () => { this.got.delete(name); fail?.() })
  }
  destroy() { this.got.forEach((g) => g.t?.dispose()) }
}
