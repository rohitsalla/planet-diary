import { openHttp, type Ephemeris } from './ephemeris'
import { findSky, type MatchQuery } from './search'

let eph: Promise<Ephemeris> | null = null
self.onmessage = async (e: MessageEvent<{ base: string; query: MatchQuery }>) => {
  try {
    eph ??= openHttp(e.data.base, 16)
    const result = await findSky(await eph, e.data.query, (jd, best) => self.postMessage({ type: 'progress', jd, best }))
    self.postMessage({ type: 'done', result })
  } catch (err) {
    eph = null
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
