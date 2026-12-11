/* ==========================================================
   Übergang "Jetzt bist du dran" + RATEN + Auflösung (kommt nach "Schritte pro Jahr")
   Ablauf:
     1. Übergang: Text, der Globus steigt von unten ins Bild
     2. Globus, noch keine Koordinate. Rechts unten der Knopf "Koordinate ziehen"
     3. Die Koordinate dreht sich wie ein Spielautomat (jede Ziffer eine Walze, von links nach rechts bleiben sie stehen)
     4. Antippen: auf dem Globus den Ort setzen (Ziehen dreht, + und – zoomen). "Tipp" verrät erst den Namen, dann die Reise.
     5. "Raten" löst auf: Ping, richtiger Ort, Bogen, Entfernung. Dann "Neue Koordinate".
   Es kommen nur Orte aus Reisen dran, die nicht gewählt wurden (window.PLACES mit pool = true, Quelle: data/places.js).
   T360.raten.update(eU, time) kommt von js/ende.js (eU = Scroll-Position, siehe dort).
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RAD = Math.PI / 180;
  const rt = $('#rt'), wrap = $('#rtWrap'), cv = $('#rtGlobe');
  if (!rt || !wrap || !cv || !T.createGlobe) return;

  // ===== EINSTELLUNGEN =====
  const T_INTRO = [4.8, 5.4, 5.9, 6.4];     // Übergangstext: erscheint (von, bis), verschwindet (von, bis); Maß: eU (siehe js/ende.js)
  const T_GLOBE = [4.9, 6.3];               // der Globus steigt von unten auf
  const T_UI = [6.1, 6.6];                  // Label, Koordinate und Knöpfe erscheinen
  const T_LIVE = 6.4;                       // ab hier lässt sich der Globus bedienen (bis T_OUT[0], also über etwa eine Bildschirmhöhe Scroll-Weg)
  const T_OUT = [7.7, 8.2];                 // danach geht Raten ins Finale über (js/finale.js): Bedienung aus, Screen blendet aus
  const START_SCALE = 1.5;                  // Globus ist zu Beginn so viel größer
  const START_TOP = 0.74;                   // oberer Rand des Globus am Anfang (Anteil der Bildschirmhöhe)
  const SPIN_SPEED = 16;                    // Walzen: Ziffern pro Sekunde
  const STOP_FIRST = 1.2, STOP_STEP = 0.17; // erste Walze bleibt nach so vielen Sekunden stehen, jede weitere kommt STOP_STEP später
  const SETTLE_S = 1.0;                     // so lange läuft eine Walze aus
  const DRUM_ANGLE = 38;                    // Winkel zwischen zwei Ziffern auf der Walze
  const TIPS = 2;                           // Anzahl Tipps: 1 = Name des Ortes, 2 = zusätzlich die Reise

  const globe = T.createGlobe(wrap, cv, { dragEnabled: () => live, minZoom: 1 });
  const zone = $('#rtZone'), head = $('#rtHead'), lbl = $('#rtLbl'), coordEl = $('#rtCoord'), distEl = $('#rtDist'), tipEl = $('#rtTip');
  const zoomEl = $('#rtZoom'), btns = $('#rtBtns'), mainBtn = $('#rtMain'), tipBtn = $('#rtTipBtn'), intro = $('#rtIntro'), cue = $('#rtCue'), sr = $('#rtSr');
  const resL = $('#rtResL'), resR = $('#rtResR');
  let chosen = null, pool = [], used = new Set(), place = null, guess = null, tips = 0;
  let phase = 'idle', live = false, revealed = false, run = 0, W = 0, H = 0, spinT0 = 0, lastT = 0;

  /* ---------- Walzen der Koordinate ---------- */
  const COLS = [];            // je Ziffer { el, rows[5], v, target, ts, vTs, vEnd, speed, settle }
  const parts = [];           // Punkte, Buchstaben, Trenner
  function buildCoord() {
    coordEl.innerHTML = '';
    const mk = (cls, txt, p) => { const x = document.createElement('span'); x.className = cls; if (txt != null) x.textContent = txt; (p || coordEl).appendChild(x); return x; };
    const group = (n, hemiId) => {
      const g = mk('rt-grp');
      for (let i = 0; i < n; i++) {
        if (i === (hemiId === 'lat' ? 2 : 3)) mk('rt-dot', '.', g);
        const c = mk('rt-col empty', null, g), rows = [];
        for (let r = 0; r < 5; r++) { const b = document.createElement('b'); c.appendChild(b); rows.push(b); }
        COLS.push({ el: c, rows, v: 0, target: 0, settle: 0, state: 'empty' });
      }
      const hem = mk('rt-hem', '', g); parts.push(hem); return hem;
    };
    const g1 = group(6, 'lat'); mk('rt-sep'); const g2 = group(7, 'lon');
    coordEl.hemLat = g1; coordEl.hemLon = g2;
  }
  buildCoord();
  const digitsOf = (p) => (Math.abs(p.lat).toFixed(4).padStart(7, '0') + Math.abs(p.lon).toFixed(4).padStart(8, '0')).replace(/\./g, '').split('').map(Number);
  function drawCol(c) {
    const fs = parseFloat(getComputedStyle(coordEl).getPropertyValue('--fs')) || 80, R = fs * 1.45;
    const n = Math.floor(c.v + 0.5), ph = c.v - n, s = c.settle;
    const blur = c.state === 'spin' ? clamp(c.speed * 0.2, 0, 3.4) * (1 - s) : 0;
    for (let i = -2; i <= 2; i++) {
      const b = c.rows[i + 2], th = (i - ph) * DRUM_ANGLE * RAD;
      if (Math.abs(th) > 1.3) { b.style.opacity = 0; continue; }
      const sc = Math.cos(th), y = Math.sin(th) * R, base = Math.pow(sc, 1.6);
      const op = c.state === 'set' || s > 0 ? (i === 0 && Math.abs(ph) < 0.02 ? 1 : base * (1 - 0.78 * s)) : base * 0.95;
      b.textContent = ((n + i) % 10 + 10) % 10;
      b.style.opacity = op.toFixed(2);
      b.style.transform = `translateY(${y.toFixed(1)}px) scaleY(${sc.toFixed(3)})`;
      b.style.filter = blur > 0.25 ? `blur(${blur.toFixed(1)}px)` : '';
      b.style.color = s > 0.5 ? (i === 0 ? '#FB654B' : '#FFF6F6') : '#FFF6F6';
    }
  }
  function startSpin(time) {
    const dg = digitsOf(place);
    COLS.forEach((c, i) => {
      c.target = dg[i]; c.state = 'spin'; c.settle = 0; c.speed = SPIN_SPEED; c.v = Math.random() * 10;
      c.v0 = c.v; c.ts = STOP_FIRST + i * STOP_STEP; c.done = false; c.el.classList.remove('empty');
    });
    parts.forEach((p) => p.classList.remove('on'));
    spinT0 = time;
    coordEl.hemLat.textContent = place.lat >= 0 ? 'N' : 'S'; coordEl.hemLon.textContent = place.lon >= 0 ? 'E' : 'W';
  }
  function stepSpin(time) {
    if (phase !== 'spin') return;
    const t = (time - spinT0) / 1000 * (reduce ? 50 : 1);
    let all = true;
    COLS.forEach((c) => {
      if (t < c.ts) { c.v = c.v0 + SPIN_SPEED * t; c.speed = SPIN_SPEED; c.settle = 0; all = false; }
      else {
        if (c.vTs == null || c.vTsFor !== spinT0) {
          c.vTsFor = spinT0; c.vTs = c.v0 + SPIN_SPEED * c.ts;
          let end = Math.ceil(c.vTs) + 8; end += (((c.target - end) % 10) + 10) % 10; c.vEnd = end;
        }
        const k = clamp((t - c.ts) / SETTLE_S);
        c.v = c.vTs + (c.vEnd - c.vTs) * (1 - (1 - k) * (1 - k)); c.speed = SPIN_SPEED * (1 - k); c.settle = k >= 1 ? 1 : easeOut(Math.max(0, (k - 0.55) / 0.45));
        if (k < 1) all = false; else { c.state = 'set'; c.v = c.vEnd; }
      }
      drawCol(c);
    });
    if (all && !reduce ? t > COLS[COLS.length - 1].ts + SETTLE_S + 0.25 : all) spinDone();
  }
  function setEmpty() { COLS.forEach((c) => { c.state = 'empty'; c.el.classList.add('empty'); c.settle = 0; c.vTs = null; }); parts.forEach((p) => p.classList.remove('on')); coordEl.hemLat.textContent = coordEl.hemLon.textContent = ''; }
  function spinDone() {
    phase = 'guess';
    parts.forEach((p) => p.classList.add('on'));
    globe.setPickEnabled(true);
    rt.classList.add('guessing');
    mainBtn.textContent = 'Raten'; mainBtn.disabled = !guess;
    tipBtn.disabled = false;
    sr.textContent = `Koordinate: ${llText(place, 4)}. Tippe auf den Globus, wo du den Ort vermutest.`;
  }

  /* ---------- Hilfen ---------- */
  const km = (n) => Math.round(n).toLocaleString('de-DE') + ' km';
  const llText = (p, d = 2) => `${Math.abs(p.lat).toFixed(d)}° ${p.lat >= 0 ? 'N' : 'S'}, ${Math.abs(p.lon).toFixed(d)}° ${p.lon >= 0 ? 'E' : 'W'}`;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? Math.min(ms, 60) : ms));
  function tween(ms, fn, ez) {
    ms = reduce ? Math.min(ms, 80) : ms;
    return new Promise((res) => { const t0 = performance.now(); (function f(now) { const k = clamp((now - t0) / ms); fn((ez || easeOut)(k), k); if (k < 1) requestAnimationFrame(f); else res(); })(t0); });
  }
  // Name des getippten Ortes: nächste große Stadt im selben Land ("nahe …", wenn sie weiter weg liegt), sonst das Land
  function guessLabel(g, gc) {
    const cs = (window.CITIES || []).map((c) => ({ c, d: globe.haversine(g, { lat: c[1], lon: c[2] }) })).sort((a, b) => a.d - b.d);
    if (!cs.length) return { name: llText(g) };
    if (!gc) return { name: cs[0].d < 250 ? cs[0].c[0] : 'nahe ' + cs[0].c[0] };
    for (let i = 0; i < Math.min(cs.length, 80) && cs[i].d <= 400; i++) {
      const cc = globe.countryAt(cs[i].c[1], cs[i].c[2]);
      if (cc && cc.idx === gc.idx) return { name: cs[i].d < 250 ? cs[i].c[0] : 'nahe ' + cs[i].c[0] };
    }
    return { name: gc.name, landOnly: true };
  }
  const vec = (p) => { const la = p.lat * RAD, lo = p.lon * RAD; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; };
  const angle = (a, b) => { const A = vec(a), B = vec(b); return Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1)) / RAD; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
  const fromV = (v) => ({ lat: Math.asin(clamp(v[2] / Math.hypot(...v), -1, 1)) / RAD, lon: Math.atan2(v[1], v[0]) / RAD });
  function tiltedCenter(g, t, half, zPair) {
    const M = globe.midpoint(g, t), Mv = vec(M), A = vec(g), B = vec(t);
    let Tg = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const d = Tg[0] * Mv[0] + Tg[1] * Mv[1] + Tg[2] * Mv[2];
    Tg = norm([Tg[0] - d * Mv[0], Tg[1] - d * Mv[1], Tg[2] - d * Mv[2]]);
    if (half < 1e-6) return { lat: clamp(M.lat - 2, -70, 70), lon: M.lon };
    const P = norm(cross(Mv, Tg));
    const phi = Math.min(clamp(half / RAD * 0.9, 3, 26) * RAD, Math.asin(Math.min(1, 0.3 / zPair)));
    const mk = (sg) => fromV([Mv[0] * Math.cos(phi) + sg * P[0] * Math.sin(phi), Mv[1] * Math.cos(phi) + sg * P[1] * Math.sin(phi), Mv[2] * Math.cos(phi) + sg * P[2] * Math.sin(phi)]);
    const c1 = mk(1), c2 = mk(-1), c = Math.abs(c1.lat) <= Math.abs(c2.lat) ? c1 : c2;
    return { lat: clamp(c.lat, -70, 70), lon: c.lon };
  }

  /* ---------- Orte, die drankommen ---------- */
  function buildPool() {
    const mine = new Set(chosen ? chosen.places : []);
    pool = (window.PLACES || []).filter((p) => p.pool && !mine.has(p));
    used = new Set();
  }
  function nextPlace() {
    let c = pool.filter((p) => !used.has(p)); if (!c.length) { used = new Set(); c = pool.slice(); }
    const p = c[Math.floor(Math.random() * c.length)]; used.add(p); return p;
  }
  window.addEventListener('t360:trip', (ev) => { chosen = ev.detail.trip; buildPool(); resetAll(); });

  /* ---------- Zustand zurücksetzen ---------- */
  function resetAll() {
    run++; revealed = false; guess = null; tips = 0; place = null; phase = 'idle';
    rt.classList.remove('revealed', 'done', 'guessing');
    [resL, resR].forEach((x) => x.classList.remove('on'));
    globe.setGuess(null); globe.setTarget(null); globe.setArc(0); globe.setPing(0); globe.setHighlight(-1); globe.setHighlightAlpha(0); globe.setPickEnabled(false);
    tipEl.textContent = ''; distEl.textContent = '0 km';
    mainBtn.textContent = 'Koordinate ziehen'; mainBtn.disabled = false; tipBtn.disabled = true;
    setEmpty();
  }
  function drawNew() {
    if (!pool.length) return;
    resetAll();
    place = nextPlace();
    globe.reset(15, Math.round(Math.random() * 360 - 180), 1);        // zufällige Startansicht, nicht immer Europa
    phase = 'spin'; mainBtn.disabled = true; tipBtn.disabled = true;
    startSpin(performance.now());
    sr.textContent = 'Die Koordinate wird gezogen.';
  }

  /* ---------- Bedienung ---------- */
  mainBtn.addEventListener('click', () => {
    if (!live) return;
    if (phase === 'idle') drawNew();
    else if (phase === 'guess' && guess && !revealed) reveal();
    else if (phase === 'done') drawNew();
  });
  tipBtn.addEventListener('click', () => {
    if (phase !== 'guess' || tips >= TIPS) return;
    tips++;
    const trip = (window.T360.trips || []).find((t) => t.places.includes(place)), reise = trip ? trip.name : String(place.liste || '').replace(/\s*\(.*\)$/, '');
    tipEl.innerHTML = tips === 1 ? `Tipp: <b>${place.name}</b>` : `Tipp: <b>${place.name}</b> · aus meiner Reise „${reise}“`;
    if (tips >= TIPS) tipBtn.disabled = true;
    sr.textContent = tipEl.textContent;
  });
  globe.onPick((hit) => {
    if (revealed || phase !== 'guess') return;
    guess = hit; globe.setGuess(hit); mainBtn.disabled = false;
    sr.textContent = 'Tipp gesetzt. Mit „Raten“ auflösen.';
  });

  /* ---------- Auflösung ---------- */
  async function reveal() {
    const my = ++run, alive = () => my === run;
    revealed = true; phase = 'reveal'; globe.setPickEnabled(false);
    rt.classList.add('revealed'); mainBtn.disabled = true;
    const g = guess, t = { lat: place.lat, lon: place.lon };
    const dist = globe.haversine(g, t);
    const gc = globe.countryAt(g.lat, g.lon), tc = globe.countryAt(t.lat, t.lon), gl = guessLabel(g, gc);
    $('#rtGName').textContent = gl.name; $('#rtGLand').textContent = gc && !gl.landOnly ? gc.name : ''; $('#rtGCoord').textContent = llText(g);
    $('#rtRName').textContent = place.name; $('#rtRLand').textContent = tc ? tc.name : ''; $('#rtRCoord').textContent = llText(place, 4);
    globe.setTarget(t);
    const view = globe.view, turn = (to, ms) => new Promise((r) => globe.animateTo(to, reduce ? 60 : ms, r));
    resL.classList.add('on');
    tween(1100, (k) => globe.setPing(k), (x) => x);
    await wait(1200); if (!alive()) return;
    if (view.zoom > 1.05 || angle(view, g) > 3) { await turn({ lat: clamp(g.lat, -70, 70), lon: g.lon, zoom: 1 }, view.zoom > 3 ? 1900 : 1400); if (!alive()) return; await wait(300); if (!alive()) return; }
    const half = dist / 6371 / 2, zPair = clamp(0.5 / Math.max(Math.sin(Math.min(half, 80 * RAD)), 1e-5), 1, 60);
    const C = tiltedCenter(g, t, half, zPair), aMax = Math.max(angle(C, g), angle(C, t));
    const zWant = clamp(Math.min(zPair, 0.8 / Math.max(Math.sin(Math.min(aMax * RAD, 80 * RAD)), 1e-5)), 1, 60);
    if (angle(view, t) > 68) { await turn({ lat: C.lat, lon: C.lon, zoom: Math.min(zWant, 1.6) }, 1700); if (!alive()) return; await wait(250); if (!alive()) return; }
    resR.classList.add('on');
    if (tc) globe.setHighlight(tc.idx);
    tween(900, (k) => globe.setHighlightAlpha(k));
    await tween(750, (k) => globe.setTargetPop(backOut(k))); if (!alive()) return;
    await wait(350); if (!alive()) return;
    const moves = Math.abs(view.zoom - zWant) > zWant * 0.2 || angle(view, C) > 8;
    const cam = moves ? turn({ lat: C.lat, lon: C.lon, zoom: zWant }, 2200) : Promise.resolve();
    const arcP = tween(1900, (k) => globe.setArc(k), ease), cnt = tween(1900, (k) => { distEl.textContent = km(dist * k); }, ease);
    await Promise.all([arcP, cnt, cam]); if (!alive()) return;
    distEl.textContent = km(dist);
    sr.textContent = `Entfernung ${km(dist)}. Geraten: ${gl.name}. Richtig: ${place.name}${tc ? ' (' + tc.name + ')' : ''}.`;
    phase = 'done'; rt.classList.add('done');
    mainBtn.textContent = 'Neue Koordinate'; mainBtn.disabled = false;
  }

  /* ---------- Größe ---------- */
  function resize() {
    W = rt.clientWidth || window.innerWidth; H = rt.clientHeight || window.innerHeight;
    const mobile = W < 700;
    coordEl.style.setProperty('--fs', (mobile ? Math.min(W * 0.1, H * 0.06) : Math.min(W * 0.062, H * 0.105)).toFixed(1) + 'px');
    rt.classList.toggle('mob', mobile);
  }
  window.addEventListener('resize', resize); resize();

  /* ---------- Pro Bild (von js/ende.js) ---------- */
  function update(eU, time) {
    const vis = !!chosen && eU > 4.6 && eU < T_OUT[1] + 0.1;
    rt.style.visibility = vis ? 'visible' : 'hidden';
    rt.style.opacity = (1 - ease(e(eU, T_OUT[0], T_OUT[1]))).toFixed(3);
    globe.setActive(vis && eU > 4.85);
    if (!vis) { live = false; rt.classList.remove('live'); lastT = time; return; }
    if (!W) resize();
    stepSpin(time); lastT = time;
    const gq = ease(e(eU, T_GLOBE[0], T_GLOBE[1])), r = zone.offsetWidth / 2;
    const ty = (1 - gq) * ((START_TOP - 0.57) * H + START_SCALE * r);
    zone.style.opacity = ease(e(eU, T_GLOBE[0], T_GLOBE[0] + 0.5)).toFixed(3);
    zone.style.transform = `translateY(${ty.toFixed(1)}px) scale(${(1 + (1 - gq) * (START_SCALE - 1)).toFixed(3)})`;
    const ia = ease(e(eU, T_INTRO[0], T_INTRO[1])) * (1 - ease(e(eU, T_INTRO[2], T_INTRO[3])));
    intro.style.opacity = ia.toFixed(3);
    cue.style.opacity = (ia * (1 - e(eU, 5.6, 5.9))).toFixed(3);
    intro.style.transform = `translateY(${((1 - ia) * 10).toFixed(1)}px)`;
    const ua = ease(e(eU, T_UI[0], T_UI[1])).toFixed(3);
    [head, tipEl, btns, zoomEl].forEach((x) => { x.style.opacity = ua; });
    live = eU >= T_LIVE && eU < T_OUT[0]; rt.classList.toggle('live', live);
    globe.setPickEnabled(live && phase === 'guess');
  }
  // vom Finale: neue Koordinate ziehen, wenn gerade keine läuft
  function next() { if (live && (phase === 'idle' || phase === 'done')) drawNew(); }
  T.raten = { update, next };
})();
