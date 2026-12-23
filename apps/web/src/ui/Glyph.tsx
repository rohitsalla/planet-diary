/** A small emblem of where the eight planets stood. No two nights in a lifetime share one. */
const COLORS = ['#bab2aa', '#f4e4bc', '#68acff', '#e7744a', '#deb88e', '#e8d092', '#9ee0e2', '#708eff']
export function Glyph({ lon, size = 44 }: { lon: number[]; size?: number }) {
  return (
    <svg className="glyph" width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true">
      {lon.slice(0, 8).map((l, i) => {
        const r = 11 + i * 5.1, a = (l * Math.PI) / 180
        return (
          <g key={i}>
            <circle r={r} fill="none" stroke="#8da2ea" strokeOpacity=".3" strokeWidth="1" />
            <circle cx={r * Math.cos(a)} cy={-r * Math.sin(a)} r={i === 4 || i === 5 ? 4.6 : 3.6} fill={COLORS[i]} />
          </g>
        )
      })}
      <circle r="5" fill="#ffd977" />
    </svg>
  )
}
