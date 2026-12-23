import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { hover, KM_PER_SUN, orbit, STABLE, stretch } from '../../engine/blackhole'
import { runtime } from '../../runtime'
import { GALAXY, NOISE } from '../../view/cinema'
import { Facts, num, Pick, Slider, useScene } from '../parts'
import type { Stage } from '../stage'

const HOLES: [number, string, string][] = [[10, '10 Suns', 'a collapsed star'], [4.297e6, 'Sagittarius A*', 'the centre of our galaxy'], [6.5e9, 'M87*', 'the first ever photographed']]
/** The catalogue's bright stars painted on a map, so the hole can bend their light too. */
function starMap(): THREE.Texture {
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
const FRAG = `#include <common>
varying vec2 vP; uniform mat4 inv, cam; uniform sampler2D map, stars; uniform float time, disk, steps, flow;${NOISE}${GALAXY}
vec3 planck(float T){ vec3 x=14388./(vec3(.61,.55,.465)*T); return 1./(exp(min(x,60.))-1.)*vec3(1.59,2.67,6.17); }
void main(){
  vec3 q=cameraPosition, dir=normalize(mat3(cam)*(inv*vec4(vP,1.,1.)).xyz);
  float r0=length(q), f0=sqrt(max(1.-1./r0,1e-4)); vec3 up=q/r0; float c=dot(dir,up);
  vec3 v=dir-up*c*(1.-f0); // what a hovering camera sees: its radial ruler and clock differ from far-away ones
  vec3 H=cross(q,v); float h2=dot(H,H), Lz=-H.z, r=r0, far=max(r0*1.05,60.); bool fell=false;
  vec3 a=-1.5*h2*q/(r*r*r*r*r), glow=vec3(0.); float clear=1.;
  for(float i=0.;i<steps;i++){
    float d=clamp(.09*r,.015,6.); if(disk>.5&&abs(q.z)<r*.2&&r<15.) d*=.6;
    vec3 n=q+v*d+.5*a*d*d; float rn=length(n);
    if(rn<1.){ fell=true; break; }
    vec3 b=-1.5*h2*n/(rn*rn*rn*rn*rn); v+=.5*(a+b)*d; a=b;
    if(disk>.5&&q.z*n.z<0.){
      vec3 p=mix(q,n,q.z/(q.z-n.z)); float R=length(p.xy);
      if(R>3.&&R<12.5){
        float w=sqrt(.5/(R*R*R)), g=sqrt(1.-1.5/R)/max(f0-w*Lz,.02), t=time*flow, turn=atan(p.y,p.x);
        // Two sheared noise layers that fade in and out, so the winding never becomes endless.
        float s=0.; for(int k=0;k<2;k++){ float ph=fract(t*.02+.5*float(k)), an=turn-w*(ph*50.)*2.2; s+=(1.-abs(2.*ph-1.))*(.62*fbm(vec3(cos(an)*R*.5,sin(an)*R*.5,R*1.9+7.*float(k)))+.38*fbm(vec3(cos(an)*3.,sin(an)*3.,R*7.))); }
        float T=pow(max(0.,1.-sqrt(3./R))/(R*R*R),.25)/.2168, dens=smoothstep(3.,3.5,R)*smoothstep(12.5,6.5,R)*smoothstep(.2,.6,s);
        vec3 col=planck(4300.*T*g+700.); col/=max(col.r,max(col.g,col.b))+1e-6;
        glow+=clear*col*dens*pow(T,2.6)*min(pow(g,3.6),4.5)*1.05*(.12+1.75*s*s*1.8); clear*=1.-.86*dens;
      }
    }
    q=n; r=rn;
    if(r>far&&dot(q,v)>0.) break;
  }
  vec3 sky=vec3(0.);
  if(!fell){ vec3 e=normalize(v); vec3 m=galaxy(map,e); vec3 s=texture2D(stars,vec2(.5+atan(e.y,e.x)/6.2831853,.5+asin(clamp(e.z,-1.,1.))/3.14159265)).rgb;
    sky=(m*(.25+m)*1.25+s*s*2.2)*min(1./(f0*f0*f0*f0),5.); }
  gl_FragColor=vec4(glow+sky*clear,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
export default function BlackHole({ stage }: { stage: Stage }) {
  const [suns, setSuns] = useState(4.297e6), [r, setR] = useState(23.1), [disk, setDisk] = useState(true), [clock, setClock] = useState({ you: 0, far: 0 })
  const live = useRef({ r: 23.1, held: false })
  useEffect(() => stage.view({ pos: [4, -22.5, 3.6], min: 1.12, max: 60, fov: 55 }), [stage])
  useScene(stage, () => {
    stage.sky.visible = false
    stage.sharp = 1
    stage.cine.glow(0.15, 0.45)
    const m = new THREE.ShaderMaterial({
      uniforms: { inv: { value: stage.cam.projectionMatrixInverse }, cam: { value: stage.cam.matrixWorld }, map: { value: null }, stars: { value: starMap() }, time: stage.light.time, disk: { value: disk ? 1 : 0 }, steps: { value: stage.cine.level === 2 ? 260 : 150 }, flow: { value: 1 } },
      vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=vec4(position.xy,1.,1.); }', fragmentShader: FRAG, depthTest: false, depthWrite: false,
    })
    stage.tex.get('milkyway', (t) => { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; m.uniforms.map.value = t })
    const o = stage.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)); o.frustumCulled = false
    let you = 0, far = 0, told = 0
    stage.tick = (dt) => {
      const d = stage.cam.position.length()
      if (Math.abs(d - live.current.r) > 0.01) { live.current.r = d; setR(d) }
      you += dt; far += dt / hover(d); told += dt
      if (told > 0.2) { told = 0; setClock({ you, far }) }
      return !stage.calm && disk
    }
    return
  }, [disk])
  useEffect(() => () => { stage.sharp = 2 }, [stage])
  const go = (d: number) => { stage.cam.position.setLength(d); live.current.r = d; setR(d); stage.dirty = true }
  const km = KM_PER_SUN * suns, slow = 1 / hover(r), tide = stretch(r, suns)
  const shadow = 2 * Math.asin(Math.min(1, ((3 * Math.sqrt(3)) / 2 / r) * hover(r))) * (180 / Math.PI)
  return (
    <>
      <p className="quiet">Every pixel is a ray of light traced through curved space on your graphics card. Drag to look from another side.</p>
      <Pick legend="Black hole" value={suns} options={HOLES.map(([m, n]) => [m, n])} onChange={setSuns} />
      <Slider label="Hover at" value={Math.log(r)} min={Math.log(1.12)} max={Math.log(60)} step={0.005} text={`${num(r, r < 3 ? 2 : 1)} × its radius`} onChange={(v) => go(Math.exp(v))} />
      <div><p className="big">{slow < 1.02 ? `Your clock runs ${num((slow - 1) * 100, 2)}% slow` : `1 hour here, ${slow < 1.5 ? `${num(60 * slow, 0)} minutes` : `${num(slow, 1)} hours`} at home`}</p>
        <Facts rows={[['Time for you', `${num(clock.you, 1)} s`], ['Time far away', `${num(clock.far, 1)} s`]]} /></div>
      <Facts rows={[
        ['Radius of its horizon', km < 1e6 ? `${num(km)} km` : km < 1e9 ? `${num(km / 1e6, 1)} million km` : `${num(km / 1.495978707e8, 0)} AU`],
        ['Your distance', r * km < 1e6 ? `${num(r * km)} km` : `${num((r * km) / 1.495978707e8, r * km < 1e9 ? 2 : 0)} AU`],
        ['Its shadow fills', `${num(r < 1.5 ? 360 - shadow : shadow, 0)}° of your view`],
        ['Stretch, head to feet', tide > 1e3 ? `${num(tide)} g. Fatal` : tide > 0.01 ? `${num(tide, 2)} g` : 'Too small to feel'],
      ]} />
      <div className="row">
        <button className="btn" aria-pressed={disk} onClick={() => setDisk(!disk)}>Glowing gas</button>
        <button className="btn" onClick={() => go(STABLE)}>Last safe orbit</button>
        <button className="btn" onClick={() => go(1.5)}>Where light circles</button>
      </div>
      <p className="quiet small">{r < 1.5 ? 'You are inside the ring where light itself can orbit. The sky is shrinking into a circle behind you.' : r < STABLE ? 'Nothing can orbit steadily this close. You need engines to hover.' : `In a free orbit here, a clock would run at ${num(orbit(r) * 100, 1)}% of normal speed.`}</p>
      <p className="quiet small"><b>Physics:</b> exact paths for a black hole that does not spin, with the camera hovering still. Real ones spin, which skews the picture. The background is the real sky. The gas is invented, its speed, dimming and brightening are calculated, and its colours are cooled down to ones you can see. Changing the mass changes sizes and tides, not the view.</p>
    </>
  )
}
