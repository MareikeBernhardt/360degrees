/* ==========================================================
   Screen 10: Uhrzeit (Halbkreis)
   Der Halbkreis ist ein Tag: links 0 Uhr, oben 12 Uhr, rechts 24 Uhr. Das Glas sitzt in der Mitte der Grundlinie.
   Sieben Ringe = Wochentage (innen Montag, außen Sonntag), 24 Felder pro Ring = Stunden.
   Helligkeit = Zahl der Einträge im Suchverlauf (alle Jahre gleicher Maßstab, Farbe wie das gewählte Jahr).
   Mein Ort: Felder, in denen ich den Ort gesucht habe, bekommen einen weißen Rahmen.
   Daten: data/uhrzeit.js. T360.clock.update(m8, time) kommt von main.js (m8 = Screen 9 -> 10, 0..1).
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const lerp = (a, b, t) => a + (b - a) * t;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#searches'), root = $('#clock'), cv = $('#ckCv'), UZ = window.UHRZEIT;
  if (!root || !cv || !UZ) return;
  const ctx = cv.getContext('2d');
  const head = $('#ckHead'), note = $('#ckNote'), mkEl = $('#ckMk'), sr = $('#ckSr');
  const o10 = $('#o10'), o10N = $('#o10N'), o10L = $('#o10L');

  // ===== EINSTELLUNGEN =====
  const SIZE_DESKTOP = 0.43;     // Radius des Halbkreises in Bildschirmbreiten (höchstens 0.82 Bildschirmhöhen)
  const BASE_Y = 1.0;            // Höhe der Grundlinie (Anteil der Bildschirmhöhe): 1 = der Halbkreis sitzt am unteren Rand, das Glas ist unten angeschnitten
  const HUB = 0.42;              // Innenradius der Ringe im Verhältnis zum Außenradius (Handy: 0.45)
  const BRIGHT_EXP = 0.65;       // kleiner = schwache Felder werden heller dargestellt

  const YEARS = [2024, 2025, 2026];
  const COL = { 2026: [251, 101, 75], 2025: [153, 157, 199], 2024: [217, 217, 217] };
  const WD = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const WS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const hr = (h) => `${h}–${h + 1} Uhr`;
  const FONT = '"Akshar", sans-serif';

  const HEAT = {}; YEARS.forEach((y) => { HEAT[y] = UZ.heat[y]; });
  const MAXV = Math.max.apply(null, YEARS.map((y) => Math.max.apply(null, HEAT[y].map((r) => Math.max.apply(null, r)))));
  const hourSum = (y) => { const s = new Array(24).fill(0); HEAT[y].forEach((r) => r.forEach((v, h) => { s[h] += v; })); return s; };
  const HOURSUM = {}; YEARS.forEach((y) => { HOURSUM[y] = hourSum(y); });
  const PEAK = {}; YEARS.forEach((y) => { const s = hourSum(y); PEAK[y] = s.indexOf(Math.max.apply(null, s)); });

  let year = T.year || 2026, hover = null, vis = false, lastT = 0, W = 0, H = 0, dpr = 1, mobile = false, lastPlace = null, lastMk = '';
  const cur = []; for (let d = 0; d < 7; d++) cur.push(new Array(24).fill(0));
  let col = COL[year].slice(), pk = PEAK[year], mine = new Map();       // mine: Feld (Wochentag*24+Stunde) -> Zahl der Suchen
  let lastHub = '';

  /* ---------- Maße ---------- */
  function geom(w, h) {
    const mob = w < 700;
    const Ro = mob ? Math.min(0.5 * w - 26, 0.36 * h) : Math.min(SIZE_DESKTOP * w, 0.82 * h);
    const cx = w / 2, cy = (mob ? 0.58 : BASE_Y) * h;
    const R0 = Ro * (mob ? 0.45 : HUB), Rh = R0 - (mob ? 8 : 16);
    return { cx, cy, Ro, R0, Rh, delta: (Ro - R0) / 7, mob };
  }
  T.clock = { hubPose: (w, h) => { const g = geom(w, h); return { d: 2 * g.Rh, cx: g.cx, cy: g.cy }; } };
  const angOf = (hourF) => Math.PI + (hourF / 24) * Math.PI;           // Winkel im Canvas (0 Uhr links, 12 Uhr oben)

  /* ---------- Mein Ort: wann habe ich ihn gesucht? ---------- */
  function refreshMine() {
    const pl = T.game && T.game.place, k = (pl ? pl.name : '') + '|' + year;
    if (k === lastMk) return; lastMk = k; lastPlace = pl;
    mine = new Map();
    if (!pl) { mkEl.innerHTML = ''; return; }
    const list = (UZ.orte[pl.name] && UZ.orte[pl.name][year]) || [];
    list.forEach((c) => mine.set(c, (mine.get(c) || 0) + 1));
    const others = YEARS.filter((y) => y !== year && UZ.orte[pl.name] && UZ.orte[pl.name][y]);
    const hs = new Array(24).fill(0); list.forEach((c) => { hs[c % 24]++; });
    const top = hs.indexOf(Math.max.apply(null, hs));
    const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    mkEl.innerHTML = list.length
      ? `<span class="ck-box"></span><b>${esc(pl.name)}</b>: ${list.length === 1 ? 'einmal' : list.length + ' Mal'} gesucht in ${year}, ${list.length === 1 ? 'um' : 'am häufigsten um'} ${top} Uhr`
      : `<b>${esc(pl.name)}</b> habe ich in ${year} nicht gesucht.` + (others.length ? ` Gesucht habe ich ihn ${others.join(' und ')}.` : (pl.erste_suche ? ` Meine erste Suche war ${String(pl.erste_suche).slice(0, 4)}.` : ''));
  }

  /* ---------- Treffer ---------- */
  function hit(px, py) {
    const g = geom(W, H), dx = px - g.cx, dy = g.cy - py, r = Math.hypot(dx, dy);
    if (dy < 0 || r < g.R0 || r > g.Ro) return null;
    const th = Math.atan2(dy, dx), hh = clamp(Math.floor(((Math.PI - th) / Math.PI) * 24), 0, 23);
    return { d: clamp(Math.floor((r - g.R0) / g.delta), 0, 6), h: hh };
  }
  function pos(ev) { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
  cv.addEventListener('pointermove', (ev) => { hover = hit(...pos(ev)); cv.style.cursor = hover ? 'crosshair' : ''; });
  cv.addEventListener('pointerdown', (ev) => { hover = hit(...pos(ev)); });
  cv.addEventListener('pointerleave', () => { hover = null; cv.style.cursor = ''; });
  window.addEventListener('t360:year', (ev) => {
    year = ev.detail.year;
    sr.textContent = `Am häufigsten habe ich ${year} zwischen ${PEAK[year]} und ${PEAK[year] + 1} Uhr gesucht.`;
  });

  /* ---------- Zeichnen ---------- */
  function sizeCanvas() {
    const w = sec.clientWidth, h = sec.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d; mobile = W < 700;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
  }
  function cellPath(g, d, h, r0, r1, pad) {
    const a0 = angOf(h) + (pad / ((r0 + r1) / 2)), a1 = angOf(h + 1) - (pad / ((r0 + r1) / 2));
    ctx.beginPath(); ctx.arc(g.cx, g.cy, r1, a0, a1); ctx.arc(g.cx, g.cy, r0, a1, a0, true); ctx.closePath();
  }
  const rgb = (a) => `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${a})`;

  function draw(g, m8, a, sm, time) {
    const gap = g.mob ? 0.8 : 1.4;
    // Werte weich nachführen (Jahreswechsel: die Felder ändern Helligkeit und Farbe, nichts springt)
    for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) cur[d][h] += (HEAT[year][d][h] - cur[d][h]) * sm;
    const tc = COL[year]; for (let i = 0; i < 3; i++) col[i] += (tc[i] - col[i]) * sm;
    pk += (PEAK[year] - pk) * sm;

    // Grundlinie
    ctx.lineWidth = 1; ctx.strokeStyle = `rgba(255,246,246,${0.22 * a})`;
    ctx.beginPath(); ctx.moveTo(g.cx - g.Ro - 12, g.cy); ctx.lineTo(g.cx - g.R0, g.cy); ctx.moveTo(g.cx + g.R0, g.cy); ctx.lineTo(g.cx + g.Ro + 12, g.cy); ctx.stroke();

    // Felder: wachsen beim Erscheinen von innen nach außen und von links (0 Uhr) nach rechts
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const gr = ease(e(m8, 0.3 + 0.011 * h + 0.012 * d, 0.62 + 0.011 * h + 0.012 * d));
        if (gr <= 0.001) continue;
        const v = cur[d][h], t = Math.pow(clamp(v / MAXV), BRIGHT_EXP);
        const hv = hover && hover.d === d && hover.h === h;
        const r0 = g.R0 + d * g.delta + gap, r1 = r0 + (g.delta - 2 * gap) * (0.35 + 0.65 * gr);
        cellPath(g, d, h, r0, r1, gap);
        ctx.fillStyle = rgb((0.07 + 0.86 * t) * gr * (hv ? 1 : 0.94)); ctx.fill();
      }
    }
    // Meistgesuchte Stunde des Jahres: gestrichelter Keil durch alle Ringe (gleitet beim Jahreswechsel)
    {
      const ga = ease(e(m8, 0.7, 0.95)), a0 = angOf(pk), a1 = angOf(pk + 1);
      ctx.save(); ctx.setLineDash([5, 4]); ctx.lineWidth = 2; ctx.strokeStyle = `rgba(255,246,246,${0.85 * ga})`;
      ctx.beginPath(); ctx.arc(g.cx, g.cy, g.Ro + 2, a0, a1); ctx.lineTo(g.cx + Math.cos(a1) * (g.R0 - 2), g.cy + Math.sin(a1) * (g.R0 - 2)); ctx.arc(g.cx, g.cy, g.R0 - 2, a1, a0, true); ctx.closePath(); ctx.stroke(); ctx.restore();
    }
    // Mein Ort: weiße Rahmen
    if (mine.size) {
      const pulse = 0.82 + 0.18 * Math.sin(time / 420), ga = ease(e(m8, 0.75, 1));
      mine.forEach((n, c) => {
        const d = Math.floor(c / 24), h = c % 24, r0 = g.R0 + d * g.delta + gap, r1 = g.R0 + (d + 1) * g.delta - gap;
        cellPath(g, d, h, r0 - 1, r1 + 1, gap - 1);
        ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.strokeStyle = `rgba(255,246,246,${pulse * ga})`; ctx.stroke();
      });
    }
    // Hover: Feld hervorheben
    if (hover) {
      const d = hover.d, h = hover.h, r0 = g.R0 + d * g.delta + gap, r1 = g.R0 + (d + 1) * g.delta - gap;
      cellPath(g, d, h, r0, r1, gap); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,246,246,.95)'; ctx.stroke();
    }
    // Stundenmarken und -zahlen
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let h = 0; h <= 24; h++) {
      const an = angOf(h), big = h % 6 === 0, mid = h % 3 === 0, r1 = g.Ro + (big ? 12 : 7);
      ctx.strokeStyle = `rgba(153,157,199,${(big ? 0.8 : 0.5) * a})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(g.cx + Math.cos(an) * (g.Ro + 4), g.cy + Math.sin(an) * (g.Ro + 4)); ctx.lineTo(g.cx + Math.cos(an) * r1, g.cy + Math.sin(an) * r1); ctx.stroke();
      if (!mid || (g.mob && !big)) continue;
      const act = hover && (hover.h === h || hover.h + 1 === h), rr = g.Ro + (g.mob ? 20 : 28);
      ctx.font = `${big ? 700 : 400} ${(g.mob ? 11 : 15) + (big ? 1 : 0)}px ${FONT}`;
      ctx.fillStyle = `rgba(${act ? '255,246,246' : '153,157,199'},${(act || big ? 1 : 0.8) * a})`;
      const label = h === 0 || h === 24 ? (g.mob ? String(h) : h + ' Uhr') : h === 12 ? (g.mob ? '12' : '12 Uhr') : String(h);
      const x = g.cx + Math.cos(an) * rr + (h === 0 ? -(g.mob ? 4 : 12) : h === 24 ? (g.mob ? 4 : 12) : 0), y = g.cy + Math.sin(an) * rr + (h === 0 || h === 24 ? -6 : 0);
      ctx.fillText(label, clamp(x, 14, W - 14), Math.min(y, H - 16));
    }
    // Wochentage unter der Grundlinie (rechts, von innen nach außen Mo bis So), jeder Ring eine Marke
    ctx.font = `600 ${g.mob ? 10 : 13}px ${FONT}`;
    for (let d = 0; d < 7; d++) {
      const act = hover && hover.d === d, x = g.cx + g.R0 + (d + 0.5) * g.delta;
      ctx.fillStyle = `rgba(255,246,246,${(act ? 1 : 0.65) * a})`;
      ctx.shadowColor = 'rgba(33,35,78,.9)'; ctx.shadowBlur = 6;
      ctx.fillText(g.mob ? WS[d][0] : WS[d], x, Math.min(g.cy + (g.mob ? 12 : 16), H - 14));
      ctx.shadowBlur = 0;
    }
  }

  let lastLine = '';
  function setHub(n, l) { const k = n + '|' + l; if (k === lastLine) return; lastLine = k; o10N.textContent = n; o10L.textContent = l; }

  /* ---------- Pro Bild ---------- */
  function update(m8, time, m9 = 0) {
    const on = m8 > 0.004 && m9 < 0.6;
    if (on !== vis) { vis = on; root.style.visibility = on ? 'visible' : 'hidden'; if (!on) { hover = null; lastLine = ''; col = COL[year].slice(); pk = PEAK[year]; cur.forEach((r) => r.fill(0)); } }
    if (!on) return;
    sizeCanvas(); refreshMine();
    const dt = Math.min(0.1, Math.max(0, (time - (lastT || time)) / 1000)); lastT = time;
    const sm = reduce ? 1 : 1 - Math.exp(-dt * 5);
    const a = e(m8, 0.5, 0.9) * (1 - e(m9, 0, 0.4));
    root.classList.toggle('on', m8 > 0.9 && m9 < 0.02);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const g = geom(W, H);
    draw(g, m8, a, sm, time);

    // Nabe (Glas): meistgesuchte Stunde oder das Feld unter dem Zeiger
    if (hover) setHub(hr(hover.h), `${fmt(HEAT[year][hover.d][hover.h])} Einträge an allen ${WD[hover.d]}en ${year}`);
    else setHub(hr(PEAK[year]), `meistgesuchte Stunde ${year}, ${fmt(HOURSUM[year][PEAK[year]])} Einträge`);
    o10.style.opacity = (e(m8, 0.62, 0.92) * (1 - e(m9, 0, 0.3))).toFixed(3);

    root.style.setProperty('--ck', col.map((v) => v | 0).join(','));
    head.style.opacity = a.toFixed(3);
    note.style.opacity = a.toFixed(3);
  }
  T.clock.update = update;
})();
