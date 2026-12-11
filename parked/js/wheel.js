/* ==========================================================
   Screen 9: Jahresrad  (+ Bergkette als Detail)
   Das Glas ist die Nabe des Rads. Um die Nabe liegen drei Ringe (innen 2024, außen 2026) mit je 12 Zacken (Januar bis Dezember).
   Länge der Zacke = Zahl der Einträge im Suchverlauf in dem Monat (alle Ringe gleicher Maßstab).
   Klick auf eine Zacke: das Rad rückt zur Seite und die Bergkette zeigt die Tage dieses Monats (3 Jahre übereinander).
   Daten: data/timeline.js. T360.wheel.update(m7, time) kommt von main.js (m7 = Screen 8 -> 9, 0..1).
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const lerp = (a, b, t) => a + (b - a) * t;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#searches'), root = $('#wheel'), cv = $('#whCv'), TL = window.TIMELINE;
  if (!root || !cv || !TL) return;
  const ctx = cv.getContext('2d');
  const head = $('#whHead'), hMonth = $('#whMonth'), hSub = $('#whSub'), back = $('#whBack'), tip = $('#whTip');
  const note = $('#whNote'), mkEl = $('#whMk'), hint = $('#whHint'), sr = $('#whSr');
  const o9 = $('#o9'), o9N = $('#o9N'), o9L = $('#o9L');

  // ===== EINSTELLUNGEN =====
  const WHEEL_SIZE_DESKTOP = 0.43;   // Radius des Rads (mit Monatsnamen) in Bildschirmhöhen
  const DETAIL_SCALE = 0.62;         // wie klein das Rad wird, wenn die Bergkette erscheint (Handy: 0.5)
  const SPIKE_LEN = 1.5;             // Länge des längsten Monats (Juni 2025) in Ringabständen: über 1 ragt er in den nächsten Ring hinein
  const SPIKE_WIDTH = 0.64;          // Breite der Zacke im Verhältnis zum Monatsabschnitt (0..1)

  const YEARS = [2024, 2025, 2026];                    // Ringe von innen nach außen
  const COL = { 2026: [251, 101, 75], 2025: [153, 157, 199], 2024: [217, 217, 217] };
  const MN = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const MS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const rgba = (y, a) => `rgba(${COL[y][0]},${COL[y][1]},${COL[y][2]},${a})`;
  const MAXC = Math.max.apply(null, YEARS.map((y) => Math.max.apply(null, TL.months[y])));
  const dim = (y, m) => new Date(y, m + 1, 0).getDate();
  const total = (y) => TL.months[y].reduce((a, b) => a + b, 0);
  const yday0 = (y, m) => Math.round((new Date(y, m, 1) - new Date(y, 0, 1)) / 864e5);
  const dayVal = (y, m, d) => TL.days[y][yday0(y, m) + d] || 0;           // d = 0 .. dim-1

  let year = T.year || 2026, sel = null, hover = null, wd = 0, wdT = 0, lastT = 0, vis = false, shown = 0;
  let W = 0, H = 0, dpr = 1, mobile = false, lastPlace = null, mark = null, m7s = 0, dayHover = -1;
  const em = { 2024: 0, 2025: 0, 2026: 1 };
  const hv = {}; YEARS.forEach((y) => { hv[y] = new Array(12).fill(0); });
  const cur = {}; YEARS.forEach((y) => { cur[y] = new Array(31).fill(0); });

  /* ---------- Maße ---------- */
  function geom(w, h, d) {
    const mob = w < 700;
    const R0 = mob ? Math.min(0.47 * w, 0.36 * h) : Math.min(WHEEL_SIZE_DESKTOP * h, 0.36 * w);
    const cx0 = w / 2, cy0 = mob ? 0.42 * h : 0.52 * h;
    const s = mob ? 0.5 : DETAIL_SCALE;
    const cxD = mob ? w / 2 : 0.27 * w, cyD = mob ? 0.2 * h : 0.5 * h;
    const Rlab = R0 * lerp(1, s, d), cx = lerp(cx0, cxD, d), cy = lerp(cy0, cyD, d);
    const Rout = Rlab - (mob ? 20 : 26), Rh = Rout * (mob ? 0.33 : 0.29), r0 = Rh + Rout * 0.07;
    const delta = (Rout - r0) / 3;
    return { cx, cy, Rlab, Rout, Rh, r0, delta, ppu: delta * SPIKE_LEN / MAXC, mob };
  }
  T.wheel = { hubPose: (w, h) => { const g = geom(w, h, wd); return { d: 2 * g.Rh, cx: g.cx, cy: g.cy }; } };
  function region() {      // Bergkette
    return mobile ? { x0: 0.1 * W, x1: 0.94 * W, y0: 0.53 * H, y1: 0.77 * H } : { x0: 0.545 * W, x1: 0.95 * W, y0: 0.3 * H, y1: 0.7 * H };
  }
  const ang = (i) => ((-90 + 30 * i + 15) * Math.PI) / 180;

  /* ---------- Mein Ort: Besuchs- oder Suchmonat markieren ---------- */
  function refreshMark() {
    const pl = T.game && T.game.place;
    if (pl === lastPlace) return; lastPlace = pl; mark = null;
    if (!pl) { mkEl.textContent = ''; return; }
    const tryD = (s, kind) => { if (!s) return false; const d = new Date(s); if (isNaN(d) || !TL.months[d.getFullYear()]) return false; mark = { y: d.getFullYear(), m: d.getMonth(), d: d.getDate() - 1, kind, name: pl.name }; return true; };
    if (!tryD(pl.besucht, 'visit')) tryD(pl.erste_suche, 'search');
    mkEl.style.display = mark ? '' : 'none';
    mkEl.textContent = mark ? (mark.kind === 'visit' ? 'Besucht: ' : 'Erste Suche: ') + pl.name + ', ' + MN[mark.m] + ' ' + mark.y : '';
  }

  /* ---------- Hub-Text im Glas ---------- */
  let lastHub = '';
  function setHub(num, label) {
    const k = num + '|' + label; if (k === lastHub) return; lastHub = k;
    o9N.textContent = num; o9L.textContent = label;
  }

  /* ---------- Treffer ---------- */
  function hitWheel(px, py) {
    const g = geom(W, H, wd), dx = px - g.cx, dy = py - g.cy, r = Math.hypot(dx, dy);
    if (r < g.r0 - 4 || r > g.Rout + 2) return null;
    let a = (Math.atan2(dy, dx) * 180) / Math.PI + 90; a = ((a % 360) + 360) % 360;
    const m = Math.floor(a / 30) % 12;
    const within = Math.abs(((a - 30 * m - 15) + 540) % 360 - 180) <= 15 * SPIKE_WIDTH + 3;     // Winkel innerhalb der Zacke?
    if (within) for (let k = 2; k >= 0; k--) { const rk = g.r0 + k * g.delta, len = TL.months[YEARS[k]][m] * g.ppu; if (r >= rk - 2 && r <= rk + len + 4) return { m, y: YEARS[k] }; }
    const k = clamp(Math.floor((r - (g.r0 - 3)) / g.delta), 0, 2);
    return { m, y: YEARS[k] };
  }
  function dayAt(px) {
    const R = region(), N = dim(year, sel ? sel.m : 0);
    if (px < R.x0 - 8 || px > R.x1 + 8) return -1;
    return clamp(Math.round(((px - R.x0) / (R.x1 - R.x0)) * (N - 1)), 0, N - 1);
  }
  function pos(ev) { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }

  function openMonth(m, y) {
    if (y !== year) { const b = document.querySelector('#years button[data-year="' + y + '"]'); if (b) b.click(); }
    sel = { m }; wdT = 1; dayHover = -1; tip.style.opacity = 0;
    sr.textContent = `${MN[m]} ${y}: ${fmt(TL.months[y][m])} Suchanfragen. Die Bergkette zeigt die einzelnen Tage.`;
  }
  function closeMonth() { wdT = 0; sel = null; dayHover = -1; tip.style.opacity = 0; }
  back.addEventListener('click', closeMonth);
  window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && wdT) closeMonth(); });
  cv.addEventListener('pointermove', (ev) => {
    const [px, py] = pos(ev), h = hitWheel(px, py);
    hover = h; cv.style.cursor = h ? 'pointer' : '';
    dayHover = wdT && !h ? dayAt(px) : -1;
    if (dayHover >= 0) placeTip(px, py);
  });
  cv.addEventListener('pointerdown', (ev) => {          // Touch: Tippen auf die Bergkette zeigt das Hover-Fenster
    if (!wdT) return; const [px, py] = pos(ev); if (hitWheel(px, py)) return;
    dayHover = dayAt(px); if (dayHover >= 0) placeTip(px, py);
  });
  cv.addEventListener('pointerleave', () => { hover = null; dayHover = -1; tip.style.opacity = 0; cv.style.cursor = ''; });
  cv.addEventListener('click', (ev) => { const [px, py] = pos(ev), h = hitWheel(px, py); if (h) openMonth(h.m, h.y); });
  window.addEventListener('t360:year', (ev) => { year = ev.detail.year; });

  function placeTip(px, py) {
    if (!sel || dayHover < 0) { tip.style.opacity = 0; return; }
    const d = dayHover, v = dayVal(year, sel.m, d);
    tip.innerHTML = `<b>${d + 1}. ${MN[sel.m]} ${year}</b><br>${fmt(v)} Einträge`;
    const R = region(), N = dim(year, sel.m), x = R.x0 + (d / (N - 1)) * (R.x1 - R.x0);
    tip.style.left = clamp(x, 70, W - 70) + 'px'; tip.style.top = Math.max(8, py - 70) + 'px'; tip.style.opacity = 1;
  }

  /* ---------- Zeichnen ---------- */
  function sizeCanvas() {
    const w = sec.clientWidth, h = sec.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d; mobile = W < 700;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
  }
  function spikePath(g, k, i, len) {
    const rk = g.r0 + k * g.delta, a = ang(i), hw = (Math.PI / 12) * SPIKE_WIDTH;
    ctx.beginPath(); ctx.arc(g.cx, g.cy, rk, a - hw, a + hw); ctx.arc(g.cx, g.cy, rk + len, a + hw, a - hw, true); ctx.closePath();
  }
  const FONT = '"Akshar", sans-serif';
  function drawWheel(g, m7, a9) {
    // Grundlinien der drei Ringe
    ctx.lineWidth = 1;
    for (let k = 0; k < 3; k++) { ctx.strokeStyle = `rgba(255,246,246,${0.16 * a9})`; ctx.beginPath(); ctx.arc(g.cx, g.cy, g.r0 + k * g.delta, 0, Math.PI * 2); ctx.stroke(); }
    // Zacken
    const growRaw = (k, i) => ease(e(m7, 0.32 + 0.014 * i + 0.05 * k, 0.8 + 0.014 * i + 0.05 * k));
    YEARS.forEach((y, k) => {
      for (let i = 0; i < 12; i++) {
        const c = TL.months[y][i], gr = growRaw(k, i);
        const len = c * g.ppu * gr; if (len < 1) continue;
        const h = hv[y][i], alpha = (0.5 + 0.5 * em[y]) * (0.9 + 0.1 * h);
        spikePath(g, k, i, len);
        ctx.fillStyle = rgba(y, (0.26 + 0.22 * h) * alpha); ctx.fill();
        ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.strokeStyle = rgba(y, alpha); ctx.stroke();
      }
    });
    // Markierung: mein Ort (Besuchsmonat)
    if (mark && TL.months[mark.y]) {
      const k = YEARS.indexOf(mark.y), gr = growRaw(k, mark.m), len = TL.months[mark.y][mark.m] * g.ppu * gr, rk = g.r0 + k * g.delta + len + 9, a = ang(mark.m);
      const x = g.cx + Math.cos(a) * rk, y = g.cy + Math.sin(a) * rk, pulse = 1 + 0.18 * Math.sin(performance.now() / 380);
      ctx.globalAlpha = a9 * gr; ctx.fillStyle = 'rgba(33,35,78,.9)'; ctx.beginPath(); ctx.arc(x, y, 7 * pulse, 0, 7); ctx.fill();
      ctx.fillStyle = '#FFF6F6'; ctx.beginPath(); ctx.arc(x, y, 4.2, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    }
    // Jahreszahlen an der Nahtstelle Dezember/Januar
    ctx.font = `700 ${g.mob ? 10 : 12}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (g.delta > 22) YEARS.forEach((y, k) => {
      const ry = g.cy - (g.r0 + k * g.delta + 1), tw = ctx.measureText(y).width + 8, th = g.mob ? 14 : 17;
      ctx.fillStyle = `rgba(33,35,78,${0.9 * a9})`; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(g.cx - tw / 2, ry - th / 2 - 8, tw, th, 4); else ctx.rect(g.cx - tw / 2, ry - th / 2 - 8, tw, th); ctx.fill();
      ctx.fillStyle = rgba(y, (0.7 + 0.3 * em[y]) * a9); ctx.fillText(String(y), g.cx, ry - 7.5);
    });
    // Monatsnamen
    ctx.font = `600 ${g.mob ? 11 : 15}px ${FONT}`;
    for (let i = 0; i < 12; i++) {
      const a = ang(i), rr = g.Rout + (g.mob ? 11 : 15), act = (hover && hover.m === i) || (sel && sel.m === i && wd > 0.5);
      ctx.fillStyle = `rgba(255,246,246,${(act ? 1 : 0.62) * a9})`; ctx.fillText(MS[i], g.cx + Math.cos(a) * rr, g.cy + Math.sin(a) * rr);
    }
    // hervorgehobener Monat: dünne Linie von der Nabe nach außen
    const hm = hover ? hover.m : (sel && wd > 0.5 ? sel.m : -1);
    if (hm >= 0) { const a = ang(hm); ctx.strokeStyle = 'rgba(255,246,246,.2)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(g.cx + Math.cos(a) * g.Rh * 1.08, g.cy + Math.sin(a) * g.Rh * 1.08); ctx.lineTo(g.cx + Math.cos(a) * g.Rout, g.cy + Math.sin(a) * g.Rout); ctx.stroke(); }
  }
  function curve(pts) {            // glatte Kurve durch alle Punkte, ohne über die Spitzen hinauszuschießen
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const lo = Math.min(p1[1], p2[1]), hi = Math.max(p1[1], p2[1]);
      const c1y = clamp(p1[1] + (p2[1] - p0[1]) / 6, lo, hi), c2y = clamp(p2[1] - (p3[1] - p1[1]) / 6, lo, hi);
      ctx.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, c1y, p2[0] - (p3[0] - p1[0]) / 6, c2y, p2[0], p2[1]);
    }
  }
  function niceStep(max) { for (const s of [5, 10, 20, 25, 50, 100, 200, 250, 500]) if (max / s <= 5) return s; return 500; }
  function drawRange(a) {
    if (a < 0.01 || !sel) return;
    const R = region(), m = sel.m, N = dim(year, m), sm = reduce ? 1 : 0.22;
    // Werte weich auf den neuen Monat zeigen lassen
    let mx = 10;
    YEARS.forEach((y) => { for (let d = 0; d < 31; d++) { const tgt = d < dim(y, m) ? dayVal(y, m, d) : 0; cur[y][d] += (tgt - cur[y][d]) * sm; if (d < dim(y, m)) mx = Math.max(mx, tgt); } });
    const step = niceStep(mx), top = Math.ceil(mx / step) * step, h = R.y1 - R.y0, sx = (d) => R.x0 + (d / (N - 1)) * (R.x1 - R.x0), sy = (v) => R.y1 - (v / top) * h;
    ctx.globalAlpha = a;
    // Hilfslinien + Zahlen
    ctx.font = `400 ${mobile ? 11 : 13}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
    for (let v = 0; v <= top; v += step) {
      ctx.strokeStyle = v === 0 ? 'rgba(255,246,246,.45)' : 'rgba(255,246,246,.1)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(R.x0, sy(v)); ctx.lineTo(R.x1, sy(v)); ctx.stroke();
      ctx.fillStyle = '#FB654B'; ctx.fillText(String(v), R.x0 - 8, sy(v));
    }
    // Tage unten
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = 'rgba(153,157,199,.95)';
    for (let d = 0; d < N; d++) { const dd = d + 1; if (dd === 1 || dd % 5 === 0 || dd === N) ctx.fillText(String(dd), sx(d), R.y1 + 9); }
    ctx.fillStyle = 'rgba(153,157,199,.7)'; ctx.fillText(MN[m], (R.x0 + R.x1) / 2, R.y1 + (mobile ? 28 : 34));
    // Berge: die anderen Jahre dahinter, das gewählte Jahr vorn
    const order = YEARS.filter((y) => y !== year).concat([year]);
    order.forEach((y) => {
      const ND = Math.min(N, dim(y, m)), pts = []; for (let d = 0; d < ND; d++) pts.push([sx(d), sy(cur[y][d])]);
      if (pts.length < 2) return;
      const sel_ = y === year, al = sel_ ? 1 : 0.5;
      ctx.beginPath(); curve(pts); ctx.lineTo(pts[pts.length - 1][0], R.y1); ctx.lineTo(pts[0][0], R.y1); ctx.closePath();
      const gr = ctx.createLinearGradient(0, R.y0, 0, R.y1); gr.addColorStop(0, rgba(y, 0.42 * al)); gr.addColorStop(1, rgba(y, 0.04 * al)); ctx.fillStyle = gr; ctx.fill();
      ctx.beginPath(); curve(pts); ctx.lineWidth = sel_ ? 2.5 : 2; ctx.lineJoin = 'round'; ctx.strokeStyle = rgba(y, al); ctx.stroke();
    });
    // Beschriftung der Spitzen (nur gewähltes Jahr) und mein Ort
    ctx.textBaseline = 'bottom'; ctx.font = `600 ${mobile ? 11 : 13}px ${FONT}`;
    if (mark && mark.m === m && TL.days[mark.y] && mark.d < dim(mark.y, m) && mark.d < N) {
      // mein Ort: Punkt auf der Kurve, gestrichelte Linie nach unten durch die Achse, Beschriftung unter dem Diagramm
      const x = sx(mark.d), y = sy(cur[mark.y][mark.d]);
      const l1 = mark.name, l2 = (mark.kind === 'visit' ? 'Besucht am ' : 'Erste Suche am ') + (mark.d + 1) + '. ' + MN[m] + ' ' + mark.y;
      ctx.font = `700 ${mobile ? 12 : 15}px ${FONT}`; const w1 = ctx.measureText(l1).width;
      ctx.font = `400 ${mobile ? 11 : 13}px ${FONT}`; const w2 = ctx.measureText(l2).width, tw = Math.max(w1, w2), ly = R.y1 + (mobile ? 52 : 62);
      const tx = clamp(x, R.x0 + tw / 2 - 20, R.x1 - tw / 2 + 10);
      ctx.strokeStyle = 'rgba(255,246,246,.6)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, ly - 6); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(33,35,78,.9)'; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill(); ctx.fillStyle = '#FFF6F6'; ctx.beginPath(); ctx.arc(x, y, 4.6, 0, 7); ctx.fill();
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFF6F6'; ctx.font = `700 ${mobile ? 12 : 15}px ${FONT}`; ctx.fillText(l1, tx, ly);
      ctx.fillStyle = 'rgba(153,157,199,.95)'; ctx.font = `400 ${mobile ? 11 : 13}px ${FONT}`; ctx.fillText(l2, tx, ly + (mobile ? 16 : 20));
    }
    // Tages-Fokus
    if (dayHover >= 0 && dayHover < N) {
      const x = sx(dayHover), y = sy(cur[year][dayHover]);
      ctx.strokeStyle = 'rgba(255,246,246,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, R.y0 - 6); ctx.lineTo(x, R.y1); ctx.stroke();
      ctx.fillStyle = rgba(year, 1); ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Pro Bild ---------- */
  function update(m7, time, m8 = 0) {
    const on = m7 > 0.004 && m8 < 0.6;
    if (on !== vis) { vis = on; root.style.visibility = on ? 'visible' : 'hidden'; if (!on) { sel = null; hover = null; wd = wdT = 0; dayHover = -1; tip.style.opacity = 0; lastHub = ''; } }
    if (!on) return;
    sizeCanvas(); refreshMark();
    if (m8 > 0.004 && wdT) closeMonth();            // auf dem Weg zur Uhrzeit: Bergkette zu, das Rad zeigt wieder alle Monate
    const dt = Math.min(0.1, Math.max(0, (time - (lastT || time)) / 1000)); lastT = time;
    const sm = reduce ? 1 : 1 - Math.exp(-dt * 6);
    wd += (wdT - wd) * (reduce ? 1 : 1 - Math.exp(-dt * 4.2)); if (Math.abs(wd - wdT) < 0.0005) wd = wdT;
    YEARS.forEach((y) => { em[y] += ((y === year ? 1 : 0) - em[y]) * sm; for (let i = 0; i < 12; i++) hv[y][i] += (((hover && hover.m === i && hover.y === y) || (sel && sel.m === i && y === year) ? 1 : 0) - hv[y][i]) * sm * 1.5; });
    const a9 = e(m7, 0.5, 0.9) * (1 - e(m8, 0, 0.4)), live = m7 > 0.9 && m8 < 0.02;
    T.wd = wd;
    root.classList.toggle('on', live); root.classList.toggle('detail', wd > 0.5);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const g = geom(W, H, wd);
    drawWheel(g, m7, a9);
    drawRange(e(wd, 0.45, 1) * a9);

    // Nabe (Glas): Zahl und Beschriftung
    const hm = hover ? { m: hover.m, y: hover.y } : null;
    if (hm) setHub(fmt(TL.months[hm.y][hm.m]), `${MN[hm.m]} ${hm.y}`);
    else if (sel && wd > 0.2) setHub(fmt(TL.months[year][sel.m]), `${MN[sel.m]} ${year}`);
    else setHub(fmt(total(year)), `Suchanfragen ${year}`);
    o9.style.opacity = (e(m7, 0.55, 0.85) * (1 - e(wd, 0, 0.5)) * (1 - e(m8, 0, 0.3))).toFixed(3);

    // Texte
    const hd = e(wd, 0.5, 1) * a9;
    head.style.opacity = hd.toFixed(3); head.style.pointerEvents = hd > 0.5 ? 'auto' : 'none';
    if (sel) { hMonth.textContent = `${MN[sel.m]} ${year}`; hSub.textContent = `${fmt(TL.months[year][sel.m])} Einträge im Monat, die Kurve zeigt jeden Tag`; }
    note.style.opacity = (a9 * (1 - e(wd, 0, 0.4))).toFixed(3);
    hint.style.display = ''; tip.style.display = wd > 0.5 ? '' : 'none';
    if (wd > 0.5 && dayHover < 0) tip.style.opacity = 0;
  }
  T.wheel.update = update;
})();
