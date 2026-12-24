// Opened with ?fps=1: real numbers from a visitor's own graphics card.
export function show(moon) {
  const el = document.createElement('p'), gl = moon.renderer.getContext()
  el.id = 'fps'
  el.setAttribute('aria-hidden', 'true')
  document.body.append(el)
  const info = gl.getExtension('WEBGL_debug_renderer_info'), gpu = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
  const draw = moon.render
  let drew = false, was = false, last = 0, all = [], text = 0, line = 'Scroll to measure'
  moon.render = function () { draw.call(moon); drew = true }
  const loop = (now) => {
    // Only the time between two frames that were both drawn says anything: a still view is not redrawn.
    if (drew && was) { all.push(now - last); if (all.length > 120) all.shift() }
    was = drew; drew = false; last = now
    if (now - text > 400) {
      text = now
      if (all.length > 10) { const s = [...all].sort((a, b) => a - b), avg = s.reduce((a, b) => a + b) / s.length; line = `${avg.toFixed(1)} ms per frame while moving (${Math.round(1000 / avg)} fps), slowest ${s.at(-1).toFixed(0)} ms` }
      const c = moon.canvas, k = moon.ratio()
      el.innerText = `${line}\n${c.width} × ${c.height}, ${+k.toFixed(2)} of ${+devicePixelRatio.toFixed(2)} pixels per point, detail: ${moon.tier}${moon.ready.all ? '' : ', loading'}\n${gpu}`
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
