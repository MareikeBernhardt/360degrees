/* ==========================================================
   Screen 17: Abschluss
   Eine große Erdkugel (Graustufen-Erdbild wie in Screen 4) steigt von unten ins Bild und dreht sich von selbst.
   Alle gespeicherten Orte leuchten als Punkte in den Jahresfarben, "mein Ort" als Ring. Darüber steht das 360° mit dem Ring um die Null.
   "Neuer Ort" spult zurück zu Screen 2 (dort kann man wieder einen Ort ziehen), "Zum Anfang" ganz nach oben.
   Die Kugel wird mit WebGL gezeichnet (flüssig bei jeder Größe), die Punkte liegen als Canvas darüber.
   T360.finale.update(m16, time) kommt von main.js: m16 = Karte -> Abschluss (0..1)
   Einstellung: ROT_SPEED (Grad pro Sekunde). Die Kugel wird so geneigt, dass "mein Ort" im sichtbaren Teil liegt.
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#searches'), root = $('#finale'), gl = $('#fiGl'), pins = $('#fiPins'), glow = $('#fiGlow'), textEl = $('#fiText'), PL = T.places;
  if (!root || !gl || !pins || !sec || !PL) return;
  const ROT_SPEED = 7;                                  // Grad pro Sekunde (die Neigung der Kugel richtet sich nach der Lage von "mein Ort")
  const RAD = Math.PI / 180;
  const pctx = pins.getContext('2d');
  const COL = { 2026: [251, 101, 75], 2025: [153, 157, 199], 2024: [217, 217, 217], 0: [138, 143, 194] };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const btnNew = $('#fiNew'), btnTop = $('#fiTop');

  /* ---------- Logo: Ring um die 0 ---------- */
  const logoT = $('#fiT'), ringB = $('#fiRingB'), ringF = $('#fiRingF'), ringH = $('#fiRingH'), ringG = document.querySelectorAll('#fiLogo .fi-tr');
  function placeRing() {
    if (!logoT || !logoT.getNumberOfChars) return;
    const ext = logoT.getExtentOfChar(2), fs = parseFloat(logoT.getAttribute('font-size')), baseY = parseFloat(logoT.getAttribute('y'));
    const cx = ext.x + ext.width / 2, cy = baseY - fs * 0.36, R = ext.width * 0.58, r = R * 0.4;
    const front = `M ${-R} 0 A ${R} ${r} 0 0 0 ${R} 0`, back = `M ${R} 0 A ${R} ${r} 0 0 0 ${-R} 0`;
    [ringF, ringH].forEach((p) => p.setAttribute('d', front)); ringB.setAttribute('d', back);
    ringG.forEach((g) => g.setAttribute('transform', `translate(${cx} ${cy}) rotate(-28)`));
  }
  const fontsReady = document.fonts && document.fonts.load ? document.fonts.load('190px "Bruno Ace"').catch(() => {}) : Promise.resolve();
  fontsReady.then(() => requestAnimationFrame(placeRing));
  window.addEventListener('resize', () => requestAnimationFrame(placeRing));

  /* ---------- Zurückspulen ---------- */
  let rewinding = false;
  function rewind(toScreenY) {
    if (rewinding) return; const y0 = window.scrollY, y1 = Math.max(0, toScreenY);
    if (reduce) { window.scrollTo(0, y1); return; }
    rewinding = true; const dur = Math.min(3200, 1100 + Math.abs(y1 - y0) / window.innerHeight * 90), t0 = performance.now();
    (function step(t) {
      const k = clamp((t - t0) / dur); window.scrollTo(0, y0 + (y1 - y0) * ease(k));
      if (k < 1) requestAnimationFrame(step); else rewinding = false;
    })(t0);
  }
  btnNew.addEventListener('click', () => rewind(2.6 * window.innerHeight));         // Screen 2: wieder einen Ort ziehen
  btnTop.addEventListener('click', () => rewind(0));

  /* ---------- WebGL ---------- */
  let ok = false, prog = null, U = {}, texReady = false, glCtx = null;
  const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
  const FS = `precision highp float;
uniform vec3 uC; uniform vec2 uLL; uniform sampler2D uTex;
void main(){
  vec2 d = (gl_FragCoord.xy - uC.xy) / uC.z; float u = d.x, v = d.y, r2 = u*u + v*v;
  if (r2 >= 1.0) discard;
  float z = sqrt(1.0 - r2), sl = sin(uLL.x), cl = cos(uLL.x);
  float lat = asin(clamp(z*sl + v*cl, -1.0, 1.0)), lon = uLL.y + atan(u, z*cl - v*sl);
  vec2 uv = vec2(lon / 6.2831853 + 0.5, 0.5 - lat / 3.1415927);
  float g = texture2D(uTex, uv).r;
  float lam = max(0.0, u * -0.42 + v * 0.5 + z * 0.76), limb = 0.28 + 0.72 * sqrt(z);
  float sh = g * (0.38 + 0.62 * lam) * limb * 1.18;
  vec3 c = vec3(sh * 0.98, sh * 0.98, sh);
  c += vec3(0.55, 0.57, 0.8) * pow(1.0 - z, 3.0) * 0.22;
  float edge = clamp((1.0 - sqrt(r2)) * uC.z, 0.0, 1.0);
  gl_FragColor = vec4(c * edge, edge);
}`;
  function initGL() {
    if (glCtx !== null) return ok; glCtx = gl.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false }) || gl.getContext('experimental-webgl');
    if (!glCtx) { ok = false; return false; }
    const g = glCtx, sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); return o; };
    prog = g.createProgram(); g.attachShader(prog, sh(g.VERTEX_SHADER, VS)); g.attachShader(prog, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) { ok = false; return false; }
    g.useProgram(prog);
    const buf = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, buf); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const loc = g.getAttribLocation(prog, 'p'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
    U = { c: g.getUniformLocation(prog, 'uC'), ll: g.getUniformLocation(prog, 'uLL'), tex: g.getUniformLocation(prog, 'uTex') };
    const img = new Image();
    img.onload = () => {
      const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.uniform1i(U.tex, 0); texReady = true;
    };
    img.src = 'assets/earth-gray.jpg';
    ok = true; return true;
  }

  /* ---------- Punkte (Sprites) ---------- */
  const sprites = {};
  function sprite(c) {
    const k = c.join(','); if (sprites[k]) return sprites[k];
    const s = 48, cv = document.createElement('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d');
    const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, rgba(c, 0.95)); g.addColorStop(0.22, rgba(c, 0.8)); g.addColorStop(0.3, rgba(c, 0.35)); g.addColorStop(1, rgba(c, 0));
    x.fillStyle = g; x.fillRect(0, 0, s, s); return (sprites[k] = cv);
  }

  /* ---------- Größe, Lage ---------- */
  let W = 0, H = 0, dpr = 1, lastPlace, lon0 = 10 * RAD, startT = 0, vis = false;
  function size() {
    const w = sec.clientWidth, h = sec.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d;
    [gl, pins].forEach((c) => { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + 'px'; c.style.height = H + 'px'; });
  }
  function readMine() {
    const pl = T.game && T.game.place; if (pl === lastPlace) return; lastPlace = pl; startT = 0;
    lon0 = ((pl ? pl.lon : 10) - 25) * RAD;                         // beim Erscheinen liegt "mein Ort" etwas links von der Mitte und wandert nach rechts
  }
  function geom(m16) {
    const mob = W < 700;
    const R = mob ? 0.62 * W : Math.min(0.4 * W, 0.62 * H);
    const cyRest = 0.58 * H + R, rise = easeOut(e(m16, 0.1, 0.9));
    return { R, cx: W / 2, cy: cyRest + (1 - rise) * (H * 0.75), rise };
  }
  function ortho(lat, lon, la0, lo0) {
    const a = lat * RAD, b = lon * RAD - lo0, sl = Math.sin(la0), cl = Math.cos(la0);
    return [Math.cos(a) * Math.sin(b), -(cl * Math.sin(a) - sl * Math.cos(a) * Math.cos(b)), sl * Math.sin(a) + cl * Math.cos(a) * Math.cos(b)];
  }

  function update(m16, time) {
    const on = m16 > 0.004;
    if (on !== vis) { vis = on; root.style.visibility = on ? 'visible' : 'hidden'; if (!on) { T.yearsFade = 0; return; } }
    if (!on) return;
    size(); readMine(); if (!startT) startT = time;
    root.classList.toggle('on', m16 > 0.6);
    T.yearsFade = e(m16, 0, 0.3);
    const g = geom(m16), cyRest = 0.58 * H + g.R, vT = clamp((cyRest - (0.58 * H + 0.42 * H * 0.55)) / g.R, -0.2, 0.85);
    const la0 = clamp(((lastPlace ? lastPlace.lat : 45) - Math.asin(vT) / RAD), -30, 50) * RAD, lo = lon0 + (reduce ? 0 : (time - startT) / 1000 * ROT_SPEED * RAD);
    // Kugel
    if (initGL() && glCtx) {
      glCtx.viewport(0, 0, gl.width, gl.height); glCtx.clearColor(0, 0, 0, 0); glCtx.clear(glCtx.COLOR_BUFFER_BIT);
      if (texReady) { glCtx.uniform3f(U.c, g.cx * dpr, (H - g.cy) * dpr, g.R * dpr); glCtx.uniform2f(U.ll, la0, lo); glCtx.drawArrays(glCtx.TRIANGLE_STRIP, 0, 4); }
    }
    // Punkte
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0); pctx.clearRect(0, 0, W, H);
    const a = e(m16, 0.5, 0.9), items = PL.items, mine = lastPlace;
    pctx.globalCompositeOperation = 'source-over';
    items.forEach((p) => {
      const [x, y, z] = ortho(p.lat, p.lon, la0, lo); if (z < 0.04) return;
      const sx = g.cx + x * g.R, sy = g.cy + y * g.R; if (sy < -20 || sy > H + 20) return;
      const sz = Math.max(10, g.R / 22) * (0.5 + 0.5 * Math.sqrt(z)), c = COL[p.y] || COL[0];
      pctx.globalAlpha = a * Math.min(1, z * 2.4) * (p.y ? 1 : 0.7); pctx.drawImage(sprite(c), sx - sz / 2, sy - sz / 2, sz, sz);
    });
    pctx.globalCompositeOperation = 'source-over';
    if (mine) {
      const [x, y, z] = ortho(mine.lat, mine.lon, la0, lo);
      if (z > 0.04) {
        const sx = g.cx + x * g.R, sy = g.cy + y * g.R, pulse = 0.5 + 0.5 * Math.sin(time / 520), r = Math.max(8, g.R / 38);
        pctx.globalAlpha = a * Math.min(1, z * 2.4); pctx.strokeStyle = 'rgba(255,246,246,.95)'; pctx.lineWidth = 2; pctx.beginPath(); pctx.arc(sx, sy, r, 0, 7); pctx.stroke();
        pctx.strokeStyle = `rgba(255,246,246,${0.2 + 0.25 * pulse})`; pctx.lineWidth = 1.2; pctx.beginPath(); pctx.arc(sx, sy, r + 7 + 3 * pulse, 0, 7); pctx.stroke();
        const my = /^(\d{4})/.exec(mine.besucht || ''); pctx.fillStyle = rgba(COL[my ? Math.max(2024, +my[1]) : 0] || COL[0], 1); pctx.beginPath(); pctx.arc(sx, sy, r * 0.42, 0, 7); pctx.fill();
        pctx.globalAlpha = 1;
      }
    }
    // Schein hinter der Kugel, Text
    const gs = g.R * 2.5; glow.style.width = glow.style.height = gs + 'px'; glow.style.left = (g.cx - gs / 2) + 'px'; glow.style.top = (g.cy - gs / 2 - g.R * 0.02) + 'px'; glow.style.opacity = (0.55 * e(m16, 0.1, 0.8)).toFixed(3);
    const tA = e(m16, 0.5, 0.95);
    textEl.style.opacity = tA.toFixed(3); textEl.style.transform = `translate(-50%, ${((1 - easeOut(tA)) * 26).toFixed(1)}px)`;
    const rd = e(m16, 0.55, 1);
    [ringB, ringF].forEach((p) => { p.style.strokeDashoffset = (1 - rd).toFixed(3); }); ringH.style.strokeDashoffset = (1 - rd).toFixed(3);
  }
  T.finale = { update };
})();
