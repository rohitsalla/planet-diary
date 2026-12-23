import { useState, type ReactNode } from 'react'

export interface Series { pts: [number, number][]; color: string; name?: string; width?: number; fill?: boolean; dash?: boolean }
interface Props { title: string; label: string; series: Series[]; x: [number, number]; y: [number, number]; xt: [number, string][]; yt: [number, string][]; bands?: [number, number, string][]; now?: number; read: (x: number) => string; note?: ReactNode; h?: number; pick?: (x: number) => void }
const W = 332, B = 22
/** A small line chart with a crosshair. One axis each way, never two scales. */
export function Plot({ title, label, series, x, y, xt, yt, bands = [], now, read, note, h = 140, pick }: Props) {
  const [hot, setHot] = useState<number | null>(null), L = Math.max(24, ...yt.map(([, s]) => s.length * 6.4 + 8)), R = 6
  const X = (v: number) => L + ((v - x[0]) / (x[1] - x[0])) * (W - L - R), Y = (v: number) => 8 + (1 - (v - y[0]) / (y[1] - y[0])) * (h - B - 8), clip = (v: number) => Math.min(y[1], Math.max(y[0], v))
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W; setHot(Math.min(x[1], Math.max(x[0], x[0] + ((px - L) / (W - L - R)) * (x[1] - x[0])))) }
  const names = series.filter((s) => s.name)
  return (
    <div className="misschart">
      <h3>{title}</h3>
      {names.length > 1 && <ul className="key">{names.map((s) => <li key={s.name}><i style={{ background: s.color }} />{s.name}</li>)}</ul>}
      <svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label={label} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHot(null)} onClick={() => { if (hot !== null) pick?.(hot) }} style={pick ? { cursor: 'pointer' } : undefined}>
        {bands.map(([a, b, c], i) => <rect key={i} x={X(Math.max(x[0], a))} width={Math.max(0, X(Math.min(x[1], b)) - X(Math.max(x[0], a)))} y={8} height={h - B - 8} fill={c} />)}
        {yt.map(([v, s]) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#8e9bd0" strokeOpacity={0.2} /><text x={L - 6} y={Y(v) + 4} textAnchor="end">{s}</text></g>)}
        {xt.map(([v, s]) => <text key={v} x={X(v)} y={h - 5} textAnchor={X(v) > W - 24 ? 'end' : X(v) < L + 12 ? 'start' : 'middle'}>{s}</text>)}
        {series.map((s, i) => {
          const p = s.pts.filter(([a]) => a >= x[0] && a <= x[1]).map(([a, b]) => `${X(a).toFixed(1)},${Y(clip(b)).toFixed(1)}`)
          return <g key={i}>{s.fill && p.length > 1 && <polygon points={`${p[0].split(',')[0]},${h - B} ${p.join(' ')} ${p.at(-1)!.split(',')[0]},${h - B}`} fill={s.color} fillOpacity={0.16} />}<polyline fill="none" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dash ? '4 4' : undefined} strokeLinejoin="round" points={p.join(' ')} /></g>
        })}
        {now !== undefined && now >= x[0] && now <= x[1] && <line x1={X(now)} x2={X(now)} y1={8} y2={h - B} stroke="#edf0fd" strokeWidth={1.5} />}
        {hot !== null && <line x1={X(hot)} x2={X(hot)} y1={8} y2={h - B} stroke="#fff" strokeOpacity={0.6} strokeDasharray="3 3" />}
      </svg>
      <p aria-hidden="true">{hot !== null ? read(hot) : note}</p>
    </div>
  )
}
/** Bars from a common baseline. */
export function Bars({ title, label, rows, max, line, read, note }: { title: string; label: string; rows: { v: number; color: string; name: string }[]; max: number; line?: [number, string]; read: (i: number) => string; note?: ReactNode }) {
  const [hot, setHot] = useState<number | null>(null), h = 130, w = (W - 8) / rows.length, Y = (v: number) => 8 + (1 - Math.min(1, v / max)) * (h - B - 8)
  return (
    <div className="misschart">
      <h3>{title}</h3>
      <svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label={label} onPointerLeave={() => setHot(null)}>
        <line x1={4} x2={W - 4} y1={h - B} y2={h - B} stroke="#8e9bd0" strokeOpacity={0.5} />
        {rows.map((r, i) => <g key={i} onPointerMove={() => setHot(i)} onPointerDown={() => setHot(i)}><rect x={4 + i * w} width={w} y={0} height={h} fill="transparent" /><path d={`M${4 + i * w + 1},${h - B} V${Math.min(h - B, Y(r.v) + 3)} q0,-3 3,-3 h${Math.max(0, w - 8)} q3,0 3,3 V${h - B} Z`} fill={r.color} fillOpacity={hot === null || hot === i ? 1 : 0.55} />{r.name && <text x={4 + (i + 0.5) * w} y={h - 6} textAnchor="middle">{r.name}</text>}</g>)}
        {line && <><line x1={4} x2={W - 4} y1={Y(line[0])} y2={Y(line[0])} stroke="#edf0fd" strokeDasharray="4 4" strokeOpacity={0.7} /><text x={W - 4} y={Y(line[0]) - 5} textAnchor="end">{line[1]}</text></>}
      </svg>
      <p aria-hidden="true">{hot !== null ? read(hot) : note}</p>
    </div>
  )
}
/** Says where live numbers come from and how old they are. */
export function Source({ href, name, at, made }: { href: string; name: string; at?: number; made?: string }) {
  return <p className="quiet small">Source: <a href={href} target="_blank" rel="noreferrer">{name}</a>{at ? `, ${made ?? 'measured'} ${ago(at)}` : ''}</p>
}
export function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60000)
  return m < 0 ? `in ${span(-m)}` : m < 2 ? 'just now' : `${span(m)} ago`
}
export const span = (m: number) => (m < 90 ? `${m} minutes` : m < 2880 ? `${Math.round(m / 60)} hours` : `${Math.round(m / 1440)} days`)
