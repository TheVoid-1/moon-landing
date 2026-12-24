import './style.css'
import * as THREE from 'three'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { Moon, dir } from './moon.js'
import { hurry } from './tiles.js'
import { SITES, coords } from './sites.js'

gsap.registerPlugin(ScrollTrigger)
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)]
const root = document.documentElement
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const canvas = $('#sky')
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const mix = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)

let moon = null
const probe = document.createElement('canvas').getContext('webgl2')
if (probe) {
  probe.getExtension('WEBGL_lose_context')?.loseContext()
  try { moon = new Moon(canvas) } catch { root.classList.add('still') }
} else root.classList.add('still')

// ---------- camera path ----------
// Keys: p, then longitude, latitude, altitude in lunar radii, tilt from straight down, heading, field of view.
const tall = () => innerWidth / innerHeight < 0.8
const hero = () => (tall()
  ? { lon: -10, lat: 4, alt: 2.9, tilt: 0, az: 0, fov: 30, sx: 0.2, sy: 0.355, exposure: 2.5, land: 0 }
  : { lon: -10, lat: 11.5, alt: 1.82, tilt: 0, az: 0, fov: 30, sx: 0.21, sy: -0.03, exposure: 2.5, land: 0 })
const path = () => {
  const f = tall() ? 58 : 42, t = tall() ? 60 : 64
  return [
    { p: 0, ...hero() },
    tall()
      ? { p: 0.2, lon: -18, lat: -10, alt: 0.62, tilt: 34, az: 0, fov: 40, sx: 0, sy: 0, exposure: 3.4, land: 1 }
      : { p: 0.2, lon: -21, lat: 1, alt: 0.62, tilt: 10, az: -4, fov: 34, sx: 0.2, sy: 0, exposure: 3.8, land: 1 },
    { p: 0.36, lon: -12.5, lat: 3.2, alt: 0.085, tilt: t - 6, az: -8, fov: f, sx: 0, sy: 0, exposure: 3.6, land: 1 },
    { p: 0.55, lon: -20, lat: 3.6, alt: 0.06, tilt: t, az: -2, fov: f, sx: 0, sy: 0, exposure: 4.6, land: 1 },
    { p: 0.8, lon: -28, lat: 5, alt: 0.055, tilt: t + 2, az: -4, fov: f, sx: 0, sy: 0, exposure: 10, land: 1 },
    { p: 1, lon: -37, lat: 7, alt: 0.06, tilt: t + 4, az: -22, fov: f, sx: 0, sy: 0, exposure: 10, land: 1 }
  ]
}
let keys = path()
const names = ['lon', 'lat', 'alt', 'tilt', 'az', 'fov', 'sx', 'sy', 'exposure', 'land']
// Monotone cubic through the keys, so the camera never overshoots. Altitude is blended in log space.
function along(p, out) {
  const n = keys.length
  let i = 0
  while (i < n - 2 && p > keys[i + 1].p) i++
  const A = keys[i], B = keys[i + 1], h = B.p - A.p, t = clamp((p - A.p) / h)
  for (const k of names) {
    const val = (q) => (k === 'alt' ? Math.log(q[k]) : q[k])
    const slope = (j) => {
      if (j <= 0 || j >= n - 1) return 0
      const a = (val(keys[j]) - val(keys[j - 1])) / (keys[j].p - keys[j - 1].p), b = (val(keys[j + 1]) - val(keys[j])) / (keys[j + 1].p - keys[j].p)
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
    }
    const t2 = t * t, t3 = t2 * t
    const y = (2 * t3 - 3 * t2 + 1) * val(A) + (t3 - 2 * t2 + t) * h * slope(i) + (3 * t2 - 2 * t3) * val(B) + (t3 - t2) * h * slope(i + 1)
    out[k] = k === 'alt' ? Math.exp(y) : y
  }
}

// ---------- state ----------
const turn = { lon: 0, lat: 0, vx: 0, vy: 0 }     // the visitor's drag, relative to the current view
const goal = { lon: 12, lat: 8, near: 0 }          // where the site picker is looking
const seen = { lon: 12, lat: 8, near: 0 }
const at = { flight: 0, earth: 0, landing: 0, sites: 0, past: -1 } // past: scroll beyond the top of the picker, in screens
const sunFixed = dir(59, 0)
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), from = new THREE.Matrix4(), to = new THREE.Matrix4(), siteSun = dir(-52, 24)
const frame = (m, lon, lat) => { dir(lon, lat, Z); X.set(Math.cos((lon * Math.PI) / 180), 0, -Math.sin((lon * Math.PI) / 180)); return m.makeBasis(X, Y.crossVectors(Z, X), Z) }
// The Sun stays put while the Moon turns: carry its direction from one camera frame to another.
function sunFrom(lon0, lat0, lon1, lat1, sun) { moon.sun.copy(sun).applyMatrix4(frame(from, lon0, lat0).invert()).applyMatrix4(frame(to, lon1, lat1)) }

function compose() {
  const v = moon.view
  Object.assign(v, { earth: 0, rise: 0, ground: 0, zoom: 1 })
  moon.sun.copy(sunFixed)
  if (at.sites > 0) {
    // The Moon belongs to its section: it fits inside it and scrolls with it, so nothing ever cuts it.
    const t = tall(), w = innerWidth, h = innerHeight, k = h / moon.h
    const size = (t ? Math.min((0.9 * w) / h, 0.5) : Math.min(0.92, (0.58 * w) / h)) * k
    const far = 1 / Math.sin(Math.atan(size * Math.tan(Math.PI / 12))) - 1
    const lat = clamp(seen.lat + turn.lat, -78, 78), lon = seen.lon + turn.lon
    Object.assign(v, { lon, lat, alt: mix(far, t ? 4 : 1.75, seen.near), tilt: 0, az: 0, fov: 30, sx: t ? 0 : 0.2, sy: 0.5 - ((t ? 0.31 : 0.5) - at.past) * k, exposure: 2, land: 0 })
    sunFrom(0, 0, lon, lat, siteSun)
  } else if (at.earth > 0) {
    const e = at.earth
    Object.assign(v, { earth: 1, rise: 0.1 + 0.9 * ease(clamp(e / 0.42)), ground: ease(clamp((e - 0.4) / 0.4)), zoom: mix(1.05, 1, ease(e)), exposure: 0 })
  } else {
    along(at.flight, v)
    const k = 1 - ease(clamp(at.flight / 0.14)), lon = v.lon, lat = v.lat
    v.lon += turn.lon * k; v.lat = clamp(v.lat + turn.lat * k, -80, 80)
    sunFrom(lon, lat, v.lon, v.lat, sunFixed)
    v.land *= k > 0 && (turn.lon || turn.lat) ? 1 - k : 1
  }
  if (moon.globeU) moon.globeU.relief.value = at.sites > 0 ? 1.25 : mix(1.25, 1, clamp(at.flight / 0.15))
}

// ---------- loop: draws only when something moved ----------
let top = 1e9, held = false                       // top: where the picker starts on the page
const shown = [...names, 'earth', 'rise', 'ground', 'zoom'], prev = new Float64Array(shown.length)
let last = 0
function tick(now) {
  if (!moon) return
  const dt = Math.min(50, now - last); last = now
  if (!drag.on) { turn.lon += turn.vx * dt; turn.lat = clamp(turn.lat + turn.vy * dt, -70, 70); const f = calm ? 0 : Math.pow(0.995, dt); turn.vx *= f; turn.vy *= f; if (Math.abs(turn.vx) + Math.abs(turn.vy) < 2e-4) turn.vx = turn.vy = 0 }
  const s = calm ? 1 : 1 - Math.pow(0.996, dt)
  for (const k in goal) { seen[k] += (goal[k] - seen[k]) * s; if (Math.abs(goal[k] - seen[k]) < 1e-3) seen[k] = goal[k] }
  if (!held) at.past = (scrollY - top) / innerHeight
  root.classList.toggle('landed', at.past > -0.98); root.classList.toggle('near', at.sites > 0)
  compose()
  let moved = false
  shown.forEach((k, i) => { if (Math.abs(moon.view[k] - prev[i]) > 1e-5) { moved = true; prev[i] = moon.view[k] } })
  if (moved) moon.dirty = true
  hurry(!moved, moon.view.earth > 0 ? 'earth' : moon.view.land > 0 ? 'land' : 'globe')
  moon.settle(dt)
  if (moon.dirty) { moon.dirty = false; moon.render(); pins() }
}

// ---------- drag and keys ----------
const drag = { on: false, x: 0, y: 0, t: 0 }
for (const el of [$('#drag'), $('#drag2')]) {
  el.addEventListener('pointerdown', (e) => { if (e.button) return; drag.on = true; drag.x = e.clientX; drag.y = e.clientY; drag.t = e.timeStamp; turn.vx = turn.vy = 0; el.setPointerCapture(e.pointerId); root.classList.add('grab') })
  el.addEventListener('pointermove', (e) => {
    if (!drag.on || !moon) return
    const per = (moon.view.alt * moon.view.fov) / innerHeight / 1.1, dx = -(e.clientX - drag.x) * per, dy = e.pointerType === 'touch' ? 0 : (e.clientY - drag.y) * per
    const dt = Math.max(8, e.timeStamp - drag.t)
    turn.lon += dx; turn.lat = clamp(turn.lat + dy, -70, 70); turn.vx = dx / dt; turn.vy = dy / dt
    drag.x = e.clientX; drag.y = e.clientY; drag.t = e.timeStamp
  })
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => { drag.on = false; if (e.timeStamp - drag.t > 80) turn.vx = turn.vy = 0; root.classList.remove('grab') })
}
$('#drag').addEventListener('keydown', (e) => {
  const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]
  if (!d) return
  e.preventDefault()
  gsap.to(turn, { lon: turn.lon + d[0], lat: clamp(turn.lat + d[1], -70, 70), duration: calm ? 0 : 0.5, overwrite: true })
})

// ---------- scroll ----------
let lenis = null
if (!calm) {
  lenis = new Lenis({ lerp: 0.09 })
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add((t) => lenis.raf(t * 1000))
  gsap.ticker.lagSmoothing(0)
}
const says = $$('.flight .say')
const span = [[0.1, 0.255], [0.42, 0.6], [0.67, 0.84], [0.88, 0.99]]
const stops = [0, 0.2, 0.5, 0.78, 1]                 // with reduced motion the flight is a set of stills
function words(p) {
  says.forEach((el, i) => {
    const [s, e] = span[i], o = clamp(Math.min((p - s) / 0.03, (e - p) / 0.03))
    el.style.opacity = o; el.style.visibility = o > 0 ? 'visible' : 'hidden'
  })
}
words(0)
const track = (sel, start, end, fn) => ScrollTrigger.create({ trigger: sel, start, end, onUpdate: (s) => fn(s.progress), onRefresh: (s) => fn(s.progress) })
track('.flight', 'top bottom', 'bottom bottom', (p) => { at.flight = calm ? stops.reduce((x, y) => (Math.abs(y - p) < Math.abs(x - p) ? y : x)) : p; words(p); root.classList.toggle('left', p > 0.02) })
track('.earth', 'top bottom', 'bottom bottom', (p) => { at.earth = calm && p > 0 ? 1 : p; root.classList.toggle('silent', p > 0 && at.landing === 0) })
const walk = $('#walk')
function step(p) {
  const w = walk.offsetWidth, h = walk.offsetHeight, x = Math.max(0, w - innerWidth), y = Math.max(0, h - innerHeight)
  const t = calm ? 0 : ease(clamp((p - 0.4) / 0.55))
  walk.style.transform = `translate3d(${-x * mix(0.3, 0.86, t)}px, ${-y * mix(0, 0.42, t)}px, 0)`
}
track('.landing', 'top bottom', 'bottom bottom', (p) => { at.landing = p; step(p); root.classList.toggle('silent', at.earth > 0 && p === 0) })
gsap.fromTo('.landing .pin', { opacity: 0 }, { opacity: 1, ease: 'none', scrollTrigger: { trigger: '.landing', start: 'top 60%', end: 'top top', scrub: true } })
gsap.fromTo('.step', { opacity: 1 }, { opacity: 0, ease: 'none', immediateRender: false, scrollTrigger: { trigger: '.landing', start: '40% bottom', end: '50% bottom', scrub: true } })
track('.sites', 'top bottom', 'bottom top', (p) => { if (p > 0 !== at.sites > 0) turn.lon = turn.lat = turn.vx = turn.vy = 0; at.sites = p })
if (lenis) $$('a[href^="#"]').forEach((l) => l.addEventListener('click', (e) => { e.preventDefault(); const t = $(l.getAttribute('href')); lenis.scrollTo(t, { immediate: true, force: true }); if (t.id === 'sites') t.focus({ preventScroll: true }) }))

// ---------- landing sites ----------
let site = SITES[0]
const list = $('#list'), pinBox = $('#pins')
SITES.forEach((s) => {
  const l = document.createElement('label')
  l.innerHTML = `<input type="radio" name="site" value="${s.id}"><span>${s.name}</span>`
  list.append(l)
  const b = document.createElement('button')
  b.type = 'button'; b.className = 'pin'; b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); b.textContent = s.name
  b.addEventListener('click', () => choose(s)); s.pin = b; pinBox.append(b)
})
function choose(s) {
  site = s
  list.querySelector(`[value=${s.id}]`).checked = true
  $('#coord').textContent = coords(s); $('#fact').textContent = s.fact
  // Fold the visitor's drag into the current view, then take the short way round.
  seen.lon += turn.lon; seen.lat = clamp(seen.lat + turn.lat, -78, 78); turn.lon = turn.lat = turn.vx = turn.vy = 0
  seen.lon = ((((seen.lon - s.lon + 180) % 360) + 360) % 360) - 180 + s.lon
  goal.lon = s.lon; goal.lat = clamp(s.lat, -72, 72)
}
list.addEventListener('change', (e) => choose(SITES.find((s) => s.id === e.target.value)))
function pins() {
  const on = at.sites > 0
  pinBox.style.visibility = on ? 'visible' : 'hidden'
  if (!on) return
  for (const s of SITES) {
    const p = moon.project(s.lon, s.lat)
    s.pin.style.transform = `translate(${p.x}px, ${p.y}px)`
    s.pin.classList.toggle('flip', p.x + (s.wide ||= s.pin.offsetWidth) + 24 > innerWidth); s.pin.classList.toggle('off', !p.facing); s.pin.classList.toggle('on', s === site)
  }
}
choose(site); Object.assign(seen, goal)

// ---------- ticket ----------
const form = $('#book'), done = $('#done')
function picture() {
  if (!moon?.scene) return
  const c = $('#view'), k = moon.ratio(), w = (c.width = Math.round(c.clientWidth * k)), h = (c.height = Math.round(c.clientHeight * k))
  compose(); moon.render()
  const p = moon.project(site.lon, site.lat), W = canvas.width, H = canvas.height
  const x = clamp(p.x * k - w / 2, 0, W - w), y = clamp(p.y * k - h / 2, 0, H - h)
  c.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h)
}
form.addEventListener('submit', (e) => {
  e.preventDefault()
  const n = $('#name').value.trim()
  $('#err').textContent = n ? '' : 'Write a name first, so the ticket belongs to someone.'
  $('#name').toggleAttribute('aria-invalid', !n)
  if (!n) return $('#name').focus()
  $('#t-name').textContent = n; $('#t-site').textContent = site.name; $('#t-pos').textContent = coords(site)
  goal.near = 1; turn.lon = turn.lat = 0; Object.assign(seen, goal)
  form.hidden = true; done.hidden = false; root.classList.add('ticketed')
  held = true; at.past = 0; picture(); held = false
  if (tall()) { const y = $('#sites').offsetTop; lenis ? lenis.scrollTo(y, { immediate: true, force: true }) : scrollTo(0, y) }
  ScrollTrigger.refresh(); $('#ticket').focus({ preventScroll: true })
  if (!calm) gsap.fromTo('#ticket', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.9, ease: 'power3.inOut', clearProps: 'clipPath' })
})
$('#again').addEventListener('click', () => { goal.near = 0; done.hidden = true; form.hidden = false; root.classList.remove('ticketed'); ScrollTrigger.refresh(); list.querySelector(':checked').focus({ preventScroll: true }) })

// ---------- go ----------
function fit() {
  keys = path()
  // The landing photograph is never enlarged past its own pixels.
  const cover = Math.max(innerWidth, (innerHeight * 3922) / 3882 * 1.01), own = 3922 / devicePixelRatio
  walk.style.width = Math.min(cover, own) + 'px'
  if (moon) moon.resize()
  for (const s of SITES) s.wide = 0
  step(at.landing); top = $('#sites').offsetTop
}
ScrollTrigger.addEventListener('refresh', () => { top = $('#sites').offsetTop })
addEventListener('resize', fit)
walk.addEventListener('load', () => step(at.landing))
fit()
if (moon) {
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); root.classList.add('still') })
  moon.start().then(() => { moon.dirty = true; root.classList.add('lit') }).catch((e) => { console.warn(e.message); root.classList.add('still') })
  gsap.ticker.add((t) => tick(t * 1000))
}
document.fonts.ready.then(() => { root.classList.add('typed'); for (const s of SITES) s.wide = 0; ScrollTrigger.refresh() })
if (import.meta.env.DEV || new URLSearchParams(location.search).has('inspect')) window.__moon = { moon, SITES, choose, at, turn, seen, goal, lenis }
if (moon && new URLSearchParams(location.search).has('fps')) import('./fps.js').then((f) => f.show(moon))
