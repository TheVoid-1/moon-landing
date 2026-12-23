// Builds every image the page uses from public NASA / PDS sources. Nothing is painted or generated:
// resampling, slope calculation and sunlight shading of measured terrain only.
import sharp from 'sharp'
import { Worker } from 'node:worker_threads'
import { mkdirSync, existsSync, writeFileSync, createWriteStream, openSync, readSync, renameSync, rmSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { availableParallelism } from 'node:os'
import { RADIUS as R, SUN, REGION, FAR, NEAR, FACE } from './config.mjs'
sharp.cache(false)
const CACHE = process.env.MOON_CACHE || '.cache', OUT = 'public/moon', GAIN = 2.6
const only = process.argv[2]?.split(',')
const want = (k) => !only || only.includes(k)
mkdirSync(CACHE, { recursive: true }); mkdirSync(OUT, { recursive: true })
const SVS = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/'
const SL = 'https://imbrium.mit.edu/DATA/SLDEM2015/TILES/FLOAT_IMG/'
const T0 = Date.now(), log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0) + 's', ...a)
async function get(name, url, range) {
  const f = `${CACHE}/${name}`
  if (existsSync(f)) return f
  const r = await fetch(url, range ? { headers: { Range: range } } : {})
  if (!r.ok) throw new Error(`${url} ${r.status}`)
  await pipeline(Readable.fromWeb(r.body), createWriteStream(f + '.part')); renameSync(f + '.part', f); log('got', name)
  return f
}
const lin = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
const big = { limitInputPixels: false, unlimited: true }

async function tiles(dir, name, buf, w, h, tw, th, quality) {
  mkdirSync(`${OUT}/${dir}`, { recursive: true })
  const jobs = []; let bytes = 0
  for (let y = 0; y < h; y += th) for (let x = 0; x < w; x += tw) jobs.push([x, y])
  for (const [x, y] of jobs) {
    const t = Buffer.alloc(tw * th)
    for (let r = 0; r < th; r++) buf.copy(t, r * tw, (y + r) * w + x, (y + r) * w + x + tw)
    const i = await sharp(t, { raw: { width: tw, height: th, channels: 1 } }).webp({ quality, effort: 5 }).toFile(`${OUT}/${dir}/${name}${x / tw}-${y / th}.webp`)
    bytes += i.size
  }
  log(dir, name, w, h, (bytes / 1e6).toFixed(2) + ' MB')
}
const half = async (buf, w, h) => (await sharp(buf, { raw: { width: w, height: h, channels: 1 }, ...big }).resize(w / 2, h / 2, { kernel: 'lanczos3' }).extractChannel(0).raw().toBuffer())

// ---------- global maps ----------
async function colour(w, h, crop, k = 1) {
  let p = sharp(await get('lroc_color_poles.tif', SVS + 'lroc_color_poles.tif'), big).resize(w, h, { kernel: 'lanczos3', fit: 'fill' })
  if (crop) p = p.extract(crop)
  return p.removeAlpha().raw().toBuffer({ resolveWithObject: true })
}
const toLum = (d, ch) => { const n = d.length / ch, o = Buffer.alloc(n); for (let i = 0; i < n; i++) o[i] = 0.2126 * d[i * ch] + 0.7152 * d[i * ch + 1] + 0.0722 * d[i * ch + 2]; return o }
let dem // Float32 km, 23040 x 11520
async function loadDem() {
  if (dem) return
  const { data } = await sharp(await get('ldem_64_uint.tif', SVS + 'ldem_64_uint.tif'), big).toColourspace('grey16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true })
  const u = new Uint16Array(data.buffer, data.byteOffset, data.length / 2)
  if (u.length !== 23040 * 11520) throw new Error('dem size ' + u.length)
  dem = new Float32Array(u.length)
  let lo = 1e9, hi = 0
  for (let i = 0; i < u.length; i++) { const v = u[i]; if (v < lo) lo = v; if (v > hi) hi = v; dem[i] = (v * 0.5 - 10000) / 1000 }
  log('dem km', lo * 0.0005 - 10, hi * 0.0005 - 10)
}
// box-filtered height at (lon,lat) for a cell of `s` degrees
function demAt(lon, lat, s) {
  const p = 64, r = Math.max(0.5, (s * p) / 2)
  const cx = (lon + 180) * p - 0.5, cy = (90 - lat) * p - 0.5
  const x0 = Math.ceil(cx - r), x1 = Math.floor(cx + r), y0 = Math.ceil(cy - r), y1 = Math.floor(cy + r)
  let t = 0, n = 0
  for (let y = y0; y <= y1; y++) { const yy = y < 0 ? 0 : y > 11519 ? 11519 : y; for (let x = x0; x <= x1; x++) { t += dem[yy * 23040 + (((x % 23040) + 23040) % 23040)]; n++ } }
  return t / n
}
const enc = (n) => 127.5 + 127.5 * Math.sign(n) * Math.sqrt(Math.abs(n)) // signed square root keeps flat maria free of banding
function slopes(w, h, lon0, lat1, ppd) {
  const z = new Float32Array(w * h), s = 1 / ppd, wrap = w === 360 * ppd
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) z[y * w + x] = demAt(lon0 + (x + 0.5) * s, lat1 - (y + 0.5) * s, s)
  const nx = Buffer.alloc(w * h), ny = Buffer.alloc(w * h), px = (R * Math.PI) / 180 / ppd
  for (let y = 0; y < h; y++) {
    const cl = Math.max(0.02, Math.cos(((lat1 - (y + 0.5) * s) * Math.PI) / 180))
    for (let x = 0; x < w; x++) {
      const xl = x ? x - 1 : wrap ? w - 1 : 0, xr = x < w - 1 ? x + 1 : wrap ? 0 : x, yu = y ? y - 1 : 0, yd = y < h - 1 ? y + 1 : y
      const dx = (z[y * w + xr] - z[y * w + xl]) / (2 * px * cl), dy = (z[yu * w + x] - z[yd * w + x]) / (2 * px)
      const i = 1 / Math.sqrt(1 + dx * dx + dy * dy)
      nx[y * w + x] = Math.round(enc(-dx * i)); ny[y * w + x] = Math.round(enc(-dy * i))
    }
  }
  return [nx, ny]
}
if (want('global')) {
  await loadDem()
  for (const [dir, w, tw, th, q] of [['g2', 2048, 2048, 1024, 70], ['g4', 4096, 2048, 2048, 72], ['g8', 8192, 2048, 2048, 76]]) {
    const { data, info } = await colour(w, w / 2)
    if (w === 2048) await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).resize(1024, 512).webp({ quality: 92, smartSubsample: true }).toFile(`${OUT}/tint.webp`)
    await tiles(dir, 'a', toLum(data, info.channels), w, w / 2, tw, th, q)
    const [nx, ny] = slopes(w, w / 2, -180, 90, w / 360)
    await tiles(dir, 'x', nx, w, w / 2, tw, th, 62); await tiles(dir, 'y', ny, w, w / 2, tw, th, 62)
  }
  const gw = 1024, gh = 513, g = new Int16Array((gw + 1) * gh)
  for (let y = 0; y < gh; y++) for (let x = 0; x <= gw; x++) g[y * (gw + 1) + x] = Math.round(demAt(-180 + (x * 360) / gw, 90 - (y * 180) / (gh - 1), 0.35) * 1000)
  writeFileSync(`${OUT}/globe.bin`, Buffer.from(g.buffer))
}
if (want('face')) {
  await loadDem()
  const p = FACE.ppd, w = (FACE.lon1 - FACE.lon0) * p, h = (FACE.lat1 - FACE.lat0) * p
  const { data, info } = await colour(360 * p, 180 * p, { left: (FACE.lon0 + 180) * p, top: (90 - FACE.lat1) * p, width: w, height: h })
  await tiles('face', 'a', toLum(data, info.channels), w, h, FACE.tw, FACE.th, 76)
  const [nx, ny] = slopes(w, h, FACE.lon0, FACE.lat1, p)
  await tiles('face', 'x', nx, w, h, FACE.tw, FACE.th, 60); await tiles('face', 'y', ny, w, h, FACE.tw, FACE.th, 60)
}
dem = null

// ---------- flight corridor ----------
if (want('flight')) {
  const W = 23040, Hh = 25600, RB = W * 4
  const parts = []
  for (let k = 0; k < 6; k++) parts.push([`n${k}.bin`, SL + 'SLDEM2015_512_00N_30N_315_360_FLOAT.IMG', k])
  for (let k = 0; k < 4; k++) parts.push([`s${k}.bin`, SL + 'SLDEM2015_512_30S_00S_315_360_FLOAT.IMG', k])
  await Promise.all(parts.map(([n, u, k]) => get(n, u, `bytes=${k * 2560 * RB}-${(k + 1) * 2560 * RB - 1}`)))
  const l0 = new SharedArrayBuffer(W * Hh * 4), bytes = new Uint8Array(l0)
  parts.forEach(([n], i) => { const fd = openSync(`${CACHE}/${n}`, 'r'); let o = i * 2560 * RB; const e = o + 2560 * RB; while (o < e) o += readSync(fd, bytes, o, Math.min(1 << 28, e - o), null) })
  // The altimeter leaves one-pixel north-south track stripes. Median of three across the track removes them.
  { const a = new Float32Array(l0), r = new Float32Array(W)
    for (let y = 0; y < Hh; y++) { const o = y * W; r.set(a.subarray(o, o + W)); for (let x = 2; x < W - 2; x++) { const p = r[x - 1], q = r[x], t = r[x + 1]; const m = Math.max(Math.min(p, q), Math.min(Math.max(p, q), t)); a[o + x] = 0.5 * m + 0.25 * (p + t) } } }
  const levels = [l0]
  for (let l = 1; l < 8; l++) {
    const pw = W >> (l - 1), w = W >> l, h = Hh >> l, a = new Float32Array(levels[l - 1]), sb = new SharedArrayBuffer(w * h * 4), b = new Float32Array(sb)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * pw + 2 * x; b[y * w + x] = (a[i] + a[i + 1] + a[i + pw] + a[i + pw + 1]) / 4 }
    levels.push(sb)
  }
  log('pyramid')
  const { data, info } = await sharp(await get('lroc_color_poles.tif', SVS + 'lroc_color_poles.tif'), big).extract({ left: 135 * 76, top: 60 * 76, width: 45 * 76, height: 50 * 76 }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const lum = toLum(data, info.channels), alb = new SharedArrayBuffer(lum.length * 4), af = new Float32Array(alb)
  for (let i = 0; i < lum.length; i++) af[i] = lin[lum[i]]
  const albInfo = { lon0: -45, lat1: 30, ppd: 76, w: info.width, h: info.height }
  async function shade(reg, lvl) {
    const w = (reg.lon1 - reg.lon0) * reg.ppd, h = (reg.lat1 - reg.lat0) * reg.ppd, out = new SharedArrayBuffer(w * h)
    const n = availableParallelism(), rows = []; const step = 128; for (let y = 0; y < h; y += step) rows.push(y)
    await Promise.all(Array.from({ length: n }, async () => { while (rows.length) { const y0 = rows.shift(); await new Promise((ok, no) => { const wk = new Worker(new URL('./shade-worker.mjs', import.meta.url), { workerData: { levels, W0: W, REGION, R, sun: SUN, out, reg, lvl, alb, albInfo, y0, y1: Math.min(h, y0 + step), gain: GAIN } }); wk.on('message', ok); wk.on('error', no) }) } }))
    log('shaded', w, h)
    return [Buffer.from(out), w, h]
  }
  let [b, w, h] = await shade(FAR, 2)
  await tiles('far1', 'l', b, w, h, FAR.tw, FAR.th, 82)
  b = await half(b, w, h); await tiles('far2', 'l', b, w / 2, h / 2, FAR.tw / 2, FAR.th, 82)
  ;[b, w, h] = await shade(NEAR, 0)
  await tiles('near1', 'l', b, w, h, NEAR.tw, NEAR.th, 80)
  b = await half(b, w, h); w /= 2; h /= 2; await tiles('near2', 'l', b, w, h, NEAR.tw, NEAR.th, 82)
  b = await half(b, w, h); w /= 2; h /= 2; await tiles('near4', 'l', b, w, h, NEAR.tw, NEAR.th, 82)
  // elevation grid: tight along the corridor, loose elsewhere
  const axis = (a0, a1, d0, d1, fine, coarse) => { const v = []; for (let t = a0; t < d0 - 1e-6; t += coarse) v.push(t); for (let t = d0; t < d1 - 1e-6; t += fine) v.push(t); for (let t = d1; t < a1 - 1e-6; t += coarse) v.push(t); v.push(a1); return v }
  const lons = axis(-45, 0, -34, -4, 0.04, 0.125), lats = axis(-20, 30, 3, 18, 0.04, 0.125)
  const f = new Float32Array(levels[3]), fw = W >> 3, fh = Hh >> 3, g = new Int16Array(lons.length * lats.length)
  lats.forEach((la, j) => lons.forEach((lo, i) => { const x = Math.min(fw - 1, Math.max(0, Math.round((lo + 45) * 64 - 0.5))), y = Math.min(fh - 1, Math.max(0, Math.round((30 - la) * 64 - 0.5))); g[j * lons.length + i] = Math.round(f[y * fw + x] * 1000) }))
  writeFileSync(`${OUT}/corridor.bin`, Buffer.from(g.buffer))
  writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ radius: R, sun: SUN, gain: GAIN, far: FAR, near: NEAR, face: FACE, lons: lons.map((v) => +v.toFixed(4)), lats: lats.map((v) => +v.toFixed(4)) }))
  log('grid', lons.length, lats.length)
}

// ---------- photographs ----------
if (want('photos')) {
  const P = 'https://images-assets.nasa.gov/image/'
  const e = await get('art002e021278.jpg', P + 'art002e021278/art002e021278~orig.jpg'), a = await get('as11-40-5874.jpg', P + 'as11-40-5874/as11-40-5874~orig.jpg')
  mkdirSync('public/photo', { recursive: true })
  // The Apollo film scan has a dark green sky. Take that cast out of the shadows only, fading to nothing by level 110.
  const { data: px, info: pi } = await sharp(a).removeAlpha().raw().toBuffer({ resolveWithObject: true }), cast = [14, 28, 23]
  for (let i = 0; i < px.length; i++) px[i] = Math.max(0, px[i] - cast[i % 3] * Math.max(0, 1 - px[i] / 110) * 1.3)
  for (const [n, f, ws, q] of [['earthset', e, [5568, 3840, 2560, 1600], 88], ['tranquility', a, [3922, 2560, 1600, 1100], 84]])
    for (const w of ws) { const i = await (f === a ? sharp(px, { raw: { width: pi.width, height: pi.height, channels: 3 } }) : sharp(f)).resize({ width: w, withoutEnlargement: true }).webp({ quality: q, effort: 5, smartSubsample: true }).toFile(`public/photo/${n}-${w}.webp`); log(n, i.width, i.height, (i.size / 1e6).toFixed(2)) }
}
