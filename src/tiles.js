import { ExternalTexture } from 'three'
// Moon maps are single-channel, so they are stored as R8: one byte per pixel on the GPU, the same
// as BC7, with no transcoder to download. Tiles go up one at a time to avoid long stalls.
const jobs = []
let busy = false
function pump() {
  if (busy) return
  const j = jobs.shift()
  if (!j) return
  busy = true
  j()
  setTimeout(() => { busy = false; pump() }, 16)
}
export async function bitmap(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}
export function tiled(renderer, { path, w, h, tw, th }) {
  const gl = renderer.getContext()
  const tex = gl.createTexture()
  const ext = gl.getExtension('EXT_texture_filter_anisotropic')
  const bind = () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex) }
  bind()
  gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.R8, w, h)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w === 2 * h ? gl.REPEAT : gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, renderer.capabilities.getMaxAnisotropy()))
  renderer.resetState()
  const list = []
  for (let y = 0; y < h / th; y++) for (let x = 0; x < w / tw; x++) list.push([x, y])
  const queue = (fn) => new Promise((ok) => { jobs.push(() => { fn(); ok() }); pump() })
  const next = async () => {
    for (let t; (t = list.shift());) {
      const b = await bitmap(`${path}${t[0]}-${t[1]}.webp`)
      await queue(() => {
        bind()
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, t[0] * tw, t[1] * th, gl.RED, gl.UNSIGNED_BYTE, b)
        b.close()
        renderer.resetState()
      })
    }
  }
  return Promise.all([next(), next(), next()])
    .then(() => queue(() => { bind(); gl.generateMipmap(gl.TEXTURE_2D); renderer.resetState() }))
    .then(() => new ExternalTexture(tex))
}
