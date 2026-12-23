import * as THREE from 'three'
import { tiled, bitmap } from './tiles.js'

const D = Math.PI / 180
const BASE = '/moon/'
// Unit vector for a lunar longitude and latitude. +Y is north, +Z points at 0, 0.
export const dir = (lon, lat, v = new THREE.Vector3()) =>
  v.set(Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D), Math.cos(lat * D) * Math.cos(lon * D))

const TONE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 develop(vec3 c) {                       // film-like shoulder, sRGB, half a level of dither
    c = 1.0 - exp(-c * exposure);
    c = mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    return c + (hash(gl_FragCoord.xy) - 0.5) / 255.0 * step(0.002, c.g);
  }
  float gloss(vec3 n, vec3 v, vec3 s) {        // Lommel-Seeliger: the Moon does not darken at the limb
    return 1.6 / max(max(dot(n, s), 0.0) + max(dot(n, v), 0.0), 0.32);
  }`

const VERT = `
  attribute vec2 geo; varying vec2 vGeo; varying vec3 vPos;
  void main() { vGeo = geo; vPos = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`

const GLOBE = `
  precision highp float;
  varying vec2 vGeo; varying vec3 vPos;
  uniform sampler2D mA, mX, mY, fA, fX, fY, tint;
  uniform float useFace, exposure, relief; uniform vec4 face; uniform vec3 sun, eye;
  ${TONE}
  float un(float e) { e = e * 2.0 - 1.0; return sign(e) * e * e; }
  void main() {
    vec2 uv = vec2(vGeo.x / 360.0 + 0.5, 0.5 - vGeo.y / 180.0);
    vec2 fu = vec2((vGeo.x - face.x) / (face.z - face.x), (face.w - vGeo.y) / (face.w - face.y));
    vec3 g = vec3(texture2D(mA, uv).r, texture2D(mX, uv).r, texture2D(mY, uv).r);
    vec3 h = vec3(texture2D(fA, fu).r, texture2D(fX, fu).r, texture2D(fY, fu).r);
    vec2 e = smoothstep(vec2(0.0), vec2(0.03), fu) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - fu);
    g = mix(g, h, e.x * e.y * useFace);
    vec3 up = normalize(vPos), east = normalize(vec3(up.z, 0.0, -up.x)), north = cross(up, east);
    vec2 s = vec2(un(g.y), un(g.z)) * relief;
    vec3 n = normalize(up * sqrt(max(1.0 - dot(s, s), 0.05)) + east * s.x + north * s.y);
    float mu = max(dot(n, sun), 0.0) * smoothstep(-0.07, 0.03, dot(up, sun));
    vec3 t = texture2D(tint, uv).rgb; t /= max(dot(t, vec3(0.2126, 0.7152, 0.0722)), 0.02);
    vec3 c = pow(g.x, 2.2) * t * mu * gloss(up, normalize(eye - vPos), sun);
    gl_FragColor = vec4(develop(c), 1.0);
  }`

const LAND = `
  precision highp float;
  varying vec2 vGeo; varying vec3 vPos;
  uniform sampler2D far, near, tint;
  uniform float useNear, exposure, gain, fade; uniform vec4 fbox, nbox; uniform vec3 sun, eye;
  ${TONE}
  vec2 inbox(vec4 b) { return vec2((vGeo.x - b.x) / (b.z - b.x), (b.w - vGeo.y) / (b.w - b.y)); }
  float edge(vec2 p, vec2 w) { vec2 e = smoothstep(vec2(0.0), w, p) * smoothstep(vec2(0.0), w, 1.0 - p); return e.x * e.y; }
  void main() {
    vec2 a = inbox(fbox), b = inbox(nbox);
    float v = texture2D(far, a).r, w = texture2D(near, b).r;
    v = mix(v, w, edge(b, vec2(0.02, 0.04)) * useNear);
    vec3 up = normalize(vPos);
    vec2 uv = vec2(vGeo.x / 360.0 + 0.5, 0.5 - vGeo.y / 180.0);
    vec3 t = texture2D(tint, uv).rgb; t /= max(dot(t, vec3(0.2126, 0.7152, 0.0722)), 0.02);
    vec3 c = v * v / gain * t * gloss(up, normalize(eye - vPos), sun);
    gl_FragColor = vec4(develop(c), edge(a, vec2(0.1, 0.1)) * fade);
  }`

// The photograph, shown behind a dark edge shaped like its own horizon.
const EARTH = `
  precision highp float;
  varying vec2 vUv; uniform sampler2D map; uniform vec2 size; uniform vec4 crop; uniform float rise, ground;
  float horizon(float x) { return ((((0.034572 * x + 0.000618) * x - 0.072738) * x + 0.364786) * x - 0.199005) * x + 0.562299; }
  void main() {
    vec2 p = crop.xy + vUv * crop.zw;
    vec3 c = texture2D(map, p).rgb;
    c = max(c - vec3(0.010, 0.011, 0.020), 0.0) * 1.02;
    float d = p.y - horizon(p.x), px = 1.5 * crop.w / size.y;
    float sky = 1.0 - smoothstep(-px, px, d + (1.0 - rise) * 0.085);
    float light = smoothstep(0.0, 1.0, ground * 1.7 - max(d, 0.0) * 1.5);
    float land = smoothstep(-0.012, 0.004, d);
    float seen = mix(sky, max(sky, light), land) * mix(1.0, light, land);
    if (rise >= 0.999) seen = mix(1.0, light, land);
    gl_FragColor = vec4(c * seen * smoothstep(0.0, 0.05, rise), 1.0);
  }`

function gridGeometry(lons, lats, heights, stride, R) {
  const pick = (a) => a.map((v, i) => i).filter((i) => i % stride === 0 || i === a.length - 1)
  const li = pick(lons), la = pick(lats), w = li.length, h = la.length
  const pos = new Float32Array(w * h * 3), geo = new Float32Array(w * h * 2), v = new THREE.Vector3()
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const lon = lons[li[i]], lat = lats[la[j]]
    dir(lon, lat, v).multiplyScalar(1 + (heights ? heights[la[j] * lons.length + li[i]] : 0) / 1000 / R)
    pos.set([v.x, v.y, v.z], k * 3); geo.set([lon, lat], k * 2)
  }
  const idx = new Uint32Array((w - 1) * (h - 1) * 6), up = lats[la[1]] > lats[la[0]]
  for (let j = 0, k = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i, b = a + 1, c = a + w, d = c + 1
    if (up) idx.set([a, b, d, a, d, c], k); else idx.set([a, d, b, a, c, d], k)
    k += 6
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('geo', new THREE.BufferAttribute(geo, 2))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  return g
}

export class Moon {
  constructor(canvas) {
    this.canvas = canvas
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }))
    r.setClearColor(0x000000, 1)
    r.autoClear = false
    r.outputColorSpace = THREE.LinearSRGBColorSpace // shaders write display values themselves
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.004, 12)
    this.sun = dir(59, 0)
    this.view = { lon: -10, lat: 2, alt: 2.15, tilt: 0, az: 0, fov: 30, sx: 0, sy: 0, exposure: 4, land: 0, earth: 0, rise: 0, ground: 0, zoom: 1 }
    this.scale = 1
    this.dirty = true
    this.slow = 0
    this.ready = {}
    const px = Math.max(screen.width, screen.height) * devicePixelRatio, max = r.capabilities.maxTextureSize
    const phone = Math.min(screen.width, screen.height) < 600
    const mem = navigator.deviceMemory || 8
    this.tier = phone || max < 8192 || mem < 4 ? 'light' : px > 2600 && max >= 16384 && mem >= 8 ? 'full' : 'middle'
    const force = new URLSearchParams(location.search).get('detail')
    if (['light', 'middle', 'full'].includes(force)) this.tier = force
    document.documentElement.dataset.detail = this.tier
  }
  async start() {
    const r = this.renderer, get = (dirn, c, w, h, tw, th) => tiled(r, { path: `${BASE}${dirn}/${c}`, w, h, tw, th })
    const set = (d, w, tw, th) => Promise.all(['a', 'x', 'y'].map((c) => get(d, c, w, w / 2, tw, th)))
    const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true
    const tintP = bitmap(`${BASE}tint.webp`), mfP = fetch(`${BASE}manifest.json`).then((q) => q.json())
    const [first, tb, mf] = await Promise.all([set('g2', 2048, 2048, 1024), tintP, mfP])
    this.mf = mf
    const tint = new THREE.Texture(tb); tint.flipY = false; tint.wrapS = THREE.RepeatWrapping; tint.needsUpdate = true
    const box = (b) => new THREE.Vector4(b.lon0, b.lat0, b.lon1, b.lat1)
    const shared = { sun: { value: this.sun }, eye: { value: this.camera.position }, exposure: { value: 4 }, tint: { value: tint } }
    this.globeU = { ...shared, mA: { value: first[0] }, mX: { value: first[1] }, mY: { value: first[2] }, fA: { value: black }, fX: { value: black }, fY: { value: black }, useFace: { value: 0 }, relief: { value: 1.25 }, face: { value: box(mf.face) } }
    const lons = Array.from({ length: 1025 }, (_, i) => -180 + (i * 360) / 1024), lats = Array.from({ length: 513 }, (_, j) => 90 - (j * 180) / 512)
    const gs = this.tier === 'light' ? 4 : 2
    this.globe = new THREE.Mesh(gridGeometry(lons, lats, null, 4, mf.radius), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: GLOBE, uniforms: this.globeU, depthWrite: false, depthTest: false }))
    this.globe.frustumCulled = false
    this.scene = new THREE.Scene(); this.scene.add(this.globe)
    this.ready.first = true; this.dirty = true
    this.rest(set, get, lons, lats, gs, black, shared, box)
  }
  async rest(set, get, lons, lats, gs, black, shared, box) {
    const { mf, tier } = this, U = this.globeU
    const swap = (keys, tex) => keys.forEach((k, i) => { const old = U[k].value; U[k].value = tex[i]; if (old.sourceTexture) this.renderer.getContext().deleteTexture(old.sourceTexture) })
    const ints = async (f) => new Int16Array(await (await fetch(BASE + f)).arrayBuffer())
    const load = async (what, fn) => { try { await fn() } catch (e) { console.warn('Moon detail not loaded:', what, e.message) } this.ready[what] = true; this.dirty = true }
    await load('shape', async () => { const g = gridGeometry(lons, lats, await ints('globe.bin'), gs, mf.radius); this.globe.geometry.dispose(); this.globe.geometry = g })
    await load('globe', async () => swap(['mA', 'mX', 'mY'], tier === 'light' ? await set('g4', 4096, 2048, 2048) : await set('g8', 8192, 2048, 2048)))
    await load('land', async () => {
      const fs = tier === 'light' ? 2 : 1, f = mf.far, w = (f.lon1 - f.lon0) * f.ppd, h = (f.lat1 - f.lat0) * f.ppd
      const [far, hs] = await Promise.all([get(`far${fs}`, 'l', w / fs, h / fs, f.tw / fs, fs === 1 ? f.th : f.th), ints('corridor.bin')])
      this.landU = { ...shared, far: { value: far }, near: { value: black }, useNear: { value: 0 }, gain: { value: mf.gain }, fade: { value: 0 }, fbox: { value: box(mf.far) }, nbox: { value: box(mf.near) } }
      this.land = new THREE.Mesh(gridGeometry(mf.lons, mf.lats, hs, tier === 'full' ? 1 : 2, mf.radius), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: LAND, uniforms: this.landU, transparent: true }))
      this.land.frustumCulled = false; this.land.renderOrder = 1; this.scene.add(this.land)
    })
    await load('near', async () => {
      const ns = tier === 'full' ? 1 : tier === 'middle' ? 2 : 4, n = mf.near
      this.landU.near.value = await get(`near${ns}`, 'l', ((n.lon1 - n.lon0) * n.ppd) / ns, ((n.lat1 - n.lat0) * n.ppd) / ns, n.tw, n.th)
      this.landU.useNear.value = 1
    })
    await load('earth', () => this.loadEarth())
    if (tier === 'full') await load('face', async () => {
      const f = mf.face, w = (f.lon1 - f.lon0) * f.ppd, h = (f.lat1 - f.lat0) * f.ppd
      const t = await Promise.all(['a', 'x', 'y'].map((c) => get('face', c, w, h, f.tw, f.th)))
      ;['fA', 'fX', 'fY'].forEach((k, i) => { U[k].value = t[i] }); U.useFace.value = 1
    })
    this.ready.all = true
  }
  async loadEarth() {
    const need = Math.max(innerWidth, innerHeight * 1.5) * devicePixelRatio * 1.06, max = this.renderer.capabilities.maxTextureSize
    const w = [1600, 2560, 3840, 5568].filter((x) => x <= max && (this.tier !== 'light' || x <= 3840)).find((x, i, a) => x >= need || i === a.length - 1)
    const t = new THREE.Texture(await bitmap(`/photo/earthset-${w}.webp`))
    t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true
    this.earthU = { map: { value: t }, size: { value: new THREE.Vector2() }, crop: { value: new THREE.Vector4() }, rise: { value: 0 }, ground: { value: 0 } }
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.earthU, depthTest: false, depthWrite: false, fragmentShader: EARTH, vertexShader: 'varying vec2 vUv; void main() { vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }' }))
    quad.frustumCulled = false
    this.earthScene = new THREE.Scene(); this.earthScene.add(quad)
    this.renderer.initTexture(t)
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight
    this.renderer.setPixelRatio(devicePixelRatio * this.scale)
    this.renderer.setSize(w, h, false)
    this.w = w; this.h = h; this.dirty = true
  }
  place() {
    const v = this.view, c = this.camera
    const up = dir(v.lon, v.lat), east = new THREE.Vector3(Math.cos(v.lon * D), 0, -Math.sin(v.lon * D)), north = new THREE.Vector3().crossVectors(up, east)
    const ahead = north.multiplyScalar(Math.cos(v.az * D)).addScaledVector(east, Math.sin(v.az * D))
    const look = up.clone().multiplyScalar(-Math.cos(v.tilt * D)).addScaledVector(ahead, Math.sin(v.tilt * D))
    const top = up.clone().multiplyScalar(Math.sin(v.tilt * D)).addScaledVector(ahead, Math.cos(v.tilt * D))
    c.position.copy(up).multiplyScalar(1 + v.alt)
    c.up.copy(top)
    c.lookAt(c.position.clone().add(look))
    c.fov = v.fov; c.aspect = this.w / this.h
    c.near = Math.max(0.004, v.alt * 0.12); c.far = v.alt + 2.2
    c.updateProjectionMatrix()
    c.projectionMatrix.elements[8] -= v.sx * 2
    c.projectionMatrix.elements[9] -= v.sy * 2
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    c.updateMatrixWorld()
  }
  // Screen position of a surface point, and whether it faces the camera.
  project(lon, lat) {
    const p = dir(lon, lat), facing = p.dot(this.camera.position) > 1.02
    p.project(this.camera)
    return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h, facing }
  }
  render() {
    if (!this.scene) return
    const v = this.view, r = this.renderer
    this.place()
    r.clear()
    if (v.earth > 0 && this.earthU) {
      const u = this.earthU, img = 1.5, a = this.w / this.h, W = a > img ? 1 : a / img, H = a > img ? img / a : 1, z = 1 / v.zoom
      const cx = Math.min(Math.max(0.476, (W * z) / 2), 1 - (W * z) / 2), cy = Math.min(Math.max(0.53, (H * z) / 2), 1 - (H * z) / 2)
      u.crop.value.set(cx - (W * z) / 2, cy - (H * z) / 2, W * z, H * z)
      u.size.value.set(r.domElement.width, r.domElement.height); u.rise.value = v.rise; u.ground.value = v.ground
      r.render(this.earthScene, this.camera)
    } else if (v.exposure > 0.001) {
      this.globeU.exposure.value = v.exposure
      if (this.land) { this.land.visible = v.land > 0.001; this.landU.fade.value = v.land }
      r.render(this.scene, this.camera)
    }
  }
}
