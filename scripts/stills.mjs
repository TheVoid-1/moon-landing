// Renders public/stills and public/icon.png from the page's own scene. Needs Playwright and a running `npm run preview`.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'
const { chromium } = createRequire(import.meta.url)('playwright')
const b = await chromium.launch({ args: ['--use-gl=angle', `--use-angle=${process.env.ANGLE || 'swiftshader'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 2560, height: 1440 } })
await p.goto('http://localhost:4173/?inspect&detail=middle')
await p.waitForFunction(() => window.__moon?.moon.ready.all, null, { timeout: 120000 })
mkdirSync('public/stills', { recursive: true })
const take = async (view, w, h) => {
  const url = await p.evaluate(([view, w, h]) => {
    const m = __moon.moon, c = document.createElement('canvas')
    m.scale = 1; m.resize(); Object.assign(m.view, { earth: 0 }, view); m.render()
    c.width = w; c.height = h
    c.getContext('2d').drawImage(m.canvas, (2560 - w) / 2, (1440 - h) / 2, w, h, 0, 0, w, h)
    return c.toDataURL('image/png')
  }, [view, w, h])
  return sharp(Buffer.from(url.split(',')[1], 'base64'))
}
const base = { tilt: 0, az: 0, fov: 30, sx: 0, sy: 0, exposure: 2.5, land: 0 }
await (await take({ ...base, lon: -10, lat: 11.5, alt: 1.82, sx: 0.21, sy: -0.03 }, 2560, 1440)).webp({ quality: 84 }).toFile('public/stills/hero.webp')
await (await take({ ...base, lon: -20, lat: 3.6, alt: 0.06, tilt: 64, az: -2, fov: 42, exposure: 4.6, land: 1 }, 2560, 1440)).webp({ quality: 80 }).toFile('public/stills/flight.webp')
await (await take({ ...base, lon: 5, lat: 5, alt: 2.9, exposure: 2 }, 1440, 1440)).webp({ quality: 84 }).toFile('public/stills/near-side.webp')
await (await take({ ...base, lon: 5, lat: 5, alt: 3.0 }, 1440, 1440)).trim().resize(192, 192, { fit: 'contain', background: '#000' }).png({ palette: true }).toFile('public/icon.png')
await b.close()
