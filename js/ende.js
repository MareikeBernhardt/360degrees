/* ==========================================================
   Die letzten drei Screens (kommen nach dem letzten Tag der Reise)
     A  Fazit: ein Stempel wie im Reisepass mit den Zahlen der Reise und dem Vergleich "München -> Augsburg"
     B  Reisen im Vergleich: jede Reise als Sternbild, alle im selben Kilometer-Maßstab
     C  Schritte pro Jahr: ein Streifen pro Tag (je heller und oranger, desto mehr Schritte), am Ende die Summe des Jahres
   T360.ende.update(dayU, time) kommt von main.js. dayU = Scroll-Position in Tagen (siehe js/tage.js).
   Die Screens beginnen, sobald der letzte Tag fertig ist: eU = dayU - (Anzahl Tage-Screens - 0.5).
   Daten: T360.trips (js/trips.js), window.SCHRITTE (Schritte je Tag, Summen je Jahr, Vergleichsstrecken ab München)
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sec = $('#ende');
  if (!sec || !T.trips || !T.tage) return;
  const U = T.tripsUtil, NS = 'http://www.w3.org/2000/svg', RAD = Math.PI / 180;
  const S = window.SCHRITTE || { tage: {}, summe: {}, vergleiche: [] };
  const COL = { orange: '#FB654B', weiss: '#FFF6F6', lila: '#999DC7', navy: '#21234e', grau: '#D9D9D9' };

  // ===== EINSTELLUNGEN =====
  const SLOT = 1.6;               // so viele Bildschirmhöhen Scroll-Weg pro Screen
  const PROG = [0.2, 1.0];        // Animation eines Screens läuft in diesem Bereich seines Slots (in Bildschirmhöhen)
  const AUG_KM = ((S.vergleiche || []).find((v) => v[0] === 'Augsburg') || [0, 56])[1];   // München -> Augsburg in km Luftlinie
  const SCALE_STEPS = [50, 100, 200, 500, 1000];   // mögliche Längen für den Maßstabsbalken im Sternbild
  const STRIPE_STOPS = [[0, '#2b2d5f'], [4000, '#41447f'], [8000, '#7f83b8'], [14000, '#c9a9a6'], [20000, '#f58a6e'], [30000, '#FB654B']];
  const STRIPE_MAX = 30000;       // ab so vielen Schritten ist ein Streifen voll orange

  const fmt = (n) => Math.round(n).toLocaleString('de-DE').replace(/\./g, ' ');
  const el = (n, a, p) => { const x = document.createElementNS(NS, n); Object.keys(a || {}).forEach((k) => x.setAttribute(k, a[k])); if (p) p.appendChild(x); return x; };
  const h = (cls, html, tag = 'div', parent) => { const x = document.createElement(tag); if (cls) x.className = cls; if (html != null) x.innerHTML = html; if (parent) parent.appendChild(x); return x; };
  const isoOf = (k) => new Date(k * 86400000).toISOString().slice(0, 10);

  const fz = $('#fz'), vg = $('#vg'), jr = $('#jr');
  const screens = [fz, vg, jr];
  let cmpObj = null, trip = null, M = null, W = 0, H = 0, dirty = true, stamp = null, vgCells = [], jrObj = null;

  /* ---------- A: Fazit ---------- */
  function buildFazit() {
    const t = trip, days = U.dayNum(t.end) - U.dayNum(t.start) + 1, n = t.places.length;
    $('#fzT').textContent = `Fazit: ${t.name}`; $('#fzP').textContent = U.range(t);
    // Kilometer zu Fuß = Schritte x durchschnittliche Schrittlänge des Jahres (Apple Health: Kilometer / Schritte)
    const sm = (S.summe || {})[t.year], walkKm = M.hasSteps && sm && sm.schritte ? M.total * sm.km / sm.schritte : 0;
    const useWalk = walkKm >= 1, bigKm = useWalk ? walkKm : t.ext;
    const rows = [['Besuchte Orte', fmt(n)], ['Suchanfragen für die Reise', fmt(t.searches)]];
    if (M.hasSteps) { rows.push(['Schritte gesamt', fmt(M.total)]); rows.push(['Ø Schritte pro Tag', fmt(M.total / days)]); }
    if (t.ext >= 1) rows.push(['Luftlinie der Reise', `${fmt(t.ext)} km`]);
    const box = $('#fzRows'); box.innerHTML = '';
    const rowEls = rows.map(([l, v]) => { const r = h('fz-row', `<span>${l}</span><i></i><b>${v}</b>`, 'div', box); return r; });
    // Vergleich mit einer Strecke ab München: die Stadt aus der Liste, die der Reise-Strecke am nächsten kommt (window.SCHRITTE.vergleiche)
    const CITIES = (S.vergleiche || []).slice().sort((p, q) => p[1] - q[1]);
    const nearest = (km) => CITIES.reduce((best, c) => (Math.abs(Math.log(c[1] / km)) < Math.abs(Math.log(best[1] / km)) ? c : best), CITIES[0] || ['Augsburg', 56]);
    const cmp = nearest(bigKm), ratio = bigKm / cmp[1];
    const lead = useWalk ? 'Zu Fuß bin ich' : 'Die Luftlinie der Reise ist';
    const what = ratio >= 0.85 ? `so weit wie München → ${cmp[0]}` : `erst ${Math.max(1, Math.round(ratio * 100))} % der Strecke München → ${cmp[0]}`;
    $('#fzCmpT').innerHTML = `${lead} <b>${fmt(bigKm)} km</b> ${useWalk ? 'gelaufen. Das ist ' : '. Das ist '}${what}.`.replace(' .', '.');
    // Lineal: München links, Städte als Punkte, orange = meine Strecke
    const rl = $('#fzRuler'); rl.innerHTML = '';
    const scaleMax = Math.max(bigKm, cmp[1]) * 1.18, placed = [], pos = (km) => (km / scaleMax) * 100;
    CITIES.filter((c) => c[1] <= scaleMax).sort((p, q) => Math.abs(Math.log(p[1] / bigKm)) - Math.abs(Math.log(q[1] / bigKm))).forEach((c) => { if (placed.every((q) => Math.abs(pos(q[1]) - pos(c[1])) > 13)) placed.push(c); });
    if (!placed.includes(cmp)) placed.push(cmp);
    const track = h('fz-track', null, 'div', rl), fill = h('fz-fill', null, 'div', rl);
    const dots = [[ 'München', 0 ]].concat(placed.sort((p, q) => p[1] - q[1])).map((c, i) => {
      const d = h('fz-dot' + (c === cmp ? ' hit' : '') + (i % 2 ? ' dn' : ''), `<i></i><span>${c[0]}<small>${c[1] ? c[1] + ' km' : ''}</small></span>`, 'div', rl); d.style.left = pos(c[1]) + '%'; return d;
    });
    const me = h('fz-me', `<span>${fmt(bigKm)} km</span>`, 'div', rl); me.style.left = pos(bigKm) + '%';
    cmpObj = { fill, dots, me, pct: pos(bigKm) };
    // Stempel
    const svg = $('#fzStamp'); svg.innerHTML = '';
    const R = 258, Rt = R - 40, circ = 2 * Math.PI * Rt;
    const ring = `${t.name} · ${U.range(t)} · ${days} ${days === 1 ? 'Tag' : 'Tage'} · ${n} ${n === 1 ? 'Ort' : 'Orte'} · `.toUpperCase();
    const g = el('g', {}, svg);
    el('circle', { r: R, fill: 'none', stroke: COL.orange, 'stroke-width': 5 }, g);
    el('circle', { r: R - 15, fill: 'none', stroke: COL.orange, 'stroke-width': 1.6, 'stroke-dasharray': '2 7', 'stroke-linecap': 'round' }, g);
    el('circle', { r: R - 80, fill: 'none', stroke: COL.orange, 'stroke-width': 2.5 }, g);
    const defs = el('defs', {}, g);
    el('path', { id: 'fzCp', d: `M0,${-Rt} a${Rt},${Rt} 0 1,1 0,${2 * Rt} a${Rt},${Rt} 0 1,1 0,${-2 * Rt}` }, defs);
    // Schriftgröße und Buchstabenabstand so wählen, dass der Text genau einmal um den Kreis passt
    const c2 = document.createElement('canvas').getContext('2d');
    let fs = 30, w0 = 0; for (; fs > 15; fs -= 1) { c2.font = `700 ${fs}px Akshar, sans-serif`; w0 = c2.measureText(ring).width; if (w0 + ring.length * fs * 0.12 < circ) break; }
    const ls = (circ - w0) / ring.length;
    const tx = el('text', { 'font-size': fs, fill: COL.orange, 'font-weight': 700, 'font-family': 'Akshar, sans-serif', 'letter-spacing': ls.toFixed(2) }, g);
    const tp = el('textPath', { href: '#fzCp' }, tx); tp.textContent = ring;
    const big = fmt(bigKm), bs = big.length <= 3 ? 104 : big.length <= 5 ? 80 : 62;
    const mk = (y, size, txt, fam, wt, ls2) => { const x = el('text', { y, 'font-size': size, fill: COL.orange, 'text-anchor': 'middle', 'font-family': fam, 'font-weight': wt, 'letter-spacing': ls2 || 0 }, g); x.textContent = txt; };
    mk(-58, 19, 'ANGEKOMMEN', 'Akshar, sans-serif', 600, 5);
    mk(bs * 0.34, bs, big, 'Bruno Ace, sans-serif', 400, 0);
    mk(bs * 0.34 + 44, 28, useWalk ? 'km zu Fuß' : 'km Luftlinie', 'Akshar, sans-serif', 700, 0);
    stamp = { g, rows: rowEls };
  }
  function drawFazit(p) {
    if (!stamp) return;
    const k = ease(e(p, 0, 0.35));
    stamp.g.setAttribute('transform', `rotate(${(-9 - (1 - k) * 16).toFixed(2)}) scale(${(1 + (1 - k) * 0.22).toFixed(3)})`);
    stamp.g.style.opacity = k.toFixed(3);
    stamp.rows.forEach((r, i) => { const a = ease(e(p, 0.25 + i * 0.09, 0.5 + i * 0.09)); r.style.opacity = a.toFixed(3); r.style.transform = `translateY(${((1 - a) * 12).toFixed(1)}px)`; });
    const c = $('#fzCmp'), a = ease(e(p, 0.62, 0.8)); c.style.opacity = a.toFixed(3);
    if (cmpObj) {
      const k = ease(e(p, 0.7, 1));
      cmpObj.fill.style.width = (cmpObj.pct * k).toFixed(2) + '%'; cmpObj.me.style.opacity = ease(e(k, 0.7, 1)).toFixed(3);
      cmpObj.dots.forEach((d, i) => { const x = parseFloat(d.style.left); d.style.opacity = (x <= cmpObj.pct * k + 2 || i === 0 ? 1 : 0.35).toFixed(2); });
    }
  }

  // Schritte einer Reise (Summe der Kalendertage von Start bis Ende), 0 = keine Daten
  function tripSteps(t) {
    let sum = 0;
    for (let k = U.dayNum(t.start); k <= U.dayNum(t.end); k++) { const d = isoOf(k), arr = (S.tage || {})[d.slice(0, 4)]; const v = arr && arr[Math.round((k - Math.round(Date.UTC(+d.slice(0, 4), 0, 1) / 86400000)))]; if (v) sum += v; }
    return sum;
  }
  /* ---------- B: Reisen im Vergleich (Sternbilder) ---------- */
  function buildVergleich() {
    const grid = $('#vgGrid'); grid.innerHTML = ''; vgCells = [];
    const list = T.trips, mobile = W < 700, cols = mobile ? 3 : list.length <= 8 ? 4 : 5, rows = Math.ceil(list.length / cols);
    grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`; grid.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
    list.forEach((t) => {
      const c = h('vg-cell' + (t === trip ? ' me' : ''), null, 'div', grid), svg = el('svg', { class: 'vg-svg' }); c.appendChild(svg);
      const days = U.dayNum(t.end) - U.dayNum(t.start) + 1;
      const lab = h('vg-lab', null, 'div', c);
      h('vg-n', t.name, 'div', lab);
      h('vg-s', `<b>${days}</b> ${days === 1 ? 'Tag' : 'Tage'} · <b>${t.places.length}</b> ${t.places.length === 1 ? 'Ort' : 'Orte'}${t.ext >= 1 ? ` · <b>${fmt(t.ext)}</b> km` : ''}`, 'div', lab);
      const st = tripSteps(t); h('vg-s vg-st', st ? `<b>${fmt(st)}</b> Schritte` : 'keine Schritte gespeichert', 'div', lab);
      vgCells.push({ t, c, svg });
    });
    layoutVergleich();
  }
  function layoutVergleich() {
    if (!vgCells.length) return;
    // gemeinsamer Maßstab: die größte Reise füllt eine Zelle
    const ext = (t) => { const la = t.places.map((p) => p.lat), lo = t.places.map((p) => p.lon), lat0 = (Math.min(...la) + Math.max(...la)) / 2; return { lat0, lon0: (Math.min(...lo) + Math.max(...lo)) / 2, dx: (Math.max(...lo) - Math.min(...lo)) * 111.32 * Math.cos(lat0 * RAD), dy: (Math.max(...la) - Math.min(...la)) * 111.32 }; };
    const box = vgCells[0].svg.getBoundingClientRect(), cw = box.width || 200, ch = box.height || 120;
    const ex = vgCells.map((x) => ext(x.t)), maxDx = Math.max(60, ...ex.map((x) => x.dx)), maxDy = Math.max(60, ...ex.map((x) => x.dy));
    const ppk = Math.min((cw * 0.8) / maxDx, (ch * 0.78) / maxDy);
    const scaleKm = SCALE_STEPS.reduce((b, s) => (Math.abs(s * ppk - 56) < Math.abs(b * ppk - 56) ? s : b), SCALE_STEPS[0]);
    vgCells.forEach((x, i) => {
      const { t, svg } = x, o = ex[i], k = Math.cos(o.lat0 * RAD); svg.innerHTML = '';
      svg.setAttribute('viewBox', `0 0 ${cw} ${ch}`);
      const f = (lat, lon) => [cw / 2 + (lon - o.lon0) * 111.32 * k * ppk, ch / 2 - (lat - o.lat0) * 111.32 * ppk];
      for (let gx = 0; gx <= cw; gx += 50) for (let gy = 0; gy <= ch; gy += 50) el('circle', { cx: gx + 0.5, cy: gy + 0.5, r: 1.2, fill: COL.weiss, 'fill-opacity': 0.16 }, svg);
      const pts = t.days.map((d) => f(d.lat, d.lon));
      const line = pts.length > 1 ? el('polyline', { points: pts.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' '), fill: 'none', stroke: t.color, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 1 }, svg) : null;
      const dots = t.places.map((p) => { const q = f(p.lat, p.lon), g = el('g', { opacity: 0 }, svg); el('circle', { cx: q[0], cy: q[1], r: 9, fill: t.color, 'fill-opacity': 0.28 }, g); el('circle', { cx: q[0], cy: q[1], r: 3.4, fill: COL.weiss }, g); return g; });
      const sx = cw - 10, sy = ch - 8, sw = scaleKm * ppk;
      const sc = el('g', { opacity: 0 }, svg);
      el('line', { x1: sx - sw, y1: sy, x2: sx, y2: sy, stroke: COL.weiss, 'stroke-opacity': 0.65, 'stroke-width': 2 }, sc);
      const st = el('text', { x: sx, y: sy - 7, 'font-size': 12, fill: COL.weiss, 'fill-opacity': 0.75, 'text-anchor': 'end', 'font-family': 'Akshar, sans-serif' }, sc); st.textContent = `${scaleKm} km`;
      x.line = line; x.dots = dots; x.sc = sc;
    });
  }
  function drawVergleich(p) {
    vgCells.forEach((x, i) => {
      const s0 = i * 0.07, k = ease(e(p, s0, s0 + 0.45));
      x.c.style.opacity = ease(e(p, s0 - 0.05, s0 + 0.2)).toFixed(3);
      if (x.line) x.line.setAttribute('stroke-dashoffset', (1 - k).toFixed(3));
      x.dots.forEach((d, j) => d.setAttribute('opacity', ease(e(k, (j / x.dots.length) * 0.8, (j / x.dots.length) * 0.8 + 0.2)).toFixed(3)));
      x.sc.setAttribute('opacity', k.toFixed(3));
    });
  }

  /* ---------- C: Schritte pro Jahr (Streifen) ---------- */
  function stripeColor(v) {
    for (let i = 1; i < STRIPE_STOPS.length; i++) {
      const [b, cb] = STRIPE_STOPS[i], [a, ca] = STRIPE_STOPS[i - 1];
      if (v <= b || i === STRIPE_STOPS.length - 1) {
        const t = clamp((v - a) / (b - a)), A = [1, 3, 5].map((j) => parseInt(ca.substr(j, 2), 16)), B = [1, 3, 5].map((j) => parseInt(cb.substr(j, 2), 16));
        return '#' + A.map((x, j) => Math.round(x + (B[j] - x) * t).toString(16).padStart(2, '0')).join('');
      }
    }
  }
  function buildJahre() {
    const svg = $('#jrSvg'); svg.innerHTML = '';
    const mobile = W < 700, years = [2024, 2025, 2026];
    const padL = mobile ? 12 : 120, padR = mobile ? 12 : 250, x0 = padL;
    const svgW = svg.getBoundingClientRect().width || W, svgH = svg.getBoundingClientRect().height || H * 0.6;
    svg.setAttribute('viewBox', `0 0 ${svgW} ${svgH}`);
    const wd = (svgW - padL - padR) / 366;
    const trips = T.trips, jrRows = [];
    // senkrechte Aufteilung: 2024 hat keine Daten und bekommt nur die Jahresachse; 2025 und 2026 teilen sich den Rest mit viel Abstand
    const pre = mobile ? 62 : 40, axis0 = mobile ? 60 : 50, gap = mobile ? 26 : 56;
    const y25 = axis0 + 26 + pre + gap;   // gleicher Abstand zwischen 2024 und 2025 wie zwischen 2025 und 2026
    const bh = clamp(Math.floor((svgH - y25 - 26 - pre - gap - 26) / 2), 50, mobile ? 92 : 124);
    const ys = [axis0, y25, y25 + bh + 26 + pre + gap];
    years.forEach((yr, r) => {
      const arr = (S.tage || {})[yr] || [], y = ys[r], has = arr.some((v) => v != null), bhr = has ? bh : 0;
      const yl = el('text', { x: mobile ? x0 : 0, y: mobile ? y - (has ? 44 : 14) : y + bhr / 2 + 9, 'font-size': mobile ? 22 : 30, fill: yr === 2026 ? COL.orange : yr === 2025 ? COL.lila : COL.grau, 'font-family': 'Bruno Ace, sans-serif' }, svg); yl.textContent = yr;
      const fade = el('g', { opacity: 0 }, svg);
      let cr = null;
      if (has) {
        const clip = el('clipPath', { id: 'jrClip' + yr }, el('defs', {}, svg)); cr = el('rect', { x: x0, y: y - 2, width: 0, height: bh + 4 }, clip);
        const grp = el('g', { 'clip-path': `url(#jrClip${yr})` }, svg);
        arr.forEach((v, i) => { if (v != null) el('rect', { x: (x0 + i * wd).toFixed(2), y, width: (wd + 0.35).toFixed(2), height: bh, fill: stripeColor(v) }, grp); });
      } else {
        // nur die Jahresachse, der Hinweis steht darüber
        el('line', { x1: x0, y1: y, x2: x0 + 366 * wd, y2: y, stroke: COL.weiss, 'stroke-opacity': 0.4, 'stroke-width': 1.5 }, fade);
        const nt = el('text', { x: mobile ? x0 + 82 : x0, y: mobile ? y - 14 : y - 40, 'font-size': mobile ? 13 : 18, fill: COL.weiss, 'fill-opacity': 0.7, 'font-family': 'Akshar, sans-serif' }, fade);
        nt.textContent = mobile ? 'keine Schritte gespeichert' : 'Aus diesem Jahr habe ich keine Schritte gespeichert.';
      }
      // Monate
      for (let m = 0; m < 12; m++) {
        const d = (Date.UTC(yr, m, 1) - Date.UTC(yr, 0, 1)) / 86400000;
        el('line', { x1: x0 + d * wd, y1: y + bhr, x2: x0 + d * wd, y2: y + bhr + 6, stroke: COL.weiss, 'stroke-opacity': 0.5 }, fade);
        const mt = el('text', { x: x0 + (d + 14) * wd, y: y + bhr + 21, 'font-size': mobile ? 10.5 : 12.5, fill: COL.lila, 'text-anchor': 'middle', 'font-family': 'Akshar, sans-serif' }, fade); mt.textContent = mobile ? U.MON3[m][0] : U.MON3[m];
      }
      // Reisen als Klammern; die längsten Reisen zuerst beschriften, überlappende Namen weglassen
      const tr = trips.filter((t) => t.year === yr).map((t) => ({ t, a: Math.round((Date.UTC(+t.start.slice(0, 4), +t.start.slice(5, 7) - 1, +t.start.slice(8, 10)) - Date.UTC(yr, 0, 1)) / 86400000), b: Math.round((Date.UTC(+t.end.slice(0, 4), +t.end.slice(5, 7) - 1, +t.end.slice(8, 10)) - Date.UTC(yr, 0, 1)) / 86400000) }));
      const placed = [];
      tr.sort((p, q) => (q.b - q.a) - (p.b - p.a)).forEach((o) => {
        const xa = x0 + o.a * wd, xb = x0 + (o.b + 1) * wd, mid = (xa + xb) / 2, nm = o.t.name, lw = nm.length * (mobile ? 5.6 : 7.4) + 8;
        el('path', { d: `M${xa.toFixed(1)},${y - 6} V${y - 11} H${xb.toFixed(1)} V${y - 6}`, fill: 'none', stroke: COL.weiss, 'stroke-width': 1.5 }, fade);
        if (placed.some((q) => Math.abs(q.m - mid) < (lw + q.w) / 2)) return;
        placed.push({ m: mid, w: lw });
        const tt = el('text', { x: mid, y: y - 16, 'font-size': mobile ? 11 : 14, fill: COL.weiss, 'text-anchor': 'middle', 'font-family': 'Akshar, sans-serif' }, fade); tt.textContent = nm;
      });
      // Summe des Jahres am Ende der Zeile (nur Jahre mit Daten)
      const sm = (S.summe || {})[yr], tot = el('g', { opacity: 0 }, svg);
      if (has && sm) {
        const tx = mobile ? svgW - padR : x0 + 366 * wd + 24, an = mobile ? 'end' : 'start', ty = mobile ? y - 44 : y + bh / 2 - 2;
        let last = -1; arr.forEach((v, i) => { if (v != null) last = i; });
        const t1 = el('text', { x: tx, y: ty, 'font-size': mobile ? 20 : 28, fill: COL.orange, 'text-anchor': an, 'font-family': 'Bruno Ace, sans-serif' }, tot); t1.textContent = fmt(sm.schritte);
        const lastD = last >= 0 && last < 350 ? new Date(Date.UTC(yr, 0, 1) + last * 86400000) : null;
        const t2 = el('text', { x: tx, y: ty + (mobile ? 17 : 24), 'font-size': mobile ? 12 : 16, fill: COL.weiss, 'text-anchor': an, 'font-family': 'Akshar, sans-serif' }, tot);
        t2.textContent = `Schritte${lastD ? ` bis ${lastD.getUTCDate()}. ${U.MONTHS[lastD.getUTCMonth()]}` : ' im Jahr'}`;
      }
      jrRows.push({ yr, cr, fade, tot, wFull: 366 * wd });
    });
    jrObj = { rows: jrRows, x0 };
    // Satz unten: Reisetage gegen Alltag
    const td = new Set(); T.trips.forEach((t) => { for (let k = U.dayNum(t.start); k <= U.dayNum(t.end); k++) td.add(isoOf(k)); });
    let a = 0, an = 0, b = 0, bn = 0;
    [2025, 2026].forEach((yr) => (S.tage[yr] || []).forEach((v, i) => { if (v == null) return; if (td.has(isoOf(Math.round(Date.UTC(yr, 0, 1) / 86400000) + i))) { a += v; an++; } else { b += v; bn++; } }));
    const r100 = (x) => fmt(Math.round(x / 100) * 100);
    $('#jrTxt').innerHTML = an && bn ? `${a / an > 1.8 * (b / bn) ? 'Die hellen Streifen sind fast immer Reisen: ' : ''}Auf Reisen gehe ich im Schnitt <b>${r100(a / an)}</b> Schritte am Tag, sonst etwa <b>${r100(b / bn)}</b>.` : '';
    // Legende
    const lg = $('#jrLegBar'); if (lg && !lg.dataset.done) { lg.dataset.done = 1; lg.style.background = `linear-gradient(90deg, ${STRIPE_STOPS.map(([v, c]) => `${c} ${(v / STRIPE_MAX * 100).toFixed(0)}%`).join(', ')})`; }
  }
  function drawJahre(p) {
    if (!jrObj) return;
    jrObj.rows.forEach((r, i) => {
      const s0 = i * 0.18, k = ease(e(p, s0, s0 + 0.5)), k2 = ease(e(p, s0 + 0.5, s0 + 0.7));
      if (r.cr) r.cr.setAttribute('width', (r.wFull * k + 2).toFixed(1));
      r.fade.setAttribute('opacity', k2.toFixed(3)); r.tot.setAttribute('opacity', k2.toFixed(3));
    });
    $('#jrTxt').style.opacity = ease(e(p, 0.8, 1)).toFixed(3);
  }

  /* ---------- Aufbau ---------- */
  function rebuild() {
    if (!trip || !M) return;
    W = sec.clientWidth; H = sec.clientHeight;
    buildFazit(); buildVergleich(); buildJahre(); dirty = false;
  }
  window.addEventListener('resize', () => { dirty = true; });
  window.addEventListener('t360:trip', (ev) => {
    trip = ev.detail.trip;
    // Das Modell der Reise (Schritte, Tage) kommt aus js/tage.js; es wird dort im selben Ereignis gebaut. Deshalb erst danach lesen.
    setTimeout(() => { M = T.tage.model(); dirty = true; }, 0);
  });

  /* ---------- Pro Bild ---------- */
  function update(dayU, time) {
    const n = T.tage.n();
    if (!trip || !M || !n) { sec.style.visibility = 'hidden'; if (T.raten) T.raten.update(0, time); if (T.finale) T.finale.update(0, time); return; }
    const eU = dayU - (n - 0.5);
    if (eU <= 0.001) { sec.style.visibility = 'hidden'; if (T.raten) T.raten.update(0, time); if (T.finale) T.finale.update(0, time); return; }
    sec.style.visibility = 'visible';
    if (dirty) rebuild();
    if (T.raten) T.raten.update(eU, time);
    if (T.finale) T.finale.update(eU, time);
    screens.forEach((s, k) => {
      const a = ease(e(eU, k * SLOT, k * SLOT + 0.6)) * (1 - ease(e(eU, k * SLOT + 1.1, k * SLOT + 1.7)));
      s.style.opacity = a.toFixed(3); s.style.visibility = a <= 0.002 ? 'hidden' : 'visible';
      const p = reduce ? (eU > k * SLOT + 0.3 ? 1 : 0) : e(eU, k * SLOT + PROG[0], k * SLOT + PROG[1] + 0.1);
      if (a > 0.002) [drawFazit, drawVergleich, drawJahre][k](p);
    });
  }
  T.ende = { update, SLOT };
})();
