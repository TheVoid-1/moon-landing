import { ExternalTexture } from 'three'
// Moon maps are single-channel, so they are stored as R8: one byte per pixel on the GPU, the same
// as BC7, with no transcoder to download. Everything goes up in small pieces, only a few per frame
// while the view is moving, so loading never holds up a frame. Pieces for what is on screen go first.
const jobs = []
let waiting = false, resting = true, wanted = 'globe'
export const hurry = (still, kind) => { resting = still; wanted = kind }
export const breathe = () => new Promise((ok) => setTimeout(ok))
function pump() {
  waiting = false
  const until = performance.now() + (resting ? 6 : 4), most = resting ? 12 : 6
  for (let n = 0; jobs.length && n < most && (n === 0 || performance.now() < until); n++) {
    const i = jobs.findIndex((j) => j.kind === wanted)
    jobs.splice(Math.max(0, i), 1)[0].run()
  }
  wait()
}
function wait() { if (jobs.length && !waiting) { waiting = true; requestAnimationFrame(pump) } }
const queue = (kind, fn) => new Promise((ok) => { jobs.push({ kind, run: () => { fn(); ok() } }); wait() })

export async function bitmap(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}

function store(renderer, w, h, inner, outer, kind) {
  const gl = renderer.getContext(), tex = gl.createTexture(), levels = Math.floor(Math.log2(Math.max(w, h))) + 1
  const ext = gl.getExtension('EXT_texture_filter_anisotropic')
  const bind = () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex) }
  bind()
  gl.texStorage2D(gl.TEXTURE_2D, levels, inner, w, h)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w === 2 * h ? gl.REPEAT : gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, renderer.capabilities.getMaxAnisotropy()))
  renderer.resetState()
  return {
    // One strip of a bitmap per job.
    async put(b, x, y) {
      const rows = Math.max(64, Math.floor(524288 / b.width)), all = []
      for (let r = 0; r < b.height; r += rows) all.push(queue(kind, () => {
        bind()
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, r)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y + r, b.width, Math.min(rows, b.height - r), outer, gl.UNSIGNED_BYTE, b)
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
        renderer.resetState()
      }))
      await Promise.all(all)
      b.close()
    },
    // The smaller levels, halved block by block: generateMipmap would do a whole map in one frame.
    async shrink() {
      const N = 1024, from = gl.createFramebuffer(), to = gl.createFramebuffer(), all = []
      for (let l = 1; l < levels; l++) {
        const W = Math.max(1, w >> (l - 1)), H = Math.max(1, h >> (l - 1)), dw = Math.max(1, w >> l), dh = Math.max(1, h >> l)
        for (let y = 0; y < dh; y += N) for (let x = 0; x < dw; x += N) all.push(queue(kind, () => {
          const x1 = Math.min(dw, x + N), y1 = Math.min(dh, y + N)
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, l - 1)
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, l)
          gl.disable(gl.SCISSOR_TEST)
          gl.blitFramebuffer(x * 2, y * 2, x1 === dw ? W : x1 * 2, y1 === dh ? H : y1 * 2, x, y, x1, y1, gl.COLOR_BUFFER_BIT, gl.LINEAR)
          renderer.resetState()
        }))
      }
      await Promise.all(all)
      gl.deleteFramebuffer(from); gl.deleteFramebuffer(to)
      return new ExternalTexture(tex)
    }
  }
}

export async function tiled(renderer, { path, w, h, tw, th, kind }) {
  const gl = renderer.getContext(), map = store(renderer, w, h, gl.R8, gl.RED, kind), list = []
  for (let y = 0; y < h / th; y++) for (let x = 0; x < w / tw; x++) list.push([x, y])
  const next = async () => { for (let t; (t = list.shift());) await map.put(await bitmap(`${path}${t[0]}-${t[1]}.webp`), t[0] * tw, t[1] * th) }
  await Promise.all([next(), next(), next()])
  return map.shrink()
}

export async function whole(renderer, url) {
  const gl = renderer.getContext(), b = await bitmap(url), map = store(renderer, b.width, b.height, gl.RGBA8, gl.RGBA, 'earth')
  await map.put(b, 0, 0)
  return map.shrink()
}
