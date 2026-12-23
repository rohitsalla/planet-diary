import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { mouth } from '../../engine/wormhole'
import { GALAXY } from '../../view/cinema'
import { screen, starMap } from '../paint'
import { Facts, num, Slider, useScene } from '../parts'
import type { Stage } from '../stage'

const DECL = `uniform sampler2D map, stars; uniform float l, steps;${GALAXY}
vec3 home(vec3 e){ vec3 m=galaxy(map,e), s=texture2D(stars,vec2(.5+atan(e.y,e.x)/6.2831853,.5+asin(clamp(e.z,-1.,1.))/3.14159265)).rgb; return m*(.25+m)*1.25+s*s*2.4; }
float dotStar(vec3 e, float n, float k){ vec3 g=e*n, i=floor(g), f=fract(g)-.5; float a=h31(i), b=h31(i+7.), c=h31(i+13.); if(a<k) return 0.; vec3 o=(vec3(b,c,h31(i+19.))-.5)*.6; return exp(-dot(f-o,f-o)*90.)*(a-k)/(1.-k); }
vec3 away(vec3 e){ // an invented sky: a young cluster in a glowing cloud, two suns and a ringed giant
  float f=fbm(e*2.4+vec3(fbm(e*3.1),fbm(e*3.1+4.),fbm(e*3.1+9.))*1.5), g=fbm(e*6.+20.); vec3 c=mix(vec3(.005,.012,.03),vec3(.05,.42,.42),smoothstep(.42,.8,f))*.8; c+=vec3(.75,.16,.3)*smoothstep(.52,.86,f*.65+g*.42)*.75; c*=.35+1.1*g; c*=.25+.75*smoothstep(.25,.6,fbm(e*9.-3.)+.12);
  c+=vec3(.8,.9,1.2)*(dotStar(e,26.,.93)*2.6+dotStar(e,60.,.95)*1.2+dotStar(e,120.,.95)*.5);
  vec3 s1=normalize(vec3(.62,.7,.24)), s2=normalize(vec3(.5,.8,.3)); float d1=acos(clamp(dot(e,s1),-1.,1.)), d2=acos(clamp(dot(e,s2),-1.,1.));
  c+=vec3(1.,.62,.25)*(smoothstep(.05,.044,d1)*3.5+.012/(d1*d1+.004)*.16)+vec3(.5,.75,1.3)*(smoothstep(.017,.014,d2)*6.+.004/(d2*d2+.0008)*.16);
  vec3 p=normalize(vec3(-.42,.86,-.12)), ax=normalize(cross(p,vec3(.3,.2,1.))), ay=cross(ax,p); vec2 q=vec2(dot(e,ax),dot(e,ay)); float fr=step(0.,dot(e,p)), r=length(q)/.17; vec2 w=vec2(q.x*.92+q.y*.39,(-q.x*.39+q.y*.92)*3.4); float rr=length(w)/.17;
  float ring=smoothstep(1.35,1.42,rr)*smoothstep(2.35,2.2,rr)*(.35+.65*fbm(vec3(rr*16.,2.,3.)))*fr, front=step(0.,-w.y);
  if(r<1.&&fr>.5){ vec3 n=vec3(q/.17,sqrt(max(0.,1.-r*r))); float li=max(0.,dot(n,normalize(vec3(.75,.35,.45)))); c=mix(vec3(.5,.25,.5),vec3(.95,.7,.55),.5+.5*sin(n.y*15.+fbm(n*4.)*4.))*(.015+1.05*li); } if(r>=1.||front>.5) c=mix(c,vec3(.95,.8,.7)*.8,ring*.85);
  return c; }`
const BODY = `
  // Ray equations of an Ellis wormhole, throat radius 1, integrated in the plane of each ray.
  vec3 out_=normalize(vec3(.11,-1.,.18)); float r0=sqrt(l*l+1.), ca=dot(dir,out_); vec3 side=dir-out_*dot(dir,out_); float sa=length(side); side=sa>1e-5?side/sa:vec3(0.);
  float B=r0*sa, x=l, v=ca, psi=0.;
  for(float i=0.;i<steps;i++){ float d=.045*max(1.,abs(x)*.55), q=x+v*d*.5, k=x*x+1., w=v+B*B*x/(k*k)*d*.5, kq=q*q+1.; psi+=B/kq*d; x+=w*d; v+=B*B*q/(kq*kq)*d; if(abs(x)>60.&&x*v>0.) break; }
  psi+=B/abs(x); vec3 e=out_*cos(psi)*(x>0.?1.:-1.)+side*sin(psi); vec3 c=x>0.?home(e):away(e);
  float gap=abs(B-1.); gl_FragColor=vec4(c+vec3(.45,.6,1.)*exp(-gap*26.)*.1*step(.2,abs(l)),1.);`
export default function Wormhole({ stage }: { stage: Stage }) {
  const [l, setL] = useState(5.5), [on, setOn] = useState(false), live = useRef({ l: 5.5, on: false, dir: -1 }), mat = useRef<THREE.ShaderMaterial | null>(null)
  live.current.on = on
  useEffect(() => { stage.view({ pos: [0.0011, -0.01, 0.0018], inside: true, fov: 72 }) }, [stage])
  const go = (v: number) => { live.current.l = v; setL(v); if (mat.current) mat.current.uniforms.l.value = v; stage.dirty = true }
  useScene(stage, () => {
    stage.sky.visible = false; stage.sharp = 1; stage.cine.glow(0.4, 0.6)
    const m = screen(stage, BODY, { map: { value: null }, stars: { value: starMap() }, l: { value: live.current.l }, steps: { value: stage.cine.level === 2 ? 190 : 110 } }, DECL); mat.current = m
    stage.tex.get('milkyway', (t) => { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; m.uniforms.map.value = t })
    let told = 0
    stage.tick = (dt) => { const c = live.current; if (!c.on) return; const v = c.l + c.dir * dt * (0.35 + Math.abs(c.l) * 0.28); c.l = Math.max(-7, Math.min(7, v)); m.uniforms.l.value = c.l; told += dt; if (told > 0.08 || Math.abs(c.l) >= 7) { told = 0; setL(c.l) } if (Math.abs(c.l) >= 7) setOn(false); return true }
    return
  }, [])
  const there = l < 0, half = mouth(l)
  return (
    <>
      <p className="quiet">A tunnel between two places. Einstein’s equations allow the shape. Nobody has ever seen one.</p>
      <div aria-live="polite"><p className="big">{Math.abs(l) < 0.35 ? 'You are in the throat' : there ? 'You are on the other side' : 'You are near home'}</p><p>{Math.abs(l) < 0.35 ? 'Half of your view is each universe. There is no edge, no door and nothing to touch.' : there ? 'The ball behind you now holds the whole sky you came from.' : 'The ball in front is not an object. It is a window: every star of the other side, squeezed into a circle.'}</p></div>
      <Slider label="Travel through" value={-l} min={-7} max={7} step={0.01} text={there ? `${num(-l, 1)} beyond the throat` : `${num(l, 1)} before the throat`} onChange={(v) => { setOn(false); go(-v) }} />
      <div className="row"><button className="btn primary" onClick={() => { if (!on) live.current.dir = l <= -6.9 || (l < 6.9 && live.current.dir > 0) ? 1 : -1; if (l >= 6.9) live.current.dir = -1; setOn(!on) }}>{on ? 'Stop' : l < -6.9 ? 'Fly back' : 'Fly through'}</button><button className="btn" onClick={() => { setOn(false); go(0) }}>Stop in the throat</button></div>
      <Facts rows={[['The window fills', `${num(2 * half)}° of your view`], ['Pull of gravity', 'none, in this simplest kind'], ['If the throat were 1 km wide', `you are ${num(Math.abs(l) / 2, 1)} km from it`]]} />
      <h3>What is real here?</h3>
      <p>The bending of light is exact for the simplest wormhole, described by Homer Ellis in 1973. Keeping one open would need matter that pushes space apart, in amounts nobody knows how to make. Without it the tunnel would snap shut before light could cross.</p>
      <p className="quiet small">Near you is the real sky. The far side is invented. Drag to look around, and look back once you are through. Every pixel is a ray of light followed through curved space.</p>
    </>
  )
}
