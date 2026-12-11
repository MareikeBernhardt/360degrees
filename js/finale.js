/* ==========================================================
   FINALE (kommt nach der Auflösung beim Raten)
   Ablauf beim Weiterscrollen:
     1. Eine große Kugel steigt halb von unten ins Bild. Oben: das 360° mit dem Ring um die Null, "Unsere Reise endet hier. Danke fürs Mitreisen." und zwei Knöpfe.
     2. Beim weiteren Scrollen schrumpft die Kugel zur ganzen Kugel, darunter erscheint mit etwas Abstand ihr Schatten. Text und Knöpfe rücken etwas zusammen.
     Die Kugel dreht sich die ganze Zeit von selbst. Alle gespeicherten Orte leuchten in den Jahresfarben (2026 orange, 2025 lila, 2024 grau, nie besucht blass).
   "Neue Koordinate" spult zurück zum Raten und startet eine neue Koordinate, "Zum Anfang" spult ganz nach oben.
   Die Kugel wird mit WebGL gezeichnet (flüssig bei jeder Größe), die Punkte liegen als Canvas darüber.
   T360.finale.update(eU, time) kommt von js/ende.js (eU siehe dort).
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const root = $('#fin'), gl = $('#fiGl'), pins = $('#fiPins'), glow = $('#fiGlow'), shadow = $('#fiShadow'), textEl = $('#fiText');
  if (!root || !gl || !pins) return;

  // ===== EINSTELLUNGEN (Maß: eU, siehe js/ende.js) =====
  const T_RISE = [8.2, 9.2];        // die Kugel steigt von unten auf
  const T_TEXT = [8.65, 9.25];      // Logo, Text und Knöpfe erscheinen (der Ring zeichnet sich dabei)
  const T_MORPH = [9.8, 10.7];       // Kugel wird zur ganzen Kugel, Schatten erscheint
  const ROT_SPEED = 9;              // Grad pro Sekunde (Drehung der Kugel)
  const LAT_HALF = 46, LAT_FULL = 22;   // Neigung der Kugel (Breitengrad in der Bildmitte) in der halben / ganzen Ansicht
  const TEXT_SCALE = 0.74;          // so klein wird der Textblock oben in der ganzen Ansicht (Handy: SCALE_MOB)
  const SCALE_MOB = 0.84;
  const GAP = 0.14;                 // Abstand zwischen Kugel und Schatten in Kugelradien
  const RETURN_EU = 7.0;            // dorthin spult "Neue Koordinate" zurück (Raten)

  const RAD = Math.PI / 180;
  const PL = window.PLACES || [];
  const pctx = pins.getContext('2d');
  const COL = { 2026: [251, 101, 75], 2025: [153, 157, 199], 2024: [217, 217, 217], 0: [138, 143, 194] };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const btnNew = $('#fiNew'), btnTop = $('#fiTop');
  const yearOf = (p) => { const m = /^(\d{4})/.exec(p.besucht || ''); return m ? Math.max(2024, +m[1]) : 0; };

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
  let rewinding = false, lastEU = 0;
  function rewind(toY, done) {
    if (rewinding) return; const y0 = window.scrollY, y1 = Math.max(0, toY);
    if (reduce) { window.scrollTo(0, y1); if (done) setTimeout(done, 100); return; }
    rewinding = true; const dur = Math.min(3200, 1100 + Math.abs(y1 - y0) / window.innerHeight * 90), t0 = performance.now();
    (function step(t) {
      const k = clamp((t - t0) / dur); window.scrollTo(0, y0 + (y1 - y0) * ease(k));
      if (k < 1) requestAnimationFrame(step); else { rewinding = false; if (done) setTimeout(done, 450); }
    })(t0);
  }
  btnNew.addEventListener('click', () => rewind(window.scrollY - (lastEU - RETURN_EU) * window.innerHeight, () => { if (T.raten && T.raten.next) T.raten.next(); }));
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
  let W = 0, H = 0, dpr = 1, vis = false, t0 = 0;
  function size() {
    const w = root.clientWidth, h = root.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d;
    [gl, pins].forEach((c) => { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + 'px'; c.style.height = H + 'px'; });
  }
  function geom(rise, k) {
    const mob = W < 700;
    const R1 = mob ? 0.62 * W : Math.min(0.4 * W, 0.62 * H), cy1 = 0.58 * H + R1 + (1 - rise) * (H * 0.75);
    const R2 = mob ? Math.min(0.4 * W, 0.24 * H) : 0.23 * H, cy2 = H - 0.07 * H - R2 * (1 + GAP + 0.07);
    return { R: lerp(R1, R2, k), cx: W / 2, cy: lerp(cy1, cy2, k) };
  }
  function ortho(lat, lon, la0, lo0) {
    const a = lat * RAD, b = lon * RAD - lo0, sl = Math.sin(la0), cl = Math.cos(la0);
    return [Math.cos(a) * Math.sin(b), -(cl * Math.sin(a) - sl * Math.cos(a) * Math.cos(b)), sl * Math.sin(a) + cl * Math.cos(a) * Math.cos(b)];
  }

  function update(eU, time) {
    lastEU = eU;
    const on = eU > T_RISE[0] - 0.05;
    if (on !== vis) { vis = on; root.style.visibility = on ? 'visible' : 'hidden'; if (!on) return; }
    if (!on) return;
    size(); if (!t0) t0 = time;
    const rise = easeOut(e(eU, T_RISE[0], T_RISE[1])), k = ease(e(eU, T_MORPH[0], T_MORPH[1]));
    root.classList.toggle('on', eU > T_TEXT[1] - 0.1);
    const g = geom(rise, k), bob = reduce ? 0 : Math.sin(time / 1500) * g.R * 0.012 * k;
    g.cy += bob;
    const la0 = lerp(LAT_HALF, LAT_FULL, k) * RAD, lo = 12 * RAD + (reduce ? 0 : (time - t0) / 1000 * ROT_SPEED * RAD);
    // Kugel
    if (initGL() && glCtx) {
      glCtx.viewport(0, 0, gl.width, gl.height); glCtx.clearColor(0, 0, 0, 0); glCtx.clear(glCtx.COLOR_BUFFER_BIT);
      if (texReady) { glCtx.uniform3f(U.c, g.cx * dpr, (H - g.cy) * dpr, g.R * dpr); glCtx.uniform2f(U.ll, la0, lo); glCtx.drawArrays(glCtx.TRIANGLE_STRIP, 0, 4); }
    }
    // Punkte
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0); pctx.clearRect(0, 0, W, H);
    const a = e(eU, T_RISE[0] + 0.3, T_RISE[1] + 0.2);
    PL.forEach((p) => {
      const [x, y, z] = ortho(p.lat, p.lon, la0, lo); if (z < 0.04) return;
      const sx = g.cx + x * g.R, sy = g.cy + y * g.R; if (sy < -20 || sy > H + 20) return;
      const yr = yearOf(p), sz = Math.max(10, g.R / 22) * (0.5 + 0.5 * Math.sqrt(z)), c = COL[yr] || COL[0];
      pctx.globalAlpha = a * Math.min(1, z * 2.4) * (yr ? 1 : 0.7); pctx.drawImage(sprite(c), sx - sz / 2, sy - sz / 2, sz, sz);
    });
    pctx.globalAlpha = 1;
    // Schein hinter der Kugel, Schatten darunter (mit Abstand, wippt gegenläufig zur Kugel)
    const gs = g.R * 2.5; glow.style.width = glow.style.height = gs + 'px'; glow.style.left = (g.cx - gs / 2) + 'px'; glow.style.top = (g.cy - gs / 2) + 'px'; glow.style.opacity = (0.5 * e(eU, T_RISE[0], T_RISE[1] - 0.2)).toFixed(3);
    const sw = g.R * 2 * 0.92, sh = g.R * 0.15, sy0 = g.cy - bob + g.R * (1 + GAP) + sh * 0.35, sa = e(eU, T_MORPH[0] + 0.45, T_MORPH[1]);
    shadow.style.width = sw.toFixed(1) + 'px'; shadow.style.height = sh.toFixed(1) + 'px'; shadow.style.left = (g.cx - sw / 2).toFixed(1) + 'px'; shadow.style.top = (sy0 - sh / 2).toFixed(1) + 'px';
    shadow.style.opacity = (sa * (reduce ? 1 : 0.85 + 0.15 * Math.sin(time / 1500))).toFixed(3);
    // Text, Ring, Scroll-Zeichen
    const tA = e(eU, T_TEXT[0], T_TEXT[1]), sc = lerp(1, W < 700 ? SCALE_MOB : TEXT_SCALE, k);
    textEl.style.opacity = tA.toFixed(3); textEl.style.transform = `translate(-50%, ${((1 - easeOut(tA)) * 26).toFixed(1)}px) scale(${sc.toFixed(3)})`;
    const rd = e(eU, T_TEXT[0] + 0.1, T_TEXT[1] + 0.25);
    [ringB, ringF, ringH].forEach((p) => { p.style.strokeDashoffset = (1 - rd).toFixed(3); });
  }
  T.finale = { update };
})();
