// Shades rows of a lunar region: albedo * cos(incidence) * sun visibility.
// Visibility comes from marching the elevation model towards the Sun, with the Sun's real
// 0.53 degree disc giving the penumbra. Output is square-root encoded to protect the dark end.
import { workerData, parentPort } from 'node:worker_threads'
const { levels, W0, REGION, R, sun, out, reg, lvl, alb, albInfo, y0, y1, gain } = workerData
const D = Math.PI / 180
const H = levels.map((b) => new Float32Array(b))
const o = new Uint8Array(out), A = new Float32Array(alb)
const w = (reg.lon1 - reg.lon0) * reg.ppd, h = (reg.lat1 - reg.lat0) * reg.ppd
const LW = levels.map((_, i) => W0 >> i)
const LH = levels.map((_, i) => ((REGION.lat1 - REGION.lat0) * 512) >> i)
function sample(l, lon, lat) {
  const p = 512 / (1 << l)
  let x = (lon - REGION.lon0) * p - 0.5, y = (REGION.lat1 - lat) * p - 0.5
  const W = LW[l], HH = LH[l]
  if (x < 0) x = 0; if (y < 0) y = 0; if (x > W - 1.001) x = W - 1.001; if (y > HH - 1.001) y = HH - 1.001
  const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * W + xi, a = H[l]
  return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + W] * (1 - fx) + a[i + W + 1] * fx) * fy
}
const slon = sun.lon * D, slat = sun.lat * D
const S = [Math.cos(slat) * Math.cos(slon), Math.cos(slat) * Math.sin(slon), Math.sin(slat)]
const px = (R * D) / reg.ppd, MAXH = 5.5
const steps = []
for (let d = px * 1.2; d < 260; d *= 1.075) steps.push(d)
const slv = steps.map((d) => Math.min(levels.length - 1, Math.max(lvl, Math.floor(Math.log2((d * 0.035) / 0.0592)))))
for (let y = y0; y < y1; y++) {
  const lat = reg.lat1 - (y + 0.5) / reg.ppd, cl = Math.cos(lat * D), sl = Math.sin(lat * D)
  for (let x = 0; x < w; x++) {
    const lon = reg.lon0 + (x + 0.5) / reg.ppd, co = Math.cos(lon * D), so = Math.sin(lon * D)
    const se = -so * S[0] + co * S[1], sn = -sl * co * S[0] - sl * so * S[1] + cl * S[2], su = cl * co * S[0] + cl * so * S[1] + sl * S[2]
    if (su < -0.09) { o[y * w + x] = 0; continue }
    const q = 1 / reg.ppd
    const dx = (sample(lvl, lon + q, lat) - sample(lvl, lon - q, lat)) / (2 * px * cl)
    const dy = (sample(lvl, lon, lat + q) - sample(lvl, lon, lat - q)) / (2 * px)
    const inv = 1 / Math.sqrt(1 + dx * dx + dy * dy)
    const mu = (su - dx * se - dy * sn) * inv
    if (mu <= 0) { o[y * w + x] = 0; continue }
    const hz = Math.hypot(se, sn), ae = se / hz, an = sn / hz, el = Math.atan2(su, hz)
    const lim = Math.tan(el + 0.0048)
    const h0 = sample(lvl, lon, lat); let hor = -1
    for (let k = 0; k < steps.length; k++) {
      const d = steps[k], drop = (d * d) / (2 * R)
      if ((MAXH - h0 - drop) / d < Math.max(hor, el - 0.0048)) break
      const t = (sample(slv[k], lon + (d * ae) / (R * cl * D), lat + (d * an) / (R * D)) - h0 - drop) / d
      if (t > hor) { hor = t; if (hor > lim) break }
    }
    let v = (el - Math.atan(hor) + 0.00465) / 0.0093
    v = v < 0 ? 0 : v > 1 ? 1 : v * v * (3 - 2 * v)
    // albedo, bilinear
    let ax = (lon - albInfo.lon0) * albInfo.ppd - 0.5, ay = (albInfo.lat1 - lat) * albInfo.ppd - 0.5
    ax = Math.min(Math.max(ax, 0), albInfo.w - 1.001); ay = Math.min(Math.max(ay, 0), albInfo.h - 1.001)
    const xi = ax | 0, yi = ay | 0, fx = ax - xi, fy = ay - yi, i = yi * albInfo.w + xi
    const a = (A[i] * (1 - fx) + A[i + 1] * fx) * (1 - fy) + (A[i + albInfo.w] * (1 - fx) + A[i + albInfo.w + 1] * fx) * fy
    o[y * w + x] = Math.min(255, Math.sqrt(a * mu * v * gain) * 255 + 0.5)
  }
}
parentPort.postMessage('done')
