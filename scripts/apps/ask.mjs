// Asks the page inside the app on an attached Android phone or emulator how it is drawing: the graphics
// chip, its limits, any shader that failed, which pictures reached the chip, and what is dark. Trial builds only.
//   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid> && node scripts/apps/ask.mjs
const list = await (await fetch('http://127.0.0.1:9222/json')).json(), page = list.find((q) => q.type === 'page'), ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let n = 0; const ask = (f) => new Promise((ok) => { const id = ++n; ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === id) ok(d.result?.result?.value ?? d); }); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(${f})()`, returnByValue: true, awaitPromise: true } })); });
const say = (l, v) => console.log(l, JSON.stringify(v));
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
// The city drawn four ways, and each thing in it alone.
say('drawn', await ask(() => {
  const e = window.__ride, r = e.renderer, gl = r.getContext(), cam = e.camera ?? e.cam, live = e.picture.stage(r), RT = live.constructor, out = {}, W = 128, H = 128;
  const lit = (t) => { const b = new Uint16Array(W * H * 4); r.readRenderTargetPixels(t, 0, 0, W, H, b); let n = 0, top = 0; const f = (h) => ((h & 0x7c00) === 0x7c00 ? Infinity : (h & 0x7fff) === 0 ? 0 : 2 ** (((h >> 10) & 31) - 15) * (1 + (h & 1023) / 1024)); for (let i = 0; i < b.length; i += 4) { const v = Math.max(f(b[i]), f(b[i + 1]), f(b[i + 2])); if (v > 0) n++; top = Math.max(top, v); } return `${((100 * n) / (W * H)).toFixed(0)}% lit, top ${top.toPrecision(3)}, error ${gl.getError()}`; };
  const make = (samples, depth) => { const t = new RT(W, H, { type: live.texture.type, samples, depthBuffer: true }); if (depth && live.depthTexture) { const D = live.depthTexture.constructor; t.depthTexture = new D(W, H, live.depthTexture.type); } return t; }, draw = (t) => { cam.layers.set(0); r.setRenderTarget(t); r.render(e.scene, cam); r.setRenderTarget(null); cam.layers.enableAll(); };
  for (const [l, s, d] of [['as the app does', 4, true], ['4 samples, no depth picture', 4, false], ['1 sample', 0, true], ['1 sample, no depth picture', 0, false]]) { const t = make(s, d); draw(t); out[l] = lit(t); t.dispose(); }
  const t = make(0, false), all = []; e.scene.traverse((o) => { if (o.isMesh && o.visible && o.layers.test(new o.layers.constructor())) all.push(o); }); const vis = all.map((o) => o.visible); all.forEach((o) => { o.visible = false; }); let k = 0; for (const o of all.slice(0, 24)) { o.visible = true; draw(t); const m = [].concat(o.material)[0]; out[`${k++} only ${o.name || o.type} ${o.geometry.index?.count ?? o.geometry.attributes.position?.count} ${m.type} ${m.name}`] = lit(t); o.visible = false; } all.forEach((o, i) => { o.visible = vis[i]; }); t.dispose(); e.picture.stale(); return out;
}));
ws.close();
