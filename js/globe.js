/* ==========================================================
   Globus (Canvas, ohne Bibliothek)
   - zeichnet das Graustufen-Erdbild als Kugel (orthografische Projektion)
   - drehen per Ziehen, zoomen per Knöpfen / Strg+Mausrad / Zwei-Finger-Geste
   - Pins (Tipp und richtiger Ort) und ein erhöhter Bogen dazwischen
   Koordinaten: lat/lon in Grad. Intern wird in Radiant gerechnet.
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  // ---- gemeinsam genutzt (alle Globen teilen Textur, Küsten und Länderflächen) ----
  const RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const COL = { orange: '#FB654B', weiss: '#FFF6F6', lila: '#999DC7' };
  let tex = null, TW = 0, TH = 0, mips = [];                 // Graustufen-Textur

  /* ---------- Textur laden ---------- */
  const img = new Image();
  img.onload = () => {
    TW = img.naturalWidth; TH = img.naturalHeight;
    const c = document.createElement('canvas'); c.width = TW; c.height = TH;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const rgba = g.getImageData(0, 0, TW, TH).data;
    tex = new Uint8Array(TW * TH);
    for (let i = 0; i < tex.length; i++) tex[i] = rgba[i * 4];
    // Mip-Maps (Hälfte, Viertel, …): beim Verkleinern bleibt das Bild ruhig statt körnig
    mips = [{ d: tex, w: TW, h: TH }];
    for (let l = 1; l <= 4; l++) {
      const p = mips[l - 1], w = p.w >> 1, h = p.h >> 1, d = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (2 * y) * p.w + 2 * x;
        d[y * w + x] = (p.d[i] + p.d[i + 1] + p.d[i + p.w] + p.d[i + p.w + 1] + 2) >> 2;
      }
      mips.push({ d, w, h });
    }
    window.dispatchEvent(new CustomEvent('t360:globe-ready'));
  };
  img.src = 'assets/earth-gray.jpg';

  /* ---------- Textur auf die Kugel rechnen ----------
     Beim Ziehen/Zoomen wird in niedriger Auflösung gerechnet (flüssig), im Stillstand einmal scharf. */
  function sampleTex(lat, lon, lvl) {
    const m = mips[lvl || 0], d = m.d, w = m.w, h = m.h;
    let x = ((lon / Math.PI + 1) * 0.5) * w - 0.5, y = (0.5 - lat / Math.PI) * h - 0.5;
    x = ((x % w) + w) % w; y = y < 0 ? 0 : (y > h - 1.001 ? h - 1.001 : y);
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, x1 = x0 + 1 >= w ? 0 : x0 + 1;
    const r0 = y0 * w, r1 = r0 + w;
    const top = d[r0 + x0] + (d[r0 + x1] - d[r0 + x0]) * fx, bot = d[r1 + x0] + (d[r1 + x1] - d[r1 + x0]) * fx;
    return top + (bot - top) * fy;
  }
  // Catmull-Rom (bikubisch): glatter als bilinear, vor allem beim starken Hineinzoomen
  function cubic(p0, p1, p2, p3, t) { return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); }
  function sampleCubic(lat, lon) {
    let x = ((lon / Math.PI + 1) * 0.5) * TW, y = (0.5 - lat / Math.PI) * TH - 0.5;
    x = ((x % TW) + TW) % TW - 0.5; const x0 = Math.floor(x), fx = x - x0, y0 = Math.floor(y), fy = y - y0;
    const col = [0, 0, 0, 0];
    for (let m = 0; m < 4; m++) {
      let yy = y0 - 1 + m; yy = yy < 0 ? 0 : (yy > TH - 1 ? TH - 1 : yy);
      const row = yy * TW;
      const a = tex[row + ((x0 - 1 + TW) % TW)], b = tex[row + ((x0 + TW) % TW)], c = tex[row + ((x0 + 1) % TW)], d = tex[row + ((x0 + 2) % TW)];
      col[m] = cubic(a, b, c, d, fx);
    }
    const v = cubic(col[0], col[1], col[2], col[3], fy);
    return v < 0 ? 0 : (v > 255 ? 255 : v);
  }
  function haversine(a, b) {
    const dφ = (b.lat - a.lat) * RAD, dλ = (b.lon - a.lon) * RAD;
    const h = Math.sin(dφ / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dλ / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function toVec(p) { const la = p.lat * RAD, lo = p.lon * RAD; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; }
  function fromVec(v) { const n = Math.hypot(...v); return { lat: Math.asin(v[2] / n) / RAD, lon: Math.atan2(v[1], v[0]) / RAD }; }
  function slerp(a, b, t) {
    const A = toVec(a), B = toVec(b), dot = clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1), om = Math.acos(dot);
    if (om < 1e-6) return { lat: a.lat, lon: a.lon };
    const s0 = Math.sin((1 - t) * om) / Math.sin(om), s1 = Math.sin(t * om) / Math.sin(om);
    return fromVec([A[0] * s0 + B[0] * s1, A[1] * s0 + B[1] * s1, A[2] * s0 + B[2] * s1]);
  }
  function midpoint(a, b) { return slerp(a, b, 0.5); }

  /* ---------- Küsten, Ländergrenzen, Land eines Ortes (Natural Earth, data/countries.js) ---------- */
  let bLines = null;                                             // vorberechnete 3D-Punkte je Linie
  function buildBorders() {
    bLines = [];
    for (const f of window.BORDERS || []) {
      const n = f.length / 2, v = new Float32Array(n * 3);
      let cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < n; i++) {
        const la = f[2 * i + 1] * RAD, lo = f[2 * i] * RAD, c = Math.cos(la);
        v[3 * i] = c * Math.cos(lo); v[3 * i + 1] = c * Math.sin(lo); v[3 * i + 2] = Math.sin(la);
        cx += v[3 * i]; cy += v[3 * i + 1]; cz += v[3 * i + 2];
      }
      const m = Math.hypot(cx, cy, cz) || 1; cx /= m; cy /= m; cz /= m;
      let rad = 0;                                               // Winkelradius der Linie um ihren Mittelpunkt
      for (let i = 0; i < n; i++) rad = Math.max(rad, Math.acos(Math.min(1, Math.max(-1, v[3 * i] * cx + v[3 * i + 1] * cy + v[3 * i + 2] * cz))));
      bLines.push({ v, n, c: [cx, cy, cz], rad });
    }
  }
  // Land als Fläche (nur bei starkem Zoom): heller als das Meer, immer gestochen scharf
  let cShapes = null;
  function buildShapes() {
    cShapes = [];
    for (const c of window.COUNTRIES || []) {
      if (c.n === 'Antarktis') continue;
      const rings = [], b = c.b;
      const cla = (b[1] + b[3]) / 2 * RAD, clo = (b[0] + b[2]) / 2 * RAD;
      const cc = [Math.cos(cla) * Math.cos(clo), Math.cos(cla) * Math.sin(clo), Math.sin(cla)];
      let rad = 0;
      for (const poly of c.p) for (const f of poly) {
        const n = f.length / 2, v = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const la = f[2 * i + 1] * RAD, lo = f[2 * i] * RAD, cs = Math.cos(la);
          v[3 * i] = cs * Math.cos(lo); v[3 * i + 1] = cs * Math.sin(lo); v[3 * i + 2] = Math.sin(la);
          rad = Math.max(rad, Math.acos(Math.min(1, Math.max(-1, v[3 * i] * cc[0] + v[3 * i + 1] * cc[1] + v[3 * i + 2] * cc[2]))));
        }
        rings.push({ v, n });
      }
      cShapes.push({ rings, c: cc, rad });
    }
  }
  function inRing(ring, lon, lat) {
    let inside = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // Land an einer Stelle: Punkt-in-Polygon, sonst das nächste Land bis ca. 70 km (Küste, kleine Inseln)
  function countryAt(lat, lon) {
    const cs = window.COUNTRIES || [];
    for (let k = 0; k < cs.length; k++) {
      const c = cs[k], b = c.b;
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      for (const poly of c.p) {
        let n = 0; for (const ring of poly) if (inRing(ring, lon, lat)) n++;
        if (n % 2 === 1) return { idx: k, name: c.n };
      }
    }
    let best = -1, bd = 0.7 * 0.7; const cl = Math.cos(lat * RAD);
    for (let k = 0; k < cs.length; k++) for (const poly of cs[k].p) for (const ring of poly) for (let i = 0; i < ring.length; i += 2) {
      let dx = ring[i] - lon; if (dx > 180) dx -= 360; if (dx < -180) dx += 360;
      const d = (dx * cl) * (dx * cl) + (ring[i + 1] - lat) * (ring[i + 1] - lat);
      if (d < bd) { bd = d; best = k; }
    }
    return best >= 0 ? { idx: best, name: cs[best].n } : null;
  }


  /* ==========================================================
     Ein Globus = eine Instanz. create(wrap, canvas, opts):
       opts.overlay(ctx, api, time, u)  zeichnet zusätzlich (Reiselinien u. a.), u = Skalierung der Linienstärken
       opts.landZoom = [von, bis]       ab welchem Zoom die Länderflächen eingeblendet werden (Standard 4 bis 12)
       opts.pins = false                 keine Tipp-/Ziel-Pins zeichnen
       opts.dragEnabled()                gibt false zurück, wenn gerade nicht gedreht werden darf
     ========================================================== */
  function create(wrap, cv, opts) {
  opts = opts || {};
  const ctx = cv.getContext('2d');
  const view = { lat: 20, lon: 10, zoom: 1 };     // aktueller Blickpunkt (Grad)
  let N = 400, PAD = 1.5, CW = 600;               // N = Durchmesser der Kugel in Pixeln, CW = Canvasbreite
  let texCanvas = document.createElement('canvas'), texCtx = texCanvas.getContext('2d');
  let dirty = true, active = false;
  const state = { guess: null, target: null, arc: 0, pulse: 0, ping: 0, pickEnabled: false, highlight: -1, hlA: 0 };
  let onPick = null;
  window.addEventListener('t360:globe-ready', () => { dirty = true; });
  /* ---------- Größe ---------- */
  function resize() {
    const css = wrap.clientWidth || 400;
    const q = Math.min(1.25, window.devicePixelRatio || 1);
    N = Math.round(css * q);
    CW = Math.round(N * PAD);
    cv.width = CW; cv.height = CW;
    texCanvas.width = N; texCanvas.height = N;
    fullReady = false; dirty = true;
  }
  window.addEventListener('resize', resize);

  const lowCanvas = document.createElement('canvas'), lowCtx = lowCanvas.getContext('2d');
  let lowN = 0;
  function renderTexture(n, tctx, smooth) {
    if (!tex) return;
    const id = tctx.createImageData(n, n), px = id.data;
    const R = n / 2, lat0 = view.lat * RAD, lon0 = view.lon * RAD, sl = Math.sin(lat0), cl = Math.cos(lat0);
    const zr = R * view.zoom, zoomed = view.zoom > 1.0001;
    const texelsPerPx = TW / (2 * Math.PI * zr), lvl = Math.max(0, Math.min(4, Math.round(Math.log2(Math.max(1, texelsPerPx)))));
    const useCubic = smooth && lvl === 0;                                     // bikubisch nur beim Hineinzoomen
    const flat = clamp((view.zoom - 5) / 12, 0, 0.75);                        // bei starkem Zoom Relief abflachen (wäre nur verschmiert)
    for (let j = 0; j < n; j++) {
      const v = -(j + 0.5 - R) / zr, dy = (j + 0.5 - R);
      for (let i = 0; i < n; i++) {
        const dx = (i + 0.5 - R), d2 = dx * dx + dy * dy;
        if (d2 > R * R) continue;                                // außerhalb der runden Anzeige
        const u = dx / zr, r2 = u * u + v * v;
        if (r2 >= 1) continue;                                   // außerhalb der Kugel
        const z = Math.sqrt(1 - r2);
        const lat = Math.asin(Math.max(-1, Math.min(1, z * sl + v * cl)));
        const lon = lon0 + Math.atan2(u, z * cl - v * sl);
        let g = (useCubic ? sampleCubic(lat, lon) : sampleTex(lat, lon, lvl)) / 255;
        if (flat > 0) g = g + (0.34 - g) * flat;
        // Licht von links oben + abdunkelnder Rand
        const lam = Math.max(0, u * -0.42 + v * 0.5 + z * 0.76);
        const limb = 0.28 + 0.72 * Math.sqrt(z);
        const sh = g * (0.38 + 0.62 * lam) * limb * 1.18;
        const edge = zoomed ? Math.min(1, Math.max(0, (R - Math.sqrt(d2)) / 1.5)) : Math.min(1, Math.max(0, (1 - Math.sqrt(r2)) * zr / 1.5));
        const k = (j * n + i) * 4, c = Math.min(255, sh * 255);
        px[k] = c * 0.98; px[k + 1] = c * 0.98; px[k + 2] = c; px[k + 3] = 255 * edge;
      }
    }
    tctx.putImageData(id, 0, 0);
  }

  /* ---------- Projektion ---------- */
  function project(lat, lon, alt) {
    const phi = lat * RAD, dl = lon * RAD - view.lon * RAD, p0 = view.lat * RAD;
    const x = Math.cos(phi) * Math.sin(dl);
    const y = Math.cos(p0) * Math.sin(phi) - Math.sin(p0) * Math.cos(phi) * Math.cos(dl);
    const z = Math.sin(p0) * Math.sin(phi) + Math.cos(p0) * Math.cos(phi) * Math.cos(dl);
    const rho = 1 + (alt || 0), R = N / 2 * view.zoom;
    const X = x * rho, Y = y * rho, Z = z * rho;
    return { px: CW / 2 + X * R, py: CW / 2 - Y * R, vis: Z >= 0 || X * X + Y * Y >= 1 };
  }
  function inverse(px, py) {
    const R = N / 2 * view.zoom, u = (px - CW / 2) / R, v = -(py - CW / 2) / R, r2 = u * u + v * v;
    if (r2 >= 1) return null;
    const z = Math.sqrt(1 - r2), lat0 = view.lat * RAD, sl = Math.sin(lat0), cl = Math.cos(lat0);
    const lat = Math.asin(clamp(z * sl + v * cl, -1, 1));
    let lon = view.lon * RAD + Math.atan2(u, z * cl - v * sl);
    lon = ((lon + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    return { lat: lat / RAD, lon: lon / RAD };
  }

  /* ---------- Entfernung, Bogen ---------- */
  function basis() {
    const la = view.lat * RAD, lo = view.lon * RAD, sl = Math.sin(la), cl = Math.cos(la), so = Math.sin(lo), co = Math.cos(lo);
    return { C: [cl * co, cl * so, sl], E: [-so, co, 0], Nn: [-sl * co, -sl * so, cl] };
  }
  function drawLand(u) {
    const lz = opts.landZoom || [4, 12], k = clamp((view.zoom - lz[0]) / (lz[1] - lz[0]), 0, 1);
    if (k <= 0) return;
    if (!cShapes) buildShapes();
    const { C, E, Nn } = basis(), R = N / 2 * view.zoom, cx = CW / 2, cy = CW / 2;
    const halfView = Math.asin(Math.min(1, 1.35 / view.zoom));
    ctx.save();
    ctx.beginPath(); ctx.arc(CW / 2, CW / 2, N / 2 - 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(255,246,246,' + (0.2 * k).toFixed(3) + ')';
    ctx.beginPath();
    for (const sh of cShapes) {
      const ang = Math.acos(Math.min(1, Math.max(-1, sh.c[0] * C[0] + sh.c[1] * C[1] + sh.c[2] * C[2])));
      if (ang - sh.rad > halfView) continue;
      for (const r of sh.rings) {
        const v = r.v;
        for (let i = 0; i < r.n; i++) {
          const a = v[3 * i], b = v[3 * i + 1], c = v[3 * i + 2];
          let X = a * E[0] + b * E[1] + c * E[2], Y = a * Nn[0] + b * Nn[1] + c * Nn[2];
          if (a * C[0] + b * C[1] + c * C[2] < 0) { const l = Math.hypot(X, Y) || 1e-6; X = X / l * 1.6; Y = Y / l * 1.6; }   // hinter dem Horizont: nach außen schieben
          const px = cx + X * R, py = cy - Y * R;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }
    }
    ctx.fill('evenodd');
    ctx.restore();
  }
  function drawBorders(u) {
    const zA = clamp((view.zoom - 1.5) / 2.5, 0, 1);               // erst beim Hineinzoomen einblenden
    if (zA <= 0) return;
    if (!bLines) buildBorders();
    const { C, E, Nn } = basis(), R = N / 2 * view.zoom, cx = CW / 2, cy = CW / 2;
    const halfView = Math.asin(Math.min(1, 1.35 / view.zoom));
    ctx.save();
    ctx.beginPath(); ctx.arc(CW / 2, CW / 2, N / 2 - 1, 0, Math.PI * 2); ctx.clip();      // nur auf der Kugelfläche
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,246,246,' + (0.14 + 0.5 * zA).toFixed(3) + ')';
    ctx.lineWidth = (0.9 + 0.5 * zA) * u;
    ctx.beginPath();
    for (const L of bLines) {
      const ang = Math.acos(Math.min(1, Math.max(-1, L.c[0] * C[0] + L.c[1] * C[1] + L.c[2] * C[2])));
      if (ang - L.rad > halfView) continue;                       // liegt nicht im Bild
      const v = L.v; let pen = false;
      for (let i = 0; i < L.n; i++) {
        const a = v[3 * i], b = v[3 * i + 1], c = v[3 * i + 2];
        const Z = a * C[0] + b * C[1] + c * C[2];
        if (Z < 0) { pen = false; continue; }
        const px = cx + (a * E[0] + b * E[1] + c * E[2]) * R, py = cy - (a * Nn[0] + b * Nn[1] + c * Nn[2]) * R;
        if (!pen) { ctx.moveTo(px, py); pen = true; } else ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
  // Umriss des Landes hervorheben (orange)
  function drawHighlight(u, time) {
    const c = (window.COUNTRIES || [])[state.highlight];
    if (!c || state.hlA <= 0) return;
    ctx.save();
    ctx.beginPath(); ctx.arc(CW / 2, CW / 2, N / 2 - 1, 0, Math.PI * 2); ctx.clip();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(251,101,75,' + (0.9 * state.hlA).toFixed(3) + ')'; ctx.lineWidth = 2 * u;
    ctx.shadowColor = COL.orange; ctx.shadowBlur = 10 * u;
    ctx.beginPath();
    for (const poly of c.p) for (const ring of poly) {
      let pen = false;
      for (let i = 0; i < ring.length; i += 2) {
        const pt = project(ring[i + 1], ring[i], 0);
        if (!pt.vis) { pen = false; continue; }
        if (!pen) { ctx.moveTo(pt.px, pt.py); pen = true; } else ctx.lineTo(pt.px, pt.py);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
  /* ---------- Zeichnen ---------- */
  function drawOverlay(time) {
    const clip = N / 2 * 1.32;
    ctx.save();
    ctx.beginPath(); ctx.arc(CW / 2, CW / 2, clip, 0, Math.PI * 2); ctx.clip();
    const u = N / 400;                                              // Skalierung der Linienstärken
    drawLand(u);
    drawBorders(u);
    drawHighlight(u, time);
    if (opts.overlay) opts.overlay(ctx, api, time, u);

    // Bogen zwischen Tipp und richtigem Ort (erhöht, wie ein Planetenring)
    if (state.guess && state.target && state.arc > 0) {
      const a = state.guess, b = state.target, ang = haversine(a, b) / 6371;
      const H = clamp(0.3 * ang / (Math.PI / 2), 0.0002, 0.32), steps = 140, upto = Math.floor(steps * state.arc);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const pts = [];
      for (let k = 0; k <= upto; k++) {
        const t = k / steps, p = slerp(a, b, t), alt = H * Math.sin(Math.PI * t);
        pts.push(project(p.lat, p.lon, alt));
      }
      // Rückseite gedämpft, Vorderseite hell
      for (const pass of [0, 1]) {
        ctx.beginPath(); let pen = false;
        for (let k = 0; k < pts.length; k++) {
          const p = pts[k], ok = pass === 1 ? p.vis : true;
          if (ok) { if (!pen) { ctx.moveTo(p.px, p.py); pen = true; } else ctx.lineTo(p.px, p.py); } else pen = false;
        }
        if (pass === 0) { ctx.strokeStyle = 'rgba(251,101,75,.0)'; }
        else { ctx.strokeStyle = COL.orange; ctx.lineWidth = 3.2 * u; ctx.shadowColor = COL.orange; ctx.shadowBlur = 14 * u; ctx.stroke(); ctx.shadowBlur = 0; }
      }
    }

    // Ping-Ring um den Tipp (beim Prüfen)
    if (state.guess && state.ping > 0 && state.ping < 1) {
      const pp = project(state.guess.lat, state.guess.lon, 0);
      if (pp.vis) {
        ctx.beginPath(); ctx.arc(pp.px, pp.py, (10 + 46 * state.ping) * u, 0, 6.283);
        ctx.strokeStyle = 'rgba(255,246,246,' + (0.85 * (1 - state.ping)) + ')'; ctx.lineWidth = 2.2 * u; ctx.stroke();
      }
    }

    // Pins
    const drawPin = (pt, kind) => {
      const p = project(pt.lat, pt.lon, 0);
      if (!p.vis) return;
      const pulse = 0.5 + 0.5 * Math.sin(time / 420);
      if (kind === 'guess') {
        ctx.beginPath(); ctx.arc(p.px, p.py, (9 + pulse * 2.5) * u, 0, 6.283); ctx.strokeStyle = COL.weiss; ctx.lineWidth = 2.4 * u; ctx.shadowColor = COL.weiss; ctx.shadowBlur = 10 * u; ctx.stroke(); ctx.shadowBlur = 0;
        ctx.beginPath(); ctx.arc(p.px, p.py, 3.2 * u, 0, 6.283); ctx.fillStyle = COL.weiss; ctx.fill();
      } else {
        const s = state.targetPop;
        ctx.beginPath(); ctx.arc(p.px, p.py, 15 * u * s, 0, 6.283); ctx.strokeStyle = 'rgba(251,101,75,' + (0.5 * (1 - pulse * 0.6)) + ')'; ctx.lineWidth = 2 * u; ctx.stroke();
        ctx.beginPath(); ctx.arc(p.px, p.py, 7 * u * s, 0, 6.283); ctx.fillStyle = COL.orange; ctx.shadowColor = COL.orange; ctx.shadowBlur = 14 * u; ctx.fill(); ctx.shadowBlur = 0;
      }
    };
    if (opts.pins !== false) {
      if (state.guess) drawPin(state.guess, 'guess');
      if (state.target && state.targetPop > 0) drawPin(state.target, 'target');
    }
    ctx.restore();
  }

  const stats = { low: 0, full: 0 };
  let lastMotion = 0, needFull = true, lowReady = false, fullReady = false;
  function frame(time) {
    if (dirty) {
      dirty = false; lastMotion = time; needFull = true;
      const n = Math.max(120, Math.round(N / 2));                 // etwas gröber, aber flott
      if (lowN !== n) { lowN = n; lowCanvas.width = lowCanvas.height = n; }
      const t0 = performance.now(); renderTexture(n, lowCtx); stats.low = performance.now() - t0; lowReady = true; fullReady = false;
    } else if (needFull && time - lastMotion > 130) {
      const t0 = performance.now(); renderTexture(N, texCtx, true); stats.full = performance.now() - t0; needFull = false; fullReady = true;     // im Stillstand einmal scharf
    }
    ctx.clearRect(0, 0, CW, CW);
    if (fullReady) ctx.drawImage(texCanvas, (CW - N) / 2, (CW - N) / 2);
    else if (lowReady) { ctx.imageSmoothingEnabled = true; ctx.drawImage(lowCanvas, (CW - N) / 2, (CW - N) / 2, N, N); }
    drawOverlay(time);
  }

  /* ---------- Bewegung ---------- */
  let anim = null, vel = { x: 0, y: 0 };
  function animateTo(to, ms, done) {
    const from = { lat: view.lat, lon: view.lon, zoom: view.zoom };
    let dl = to.lon - from.lon; dl = ((dl + 540) % 360) - 180;            // kürzester Weg um die Erde
    anim = { from, dl, to, t0: performance.now(), ms, done };
  }
  function stepAnim(now) {
    if (!anim) return;
    const t = clamp((now - anim.t0) / anim.ms, 0, 1), e = easeIO(t);
    view.lat = lerp(anim.from.lat, anim.to.lat, e);
    view.lon = anim.from.lon + anim.dl * e;
    view.zoom = lerp(anim.from.zoom, anim.to.zoom, e);
    dirty = true;
    if (t >= 1) { const d = anim.done; anim = null; if (d) d(); }
  }
  function tickPhysics() {
    if (Math.abs(vel.x) > 0.01 || Math.abs(vel.y) > 0.01) {
      rotateBy(vel.x, vel.y); vel.x *= 0.93; vel.y *= 0.93;
    }
  }
  function rotateBy(dx, dy) {
    const R = N / 2 * view.zoom, k = 1 / Math.max(Math.cos(view.lat * RAD), 0.35);
    view.lon -= (dx / R) * k / RAD; view.lat = clamp(view.lat + (dy / R) / RAD, -85, 85);
    view.lon = ((view.lon + 540) % 360) - 180;
    dirty = true;
  }
  function setZoom(z) { view.zoom = clamp(z, opts.minZoom || 1, 80); dirty = true; }

  /* ---------- Eingabe ---------- */
  const pointers = new Map(); let drag = null, pinch0 = null;
  cv.addEventListener('pointerdown', (e) => {
    if (opts.dragEnabled && !opts.dragEnabled()) return;
    if (e.pointerType === 'mouse') { if (e.button !== 0) return; pointers.clear(); }      // keine hängengebliebenen Zeiger
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    anim = null; vel.x = vel.y = 0;
    if (pointers.size === 1) drag = { moved: 0 };
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), z: view.zoom }; drag = null; }
    wrap.classList.add('dragging');
    e.preventDefault();
  });
  // Bewegung am Fenster abhören, damit das Drehen auch klappt, wenn der Zeiger den Globus verlässt
  window.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const scale = cv.width / cv.getBoundingClientRect().width;
    if (pointers.size === 2 && pinch0) { const [a, b] = [...pointers.values()]; setZoom(pinch0.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch0.d); return; }
    if (drag) {
      const mx = e.clientX - prev.x, my = e.clientY - prev.y;
      drag.moved += Math.abs(mx) + Math.abs(my);
      if (drag.moved < 5) return;                                // erst ab ein paar Pixeln gilt es als Ziehen, davor als Tippen
      rotateBy(mx * scale, my * scale); vel.x = mx * scale * 0.6; vel.y = my * scale * 0.6;
    }
  });
  function endPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    const wasDrag = drag; pointers.delete(e.pointerId); if (pointers.size < 2) pinch0 = null;
    if (wasDrag && e.type === 'pointerup' && wasDrag.moved < 5 && state.pickEnabled && onPick) {
      const r = cv.getBoundingClientRect(), s = cv.width / r.width;
      const hit = inverse((e.clientX - r.left) * s, (e.clientY - r.top) * s);
      if (hit) { vel.x = vel.y = 0; onPick(hit); }
    }
    if (pointers.size === 0) { drag = null; wrap.classList.remove('dragging'); }
  }
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  cv.addEventListener('wheel', (e) => { if (opts.zoomButtons !== false && e.ctrlKey) { e.preventDefault(); setZoom(view.zoom * Math.exp(-e.deltaY * 0.01)); } }, { passive: false });
  if (opts.zoomButtons !== false) document.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => setZoom(view.zoom * (b.dataset.zoom === 'in' ? 1.6 : 1 / 1.6))));

  /* ---------- Schleife ---------- */
  function loop(now) {
    if (active) { stepAnim(now); tickPhysics(); frame(now); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  /* ---------- Städte (nur für den Namen des Tipps) ---------- */
  function nearestCity(lat, lon) {
    let best = null, bd = 1e9;
    for (const c of window.CITIES || []) {
      const d = haversine({ lat, lon }, { lat: c[1], lon: c[2] });
      if (d < bd) { bd = d; best = c; }
    }
    return best ? { name: best[0], dist: bd } : null;
  }

  resize();
  const api = {
    view, state, stats, haversine, midpoint, nearestCity, animateTo, setZoom, inverse,
    setActive(on) { if (on && !active) dirty = true; active = on; },
    reset(lat, lon, zoom) { anim = null; vel.x = vel.y = 0; view.lat = lat; view.lon = lon; view.zoom = zoom; dirty = true; },
    angleTo(p) {                                                      // Winkel (Grad) zwischen Blickpunkt und Ort
      const a = toVec(view), b = toVec(p);
      return Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)) / RAD;
    },
    setPing(k) { state.ping = k; },
    countryAt, setHighlight(idx) { state.highlight = idx; }, setHighlightAlpha(a) { state.hlA = a; },
    onPick(fn) { onPick = fn; },
    setPickEnabled(on) { state.pickEnabled = on; wrap.classList.toggle('pick', on); },
    setGuess(p) { state.guess = p; },
    setTarget(p) { state.target = p; state.targetPop = 0; },
    setArc(a) { state.arc = a; },
    setTargetPop(s) { state.targetPop = s; },
    resize, project,
    setView(lat, lon, zoom) { view.lat = lat; view.lon = lon; view.zoom = zoom; dirty = true; },
    markDirty() { dirty = true; },
    size: () => ({ N, CW }),
    toCanvas(clientX, clientY) { const r = cv.getBoundingClientRect(), s = cv.width / r.width; return { x: (clientX - r.left) * s, y: (clientY - r.top) * s }; },
  };
  state.targetPop = 0;
  return api;
  }   // Ende create()

  const wrapEl = document.getElementById('globeWrap'), cvEl = document.getElementById('globe');
  T.createGlobe = create;
  T.globeUtil = { haversine, midpoint, slerp, toVec, fromVec, countryAt };
  T.globe = wrapEl && cvEl ? create(wrapEl, cvEl) : null;       // der Globus für das Raten (Screen "Wo ist …?"), falls im HTML vorhanden
})();
