/* ==========================================================
   Sterne (Canvas)
   - Startscreen: ca. 16 Sterne an zufälligen Stellen
   - Beim Scrollen kommen immer mehr Sterne dazu, die ersten
     wandern dabei an ihren Platz im Raster, bis alles voll ist
   - Screen 2: das Raster dient als Punktmatrix für die Koordinate
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const cv = document.getElementById('stars');
  const ctx = cv.getContext('2d');

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  const COLORS = { weiss: '#FFF6F6', lila: '#999DC7', orange: '#FB654B' };
  const sprites = {};
  let W, H, dpr, cols, rows, cell, stars = [];

  /* Ein Stern = vierzackiges Funkeln. Einmal vorab auf ein kleines Canvas gemalt. */
  function makeSprite(color, glow, blur) {
    const S = 128, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d'), m = S / 2, r = S * 0.31;
    if (blur && 'filter' in g) g.filter = `blur(${blur}px)`;     // leicht verschwommen
    g.shadowColor = color; g.shadowBlur = glow;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(m, m - r);
    g.quadraticCurveTo(m + r * 0.08, m - r * 0.08, m + r, m);
    g.quadraticCurveTo(m + r * 0.08, m + r * 0.08, m, m + r);
    g.quadraticCurveTo(m - r * 0.08, m + r * 0.08, m - r, m);
    g.quadraticCurveTo(m - r * 0.08, m - r * 0.08, m, m - r);
    g.fill();
    return c;
  }
  /* weich gezeichneter Stern (verschwommen) */
  function makeSoftSprite(color) {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    const draw = (ctx2) => {
      const m = S / 2, r = S * 0.31;
      ctx2.fillStyle = color; ctx2.beginPath();
      ctx2.moveTo(m, m - r); ctx2.quadraticCurveTo(m + r * 0.08, m - r * 0.08, m + r, m);
      ctx2.quadraticCurveTo(m + r * 0.08, m + r * 0.08, m, m + r); ctx2.quadraticCurveTo(m - r * 0.08, m + r * 0.08, m - r, m);
      ctx2.quadraticCurveTo(m - r * 0.08, m - r * 0.08, m, m - r); ctx2.fill();
    };
    if ('filter' in g) { g.filter = 'blur(3.2px)'; draw(g); g.filter = 'none'; }
    else { g.shadowColor = color; g.shadowBlur = 16; g.globalAlpha = 0.6; draw(g); }
    return c;
  }
  function makeSprites() {
    sprites.weiss = makeSprite(COLORS.weiss, 8, 1.1);
    sprites.lila = makeSprite(COLORS.lila, 8, 1.1);
    sprites.glow = makeSprite(COLORS.weiss, 26, 0.9);            // leuchtende weiße Ziffern-Sterne
    sprites.soft = makeSoftSprite(COLORS.weiss);            // verschwommene Startsterne
    sprites.orange = makeSprite(COLORS.orange, 14, 0.9);    // Ziffern-Sterne auf dem Weg zu Screen 3
  }

  function build() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const landscape = W >= H;
    cell = landscape ? clamp(W / 64, 17, 34) : W / 30;
    cols = Math.max(8, Math.floor(W / cell));
    rows = Math.max(8, Math.floor(H / cell));
    const ox = (W - cols * cell) / 2 + cell / 2;
    const oy = (H - rows * cell) / 2 + cell / 2;

    stars = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        stars.push({
          c, r, x: ox + c * cell, y: oy + r * cell,
          order: Math.random(),                 // wann dieser Stern beim Scrollen erscheint
          ph: Math.random() * 6.283, sp: 0.6 + Math.random() * 1.4,
          seed: false, x0: 0, y0: 0, sz: 1,
        });
      }
    }

    // Startsterne: zufällige Stellen, aber nicht hinter dem Titel in der Mitte
    const seeds = 16, used = new Set();
    let guard = 0;
    while (used.size < seeds && guard++ < 500) {
      const x = Math.random() * W, y = Math.random() * H;
      const inTitle = Math.abs(x - W / 2) < W * 0.27 && Math.abs(y - H / 2) < H * 0.2;
      const inChev = Math.abs(x - W / 2) < 40 && y > H * 0.78;
      if (inTitle || inChev) continue;
      const c = clamp(Math.round((x - ox) / cell), 0, cols - 1);
      const r = clamp(Math.round((y - oy) / cell), 0, rows - 1);
      const idx = r * cols + c;
      if (used.has(idx)) continue;
      used.add(idx);
      const s = stars[idx];
      s.seed = true; s.x0 = x; s.y0 = y; s.sz = 0.8 + Math.random() * 0.7;
    }
    window.dispatchEvent(new CustomEvent('t360:grid'));
  }

  /* ---------- Übergang Screen 2 -> 3: Ziffern-Sterne wandern zur Koordinate ----------
     guess.js liefert Zielpunkte (Pixel auf dem Text, nach x sortiert). Die Ziffern-Sterne
     (links = obere Zeile = Breite, rechts = untere Zeile = Länge) werden der Reihe nach zugeordnet. */
  let cleared = false;
  let glideTargets = null, glideSig = '', glideOf = null, gtx = null, gty = null, gdel = null, gsw = null;
  function setGlideTargets(arr) { glideTargets = arr; glideSig = ''; }
  function ensureGlide() {
    const game = T.game;
    if (!glideTargets || !game || !game.digits || !game.digits()) { glideOf = null; return false; }
    const dg = game.digits();
    const sig = game.maskVersion + ':' + stars.length + ':' + glideTargets.length;
    if (sig === glideSig) return !!glideOf;
    glideSig = sig;
    if (!dg.length) { glideOf = null; return false; }
    const half = rows / 2;
    const order = Array.from(dg).sort((a, b) => {
      const sa = stars[a], sb = stars[b];
      return ((sa.r < half ? 0 : 1) - (sb.r < half ? 0 : 1)) || (sa.x - sb.x);
    });
    const M = glideTargets.length / 2, N = order.length;
    glideOf = new Int32Array(stars.length).fill(-1);
    gtx = new Float32Array(N); gty = new Float32Array(N); gdel = new Float32Array(N); gsw = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      const t = Math.min(M - 1, Math.floor((k + 0.5) * M / N));
      gtx[k] = glideTargets[2 * t]; gty[k] = glideTargets[2 * t + 1];
      gdel[k] = Math.random() * 0.4; gsw[k] = (Math.random() - 0.5) * cell * 6;
      glideOf[order[k]] = k;
    }
    return true;
  }

  /* fill: 0 = nur Startsterne, 1 = Raster komplett;  tr: 0..1 Übergang zu Screen 3 */
  function render(time, fill, tr) {
    tr = tr || 0;
    if (tr >= 0.999) { if (!cleared) { ctx.clearRect(0, 0, W, H); cleared = true; } return; }   // Screen 3/4: keine Sterne mehr, nichts zu zeichnen
    cleared = false;
    const useGlide = tr > 0.001 && ensureGlide();
    ctx.clearRect(0, 0, W, H);
    const t = time / 1000;
    const move = ease(clamp((fill - 0.12) / 0.78));      // Startsterne -> Rasterplatz
    const game = T.game;
    const charge = game ? game.charge : 0;
    const q = { code: 0, pop: 1 };
    const base = cell * 0.27;

    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      let x = s.x, y = s.y, size = base, alpha, vis;

      if (s.seed) {
        vis = 1;
        x = lerp(s.x0, s.x, move); y = lerp(s.y0, s.y, move);
        size = base * lerp(s.sz * 0.85, 1, move);
      } else {
        vis = clamp((fill - s.order * 0.86) / 0.14);
        if (vis <= 0) continue;
        size = base * (0.4 + 0.6 * ease(vis));
      }

      const gk = useGlide ? glideOf[i] : -1;
      const fade = useGlide && gk < 0 ? 1 - clamp(tr / 0.45) : 1;     // alle anderen Sterne verschwinden zuerst
      if (fade <= 0) continue;
      const tw = 0.72 + 0.28 * Math.sin(t * s.sp + s.ph);
      alpha = 0.78 * tw * vis;
      let sprite = sprites.weiss;

      // Zustand durch die Koordinaten-Anzeige (Screen 2): weiche Helligkeit pro Stern
      let glowA = 0;
      if (game && fill > 0.985) {
        game.query(i, time, q);
        if (q.b >= 0) {
          alpha = (game.floor + (0.98 - game.floor) * q.b) * vis * (0.94 + 0.06 * tw);
          size = base * (1 + 0.5 * q.b) * q.pop;
          glowA = clamp((q.b - 0.4) / 0.6);                        // helle Sterne bekommen zusätzlich ein Leuchten
        }
        if (charge > 0) {                                          // Aufladen: Sterne funkeln sanft stärker
          const burst = Math.sin(t * (1.6 + s.sp * 1.6) + s.ph * 3);
          alpha = clamp(alpha + charge * 0.3 * Math.max(0, burst));
          size *= 1 + charge * 0.2 * Math.max(0, burst);
        }
      }

      alpha *= fade;
      let ge = 0;
      if (gk >= 0) {                                                  // Ziffern-Stern: gleitet zum Text, wird orange und kleiner
        ge = ease(clamp((tr - gdel[gk]) / 0.6));
        x = lerp(x, gtx[gk], ge) + Math.sin(ge * Math.PI) * gsw[gk];
        y = lerp(y, gty[gk], ge);
        size = lerp(size, base * 0.55, ge);
        alpha *= 1 - clamp((tr - 0.86) / 0.14);                       // am Ende blendet der echte Text ein
      }

      const h = size * 1.6;
      if (s.seed && move < 1) {
        // Startsterne: erst weich/verschwommen, beim Übergang ins Raster werden sie scharf
        ctx.globalAlpha = clamp(alpha * (1 - move));
        ctx.drawImage(sprites.soft, x - h * 1.15, y - h * 1.15, h * 2.3, h * 2.3);
        ctx.globalAlpha = clamp(alpha * (0.3 + 0.7 * move));
        ctx.drawImage(sprite, x - h, y - h, h * 2, h * 2);
        continue;
      }
      ctx.globalAlpha = clamp(alpha * (1 - ge));
      ctx.drawImage(sprite, x - h, y - h, h * 2, h * 2);
      if (ge > 0.01) {
        ctx.globalAlpha = clamp(alpha * ge);
        ctx.drawImage(sprites.orange, x - h, y - h, h * 2, h * 2);
      }
      if (glowA > 0.02) {
        ctx.globalAlpha = glowA * 0.95 * (1 - ge) * (gk >= 0 ? clamp(alpha / 0.9) : fade);
        ctx.drawImage(sprites.glow, x - h, y - h, h * 2, h * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  makeSprites();
  build();
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 150); });

  T.stars = { render, setGlideTargets, grid: () => ({ cols, rows, cell }) };
})();
