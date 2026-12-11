/* ==========================================================
   Screen 15: Von meiner Karte zum Besuch (Sankey-Diagramm)
   Jeder Streifen ist ein gespeicherter Ort. Er läuft von seinem Kontinent (links) über seine Liste (Mitte) zum Besuch (rechts):
   2026 besucht, 2025 besucht, 2024 besucht oder noch nicht besucht. Die Farben sind die Jahresfarben.
   Ganz zum Schluss leuchtet der Streifen von "mein Ort" weiß auf, alle anderen treten zurück.
   Mit der Maus über einem Kontinent, einer Liste oder einem Besuchs-Knoten leuchten nur dessen Streifen auf.
   Die Jahres-Knöpfe heben das gewählte Jahr hervor. Daten: T360.places (aus js/orte.js, data/places.js).
   T360.sankey.update(m12, m13, time) kommt von main.js:
     m12 = Orte -> Sankey (die Streifen laufen von links nach rechts ein), m13 = "mein Ort" wird hervorgehoben (0..1)
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const lerp = (a, b, t) => a + (b - a) * t;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#searches'), root = $('#sankey'), cv = $('#skCv'), PL = T.places;
  if (!root || !cv || !PL || !sec) return;
  const ctx = cv.getContext('2d');
  const head = $('#skHead'), headP = $('#skP'), tip = $('#skTip'), note = $('#skNote'), sr = $('#skSr');
  const I = PL.items, N = I.length;

  const FONT = '"Akshar", sans-serif';
  const COL = { 2026: [251, 101, 75], 2025: [153, 157, 199], 2024: [217, 217, 217], 0: [96, 100, 160] };
  const LILA = [153, 157, 199], WEISS = [255, 246, 246], NAVY = [33, 35, 78];
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const fmt = (n) => String(Math.round(n));

  /* ---------- Spalten: Kontinent, Liste, Besuch ---------- */
  const CONT = ['Europa', 'Nordamerika', 'Asien', 'Afrika'].filter((k) => I.some((i) => i.k === k));
  const LISTS_ORDER = ['Alpen', 'Pläns (Barcelona)', 'Holland', 'Italien', 'Interrail', 'Ostost', 'Travel Plans', 'Westcoast', 'Los Angeles'];
  const LISTS = LISTS_ORDER.filter((l) => I.some((i) => i.liste === l)).concat([...new Set(I.map((i) => i.liste))].filter((l) => !LISTS_ORDER.includes(l)));
  const TG = [2026, 2025, 2024, 0];
  const tgName = (y) => (y ? `${y} besucht` : 'noch nicht besucht');
  const cnt = (key, vals) => { const o = {}; vals.forEach((v) => { o[v] = I.filter((i) => i[key] === v).length; }); return o; };
  const cntC = cnt('k', CONT), cntL = cnt('liste', LISTS), cntT = cnt('y', TG);
  const yearsOf = (match) => { const o = { 2026: 0, 2025: 0, 2024: 0, 0: 0 }; I.forEach((i) => { if (match(i)) o[i.y]++; }); return o; };

  /* ---------- mein Ort ---------- */
  let mine = null, lastPlace;
  function readMine() {
    const pl = T.game && T.game.place; if (pl === lastPlace) return; lastPlace = pl; mine = null;
    if (!pl) return; mine = I.find((i) => i.name === pl.name && Math.abs(i.lat - pl.lat) < 1e-4 && Math.abs(i.lon - pl.lon) < 1e-4) || I.find((i) => i.name === pl.name) || null;
  }

  /* ---------- Layout ---------- */
  let W = 0, H = 0, dpr = 1, L = null, lastKey = '';
  function sizeCanvas() {
    const w = sec.clientWidth, h = sec.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; lastKey = '';
  }
  function layout() {
    const key = `${W}x${H}`; if (key === lastKey) return L; lastKey = key;
    const mob = W < 700;
    const y0 = (mob ? 0.27 : 0.3) * H, y1 = (mob ? 0.79 : 0.9) * H, avail = y1 - y0;
    const gC = mob ? 8 : 14, gL = mob ? 5 : 10, gT = mob ? 12 : 24, nw = mob ? 10 : 16;
    const xC = (mob ? 0.25 : 0.21) * W, xL = (mob ? 0.5 : 0.46) * W, xT = (mob ? 0.8 : 0.7) * W;
    const gaps = Math.max(gC * (CONT.length - 1), gL * (LISTS.length - 1), gT * (TG.length - 1));
    const u = (avail - gaps) / N;
    const place = (keys, c, gap) => {
      const tot = keys.reduce((s, k) => s + c[k] * u, 0) + gap * (keys.length - 1); let y = y0 + (avail - tot) / 2; const o = {};
      keys.forEach((k) => { o[k] = { key: k, y, h: c[k] * u, n: c[k], lw: 0 }; y += c[k] * u + gap; }); return o;
    };
    const NC = place(CONT, cntC, gC), NL = place(LISTS, cntL, gL), NT = place(TG, cntT, gT);
    const ci = (k) => CONT.indexOf(k), li = (k) => LISTS.indexOf(k), ti = (k) => TG.indexOf(k);
    const off = (nodes) => { const o = {}; Object.keys(nodes).forEach((k) => { o[k] = 0; }); return o; };
    // Reihenfolge der Streifen je Spalte, damit sich möglichst wenig kreuzt
    let o = off(NC);
    [...I].sort((a, b) => ci(a.k) - ci(b.k) || li(a.liste) - li(b.liste) || ti(a.y) - ti(b.y)).forEach((it) => { it.yC = NC[it.k].y + o[it.k]; o[it.k] += u; });
    o = off(NL);
    [...I].sort((a, b) => li(a.liste) - li(b.liste) || ci(a.k) - ci(b.k) || ti(a.y) - ti(b.y)).forEach((it) => { it.yL1 = NL[it.liste].y + o[it.liste]; o[it.liste] += u; });
    o = off(NL);
    [...I].sort((a, b) => li(a.liste) - li(b.liste) || ti(a.y) - ti(b.y) || ci(a.k) - ci(b.k)).forEach((it) => { it.yL2 = NL[it.liste].y + o[it.liste]; o[it.liste] += u; });
    o = off(NT);
    [...I].sort((a, b) => ti(a.y) - ti(b.y) || li(a.liste) - li(b.liste) || ci(a.k) - ci(b.k)).forEach((it) => { it.yT = NT[it.y].y + o[it.y]; o[it.y] += u; });
    return (L = { mob, y0, y1, u, nw, xC, xL, xT, NC, NL, NT });
  }

  /* ---------- Hover ---------- */
  let hover = null;   // { t: 'c' | 'l' | 't', k }
  const matches = (it) => !hover || (hover.t === 'c' ? it.k === hover.k : hover.t === 'l' ? it.liste === hover.k : it.y === hover.k);
  function pos(ev) { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
  function hitNode(x, y) {
    if (!L) return null;
    for (const k of CONT) { const n = L.NC[k]; if (y >= n.y - 3 && y <= n.y + Math.max(n.h, 16) + 3 && x >= L.xC - 14 - n.lw && x <= L.xC + L.nw + 4) return { t: 'c', k }; }
    for (const k of LISTS) { const n = L.NL[k]; if (y >= n.y - 3 && y <= n.y + Math.max(n.h, 14) + 3 && x >= L.xL - 4 && x <= L.xL + L.nw + 12 + n.lw) return { t: 'l', k }; }
    for (const k of TG) { const n = L.NT[k]; if (y >= n.y - 3 && y <= n.y + Math.max(n.h, 30) + 3 && x >= L.xT - 4 && x <= L.xT + L.nw + 12 + n.lw) return { t: 't', k }; }
    return null;
  }
  let gate = 0;
  function onMove(ev) {
    if (gate < 0.98) { hover = null; return; }
    const [x, y] = pos(ev), h = hitNode(x, y);
    hover = h; cv.style.cursor = h ? 'pointer' : '';
    if (h) {
      const nd = h.t === 'c' ? L.NC[h.k] : h.t === 'l' ? L.NL[h.k] : L.NT[h.k];
      const by = yearsOf(matches);
      let tx;
      if (h.t === 't') tx = `<b>${tgName(h.k)}</b><br>${nd.n} Orte (${Math.round(100 * nd.n / N)} %)`;
      else { const yes = by[2026] + by[2025] + by[2024]; tx = `<b>${h.k}</b><br>${nd.n} Orte, davon ${yes} besucht` + (by[2026] ? ` (${by[2026]} in 2026)` : ''); }
      if (tip.dataset.k !== tx) { tip.innerHTML = tx; tip.dataset.k = tx; }
      tip.style.left = clamp(x, 90, W - 90) + 'px'; tip.style.top = Math.max(y - 14, 40) + 'px'; tip.style.opacity = '1';
    } else tip.style.opacity = '0';
  }
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerdown', onMove);
  cv.addEventListener('pointerleave', () => { hover = null; tip.style.opacity = '0'; cv.style.cursor = ''; });

  /* ---------- Zeichnen ---------- */
  function rib(x0, ya, x1, yb, t) {
    const m = (x0 + x1) / 2;
    ctx.beginPath(); ctx.moveTo(x0, ya); ctx.bezierCurveTo(m, ya, m, yb, x1, yb); ctx.lineTo(x1, yb + t); ctx.bezierCurveTo(m, yb + t, m, ya + t, x0, ya + t); ctx.closePath();
  }
  /* Aufbau: Reihenfolge und Zeit jedes Streifens. Zuerst die Streifen des gewählten Jahres, dann die übrigen.
     Die ersten laufen langsam, damit man einzelne Linien verfolgen kann, danach immer dichter und schneller. */
  const SCHED_START = 0.74, SCHED_POW = 1.9, DUR_FIRST = 0.3, DUR_LAST = 0.14;   // Einstellungen: Dauer des Aufbaus, Beschleunigung, Länge eines Streifens
  let schedYear = -1, schedKey = '', arrL = 0, arrT = 0; const arrN = {};
  function schedule(yr) {
    if (yr === schedYear && schedKey === lastKey) return; schedYear = yr; schedKey = lastKey;
    const rankY = (y) => (y === yr ? -1 : y === 0 ? 5 : 2026 - y);
    const ord = [...I].sort((a, b) => rankY(a.y) - rankY(b.y) || a.yC - b.yC || a.yT - b.yT);
    ord.forEach((it, r) => { const f = r / Math.max(1, N - 1); it.s = SCHED_START * Math.pow(f, SCHED_POW); it.dur = lerp(DUR_FIRST, DUR_LAST, f); });
    arrL = Infinity; arrT = Infinity; Object.keys(arrN).forEach((k) => delete arrN[k]);
    I.forEach((it) => {
      const aL = it.s + it.dur * 0.5, aT = it.s + it.dur;
      arrN['l' + it.liste] = Math.min(arrN['l' + it.liste] ?? 9, aL); arrN['t' + it.y] = Math.min(arrN['t' + it.y] ?? 9, aT);
      arrL = Math.min(arrL, aL); arrT = Math.min(arrT, aT);
    });
  }
  // zeichnet nur den Teil eines Streifens, den die Linie schon erreicht hat (links nach rechts)
  function part(x0, x1, q) { if (q >= 1) return; ctx.save(); ctx.beginPath(); ctx.rect(x0 - 1, 0, (x1 - x0 + 2) * q, H); ctx.clip(); }
  let vis = false, pillBox = null, lastP = '';
  function draw(m12, m13, time) {
    const l = layout(), yr = T.year || 2026;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const { mob, u, nw, xC, xL, xT } = l;
    const P = e(m12, 0.2, 1);                                        // Fortschritt des Aufbaus
    schedule(yr);
    const colA = { c: e(P, 0, 0.06), l: e(P, arrL - 0.02, arrL + 0.1), t: e(P, arrT - 0.02, arrT + 0.1) };
    const nodeA = (t, k) => (t === 'c' ? colA.c : e(P, arrN[t + k] - 0.02, arrN[t + k] + 0.1));
    const hM = ease(e(m13, 0, 0.8));                                  // "mein Ort" leuchtet auf
    const dim = 1 - 0.55 * hM;

    // Streifen
    ctx.lineWidth = 0.6; ctx.strokeStyle = rgba(NAVY, 0.5);
    const list = I.filter((i) => i !== mine).concat(mine ? [mine] : []);
    for (const it of list) {
      if (it === mine && hM > 0.01) continue;                          // der Ort wird danach in Weiß gezeichnet
      const m = matches(it), sel = it.y === yr, c2 = COL[it.y];
      let a1 = (sel ? 0.5 : it.y ? 0.22 : 0.15) * dim, a2 = (sel ? 0.8 : it.y ? 0.45 : 0.35) * dim;
      if (hover) { if (m) { a1 = Math.min(0.85, a1 * 2.2); a2 = Math.min(1, a2 * 1.6); } else { a1 *= 0.3; a2 *= 0.3; } }
      const q = clamp((P - it.s) / it.dur); if (q <= 0) continue;     // jeder Streifen läuft zu seiner Zeit ein: erst langsam, dann immer schneller
      const q1 = clamp(q * 2), q2 = clamp(q * 2 - 1);
      ctx.fillStyle = rgba(sel ? COL[yr] : LILA, a1); part(xC + nw, xL, q1); rib(xC + nw, it.yC, xL, it.yL1, u); ctx.fill(); ctx.stroke(); if (q1 < 1) ctx.restore();
      if (q2 > 0) { ctx.fillStyle = rgba(c2, a2); part(xL + nw, xT, q2); rib(xL + nw, it.yL2, xT, it.yT, u); ctx.fill(); ctx.stroke(); if (q2 < 1) ctx.restore(); }
    }
    if (mine && hM > 0.01) {
      const t = u * 1.8, d = u * 0.4;
      ctx.fillStyle = rgba(WEISS, hM); rib(xC + nw, mine.yC - d, xL, mine.yL1 - d, t); ctx.fill(); rib(xL + nw, mine.yL2 - d, xT, mine.yT - d, t); ctx.fill();
    }

    // Knoten und Beschriftung
    const fs = mob ? 11 : Math.max(14, Math.min(20, W * 0.0135)), fsS = mob ? 10 : Math.max(12, fs - 4);
    ctx.textBaseline = 'middle';
    // Spaltenköpfe
    ctx.font = `600 ${mob ? 9 : 12}px ${FONT}`; ctx.fillStyle = rgba(LILA, 0.9); ctx.textAlign = 'center';
    try { ctx.letterSpacing = mob ? '1px' : '3px'; } catch (_) {}
    ctx.globalAlpha = colA.c; ctx.fillText('KONTINENT', xC + nw / 2, l.y0 - (mob ? 14 : 22));
    ctx.globalAlpha = colA.l; ctx.fillText('LISTE', xL + nw / 2, l.y0 - (mob ? 14 : 22));
    ctx.globalAlpha = colA.t; ctx.fillText('BESUCH', xT + nw / 2, l.y0 - (mob ? 14 : 22));
    try { ctx.letterSpacing = '0px'; } catch (_) {}
    ctx.globalAlpha = 1;
    const dimN = (t, k) => (hover && !(hover.t === t && hover.k === k) ? 0.35 : 1);
    // Kontinente
    for (const k of CONT) {
      const n = l.NC[k], a = nodeA('c', k) * dimN('c', k);
      ctx.globalAlpha = a; ctx.fillStyle = rgba(WEISS, 0.92); ctx.fillRect(xC, n.y, nw, Math.max(n.h, 2));
      ctx.textAlign = 'right'; ctx.font = `700 ${n.n > 10 ? fs : fs - 2}px ${FONT}`; ctx.fillStyle = rgba(WEISS, 1);
      const lab = String(n.n), lw = ctx.measureText(k + ' ').width;
      ctx.fillStyle = rgba(LILA, 1); ctx.font = `400 ${n.n > 10 ? fs : fs - 2}px ${FONT}`; ctx.fillText(lab, xC - 12, n.y + Math.max(n.h, 2) / 2);
      const lw2 = ctx.measureText(lab + ' ').width;
      ctx.font = `700 ${n.n > 10 ? fs : fs - 2}px ${FONT}`; ctx.fillStyle = rgba(WEISS, 1); ctx.fillText(k, xC - 12 - lw2, n.y + Math.max(n.h, 2) / 2);
      n.lw = lw + lw2 + 12;
    }
    // Listen
    for (const k of LISTS) {
      const n = l.NL[k], a = nodeA('l', k) * dimN('l', k), ym = n.y + Math.max(n.h, 2) / 2;
      ctx.globalAlpha = a; ctx.fillStyle = rgba(WEISS, 0.92); ctx.fillRect(xL, n.y, nw, Math.max(n.h, 2));
      ctx.textAlign = 'left'; ctx.font = `700 ${mob ? 10.5 : fsS + 2}px ${FONT}`; ctx.lineWidth = 3; ctx.strokeStyle = rgba(NAVY, 0.85); ctx.lineJoin = 'round';
      ctx.strokeText(k, xL + nw + 8, ym); ctx.fillStyle = rgba(WEISS, 1); ctx.fillText(k, xL + nw + 8, ym);
      const kw = ctx.measureText(k + ' ').width; ctx.font = `400 ${mob ? 10.5 : fsS + 2}px ${FONT}`;
      ctx.strokeText(String(n.n), xL + nw + 8 + kw, ym); ctx.fillStyle = rgba(LILA, 1); ctx.fillText(String(n.n), xL + nw + 8 + kw, ym);
      n.lw = kw + ctx.measureText(String(n.n)).width + 8;
    }
    // Besuch
    for (const k of TG) {
      const n = l.NT[k], a = nodeA('t', k) * dimN('t', k), ym = n.y + n.h / 2, c = COL[k], sel = k === yr;
      ctx.globalAlpha = a; ctx.fillStyle = rgba(c, k ? 1 : 0.75); ctx.fillRect(xT, n.y, nw, Math.max(n.h, 2));
      ctx.textAlign = 'left'; ctx.fillStyle = rgba(sel ? c : WEISS, 1);
      const t1 = mob ? (k ? String(k) : 'noch nicht') : tgName(k);
      ctx.font = `700 ${mob ? 12 : fs + 2}px ${FONT}`; ctx.fillText(t1, xT + nw + 10, ym - (mob ? 7 : 10));
      ctx.fillStyle = rgba(LILA, 1); ctx.font = `400 ${mob ? 11 : fs - 2}px ${FONT}`;
      ctx.fillText(mob ? `${n.n} Orte` : `${n.n} Orte · ${Math.round(100 * n.n / N)} %`, xT + nw + 10, ym + (mob ? 7 : 11));
      n.lw = (mob ? 70 : 170);
    }
    ctx.globalAlpha = 1;

    // mein Ort: Name am Ende des weißen Streifens
    let pk = '';
    if (mine && hM > 0.05 && !mob) {
      const nd = l.NT[mine.y], midY = nd.y + nd.h / 2;
      let py = mine.yT + u / 2; if (Math.abs(py - midY) < (mob ? 22 : 34)) py = midY + (mob ? 30 : 46);
      const txt = `mein Ort: ${mine.name}`;
      ctx.font = `700 ${mob ? 12 : 15}px ${FONT}`; const tw = ctx.measureText(txt).width, ph = mob ? 22 : 28, pw = tw + 22, px = Math.min(xT + nw + 14, W - pw - 6);
      ctx.globalAlpha = e(m13, 0.35, 0.8);
      ctx.strokeStyle = rgba(WEISS, 0.9); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(xT + nw, mine.yT + u / 2); ctx.lineTo(px, py); ctx.stroke();
      ctx.fillStyle = rgba(WEISS, 1); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(px, py - ph / 2, pw, ph, ph / 2) : ctx.rect(px, py - ph / 2, pw, ph); ctx.fill();
      ctx.fillStyle = rgba(NAVY, 1); ctx.textAlign = 'left'; ctx.fillText(txt, px + 11, py + 1); ctx.globalAlpha = 1;
    }
  }

  /* ---------- Texte ---------- */
  let phase = 0, swapT = 0;
  function setHeadText(want) {
    if (want === phase) return; phase = want;
    clearTimeout(swapT); headP.style.opacity = '0';
    swapT = setTimeout(() => {
      headP.textContent = want === 1 && mine
        ? `Der weiße Streifen ist mein Ort: ${mine.name}, Liste „${mine.liste}“, ${mine.y ? `${mine.y} besucht` : 'noch nicht besucht'}.`
        : 'Jeder Streifen ist ein gespeicherter Ort. Er läuft von seinem Kontinent über seine Liste zu meinem Besuch.';
      headP.style.opacity = '1';
    }, reduce ? 0 : 260);
  }

  function update(m12, m13, time, m14 = 0) {
    const on = m12 > 0.004 && m14 < 0.985;
    if (on !== vis) { vis = on; root.style.visibility = on ? 'visible' : 'hidden'; if (!on) { hover = null; tip.style.opacity = '0'; } }
    if (!on) return;
    sizeCanvas(); readMine();
    gate = m12 > 0.97 && m14 < 0.02 ? 1 : 0; root.classList.toggle('on', gate === 1); root.style.opacity = (1 - e(m14, 0, 0.4)).toFixed(3);
    draw(m12, m13, time);
    head.style.opacity = (e(m12, 0.4, 0.7)).toFixed(3);
    note.style.opacity = (e(m12, 0.6, 0.9) * 0.9).toFixed(3);
    setHeadText(m13 > 0.55 && mine ? 1 : 0);
    sr.textContent = mine ? `Sankey-Diagramm von ${N} gespeicherten Orten, vom Kontinent über die Liste zum Besuch. Mein Ort ${mine.name} liegt in der Liste ${mine.liste} und ist ${mine.y ? mine.y + ' besucht' : 'noch nicht besucht'}.` : `Sankey-Diagramm von ${N} gespeicherten Orten, vom Kontinent über die Liste zum Besuch.`;
  }
  T.sankey = { update };
})();
