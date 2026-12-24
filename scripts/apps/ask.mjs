// Asks the page inside the app on an attached Android phone or emulator how it is drawing: the graphics
// chip, its limits, any shader that failed, which pictures reached the chip, and what is dark. Trial builds only.
//   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid> && node scripts/apps/ask.mjs
const list = await (await fetch('http://127.0.0.1:9222/json')).json(), page = list.find((q) => q.type === 'page'), ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let n = 0; const ask = (f) => new Promise((ok) => { const id = ++n; ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === id) ok(d.result?.result?.value ?? d); }); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(${f})()`, returnByValue: true, awaitPromise: true } })); });
const say = (l, v) => console.log(l, JSON.stringify(v));
// ask.mjs press "<words>" presses the button that says so, and stops there.
if (process.argv[2] === 'press') { say('pressed', await ask(`() => { const b = [...document.querySelectorAll('button')].find((q) => new RegExp('^(?:${process.argv[3]})$').test(q.textContent)); b?.click(); return b?.textContent ?? 'no such button'; }`)); ws.close(); process.exit(0); }
say('chip', await ask(() => {
  const e = window.__ride; if (!e) return 'no engine'; const r = e.renderer, gl = r.getContext(), q = gl.getExtension('WEBGL_debug_renderer_info'), p = (n) => gl.getParameter(gl[n]);
  return { agent: navigator.userAgent, chip: q && gl.getParameter(q.UNMASKED_RENDERER_WEBGL), units: p('MAX_TEXTURE_IMAGE_UNITS'), size: p('MAX_TEXTURE_SIZE'), fragUniforms: p('MAX_FRAGMENT_UNIFORM_VECTORS'), samples: p('MAX_SAMPLES'), float: !!gl.getExtension('EXT_color_buffer_float'), lost: gl.isContextLost(), error: gl.getError(), window: [innerWidth, innerHeight, devicePixelRatio], probe: e.probe(), exposure: r.toneMappingExposure,
    failed: (r.info.programs ?? []).filter((g) => !gl.getProgramParameter(g.program, gl.LINK_STATUS)).map((g) => ({ name: g.name, log: gl.getProgramInfoLog(g.program), f: gl.getShaderInfoLog(g.fragmentShader)?.slice(0, 600) })) };
}));
// Every picture a material uses, read back from the chip: its size and its brightest value.
say('pictures', await ask(() => {
  const e = window.__ride, r = e.renderer, gl = r.getContext(), seen = new Map(), out = {}; e.scene.traverse((o) => { for (const m of [].concat(o.material ?? [])) { const u = r.properties.get(m).uniforms ?? m.uniforms ?? {}; for (const k in u) { const t = u[k]?.value; if (t?.isTexture && !seen.has(t)) seen.set(t, k); } } });
  const was = gl.getParameter(gl.FRAMEBUFFER_BINDING), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  for (const [t, k] of seen) { const w = r.properties.get(t).__webglTexture, im = t.image ?? t.source?.data; if (!w) { out[k] = 'not on the chip'; continue; } if (t.isCubeTexture || t.isRenderTargetTexture || t.isDepthTexture) { out[k] = 'target'; continue; }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, w, 0); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { out[k] = 'cannot be read'; continue; }
    const W = im?.width ?? 1, H = im?.height ?? 1, b = new Uint8Array(4), top = [0, 0, 0, 0]; for (let i = 0; i < 60; i++) { gl.readPixels(Math.floor(((i * 0.618) % 1) * W), Math.floor(((i * 0.414) % 1) * H), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); for (let c = 0; c < 4; c++) top[c] = Math.max(top[c], b[c]); } out[k] = `${W}x${H} ${im?.constructor?.name} ${top}`; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.deleteFramebuffer(fb); r.resetState(); out.error = gl.getError(); return out;
}));
// The city drawn small, step by step, each answer on its own line because a simulated chip is slow: a plain
// clear, flat red instead of every material, then the real thing with and without smoothing, then each part alone.
say('ready to draw', await ask(() => {
  window.requestAnimationFrame = () => 0; const e = window.__ride, r = e.renderer, gl = r.getContext(), cam = e.camera ?? e.cam, live = e.picture.stage(r), RT = live.constructor, W = 64, H = 64, SM = e.picture.put.constructor;
  const f = (h) => ((h & 0x7c00) === 0x7c00 ? NaN : (h & 0x7fff) === 0 ? 0 : 2 ** (((h >> 10) & 31) - 15) * (1 + (h & 1023) / 1024));
  const lit = (t) => { const b = new Uint16Array(W * H * 4); r.readRenderTargetPixels(t, 0, 0, W, H, b); let n = 0, bad = 0, top = 0; for (let i = 0; i < b.length; i += 4) { const v = [f(b[i]), f(b[i + 1]), f(b[i + 2])]; if (v.some(Number.isNaN)) bad++; else { const m = Math.max(...v); if (m > 0) n++; top = Math.max(top, m); } } return `${((100 * n) / (W * H)).toFixed(0)}% lit, ${((100 * bad) / (W * H)).toFixed(0)}% not a number, top ${top.toPrecision(3)}, error ${gl.getError()}`; };
  const make = (samples, depth) => { const t = new RT(W, H, { type: live.texture.type, samples, depthBuffer: true }); if (depth && live.depthTexture) { const D = live.depthTexture.constructor; t.depthTexture = new D(W, H, live.depthTexture.type); } return t; }, all = []; e.scene.traverse((o) => { if (o.isMesh && o.visible && o.layers.test(new o.layers.constructor())) all.push(o); });
  const draw = (t, only) => { const a = performance.now(), vis = all.map((o) => o.visible); if (only) all.forEach((o) => { o.visible = o === only; }); cam.layers.set(0); r.setRenderTarget(t); r.render(e.scene, cam); r.setRenderTarget(null); cam.layers.enableAll(); all.forEach((o, i) => { o.visible = vis[i]; }); return `${lit(t)}, ${Math.round(performance.now() - a)} ms`; };
  const size = (o) => (o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0) * (o.count ?? 1), big = [...all].sort((a, b) => size(b) - size(a));
  window.__try = { clear() { const t = make(0, false), was = e.scene.background; r.setRenderTarget(t); gl.clearColor(1, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); r.resetState(); r.setRenderTarget(null); e.scene.background = was; return lit(t); }, red() { const t = make(0, false); e.scene.overrideMaterial = new SM({ vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); }' }); const o = draw(t); e.scene.overrideMaterial = null; return o; }, city: (s, d) => draw(make(s, d)), one: (i) => { const o = big[i]; return o ? `${o.name || o.type} ${size(o)} ${[].concat(o.material)[0].type}: ${draw(make(0, false), o)}` : ''; }, n: all.length };
  return all.length;
}));
say('clear', await ask(() => window.__try.clear())); say('flat red', await ask(() => window.__try.red()));
say('city, 1 sample', await ask(() => window.__try.city(0, false))); say('city, 1 sample, depth picture', await ask(() => window.__try.city(0, true))); say('city, 4 samples, depth picture', await ask(() => window.__try.city(4, true)));
for (let i = 0; i < 12; i++) { const v = await ask(`() => window.__try.one(${i})`); if (!v) break; say(`part ${i}`, v); }
ws.close();
