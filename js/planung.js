/* ==========================================================
   Screen 7: Planung der gewählten Reise
   Jeder Chip ist ein Ort, nach dem ich für die Reise gesucht habe, sortiert nach dem Monat der ersten Suche
   (Spalten wachsen beim Scrollen von links nach rechts = die Liste wächst). Zum Schluss färben sich die Orte
   orange, zu denen ich wirklich gefahren bin; die Orte, die ich erst unterwegs gesucht habe, stehen in "unterwegs".
   T360.planung.update(mIn, mProg, time) kommt von main.js: mIn = Reisen -> Planung, mProg = Spalten füllen sich (0..1)
   Daten: T360.trips (js/trips.js): planned = Orte mit erster Suche vor der Reise, onTrip = erste Suche ab Reisebeginn.
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#planung'), head = $('#plHead'), title = $('#plTitle'), pp = $('#plP'), leg = $('#plLeg'), cols = $('#plCols');
  const cue = $('#plCue'), trip = $('#plTrip'), tripT = $('#plTripT'), tripN = $('#plTripN'), tripL = $('#plTripL'), note = $('#plNote');
  if (!sec || !T.trips) return;
  const U = T.tripsUtil;

  // ===== EINSTELLUNGEN =====
  const MAXCOL = 5;          // höchstens so viele Zeitspalten vor "unterwegs" (Handy: 3)
  const CHIP_H = 34, GAP = 7; // Höhe eines Chips und Abstand (Pixel); daraus ergibt sich, wie viele Chips in eine Spalte passen

  let cur = null, chips = [], nCol = 0, shownN = -1, tween = null, lastW = 0, lastH = 0;

  /* ---------- Spalten bilden ---------- */
  const mi = (s) => +s.slice(0, 4) * 12 + (+s.slice(5, 7) - 1);
  function lab(a, b) {
    const ya = Math.floor(a / 12), yb = Math.floor(b / 12), ma = U.MON3[a % 12], mb = U.MON3[b % 12];
    if (a === b) return `${ma} ${ya}`;
    return ya === yb ? `${ma}–${mb} ${yb}` : `${ma} ${ya}–${mb} ${yb}`;
  }
  function buckets(t, maxCol) {
    const list = t.planned; if (!list.length) return [];
    const first = mi(list[0].erste_suche), last = mi(list[list.length - 1].erste_suche);
    const span = last - first + 1, b = Math.max(1, Math.ceil(span / maxCol)), map = new Map();
    list.forEach((p) => { const k = Math.floor((mi(p.erste_suche) - first) / b); if (!map.has(k)) map.set(k, []); map.get(k).push(p); });
    return [...map.keys()].sort((x, y) => x - y).map((k) => {
      const ps = map.get(k);
      return { label: lab(mi(ps[0].erste_suche), mi(ps[ps.length - 1].erste_suche)), places: ps };
    });
  }

  /* ---------- Aufbau ---------- */
  function build() {
    const t = cur; cols.innerHTML = ''; chips = []; shownN = -1;
    if (!t) return;
    const W = sec.clientWidth, H = sec.clientHeight, m = W < 700;
    const blocks = buckets(t, m ? 3 : MAXCOL).map((b) => ({ label: b.label, places: b.places, onTrip: false }));
    if (t.onTrip.length) blocks.push({ label: 'unterwegs', places: t.onTrip, onTrip: true });
    nCol = blocks.length;
    const colsH = cols.clientHeight || H * 0.58, rows = Math.max(3, Math.floor((colsH - 46) / (CHIP_H + GAP)));
    blocks.forEach((b, ci) => {
      const col = document.createElement('div'); col.className = 'pl-col' + (b.onTrip ? ' trip' : '');
      const stack = document.createElement('div'); stack.className = 'pl-stack';
      const shown = b.places.length > rows ? b.places.slice(0, rows - 1) : b.places;
      shown.forEach((p, ri) => {
        const c = document.createElement('div'); c.className = 'pl-chip' + (p.besucht && t.places.includes(p) ? ' v' : '');
        c.textContent = p.name.replace(/^Castle of /, '').replace(/ National Park$/, ' Nat. Park');
        c.title = p.name;
        stack.appendChild(c);
        chips.push({ el: c, at: 0.03 + 0.66 * (ci / Math.max(1, nCol)) + 0.0045 * ri });
      });
      if (b.places.length > shown.length) {
        const c = document.createElement('div'); c.className = 'pl-chip more'; c.textContent = `+ ${b.places.length - shown.length} weitere`;
        stack.appendChild(c); chips.push({ el: c, at: 0.03 + 0.66 * (ci / Math.max(1, nCol)) + 0.0045 * shown.length });
      }
      const l = document.createElement('div'); l.className = 'pl-lab';
      l.innerHTML = `<b>${b.label}</b><span>+${b.places.length}</span>`;
      col.appendChild(stack); col.appendChild(l); cols.appendChild(col);
    });
    // Texte
    const none = !t.planned.length, unv = t.planned.length - t.plannedVisited;
    title.textContent = 'Planung';
    pp.textContent = none
      ? `Für ${t.name} gab es keine Vorplanung. Die Orte habe ich erst unterwegs gesucht.`
      : `${t.name}: Jeder Chip ist ein Ort, den ich dafür gesucht habe, und zwar im Monat meiner ersten Suche.`;
    leg.style.display = none || !unv ? 'none' : '';
    tripT.textContent = U.range(t);
    const visTrip = t.onTrip.filter((p) => t.places.includes(p)).length;
    if (none) { tripN.dataset.to = String(t.places.length); tripL.textContent = t.places.length === 1 ? 'Ort habe ich besucht, ohne vorher zu suchen.' : 'Orte habe ich besucht, ohne vorher zu suchen.'; }
    else {
      tripN.dataset.to = String(t.plannedVisited);
      tripL.innerHTML = `von ${t.planned.length} geplanten Orten habe ich besucht` + (visTrip ? `<br><span>und ${visTrip} weitere erst unterwegs gesucht</span>` : '');
    }
    note.textContent = `Ein Chip = ein Ort der Liste ${t.lists.length > 1 ? 'dieser Reise' : '„' + t.lists[0] + '“'}, gezählt ab der ersten Suche. Orange = besucht.`;
    tripN.textContent = '0'; shownN = 0;
  }

  window.addEventListener('t360:trip', (ev) => { cur = ev.detail.trip; lastW = 0; build(); });
  window.addEventListener('resize', () => { lastW = 0; });

  /* ---------- Pro Bild ---------- */
  function update(mIn, mProg, time, mOut = 0) {
    const vis = mIn > 0.004 && mOut < 0.999;
    sec.style.visibility = vis ? 'visible' : 'hidden';
    if (!vis) return;
    const W = sec.clientWidth, H = sec.clientHeight;
    if (cur && (W !== lastW || H !== lastH)) { lastW = W; lastH = H; build(); }
    const a = ease(e(mIn, 0.3, 1)) * (1 - ease(clamp(mOut * 1.6)));
    head.style.opacity = a.toFixed(3);
    cols.style.opacity = a.toFixed(3);
    note.style.opacity = (a * 0.9).toFixed(3);
    const p = reduce ? (mProg > 0 ? 1 : 0) : mProg;
    chips.forEach((c) => { c.el.classList.toggle('in', p >= c.at); });
    cols.classList.toggle('done', p > 0.84);
    cue.style.opacity = (p > 0.97 ? a : 0).toFixed(3);
    const showT = p > 0.8;
    trip.classList.toggle('show', showT);
    trip.style.opacity = (showT ? a : 0).toFixed(3);
    if (showT && tween == null && shownN !== +tripN.dataset.to && shownN >= 0) tween = { t0: null, from: shownN, to: +tripN.dataset.to };
    if (!showT && shownN !== 0) { tween = null; shownN = 0; tripN.textContent = '0'; }
    if (tween) {
      if (tween.t0 == null) tween.t0 = time;
      const k = clamp((time - tween.t0) / 1100); shownN = Math.round(tween.from + (tween.to - tween.from) * (1 - Math.pow(1 - k, 3)));
      tripN.textContent = String(shownN);
      if (k >= 1) { shownN = tween.to; tween = null; tripN.textContent = String(shownN); }
    }
  }
  T.planung = { update };
})();
