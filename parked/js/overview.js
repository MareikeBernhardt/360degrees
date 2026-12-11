/* ==========================================================
   Screen 5: Übersicht
   Alle gespeicherten Orte auf einer runden Weltkarte (Blick auf den Nordpol,
   Azimutalprojektion). Orte, die nah beieinander liegen, werden zu einem
   größeren Kreis zusammengefasst; die Zahl im Kreis sagt, wie viele es sind.
   "Europa" zoomt in die Karte, dabei teilen sich die Kreise wieder auf.
   Gesteuert wird alles von main.js über T360.overview.update(m1, m2, time):
     m1 = 0..1  Übergang Screen 4 -> 5   (Karte dreht herein, Titel steigt auf)
     m2 = 0..1  Übergang Screen 5 -> 6   (Karte dreht weiter und blendet aus)
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  // Drehung und Vergrößerung der Karte auf dem Weg zu Screen 6 (das Milchglas nutzt dieselben Werte)
  // ===== EINSTELLUNG Drehrichtung =====
  // Winkel (in Grad), um den sich die Karte auf dem Weg zu Screen 6 dreht. Das Vorzeichen bestimmt die Richtung
  // für ALLE Drehungen der Übergänge (Karte herein, Karte hinaus, Milchglas): positiv = im Uhrzeigersinn, negativ = dagegen.
  const SPIN_DEG = 40;
  const mapOut = (m2) => { const k = ease(e(m2, 0, 0.5)); return { a: SPIN_DEG * k, sc: 1 + 0.4 * k }; };
  const DIR = SPIN_DEG < 0 ? -1 : 1;
  const RAD = Math.PI / 180;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#overview'), zone = $('#mapZone'), spin = $('#mapSpin'), cv = $('#mapCv'), title = $('#ovTitle');
  const cap = $('#ovCap'), capN = $('#ovN'), capK = $('#ovK'), tip = $('#ovTip'), pills = $('#mapPills'), srOut = $('#ovSr');
  if (!sec || !cv || !window.PLACES) return;
  const ctx = cv.getContext('2d');
  const PLACES = window.PLACES;
  const NAVY = '33,35,78', LILA = '153,157,199', WEISS = '255,246,246', ORANGE = '251,101,75';

  /* ---------- Projektion: Blick von oben auf den Nordpol ----------
     Mitte = Nordpol, Rand = Südpol (Entfernung vom Pol = Breitengrad).
     Der Nullmeridian zeigt nach unten: Europa liegt unten, Norden ist oben, Osten rechts. */
  const proj = (lon, lat) => { const rho = (90 - lat) / 180, th = lon * RAD; return [rho * Math.sin(th), rho * Math.cos(th)]; };

  // Land (Antarktis lassen wir weg, sie würde den ganzen Rand füllen)
  const rings = [];
  for (const c of window.COUNTRIES || []) {
    if (c.n === 'Antarktis') continue;
    for (const poly of c.p) for (const r of poly) {
      const a = new Float32Array(r.length);
      for (let i = 0; i < r.length; i += 2) { const q = proj(r[i], r[i + 1]); a[i] = q[0]; a[i + 1] = q[1]; }
      rings.push(a);
    }
  }

  // Orte in Kartenkoordinaten
  const pts = PLACES.map((p, i) => { const q = proj(p.lon, p.lat); return { i, x: q[0], y: q[1], name: p.name, lat: p.lat, lon: p.lon }; });
  const isEU = (p) => p.lat >= 34 && p.lat <= 72 && p.lon >= -25 && p.lon <= 45;
  const euPts = pts.filter((p) => isEU(PLACES[p.i]));
  const eu = (() => {
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const p of euPts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, half = Math.max(x1 - x0, y1 - y0) / 2;
    return { cx, cy, s: clamp(0.62 / Math.max(half, 0.02), 1, 12) };
  })();
  const VIEWS = { world: { cx: 0, cy: 0, s: 1 }, europe: eu };

  /* ---------- Größe ---------- */
  let W = 0, DPR = 1, Rpx = 1, r0 = 5;
  const bg = document.createElement('canvas'), bctx = bg.getContext('2d');
  function resize() {
    const w = zone.clientWidth; if (!w) return;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = w; cv.width = bg.width = Math.round(w * DPR); cv.height = bg.height = Math.round(w * DPR);
    Rpx = w / 2;                                              // Scheibe = Zone = gleiche Größe wie der Globus
    r0 = clamp(w / 70, 4, 8);
    bgKey = ''; layers.forEach((l) => (l.cl = buildClusters(l.s))); dirty = true;
  }

  /* ---------- Ansicht (Mitte + Zoom) ---------- */
  let view = { ...VIEWS.world }, mode = 'world', tween = null;
  const toScreen = (x, y, v = view) => [W / 2 + (x - v.cx) * v.s * Rpx, W / 2 + (y - v.cy) * v.s * Rpx];

  /* ---------- Gruppen bilden: nahe Orte werden ein Kreis ---------- */
  const radius = (n) => r0 * (1 + 1.15 * Math.log(n));
  function buildClusters(s) {
    const cl = [];
    for (const p of pts) {
      let best = null, bd = 1e9;
      for (const c of cl) {
        const d = Math.hypot(c.x - p.x, c.y - p.y) * s * Rpx;
        if (d < (c.r + r0) * 0.92 && d < bd) { best = c; bd = d; }
      }
      if (best) {
        const n = best.ids.length;
        best.x = (best.x * n + p.x) / (n + 1); best.y = (best.y * n + p.y) / (n + 1);
        best.ids.push(p.i); best.r = radius(n + 1);
      } else cl.push({ x: p.x, y: p.y, ids: [p.i], r: r0 });
    }
    // noch einmal zusammenführen, falls sich durch das Wachsen Kreise berühren
    for (let pass = 0; pass < 3; pass++) {
      let merged = false;
      for (let a = 0; a < cl.length && !merged; a++) for (let b = a + 1; b < cl.length; b++) {
        const A = cl[a], B = cl[b];
        if (Math.hypot(A.x - B.x, A.y - B.y) * s * Rpx < (A.r + B.r) * 0.8) {
          const n = A.ids.length, m = B.ids.length;
          A.x = (A.x * n + B.x * m) / (n + m); A.y = (A.y * n + B.y * m) / (n + m);
          A.ids = A.ids.concat(B.ids); A.r = radius(A.ids.length); cl.splice(b, 1); merged = true; break;
        }
      }
      if (!merged) break;
    }
    // Reihenfolge fürs Einblenden: von der Mitte der Karte nach außen
    cl.forEach((c) => { c.d = Math.hypot(c.x, c.y); });
    cl.sort((a, b) => b.ids.length - a.ids.length);                 // große zuerst zeichnen = nach unten
    return cl;
  }
  // Schichten: beim Wechsel Welt/Europa blendet die alte Gruppierung aus, die neue ein
  let layers = [{ s: 1, cl: [], a: 1 }];
  let bgKey = '', dirty = true;

  /* ---------- Hintergrundbild der Karte (Scheibe, Land, Gitter) ---------- */
  function paintBase() {
    const key = view.cx.toFixed(4) + view.cy.toFixed(4) + view.s.toFixed(4) + W;
    if (key === bgKey) return;
    bgKey = key;
    const c = bctx, S = view.s * Rpx;
    const [ox, oy] = toScreen(0, 0);
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.clearRect(0, 0, W, W);
    c.save();
    c.beginPath(); c.arc(W / 2, W / 2, Rpx, 0, Math.PI * 2); c.clip();     // Welt: ganze Scheibe, Europa: runde Lupe
    c.fillStyle = `rgba(${NAVY},.46)`; c.fillRect(0, 0, W, W);
    // Land
    c.beginPath();
    for (const a of rings) {
      c.moveTo(W / 2 + (a[0] - view.cx) * S, W / 2 + (a[1] - view.cy) * S);
      for (let i = 2; i < a.length; i += 2) c.lineTo(W / 2 + (a[i] - view.cx) * S, W / 2 + (a[i + 1] - view.cy) * S);
      c.closePath();
    }
    c.fillStyle = `rgba(${LILA},.92)`; c.fill('evenodd');
    c.lineWidth = 0.6; c.strokeStyle = `rgba(${LILA},.92)`; c.stroke();
    // Gitter: Ringe alle 30° Breite, 8 Strahlen
    c.lineWidth = 1; c.strokeStyle = `rgba(${WEISS},.22)`;
    c.beginPath();
    for (const lat of [60, 30, 0, -30, -60]) { const r = (90 - lat) / 180 * S; c.moveTo(ox + r, oy); c.arc(ox, oy, r, 0, Math.PI * 2); }
    for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4; c.moveTo(ox, oy); c.lineTo(ox + Math.cos(t) * S, oy + Math.sin(t) * S); }
    c.stroke();
    c.restore();
    c.lineWidth = 1.5; c.strokeStyle = `rgba(${WEISS},.5)`;
    c.beginPath(); c.arc(W / 2, W / 2, Rpx - 0.75, 0, Math.PI * 2); c.stroke();
  }

  /* ---------- Zeichnen ---------- */
  let appear = 0;                    // 0..1: Kreise ploppen von der Mitte nach außen auf
  let hover = null;                  // { layer, idx }
  let cur = null;                    // der Ort des Spiels (wird weiß umringt)
  const backOut = (t) => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

  function draw(time) {
    paintBase();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const L of layers) {
      if (L.a <= 0.003) continue;
      for (let k = 0; k < L.cl.length; k++) {
        const c = L.cl[k], [x, y] = toScreen(c.x, c.y);
        if (Math.hypot(x - W / 2, y - W / 2) > Rpx - 2) continue;
        const delay = clamp(c.d * 1.1, 0, 0.55);
        const g = reduce ? 1 : backOut(clamp((appear - delay) / 0.45));
        if (g <= 0.01) continue;
        const r = c.r * g, hot = hover && hover.layer === L && hover.idx === k;
        ctx.globalAlpha = L.a;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${ORANGE},${hot ? 0.95 : 0.66})`; ctx.fill();
        ctx.lineWidth = hot ? 2 : 1.2; ctx.strokeStyle = hot ? `rgb(${WEISS})` : `rgba(${ORANGE},1)`; ctx.stroke();
        if (c.ids.length > 1 && r > 9) {
          ctx.fillStyle = `rgb(56,51,51)`; ctx.font = `700 ${Math.round(clamp(r * 0.62, 11, 20))}px Akshar, sans-serif`;
          ctx.fillText(String(c.ids.length), x, y + 1);
        }
        // der Ort aus dem Spiel: weißer, pulsierender Ring
        if (cur != null && c.ids.indexOf(cur) >= 0 && appear > 0.9) {
          const ph = ((time || 0) / 1700) % 1;
          ctx.globalAlpha = L.a * (1 - ph) * 0.9;
          ctx.lineWidth = 1.6; ctx.strokeStyle = `rgb(${WEISS})`;
          ctx.beginPath(); ctx.arc(x, y, r + 3 + ph * 16, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = L.a * 0.95; ctx.beginPath(); ctx.arc(x, y, r + 2.5, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Hover / Tippen ---------- */
  function hit(clientX, clientY) {
    const R = cv.getBoundingClientRect(), x = (clientX - R.left) * (W / R.width), y = (clientY - R.top) * (W / R.height);
    const L = layers[layers.length - 1]; let best = null, bd = 1e9;
    L.cl.forEach((c, k) => { const [sx, sy] = toScreen(c.x, c.y); const d = Math.hypot(sx - x, sy - y); if (d < c.r + 6 && d < bd) { bd = d; best = { layer: L, idx: k, sx, sy, c }; } });
    return best;
  }
  function showTip(h) {
    if (!h) { tip.classList.remove('on'); if (hover) { hover = null; dirty = true; } return; }
    hover = { layer: h.layer, idx: h.idx }; dirty = true;
    const names = h.c.ids.map((i) => PLACES[i].name);
    if (names.length === 1) tip.innerHTML = '<b></b>';
    else tip.innerHTML = '<b></b><br><span></span>';
    tip.querySelector('b').textContent = names.length === 1 ? names[0] : `${names.length} Orte`;
    if (names.length > 1) tip.querySelector('span').textContent = names.slice(0, 4).join(', ') + (names.length > 4 ? ` und ${names.length - 4} weitere` : '');
    const zr = zone.getBoundingClientRect(), sr = sec.getBoundingClientRect();
    const px = zr.left - sr.left + h.sx * (zr.width / W), py = zr.top - sr.top + h.sy * (zr.height / W) - h.c.r - 8;
    const half = tip.offsetWidth / 2;
    tip.style.left = clamp(px, half + 8, sr.width - half - 8) + 'px';
    tip.style.top = Math.max(py, tip.offsetHeight + 8) + 'px';
    tip.classList.add('on');
  }
  cv.addEventListener('pointermove', (ev) => { if (ev.pointerType === 'mouse') showTip(hit(ev.clientX, ev.clientY)); });
  cv.addEventListener('pointerdown', (ev) => { const h = hit(ev.clientX, ev.clientY); showTip(h); });
  cv.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') showTip(null); });
  window.addEventListener('scroll', () => { if (hover && !sec.classList.contains('live')) showTip(null); }, { passive: true });

  /* ---------- Welt / Europa ---------- */
  let from = null;
  function setMode(m, instant) {
    if (m === mode && !instant) return;
    mode = m;
    pills.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === m)));
    const to = VIEWS[m];
    showTip(null);
    const nl = { s: to.s, cl: buildClusters(to.s), a: 0 };
    if (instant) { layers = [{ ...nl, a: 1 }]; view = { ...to }; bgKey = ''; dirty = true; }
    else { layers.push(nl); from = { ...view }; tween = { t0: null, dur: 1500, to }; }
    // Zahl unter der Karte
    const n = m === 'europe' ? euPts.length : PLACES.length, key = m === 'europe' ? 'davon in Europa' : 'gespeicherte Orte';
    capK.classList.add('swap');
    setTimeout(() => { capK.textContent = key; capK.classList.remove('swap'); }, 220);
    countTo(n);
    srOut.textContent = m === 'europe' ? `${euPts.length} der ${PLACES.length} Orte liegen in Europa.` : `${PLACES.length} gespeicherte Orte weltweit.`;
  }
  pills.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) setMode(b.dataset.view); });

  /* ---------- Zahl (zählt hoch) ---------- */
  let nShown = 0, nTween = null;
  function countTo(n, dur = 900) { nTween = { from: nShown, to: n, t0: null, dur }; }

  /* ---------- Pro Bild (von main.js) ---------- */
  let appT = 0, lastTime = 0, wasIn = false;
  function update(m1, m2, time) {
    const vis = m1 > 0.004 && m2 < 0.55;
    sec.style.visibility = vis ? 'visible' : 'hidden';
    if (!vis) { if (m1 <= 0.004) { appear = 0; appT = 0; wasIn = false; nShown = 0; capN.textContent = '0'; if (mode !== 'world') setMode('world', true); } return; }
    if (!W) resize();
    const dt = Math.min(0.1, Math.max(0, (time - (lastTime || time)) / 1000)); lastTime = time;

    // Übergänge: herein (m1) und weiter nach Screen 6 (m2)
    // herein: gleiche Stelle und Größe wie der Globus, nur dreht sich die Karte ein
    // weiter: Karte dreht und wächst (T360.mapOut), das Milchglas übernimmt an genau dieser Stelle (searches.js)
    const inn = ease(e(m1, 0.08, 0.75)), mo = mapOut(m2);
    const rot = -70 * DIR * (1 - inn) + mo.a, sc = mo.sc;
    zone.style.opacity = (ease(e(m1, 0.1, 0.55)) * (1 - ease(e(m2, 0.12, 0.5)))).toFixed(3);
    spin.style.transform = (inn >= 1 && m2 <= 0) ? 'none' : `rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
    const tIn = ease(e(m1, 0.32, 0.82)), tOut = ease(e(m2, 0, 0.3));
    title.style.opacity = (tIn * (1 - tOut)).toFixed(3);
    title.style.transform = `translateY(${((1 - tIn) * 5 - tOut * 3).toFixed(2)}vh)`;
    const uIn = ease(e(m1, 0.62, 0.95)) * (1 - ease(e(m2, 0, 0.3)));
    cap.style.opacity = uIn.toFixed(3); pills.style.opacity = uIn.toFixed(3);
    cap.style.transform = `translateY(${((1 - uIn) * 2).toFixed(2)}vh)`;
    const live = m1 > 0.92 && m2 < 0.03;
    sec.classList.toggle('live', live);
    pills.classList.toggle('live', live);

    // Kreise aufploppen, sobald die Karte steht (zeitbasiert, rückwärts beim Zurückscrollen)
    const goIn = m1 > 0.55 && m2 < 0.6;
    if (goIn && !wasIn) { cur = null; const g = T.game && T.game.place; if (g) { const i = PLACES.findIndex((p) => p.name === g.name && Math.abs(p.lat - g.lat) < 1e-6); cur = i >= 0 ? i : null; } }
    wasIn = goIn;
    const tgt = goIn ? 1 : 0;
    appT += clamp(tgt - appT, -dt / 0.9, dt / 1.7);
    appear = reduce ? tgt : appT * 1.2;
    if (nShown === 0 && goIn && !nTween) countTo(mode === 'europe' ? euPts.length : PLACES.length, 1400);

    // Zoom Welt <-> Europa
    if (tween) {
      if (tween.t0 == null) tween.t0 = time;
      const k = clamp((time - tween.t0) / tween.dur), q = ease(k);
      view = { cx: from.cx + (tween.to.cx - from.cx) * q, cy: from.cy + (tween.to.cy - from.cy) * q, s: Math.exp(Math.log(from.s) + (Math.log(tween.to.s) - Math.log(from.s)) * q) };
      const top = layers[layers.length - 1];
      top.a = ease(e(k, 0.25, 0.85));
      for (let i = 0; i < layers.length - 1; i++) layers[i].a = 1 - top.a;
      if (k >= 1) { layers = [top]; top.a = 1; tween = null; view = { ...VIEWS[mode] }; }
      dirty = true;
    }
    if (nTween) {
      if (nTween.t0 == null) nTween.t0 = time;
      const k = clamp((time - nTween.t0) / nTween.dur);
      nShown = nTween.from + (nTween.to - nTween.from) * easeOut(k);
      capN.textContent = String(Math.round(nShown));
      if (k >= 1) { nShown = nTween.to; nTween = null; }
    }
    draw(time);
  }

  window.addEventListener('resize', () => { if (W) { W = 0; resize(); } });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { dirty = true; });
  window.addEventListener('t360:roll', () => { cur = null; });

  // Lage und Durchmesser der Karte (Pixel, im Bühnen-Koordinatensystem) – für den Übergang zum Milchglas
  const geom = () => ({ cx: zone.offsetLeft + zone.offsetWidth / 2, cy: zone.offsetTop + zone.offsetHeight / 2, d: zone.offsetWidth });
  T.mapOut = mapOut; T.spinDir = DIR;
  T.overview = { update, setMode, resize, geom, views: VIEWS, europeCount: euPts.length };
})();
