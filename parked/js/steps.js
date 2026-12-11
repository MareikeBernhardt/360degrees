/* ==========================================================
   Screen 11 bis 13: Schritte
   11  Gesamtschritte des Jahres als Punktewand (1 Punkt = 1.000 Schritte), das Glas zählt die Zahl hoch
   12  Durchschnitt pro Monat als Strahlen um das Glas (je länger und dicker, desto mehr Schritte pro Tag)
   13  Tippen auf einen Strahl: die Tage dieses Monats als Punkte auf einer Schritte-Achse, gestrichelt der Monatsdurchschnitt,
       orange der Tag, an dem ich dort war ("mein Ort")
   Daten: data/schritte.js (Apple Health). T360.steps.update(m9, m10, time) kommt von main.js:
     m9 = Uhrzeit -> Gesamtschritte, m10 = Gesamtschritte -> Monate (jeweils 0..1). Das Monatsdetail öffnet per Klick.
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

  const sec = $('#searches'), root = $('#steps'), cv = $('#stCv'), S = window.SCHRITTE;
  if (!root || !cv || !S) return;
  const ctx = cv.getContext('2d');
  const h1 = $('#stH1'), h2 = $('#stH2'), h3 = $('#stH3'), h3T = $('#stH3T'), h3P = $('#stH3P'), back = $('#stBack');
  const tip = $('#stTip'), note = $('#stNote'), info = $('#stInfo'), sr = $('#stSr'), zone = $('#glassZone'), yearsEl = $('#years');
  const o11 = $('#o11'), o11N = $('#o11N'), o11L = $('#o11L'), o11S = $('#o11S');
  const o12 = $('#o12'), o12N = $('#o12N'), o12L = $('#o12L'), o12S = $('#o12S');

  // ===== EINSTELLUNGEN =====
  const DOT_STEPS = 1000;        // ein Punkt der Punktewand = so viele Schritte
  const RAY_HALF = 15;           // halber Öffnungswinkel eines Strahls in Grad (15 = zwölf Strahlen berühren sich)
  const AXIS_MAX = 32000;        // Ende der Schritte-Achse im Monatsdetail (gleich für alle Monate und Jahre)
  const AXIS_STEP = 5000;        // Abstand der Achsenmarken

  const YEARS = [2024, 2025, 2026];
  const COL = { 2026: [251, 101, 75], 2025: [153, 157, 199], 2024: [217, 217, 217] };
  const MN = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const MS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const FONT = '"Akshar", sans-serif';
  const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const dec = (n) => String(n.toFixed(1)).replace('.', ',');

  /* ---------- Daten aufbereiten: pro Jahr und Monat Tage, Durchschnitt ---------- */
  const MON = {}, SUM = {}, SPAN = {};
  let AVGMAX = 1, MAXTOT = 1;
  YEARS.forEach((y) => {
    const arr = S.tage[y], months = []; for (let m = 0; m < 12; m++) months.push({ days: [], n: 0, sum: 0, avg: 0 });
    let first = -1, last = -1;
    arr.forEach((v, i) => {
      const dd = new Date(y, 0, 1 + i), m = dd.getMonth(), d = dd.getDate();
      months[m].days[d - 1] = v;
      if (v != null) { months[m].n++; months[m].sum += v; if (first < 0) first = i; last = i; }
    });
    months.forEach((mo) => { mo.avg = mo.n ? mo.sum / mo.n : 0; AVGMAX = Math.max(AVGMAX, mo.avg); });
    MON[y] = months; SUM[y] = S.summe[y]; MAXTOT = Math.max(MAXTOT, SUM[y].schritte);
    SPAN[y] = first < 0 ? null : { first, last, expected: last - first + 1, d0: new Date(y, 0, 1 + first), d1: new Date(y, 0, 1 + last) };
  });
  const fdate = (d) => `${d.getDate()}.${d.getMonth() + 1}.`;
  const compare = (km) => { let c = null; S.vergleiche.forEach((v) => { if (v[1] <= km) c = v; }); return c; };

  /* ---------- mein Ort: Besuchstag ---------- */
  let visit = null, lastPlace;
  function readVisit() {
    const pl = T.game && T.game.place; if (pl === lastPlace) return; lastPlace = pl; visit = null;
    const m = pl && /^(\d{4})-(\d{2})-(\d{2})/.exec(pl.besucht || '');
    if (m) visit = { y: +m[1], m: +m[2] - 1, d: +m[3], name: pl.name };
  }

  /* ---------- Zustand ---------- */
  let year = T.year || 2026, W = 0, H = 0, dpr = 1, vis = false, lastT = 0;
  let sd = 0, sdT = 0, selM = 2, hover = null, M9 = 0, M10 = 0, lastClick = 0;
  let col = COL[year].slice(), cnS = 0;
  const av = new Array(12).fill(0), ex = new Array(12).fill(0), rays = []; for (let i = 0; i < 12; i++) rays.push({ d: 0, r: 0, a: 0 });
  const sv = new Array(31).fill(0), al = new Array(31).fill(0), ky = new Array(31).fill(0), px = new Array(31).fill(0), py = new Array(31).fill(0);
  let openT = 0;

  /* ---------- Maße ---------- */
  function geom(w, h) {
    const mob = w < 700;
    const gr = mob ? 0.15 * w : Math.min(0.115 * h, 0.2 * w);
    const cx = w / 2, cy = (mob ? 0.5 : 0.52) * h;
    const ext = mob ? Math.min(0.5 * w - 8, 0.3 * h) : Math.min(0.5 * h, 0.47 * w);
    const dmax = ext / (1 + Math.sin(RAY_HALF * Math.PI / 180));
    // Monatsdetail: Glas links (Handy: oben), Achse rechts (Handy: unten)
    const dd = mob ? 0.3 * h : 0.42 * h, dcx = mob ? w / 2 : Math.max(dd / 2 + 0.03 * w, 0.17 * w), dcy = mob ? 0.37 * h : 0.67 * h;
    const ax0 = mob ? 0.07 * w : dcx + dd / 2 + 0.04 * w, ax1 = mob ? 0.93 * w : 0.95 * w, ay = mob ? 0.72 * h : 0.67 * h;
    return { mob, gr, cx, cy, dmax, dd, dcx, dcy, ax0, ax1, ay, rd: mob ? 5.2 : Math.max(6.5, Math.min(9, w * 0.0058)) };
  }
  const gm = () => geom(W || sec.clientWidth, H || sec.clientHeight);
  T.steps = {
    pose11: (w, h) => (w < 700 ? { d: Math.min(0.8 * w, 0.4 * h), cx: w / 2, cy: 0.5 * h } : { d: Math.min(0.46 * h, 0.42 * w), cx: w / 2, cy: 0.5 * h }),
    hubPose: (w, h) => {
      const g = geom(w, h), k = ease(sd);
      return { d: lerp(2 * g.gr, g.dd, k), cx: lerp(g.cx, g.dcx, k), cy: lerp(g.cy, g.dcy, k) };
    },
  };

  /* ---------- Jahr, Monat öffnen und schließen ---------- */
  window.addEventListener('t360:year', (ev) => { year = ev.detail.year; sr.textContent = `${fmt(SUM[year].schritte)} Schritte in ${year}, etwa ${fmt(SUM[year].km)} Kilometer.`; });
  function openMonth(m) {
    if (!MON[year][m].n) return;
    selM = m; sdT = 1; openT = performance.now(); hover = null;
    for (let i = 0; i < 31; i++) { al[i] = 0; sv[i] = (MON[year][m].days[i] != null ? MON[year][m].days[i] : 0); }
    for (let i = 0; i < 31; i++) ky[i] = 0;
  }
  function closeMonth() { sdT = 0; hover = null; }
  back.addEventListener('click', closeMonth);
  window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && sdT) closeMonth(); });

  /* ---------- Treffer ---------- */
  function pos(ev) { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
  function hitRay(x, y) {
    const g = geom(W, H), dx = x - g.cx, dy = y - g.cy, r = Math.hypot(dx, dy);
    if (r < g.gr) return null;
    let a = Math.atan2(dy, dx) + Math.PI / 2; if (a < 0) a += 2 * Math.PI;
    const m = Math.floor(a / (Math.PI / 6)) % 12, ry = rays[m];
    return r <= ry.d + ry.r ? m : null;
  }
  function hitDot(x, y) {
    let best = null, bd = 1e9; const rr = gm().rd + 6;
    for (let i = 0; i < 31; i++) { if (al[i] < 0.6) continue; const dd = Math.hypot(px[i] - x, py[i] - y); if (dd < rr && dd < bd) { bd = dd; best = i; } }
    return best;
  }
  function onMove(ev) {
    const [x, y] = pos(ev);
    if (sd > 0.9) { const i = hitDot(x, y); hover = i == null ? null : { t: 'dot', i }; }
    else if (sd < 0.05 && M10 > 0.9) { const m = hitRay(x, y); hover = m == null ? null : { t: 'ray', m }; }
    else hover = null;
    cv.style.cursor = hover && hover.t === 'ray' && MON[year][hover.m].n ? 'pointer' : hover ? 'crosshair' : '';
  }
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerdown', onMove);
  cv.addEventListener('pointerleave', () => { hover = null; cv.style.cursor = ''; });
  cv.addEventListener('click', (ev) => {
    if (sd < 0.05 && M10 > 0.9) { const [x, y] = pos(ev), m = hitRay(x, y); if (m != null) openMonth(m); }
  });

  /* ---------- Zeichnen ---------- */
  function sizeCanvas() {
    const w = sec.clientWidth, h = sec.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
  }
  const rgb = (a, c) => { c = c || col; return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; };

  /* Punktewand */
  function drawWall(g, m9, m10, fillN) {
    const mob = g.mob, aw = 0.92 * W, ax = 0.04 * W, ay = (mob ? 0.3 : 0.23) * H, ah = (mob ? 0.52 : 0.66) * H;
    const cap = Math.ceil(MAXTOT / DOT_STEPS), cols = Math.max(1, Math.round(Math.sqrt(cap * aw / ah))), rows = Math.ceil(cap / cols);
    const sp = Math.min(aw / cols, ah / rows), ox = ax + (aw - sp * (cols - 1)) / 2, oy = ay + (ah - sp * (rows - 1)) / 2;
    const rr = sp * 0.3, ru = Math.max(0.8, sp * 0.1);
    const appear = ease(e(m9, 0.25, 0.65)), out = e(m10, 0.45, 0.75);
    if (appear <= 0.001) return;
    const dm = Math.hypot(W / 2, H / 2);
    ctx.globalAlpha = appear * (1 - out);
    // noch nicht gefüllte Punkte: ganz schwach
    ctx.fillStyle = 'rgba(153,157,199,.30)'; ctx.beginPath();
    const total = cap, lit = Math.min(total, Math.floor(fillN));
    for (let i = lit + 1; i < total; i++) {
      const c = i % cols, r = (i / cols) | 0; let x = ox + c * sp, y = oy + r * sp;
      const t = ease(e(m10, 0.0 + 0.25 * Math.hypot(x - g.cx, y - g.cy) / dm, 0.5 + 0.25 * Math.hypot(x - g.cx, y - g.cy) / dm));
      x = lerp(x, g.cx, t); y = lerp(y, g.cy, t); ctx.moveTo(x + ru, y); ctx.arc(x, y, ru, 0, 6.2832);
    }
    ctx.fill();
    // gefüllte Punkte in der Jahresfarbe
    ctx.fillStyle = rgb(0.92); ctx.beginPath();
    for (let i = 0; i < lit; i++) {
      const c = i % cols, r = (i / cols) | 0; let x = ox + c * sp, y = oy + r * sp;
      const t = ease(e(m10, 0.0 + 0.25 * Math.hypot(x - g.cx, y - g.cy) / dm, 0.5 + 0.25 * Math.hypot(x - g.cx, y - g.cy) / dm));
      x = lerp(x, g.cx, t); y = lerp(y, g.cy, t); ctx.moveTo(x + rr, y); ctx.arc(x, y, rr * (1 - 0.5 * t), 0, 6.2832);
    }
    ctx.fill();
    // der letzte, angefangene Punkt
    if (lit < total && fillN > lit) { const c = lit % cols, r = (lit / cols) | 0, x = ox + c * sp, y = oy + r * sp; ctx.fillStyle = rgb(0.92 * (fillN - lit)); ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.2832); ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  /* Strahlen */
  function rayPath(cx, cy, a, d, h) {
    const r = d * Math.sin(h), t = d * Math.cos(h);
    const ccx = cx + Math.cos(a) * d, ccy = cy + Math.sin(a) * d;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a - h) * t, cy + Math.sin(a - h) * t);
    ctx.arc(ccx, ccy, r, a - h - Math.PI / 2, a + h + Math.PI / 2, false);
    ctx.closePath(); return { r, ccx, ccy };
  }
  function drawRays(g, m10, sm, time) {
    const grow = e(m10, 0.4, 0.98), fade = 1 - ease(e(sd, 0, 0.5)), h = RAY_HALF * Math.PI / 180;
    if (grow <= 0.001 || fade <= 0.001) { for (let i = 0; i < 12; i++) rays[i].d = rays[i].r = 0; return; }
    const hov = hover && hover.t === 'ray' ? hover.m : -1;
    const order = []; for (let i = 0; i < 12; i++) order.push(i);
    order.sort((p, q) => (p === hov) - (q === hov));
    order.forEach((i) => {
      const mo = MON[year][i], has = mo.n > 0;
      av[i] += ((has ? mo.avg : 0) - av[i]) * sm; ex[i] += ((has ? 1 : 0) - ex[i]) * sm;
      const gi = ease(e(m10, 0.4 + 0.016 * i, 0.98)), a = -Math.PI / 2 + (i + 0.5) * Math.PI / 6;
      const dFull = lerp(g.gr + 0.3 * g.gr, g.gr + 0.22 * g.gr + (av[i] / AVGMAX) * (g.dmax - g.gr - 0.22 * g.gr), ex[i]);
      const d = (g.gr + (dFull - g.gr) * gi) * (1 - 0 * fade) - (dFull - g.gr) * (1 - fade) * 0.8;
      const isV = visit && visit.y === year && visit.m === i, base = col;
      const alpha = (isV ? 0.9 : (i % 2 ? 0.72 : 0.52)) * (0.2 + 0.8 * ex[i]) * gi * fade + (hov === i ? 0.18 : 0) * fade;
      const p = rayPath(g.cx, g.cy, a, d, h); rays[i].d = d; rays[i].r = p.r; rays[i].a = a;
      ctx.fillStyle = rgb(Math.min(1, alpha), base); ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = `rgba(33,35,78,${0.35 * fade})`; ctx.stroke();
      if (isV) { ctx.lineWidth = 2.5; ctx.strokeStyle = `rgba(255,246,246,${0.95 * fade * gi})`; ctx.stroke(); }
      if (hov === i) { ctx.lineWidth = 2.5; ctx.strokeStyle = year === 2026 ? 'rgba(153,157,199,1)' : 'rgba(251,101,75,1)'; ctx.stroke(); }
      // Beschriftung im Kopf
      const ta = e(gi, 0.55, 1) * fade; if (ta <= 0.01) return;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const fs = Math.max(g.mob ? 10 : 13, p.r * 0.34), txt = '#FFF6F6';
      if (has) {
        ctx.fillStyle = txt.replace('#', '#'); ctx.globalAlpha = ta;
        ctx.font = `700 ${fs}px ${FONT}`; ctx.fillText(fmt(av[i]), p.ccx, p.ccy - fs * 0.32);
        ctx.font = `400 ${Math.max(g.mob ? 9 : 12, fs * 0.72)}px ${FONT}`; ctx.fillText(MS[i], p.ccx, p.ccy + fs * 0.72);
        ctx.globalAlpha = 1;
      } else {
        const f2 = Math.max(g.mob ? 8 : 11, p.r * 0.26); ctx.globalAlpha = ta * (1 - ex[i]);
        ctx.fillStyle = '#999DC7'; ctx.font = `400 ${f2}px ${FONT}`; ctx.fillText('keine', p.ccx, p.ccy - f2 * 0.6); ctx.fillText('Daten', p.ccx, p.ccy + f2 * 0.6);
        ctx.font = `600 ${f2 * 1.1}px ${FONT}`; ctx.fillStyle = 'rgba(153,157,199,.85)';
        ctx.fillText(MS[i], p.ccx + Math.cos(a) * (p.r + f2 * 1.5), p.ccy + Math.sin(a) * (p.r + f2 * 1.5)); ctx.globalAlpha = 1;
      }
    });
  }

  /* Monatsdetail */
  function drawDetail(g, sm, time) {
    const da = e(sd, 0.4, 1); if (da <= 0.001) return;
    const mo = MON[year][selM], R = g.rd, X0 = g.ax0, X1 = g.ax1, YB = g.ay, sx = (v) => X0 + (X1 - X0) * v / AXIS_MAX;
    ctx.globalAlpha = da;
    // Achse
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,246,246,.4)'; ctx.beginPath(); ctx.moveTo(X0, YB); ctx.lineTo(X1, YB); ctx.stroke();
    ctx.font = `400 ${g.mob ? 11 : 15}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = '#999DC7'; ctx.strokeStyle = '#999DC7';
    for (let t = 0; t <= AXIS_MAX; t += AXIS_STEP) {
      if (g.mob && t % 10000) continue;
      ctx.beginPath(); ctx.moveTo(sx(t), YB); ctx.lineTo(sx(t), YB + 7); ctx.stroke(); ctx.fillText(fmt(t), sx(t), YB + 11);
    }
    ctx.textAlign = 'right'; ctx.font = `400 ${g.mob ? 11 : 14}px ${FONT}`; ctx.fillText('Schritte an diesem Tag', X1, YB + (g.mob ? 30 : 36));
    if (!mo.n) { ctx.globalAlpha = 1; return; }
    // Werte weich nachführen (Jahreswechsel: die Punkte gleiten zu den neuen Werten)
    const idx = [];
    for (let i = 0; i < 31; i++) {
      const v = mo.days[i], has = v != null;
      if (has) { sv[i] += (v - sv[i]) * sm; } al[i] += ((has ? 1 : 0) - al[i]) * Math.min(1, sm * 1.5);
      if (al[i] > 0.01) idx.push(i);
    }
    idx.sort((p, q) => sv[p] - sv[q]);
    // Stapeln: ähnliche Werte liegen übereinander
    const bin = {}, step = 2 * R + 1.5;
    idx.forEach((i, k) => { const x = sx(sv[i]), b = Math.floor(x / step), n = bin[b] || 0; bin[b] = n + 1; ky[i] += (n * step - ky[i]) * Math.min(1, sm * 1.6); });
    // Mittelwert
    let avg = 0, cnt = 0; for (let i = 0; i < 31; i++) if (mo.days[i] != null) { avg += mo.days[i]; cnt++; } avg = cnt ? avg / cnt : 0;
    const avgX = sx(avg), top = YB - (g.mob ? 0.18 : 0.38) * H;
    ctx.setLineDash([6, 5]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,246,246,.9)'; ctx.beginPath(); ctx.moveTo(avgX, YB); ctx.lineTo(avgX, top); ctx.stroke(); ctx.setLineDash([]);
    const flip = avgX > X0 + 0.7 * (X1 - X0);
    ctx.textAlign = flip ? 'right' : 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#FFF6F6'; ctx.font = `400 ${g.mob ? 12 : 17}px ${FONT}`;
    ctx.fillText(`Durchschnitt im ${MN[selM]}: ${fmt(avg)}`, avgX + (flip ? -10 : 10), top + 6);
    // Punkte
    const rank = idx.slice().sort((p, q) => sv[q] - sv[p]);
    const isVM = visit && visit.y === year && visit.m === selM && mo.days[visit.d - 1] != null;
    const vi = isVM ? visit.d - 1 : -1;
    const lift = (g.mob ? 0.15 : 0.3) * H;
    idx.forEach((i, k) => {
      const ap = ease(e(sd, 0.42 + 0.005 * k, 0.85 + 0.005 * k)), x = sx(sv[i]), y = YB - R - 4 - ky[i] - (1 - easeOut(ap)) * lift;
      px[i] = x; py[i] = y; if (i === vi) return;
      const hv = hover && hover.t === 'dot' && hover.i === i;
      ctx.globalAlpha = da * al[i] * ap; ctx.fillStyle = hv ? '#FFF6F6' : 'rgba(153,157,199,.88)';
      ctx.beginPath(); ctx.arc(x, y, hv ? R + 1.5 : R, 0, 6.2832); ctx.fill();
    });
    // mein Besuchstag
    if (vi >= 0) {
      const k = idx.indexOf(vi), ap = ease(e(sd, 0.7, 1)), x = sx(sv[vi]), y0 = YB - R - 4 - ky[vi], y = y0 - (1 - easeOut(ap)) * lift;
      px[vi] = x; py[vi] = y; const pulse = 0.5 + 0.5 * Math.sin(time / 380);
      ctx.globalAlpha = da * ap;
      ctx.lineWidth = 2; ctx.strokeStyle = `rgba(251,101,75,${0.35 + 0.35 * pulse})`; ctx.beginPath(); ctx.arc(x, y, R * 1.7 + pulse * 3, 0, 6.2832); ctx.stroke();
      ctx.fillStyle = '#FB654B'; ctx.beginPath(); ctx.arc(x, y, R * 1.6, 0, 6.2832); ctx.fill();
      const ly = y - R * 1.7 - (g.mob ? 34 : 50) - 0.04 * H;
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(251,101,75,.85)'; ctx.beginPath(); ctx.moveTo(x, y - R * 1.9 - 6); ctx.lineTo(x, ly + 6); ctx.stroke();
      const v = mo.days[vi], ratio = avg ? v / avg : 1;
      const rt = ratio >= 1.1 ? `${dec(ratio)}-mal so viel wie im Monatsschnitt` : ratio <= 0.9 ? `nur ${Math.round(ratio * 100)} % vom Monatsschnitt` : 'etwa so viel wie im Monatsschnitt';
      ctx.textAlign = x > X0 + 0.8 * (X1 - X0) ? 'right' : 'center'; const lx = ctx.textAlign === 'right' ? x + 14 : x;
      ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#FB654B'; ctx.font = `700 ${g.mob ? 15 : 20}px ${FONT}`; ctx.fillText('mein Besuchstag', lx, ly - (g.mob ? 16 : 22));
      ctx.fillStyle = '#FFF6F6'; ctx.font = `400 ${g.mob ? 12 : 17}px ${FONT}`; ctx.fillText(rt, lx, ly);
    }
    ctx.globalAlpha = 1;
    return { mo, avg, rank, vi };
  }

  /* ---------- Texte ---------- */
  let lastTxt = '';
  function setText(k, fn) { if (k !== lastTxt) { lastTxt = k; fn(); } }
  let lastSum = '';
  function updateGlassTexts(avgInfo, g) {
    const s = SUM[year], c = compare(s.km), cmp = c ? `, weiter als von München nach ${c[0]}` : '';
    o11L.textContent = `Schritte in ${year}`;
    const sp = SPAN[year]; o11.classList.toggle('nd', !sp);
    const k = `${year}`; if (k !== lastSum) { lastSum = k; o11S.textContent = sp ? `≈ ${fmt(s.km)} km${cmp}` : '';
      if (!sp) { note.textContent = `Für ${year} habe ich keine Schrittdaten.`; return; }
      note.textContent = `${s.tage} von ${sp.expected} Tagen mit Schrittdaten (${fmdate(sp.d0)} bis ${fmdate(sp.d1)}). Schritte und Kilometer aus Apple Health.`; }
  }
  const fmdate = (d) => `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
  function detailTexts() {
    const mo = MON[year][selM], isVM = visit && visit.y === year && visit.m === selM && mo.days[visit.d - 1] != null;
    const key = `${year}|${selM}|${isVM}`;
    if (key === detailTexts.k) return; detailTexts.k = key;
    h3T.textContent = `${MN[selM]} ${year}`;
    h3P.textContent = mo.n ? `Jeder Punkt ist ein Tag. Die gestrichelte Linie ist der Durchschnitt des Monats.${isVM ? ' Orange: der Tag, an dem ich dort war.' : ''}` : `Für ${MN[selM]} ${year} habe ich keine Schrittdaten.`;
    if (!mo.n) { o12N.textContent = ''; o12L.textContent = ''; o12S.textContent = ''; return; }
    if (isVM) {
      o12N.textContent = fmt(mo.days[visit.d - 1]); o12L.textContent = `Schritte am ${visit.d}. ${MN[selM]}`; o12S.textContent = visit.name || '';
    } else {
      o12N.textContent = fmt(mo.avg); o12L.textContent = `Schritte pro Tag im ${MN[selM]}`; o12S.textContent = `Durchschnitt aus ${mo.n} Tagen`;
    }
  }

  /* ---------- Pro Bild ---------- */
  function update(m9, m10, time, m11 = 0) {
    M9 = m9; M10 = m10;
    zone.style.setProperty('--gs', (e(m9, 0.2, 0.7) * (1 - e(m10, 0, 0.5))).toFixed(3));
    const on = m9 > 0.004;
    if (on !== vis) { vis = on; root.style.visibility = on ? 'visible' : 'hidden'; if (!on) { sd = sdT = 0; hover = null; cnS = 0; col = COL[year].slice(); } }
    if (!on) return;
    if (m10 < 0.85 && sdT) closeMonth();
    sizeCanvas(); readVisit();
    const dt = Math.min(0.1, Math.max(0, (time - (lastT || time)) / 1000)); lastT = time;
    const sm = reduce ? 1 : 1 - Math.exp(-dt * 5);
    sd += (sdT - sd) * (reduce ? 1 : 1 - Math.exp(-dt * 4.2)); if (Math.abs(sd - sdT) < 0.002) sd = sdT;
    const tc = COL[year]; for (let i = 0; i < 3; i++) col[i] += (tc[i] - col[i]) * sm;
    root.classList.toggle('on', m10 > 0.85 && m11 < 0.05);
    root.style.opacity = (1 - ease(e(m11, 0, 0.45))).toFixed(3);
    if (m11 > 0.01 && sdT) closeMonth();

    const g = geom(W, H); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    // Zahl und Punkte zählen mit dem Scrollen hoch, bei Jahreswechsel gleiten sie zum neuen Wert
    const target = SUM[year].schritte * ease(e(m9, 0.35, 0.9));
    cnS += (target - cnS) * (reduce ? 1 : 1 - Math.exp(-dt * 4)); if (Math.abs(target - cnS) < 1) cnS = target;
    drawWall(g, m9, m10, cnS / DOT_STEPS);
    drawRays(g, m10, sm, time);
    const di = drawDetail(g, sm, time);

    // Glas: Gesamtzahl (11) und im Detail der Besuchstag bzw. Monatsschnitt (13)
    o11N.textContent = SPAN[year] ? fmt(cnS) : 'keine Daten';
    updateGlassTexts(di, g); detailTexts();
    o11.style.opacity = (e(m9, 0.55, 0.9) * (1 - e(m10, 0, 0.3))).toFixed(3);
    o12.style.opacity = (e(sd, 0.55, 1) * e(m10, 0.9, 1)).toFixed(3);

    // Überschriften
    const a1 = e(m9, 0.5, 0.85) * (1 - e(m10, 0, 0.3)), a2 = e(m10, 0.55, 0.9) * (1 - e(sd, 0, 0.35)), a3 = e(sd, 0.55, 1) * e(m10, 0.9, 1);
    h1.style.opacity = a1.toFixed(3); h2.style.opacity = a2.toFixed(3); h3.style.opacity = a3.toFixed(3);
    back.style.visibility = a3 > 0.3 ? 'visible' : 'hidden';
    note.style.opacity = (e(m9, 0.6, 0.9) * 0.9).toFixed(3);

    // Hinweis unten (Monatsdetail): Rang des Besuchstags oder aktivster Tag
    let it = '';
    if (di && di.mo.n) {
      const mo = di.mo;
      if (di.vi >= 0) it = `Der ${di.rank.indexOf(di.vi) + 1}. aktivste Tag im ${MN[selM]}.`;
      else if (di.rank.length) { const b = di.rank[0]; it = `Am aktivsten war der ${b + 1}. ${MN[selM]} mit ${fmt(mo.days[b])} Schritten.`; }
    }
    if (it !== info.textContent) info.textContent = it;
    info.style.opacity = (e(sd, 0.8, 1) * e(m10, 0.9, 1)).toFixed(3);

    // Hover-Hinweis
    let tx = '', tpx = 0, tpy = 0;
    if (hover && hover.t === 'dot' && sd > 0.9 && di) { const i = hover.i; tx = `<b>${i + 1}. ${MN[selM]}</b><br>${fmt(MON[year][selM].days[i])} Schritte`; tpx = px[i]; tpy = py[i] - g.rd - 6; }
    else if (hover && hover.t === 'ray' && sd < 0.05) {
      const m = hover.m, mo = MON[year][m]; const r = rays[m];
      tx = mo.n ? `<b>${MN[m]} ${year}</b><br>Ø ${fmt(mo.avg)} Schritte pro Tag` : `<b>${MN[m]} ${year}</b><br>keine Schrittdaten`; tpx = g.cx + Math.cos(r.a) * r.d; tpy = g.cy + Math.sin(r.a) * r.d - r.r - 6;
    }
    if (tx) { if (tip.dataset.k !== tx) { tip.innerHTML = tx; tip.dataset.k = tx; } tip.style.left = clamp(tpx, 70, W - 70) + 'px'; tip.style.top = Math.max(tpy, 50) + 'px'; tip.style.opacity = '1'; }
    else tip.style.opacity = '0';
  }
  T.steps.update = update; T.steps.rays = rays;
})();
