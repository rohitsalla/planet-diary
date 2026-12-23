import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { Ephemeris } from '../src/engine/ephemeris'

const dir = new URL('../public/eph/', import.meta.url)
export const openLocal = (keep = 400) =>
  new Ephemeris(JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8')), async (f) => new Uint8Array(gunzipSync(await readFile(new URL(f, dir)))), keep)
