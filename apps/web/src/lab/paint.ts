// Shader helpers shared by the newer experiments: surfaces, full-screen views and invented planets.
import * as THREE from 'three'
import { runtime } from '../runtime'
import { NOISE } from '../view/cinema'
import type { Stage } from './stage'

type U = Record<string, { value: unknown }>
/** A surface material: write the body, and `gl_FragColor` in plain light. Gives vN, vW, vO, vU, vC. */
export function surface(stage: Stage, body: string, uniforms: U = {}, more: THREE.ShaderMaterialParameters = {}, decl = ''): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...stage.light, ...uniforms } as THREE.ShaderMaterialParameters['uniforms'], ...more,
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vN, vW, vO, vC; varying vec2 vU;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=modelMatrix[3].xyz; vO=position; vU=uv; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w;
      #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vN, vW, vO, vC; varying vec2 vU; uniform vec3 sun; uniform float time, lit, amb;${NOISE}
      ${decl}
      void main(){
      #include <logdepthbuf_fragment>
      ${body}
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  })
}
export const sphere = (fine = true) => new THREE.SphereGeometry(1, fine ? 160 : 48, fine ? 100 : 30).rotateX(Math.PI / 2)
/** Fills the view: `dir` is the direction of each pixel. */
export function screen(stage: Stage, body: string, uniforms: U, decl: string): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: { inv: { value: stage.cam.projectionMatrixInverse }, cam: { value: stage.cam.matrixWorld }, time: stage.light.time, ...uniforms } as THREE.ShaderMaterialParameters['uniforms'], depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=vec4(position.xy,1.,1.); }',
    fragmentShader: `#include <common>
      varying vec2 vP; uniform mat4 inv, cam; uniform float time;${NOISE}${decl}
      void main(){ vec3 dir=normalize(mat3(cam)*(inv*vec4(vP,1.,1.)).xyz);
      ${body}
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  })
  const o = stage.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)); o.frustumCulled = false
  return m
}

const PLANET = `
uniform sampler2D sheet; uniform float seed, water, temp, molten, life, air, dry, mapK, tileA, tileB, blend, gas, hit; uniform vec3 star, haze, hitAt; uniform float hazeK, locked;
float tile(float n, vec2 g){ float r=floor(n/4.+.001), c=n-4.*r; vec2 q=vec2((c+clamp(g.x,.0009,.9991))/4.,1.-(r+clamp(g.y,.002,.998))/8.); return texture2D(sheet,q).r; }
float ground(vec3 p){
  float rough=(fbm(p*9.+seed)-.47)*.22+(fbm(p*26.+seed)-.47)*.09;
  if(mapK>.5){ vec2 g=vec2(atan(p.y,p.x)/6.2831853+.5,.5-asin(clamp(p.z,-1.,1.))/3.14159265); return (mix(tile(tileA,g),tile(tileB,g),blend)-.5)*1.1+rough*.32; }
  vec3 w=p*1.55+vec3(fbm(p*2.1+seed),fbm(p*2.1+seed+9.),fbm(p*2.1+seed+17.))*1.1;
  return (fbm(w+seed*1.7)-mix(.3,.66,smoothstep(0.,1.,water)))*1.9+rough;
}`
export interface PlanetLook { water: number; temp: number; molten: number; life: number; air: number; gas: number; seed: number; star?: THREE.Color; haze?: THREE.ColorRepresentation; hazeK?: number; locked?: boolean }
/** A planet painted from its physics: oceans, ice, forests, deserts, lava, clouds. Every detail is invented. */
export function planetSkin(stage: Stage, l: PlanetLook): THREE.ShaderMaterial {
  const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); none.needsUpdate = true
  return surface(stage, `
    vec3 p=normalize(vO), N=normalize(vN), V=normalize(cameraPosition-vW), L=normalize(sun-vC+vec3(1e-6,0.,0.)); float face=clamp(dot(N,V),0.,1.), n=dot(N,L); vec3 c, glow=vec3(0.);
    float lat=abs(p.z);
    if(gas>.5){
      float t=time*.012, wob=(fbm(vec3(p.xy*2.6+t,p.z*5.+seed))-.47)*.34, b=p.z*9.+wob*5.+seed; float s=.5+.5*sin(b*1.7+sin(b*.63)*2.), f=fbm(vec3(p.xy*7.+vec2(t*3.,0.),p.z*26.+seed)+wob*4.);
      vec3 warm=mix(vec3(.62,.36,.17),vec3(.93,.82,.63),s), cold=mix(vec3(.08,.2,.5),vec3(.38,.66,.85),s), hot=mix(vec3(.05,.04,.09),vec3(.35,.13,.11),s);
      c=temp>500.?hot:mix(cold,warm,smoothstep(-190.,-90.,temp)); c*=.72+.62*f; glow+=vec3(1.,.22,.04)*smoothstep(700.,1700.,temp)*(.35+f)*.9;
    } else {
      float h=ground(p), e=.012; vec3 a=normalize(cross(N,vec3(.31,.7,.64))), b=cross(N,a);
      float T=temp+17.-(locked>.5?0.:52.*lat*lat)-max(h,0.)*42.+(fbm(p*6.+seed)-.47)*16.; if(locked>.5) T=temp+55.*dot(p,normalize(L*mat3(modelMatrix)))-8.;
      float wet=fbm(p*3.3+seed+31.)+.12*sin(lat*9.)-.3*dry, sea=1.-smoothstep(-.012,.012,h);
      vec3 rock=mix(vec3(.15,.11,.08),vec3(.33,.25,.18),fbm(p*17.+seed)), sand=vec3(.40,.265,.14), leaf=mix(vec3(.055,.15,.035),vec3(.13,.24,.06),fbm(p*21.));
      vec3 land=mix(sand,mix(rock,leaf,life),smoothstep(.36,.54,wet)); land=mix(land,rock*.95,smoothstep(.3,.62,h)); land=mix(land,rock*1.1,(1.-life)*.6); land*=.62+.8*fbm(p*44.+seed);
      vec3 deep=mix(vec3(.012,.05,.13),vec3(.02,.2,.27),smoothstep(-.16,-.01,h)); c=mix(land,deep,sea);
      float ice=smoothstep(-6.,-13.,T+sea*4.)*step(.02,water+.02); c=mix(c,vec3(.83,.89,.95)*(.86+.2*fbm(p*14.)),ice);
      float bare=smoothstep(58.,110.,temp); c=mix(c,mix(sand*.7,rock,fbm(p*5.+seed)),bare*sea); sea*=1.-bare;
      float dx=ground(normalize(p+a*e))-h, dy=ground(normalize(p+b*e))-h; if(sea<.5) N=normalize(N-(a*dx+b*dy)*2.2*(1.-molten));
      n=dot(N,L);
      vec3 H=normalize(L+V); c+=sea*(1.-ice)*max(n,0.)*(pow(max(dot(normalize(vN),H),0.),140.)*.8+pow(max(dot(normalize(vN),H),0.),16.)*.045)*star;
      if(molten>0.){ float k=fbm(p*5.+vec3(0.,0.,time*.02)+seed), r=abs(fbm(p*11.+k*2.)-.47)*5.; float crack=smoothstep(.55,.0,r)*.9+smoothstep(.5,.72,k)*1.2; c=mix(c,vec3(.035,.025,.022),molten); glow+=vec3(1.,.2,.025)*crack*molten*1.7+vec3(1.,.55,.15)*pow(crack,3.)*molten*.7; }
    }
    if(air>.02&&gas<.5){ vec3 q=p*2.5+vec3(time*.006,0.,seed); float cl=fbm(q+vec3(fbm(q*1.8),fbm(q*1.8+5.),0.)*1.3); cl=smoothstep(.5,.74,cl+.04*min(air,3.)+water*.05-.05)*min(1.,air*1.5)*(1.-molten*.6)*step(.03,water+molten); c=mix(c,vec3(.9),cl*.88); glow*=1.-cl*.5; }
    float d=.5*(n+sqrt(n*n+.009))*.98; c*=star*(amb+1.3*d);
    c+=haze*hazeK*(pow(1.-face,2.6)*(.1+1.15*smoothstep(-.2,.55,dot(normalize(vN),L)))+.14*hazeK*max(0.,dot(normalize(vN),L)));
    if(hit>0.){ float g=acos(clamp(dot(p,hitAt),-1.,1.)), w=hit*2.6; glow+=vec3(1.,.5,.14)*(exp(-g*g*260./(.2+hit*3.))*7.*(1.-hit)+exp(-pow((g-w)*13.,2.))*2.2*(1.-hit))+vec3(.9,.16,.03)*smoothstep(w+.05,w-.6,g)*.35*hit*(1.-hit)*3.; }
    gl_FragColor=vec4(c+glow,1.);`,
  { sheet: { value: none }, seed: { value: l.seed }, water: { value: l.water }, temp: { value: l.temp }, molten: { value: l.molten }, life: { value: l.life }, air: { value: l.air }, dry: { value: 1 - l.water }, gas: { value: l.gas }, mapK: { value: 0 }, tileA: { value: 0 }, tileB: { value: 0 }, blend: { value: 0 }, star: { value: l.star ?? new THREE.Color(1, 1, 1) }, haze: { value: new THREE.Color(l.haze ?? 0x5fa8ff) }, hazeK: { value: l.hazeK ?? 1 }, locked: { value: l.locked ? 1 : 0 }, hit: { value: 0 }, hitAt: { value: new THREE.Vector3(1, 0, 0) } }, {}, `uniform mat4 modelMatrix;${PLANET}`)
}
/** Glow of air around an invented planet; put it on a sphere 1.12 times as big. */
export const airGlow = (stage: Stage, color: THREE.ColorRepresentation, power: number) => surface(stage, `
    vec3 N=normalize(vN); float rim=clamp(dot(-N,normalize(cameraPosition-vW))/.45,0.,1.), s=clamp(dot(N,normalize(sun-vC+vec3(1e-6,0.,0.)))*.85+.4,0.,1.);
    gl_FragColor=vec4(color*pow(rim,3.8)*s*.8*power,1.);`, { color: { value: new THREE.Color(color) }, power: { value: power } }, { side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }, 'uniform vec3 color; uniform float power;')
/** Star colour from temperature, as light. */
export function starColor(T: number): THREE.Color { const f = (l: number, t: number) => 1 / (Math.exp(14388 / (l * t)) - 1), c = [0.61, 0.55, 0.465].map((l) => f(l, T) / f(l, 5800)), m = Math.max(...c); return new THREE.Color().setRGB((c[0] / m) ** 0.8, (c[1] / m) ** 0.8, (c[2] / m) ** 0.8) }
/** Points that glow, each with its own size; moved by editing the buffer. */
export function sparks(stage: Stage, pos: Float32Array, col: Float32Array, size: number, body = ''): THREE.Points {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('hue', new THREE.BufferAttribute(col, 3))
  const m = new THREE.ShaderMaterial({ uniforms: { k: { value: size * Math.min(devicePixelRatio || 1, 2) }, gain: { value: 1 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 hue; varying vec3 vC; uniform float k; void main(){ vC=hue; vec4 q=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*q; gl_PointSize=clamp(k*6./max(.4,-q.z),1.1,9.);${body} }`,
    fragmentShader: `varying vec3 vC; uniform float gain; void main(){ float d=length(gl_PointCoord-.5)*2., a=smoothstep(1.,0.,d); gl_FragColor=vec4(vC*a*a*gain,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })
  const o = new THREE.Points(g, m); o.frustumCulled = false; return stage.add(o)
}
/** The oldest light: a faint mottled wall around everything, warm and cool by a few parts in 100,000 in reality. */
export function galaxyDust(stage: Stage, r: number): THREE.Mesh {
  const m = surface(stage, `vec3 p=normalize(vO); float f=fbm(p*16.)*.6+fbm(p*41.)*.4, e=pow(1.-abs(dot(normalize(vN),normalize(cameraPosition-vW))),2.6); vec3 c=mix(vec3(.08,.2,.62),vec3(1.,.42,.1),smoothstep(.34,.62,f)); gl_FragColor=vec4(c*(.006+.22*e)*(.45+f),1.);`, {}, { side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const o = new THREE.Mesh(sphere(false), m); o.scale.setScalar(r); o.renderOrder = -1; return o
}
/** A lumpy, cratered, invented rock. */
export function rockMesh(stage: Stage, seed: number): THREE.Mesh {
  const g = new THREE.IcosahedronGeometry(1, 24), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(); let s = seed * 7919 + 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const waves = Array.from({ length: 14 }, () => ({ d: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), f: 1.5 + rnd() * 7, p: rnd() * 6.28 })), pits = Array.from({ length: 16 }, () => ({ d: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), w: 0.12 + 0.3 * rnd() ** 2 }))
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); let r = 1; for (const w of waves) r += (0.13 / w.f ** 0.75) * Math.sin(w.f * v.dot(w.d) * 2 + w.p); for (const q of pits) { const a = v.angleTo(q.d) / q.w; if (a < 1.4) r += q.w * (a < 1 ? 0.3 * (a * a - 1) : 0.09 * (1.4 - a)) } v.multiplyScalar(r); p.setXYZ(i, v.x * 1.25, v.y * 0.9, v.z * 0.82) }
  g.computeVertexNormals()
  return new THREE.Mesh(g, surface(stage, `vec3 L=normalize(sun-vC+vec3(1e-6,0.,0.)); float n=max(0.,dot(normalize(vN),L)), f=fbm(vO*9.)*.6+fbm(vO*31.)*.4; gl_FragColor=vec4(vec3(.36,.33,.3)*(.45+f)*(.03+1.5*n),1.);`))
}
/** The catalogue's bright stars painted on a map, so the hole can bend their light too. */
export function starMap(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 4096; c.height = 2048
  const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, 4096, 2048); x.globalCompositeOperation = 'lighter'
  runtime.catalog.directions(2461000).forEach((d, i) => {
    const s = runtime.catalog.stars[i], u = (0.5 + Math.atan2(d[1], d[0]) / (2 * Math.PI)) * 4096, v = (0.5 - Math.asin(d[2]) / Math.PI) * 2048
    const r = Math.max(0.9, 3.1 - s.mag * 0.42), wide = Math.min(9, 1 / Math.max(0.12, Math.sqrt(1 - d[2] * d[2]))) // stretch near the poles
    x.fillStyle = `rgba(${s.color},${Math.min(1, Math.max(0.12, 1.15 - s.mag * 0.16))})`
    x.beginPath(); x.ellipse(u, v, r * wide, r, 0, 0, 7); x.fill()
  })
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping
  return t
}
