/* ==========================================================
   Screen 3 + 4: "Wo ist …?" und Auflösung
   Screen 3: Koordinate oben, Globus in der Mitte. Tippen setzt den Pin,
             "prüfen" löst auf.
   Screen 4: 1. getippter Ort wird markiert (Ping, Name unten links)
             2. der Globus dreht und zoomt, falls nötig
             3. der richtige Ort erscheint (Name unten rechts)
             4. ein erhöhter Bogen verbindet beide, die Entfernung zählt hoch
   Übergang 2 -> 3: die Ziffern-Sterne wandern an die Stelle der Koordinate
   (Ziele werden hier vom Text abgetastet, bewegt werden sie in stars.js).
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RAD = Math.PI / 180;

  const where = $('#where'), head = $('#head'), zone = $('#globeZone'), wrap = $('#globeWrap');
  const coordText = $('#coordText'), coordStr = $('#coordStr'), bl = $('#bl'), distText = $('#distText');
  const lblA = $('.lbl.l-a'), zoomBtns = $('#zoomBtns'), ui3 = $('#ui3');
  const checkBtn = $('#checkBtn'), hint = $('#hint'), ui4 = $('#ui4');
  const guessName = $('#guessName'), rightName = $('#rightName'), srWhere = $('#srWhere');
  const guessCoord = $('#guessCoord'), rightCoord = $('#rightCoord'), guessLand = $('#guessLand'), rightLand = $('#rightLand');
  const resL = $('.res-l'), resR = $('.res-r');
  const globe = T.globe;

  let place = null, guess = null, revealed = false, run = 0;

  /* ---------- Hilfen ---------- */
  const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? Math.min(ms, 60) : ms));
  function tween(ms, fn, ez) {
    ms = reduce ? Math.min(ms, 80) : ms;
    return new Promise((res) => {
      const t0 = performance.now();
      (function f(now) {
        const k = clamp((now - t0) / ms);
        fn((ez || easeOut)(k), k);
        if (k < 1) requestAnimationFrame(f); else res();
      })(t0);
    });
  }
  const km = (n) => Math.round(n).toLocaleString('de-DE') + ' km';
  function llText(p) {
    return `${Math.abs(p.lat).toFixed(1)}° ${p.lat >= 0 ? 'N' : 'S'}, ${Math.abs(p.lon).toFixed(1)}° ${p.lon >= 0 ? 'O' : 'W'}`;
  }
  // Name des getippten Ortes: nächste größere Stadt ("nahe …", wenn sie weiter weg liegt)
  // Name des getippten Ortes: nächste große Stadt IM SELBEN LAND (sonst käme z. B. "München" für Tirol).
  // Gibt es im Land keine Stadt in der Nähe, steht nur das Land da.
  function guessLabel(g, gc) {
    const cs = (window.CITIES || []).map((c) => ({ c, d: globe.haversine(g, { lat: c[1], lon: c[2] }) })).sort((a, b) => a.d - b.d);
    if (!cs.length) return { name: llText(g) };
    if (!gc) return { name: cs[0].d < 250 ? cs[0].c[0] : 'nahe ' + cs[0].c[0] };       // auf dem Meer: nächste Stadt
    for (let i = 0; i < Math.min(cs.length, 80) && cs[i].d <= 400; i++) {
      const cc = globe.countryAt(cs[i].c[1], cs[i].c[2]);
      if (cc && cc.idx === gc.idx) return { name: cs[i].d < 250 ? cs[i].c[0] : 'nahe ' + cs[i].c[0] };
    }
    return { name: gc.name, landOnly: true };
  }
  // Formatierung wie auf Screen 2 (game.js). Falls dort noch eine ältere Version liegt, notfalls selbst formatieren.
  const fmtN = (n) => (T.game && T.game.fmt ? T.game.fmt(n) : n.toFixed(3));
  const coordStrOf = (p) => `${fmtN(p.lat)} | ${fmtN(p.lon)}`;

  /* ---------- Layout: Verschiebung des Kopfes + Zielpunkte für die Sterne ---------- */
  function layout() {
    const W = window.innerWidth, Hh = window.innerHeight;
    // Schriftgröße: so groß, dass die Koordinate fast die ganze Breite füllt
    const m = document.createElement('canvas').getContext('2d');
    m.font = '400 100px "Bruno Ace"';
    const wc = m.measureText(coordStr.textContent).width, wd = m.measureText('20.000 km').width;
    const fsC = Math.max(18, Math.min(W * 0.94 / wc * 100, Hh * 0.2, 190));
    const fsD = Math.max(24, Math.min(fsC * 1.2, W * 0.86 / wd * 100, 230));
    where.style.setProperty('--fsC', fsC.toFixed(1) + 'px');
    where.style.setProperty('--fsD', fsD.toFixed(1) + 'px');
    // Position: die Schriftlinie liegt knapp unterhalb des oberen Kugelrands, die Kugel verdeckt den unteren Teil der Ziffern
    head.style.top = '0px';
    const off = bl.getBoundingClientRect().bottom - head.getBoundingClientRect().top;
    const target = zone.offsetTop + Math.min(0.08 * zone.offsetHeight, 0.3 * fsC);
    head.style.top = Math.max(8, target - off).toFixed(0) + 'px';
    sampleTargets();
  }
  function sampleTargets() {
    if (!place || revealed || !T.stars || !T.stars.setGlideTargets) return;
    const cs = getComputedStyle(coordText), fs = parseFloat(cs.fontSize);
    const ty = new DOMMatrixReadOnly(getComputedStyle(head).transform).f || 0;
    const cr = coordText.getBoundingClientRect();
    const cx = cr.left + cr.width / 2, baseY = bl.getBoundingClientRect().bottom - ty;
    const txt = coordStr.textContent;
    const S = 0.5, pad = 8;
    const m = document.createElement('canvas').getContext('2d');
    m.font = `400 ${fs}px "Bruno Ace"`;
    const w = m.measureText(txt).width;
    const c = document.createElement('canvas');
    c.width = Math.ceil((w + pad * 2) * S); c.height = Math.ceil(fs * 1.5 * S);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.scale(S, S); g.font = m.font; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    g.fillText(txt, pad, fs * 1.1);
    const ox = cx - w / 2 - pad, oy = baseY - fs * 1.1;
    const d = g.getImageData(0, 0, c.width, c.height).data, pts = [];
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] > 128) pts.push([x / S + ox + Math.random() / S, y / S + oy + Math.random() / S]);
    }
    pts.sort((a, b) => a[0] - b[0]);
    const flat = new Float32Array(pts.length * 2);
    pts.forEach((p, i) => { flat[2 * i] = p[0]; flat[2 * i + 1] = p[1]; });
    T.stars.setGlideTargets(flat);
  }
  window.addEventListener('t360:grid', () => requestAnimationFrame(layout));
  window.addEventListener('resize', () => { clearTimeout(layout.t); layout.t = setTimeout(layout, 160); });
  if (document.fonts && document.fonts.load) document.fonts.load('80px "Bruno Ace"').then(() => requestAnimationFrame(layout)).catch(() => {});

  /* ---------- Neuer Wurf / neuer Ort ---------- */
  function reset() {
    run++;
    revealed = false; guess = null;
    where.classList.remove('revealed', 'done');
    [resL, resR].forEach((e) => e.classList.remove('on'));
    hint.classList.remove('off');
    globe.setGuess(null); globe.setTarget(null); globe.setArc(0); globe.setPing(0); globe.setHighlight(-1); globe.setHighlightAlpha(0);
    guessLand.textContent = rightLand.textContent = '';
    checkBtn.disabled = true;
    distText.textContent = '0 km';
  }
  window.addEventListener('t360:roll', reset);

  window.addEventListener('t360:place', (e) => {
    place = e.detail;
    reset();
    coordStr.textContent = coordStrOf(place);
    if (!T.game.fmt || !T.game.digits) console.warn('js/game.js ist veraltet – bitte die aktuelle Version verwenden (Übergang der Ziffern fehlt sonst).');
    globe.reset(15, Math.round((Math.random() * 360) - 180), 1);       // zufällige Startansicht, nicht immer Europa
    requestAnimationFrame(layout);
  });

  /* ---------- Tippen ---------- */
  globe.onPick((hit) => {
    if (revealed || !place) return;
    guess = hit; globe.setGuess(hit);
    checkBtn.disabled = false;
    srWhere.textContent = 'Tipp gesetzt: ' + llText(hit);       // nur für Screenreader – sichtbar erst bei der Auflösung
  });
  checkBtn.addEventListener('click', () => { if (guess && !revealed) reveal(); });

  /* ---------- Blickpunkt für die Auflösung ---------- */
  const vec = (p) => { const la = p.lat * RAD, lo = p.lon * RAD; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; };
  const angle = (a, b) => { const A = vec(a), B = vec(b); return Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1)) / RAD; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
  function tiltedCenter(g, t, half, zPair) {
    const M = globe.midpoint(g, t), Mv = vec(M), A = vec(g), B = vec(t);
    let T = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const d = T[0] * Mv[0] + T[1] * Mv[1] + T[2] * Mv[2];
    T = norm([T[0] - d * Mv[0], T[1] - d * Mv[1], T[2] - d * Mv[2]]);          // Tangente am Mittelpunkt
    if (Math.hypot(T[0], T[1], T[2]) < 1e-6 || half < 1e-6) return { lat: clamp(M.lat - 2, -70, 70), lon: M.lon };
    const P = norm(cross(Mv, T));                                              // senkrecht zur Verbindung
    // seitlicher Versatz: weit auseinander bis 26°, nah beieinander nur so viel, dass beide Orte im Bild bleiben
    const phi = Math.min(clamp(half / RAD * 0.9, 3, 26) * RAD, Math.asin(Math.min(1, 0.3 / zPair)));
    const mk = (sg) => fromV([Mv[0] * Math.cos(phi) + sg * P[0] * Math.sin(phi), Mv[1] * Math.cos(phi) + sg * P[1] * Math.sin(phi), Mv[2] * Math.cos(phi) + sg * P[2] * Math.sin(phi)]);
    const c1 = mk(1), c2 = mk(-1), c = Math.abs(c1.lat) <= Math.abs(c2.lat) ? c1 : c2;   // lieber Richtung Äquator
    return { lat: clamp(c.lat, -70, 70), lon: c.lon };
  }
  const fromV = (v) => ({ lat: Math.asin(clamp(v[2] / Math.hypot(...v), -1, 1)) / RAD, lon: Math.atan2(v[1], v[0]) / RAD });

  /* ---------- Auflösung ---------- */
  async function reveal() {
    const my = ++run, alive = () => my === run;
    revealed = true;
    globe.setPickEnabled(false);
    where.classList.add('revealed');
    const g = guess, t = { lat: place.lat, lon: place.lon };
    const dist = globe.haversine(g, t);
    const gc = globe.countryAt(g.lat, g.lon), tc = globe.countryAt(t.lat, t.lon);
    const gl = guessLabel(g, gc);
    guessName.textContent = gl.name; guessCoord.textContent = coordStrOf(g); guessLand.textContent = gc && !gl.landOnly ? gc.name : '';
    rightName.textContent = place.name; rightCoord.textContent = coordStrOf(place); rightLand.textContent = tc ? tc.name : '';
    globe.setTarget(t);
    const view = globe.view;
    const turn = (to, ms) => new Promise((r) => globe.animateTo(to, reduce ? 60 : ms, r));

    // 1. getippter Ort wird eingezeichnet: Ping + Name unten links
    resL.classList.add('on');
    tween(1100, (k) => globe.setPing(k), (x) => x);
    await wait(1200); if (!alive()) return;

    // 2. Die Kugel zoomt immer erst wieder heraus (der getippte Ort bleibt in der Mitte)
    if (view.zoom > 1.05 || angle(view, g) > 3) {
      await turn({ lat: Math.max(-70, Math.min(70, g.lat)), lon: g.lon, zoom: 1 }, view.zoom > 3 ? 1900 : 1400);
      if (!alive()) return;
      await wait(300); if (!alive()) return;
    }

    // Blickpunkt für die Verbindung: etwas seitlich, damit man den erhöhten Bogen von der Seite sieht
    const half = dist / 6371 / 2;
    const zPair = clamp(0.5 / Math.max(Math.sin(Math.min(half, 80 * RAD)), 1e-5), 1, 60);   // beide Orte füllen etwa die halbe Kugelbreite
    const C = tiltedCenter(g, t, half, zPair);
    const aMax = Math.max(angle(C, g), angle(C, t));
    const zWant = clamp(Math.min(zPair, 0.8 / Math.max(Math.sin(Math.min(aMax * RAD, 80 * RAD)), 1e-5)), 1, 60);

    // liegt der richtige Ort noch hinter dem Horizont, erst dorthin drehen
    if (angle(view, t) > 68) {
      await turn({ lat: C.lat, lon: C.lon, zoom: Math.min(zWant, 1.6) }, 1700);
      if (!alive()) return;
      await wait(250); if (!alive()) return;
    }

    // 3. erst jetzt erscheint der richtige Ort (und sein Land, orange umrandet)
    resR.classList.add('on');
    if (tc) globe.setHighlight(tc.idx);
    tween(900, (k) => globe.setHighlightAlpha(k));
    await tween(750, (k) => globe.setTargetPop(backOut(k))); if (!alive()) return;
    await wait(350); if (!alive()) return;

    // 4. Bogen + Entfernung; bei kleinen Entfernungen fährt die Kamera dabei an die beiden Orte heran
    const moves = Math.abs(view.zoom - zWant) > zWant * 0.2 || angle(view, C) > 8;
    const cam = moves ? turn({ lat: C.lat, lon: C.lon, zoom: zWant }, 2200) : Promise.resolve();
    const arcP = tween(1900, (k) => globe.setArc(k), ease);
    const cnt = tween(1900, (k) => { distText.textContent = km(dist * k); }, ease);
    await Promise.all([arcP, cnt, cam]); if (!alive()) return;
    distText.textContent = km(dist);
    srWhere.textContent = `Entfernung ${km(dist)}. Geraten: ${guessName.textContent}${guessLand.textContent ? ' (' + guessLand.textContent + ')' : ''}. Richtig: ${place.name}${tc ? ' (' + tc.name + ')' : ''}.`;
    // fertig: Pfeile erscheinen, die Seite wird länger (weiter zu Screen 5)
    where.classList.add('done');
    window.dispatchEvent(new Event('t360:done'));
  }

  /* ---------- Pro Bild (von main.js): qs = 0..1 Übergang von Screen 2 nach Screen 3 ---------- */
  const e = (qs, a, b) => clamp((qs - a) / (b - a));
  T.where = {
    update(qs, m1 = 0) {
      const vis = qs > 0.004 && m1 < 0.6;
      where.style.visibility = vis ? 'visible' : 'hidden';
      globe.setActive(vis);
      if (!vis) return;
      // Weiterscrollen zu Screen 5: Auflösung steigt leicht auf und blendet aus
      const ex = ease(clamp((m1 - 0.05) / 0.5));
      where.style.opacity = (1 - ex).toFixed(3);
      where.style.transform = '';
      const gz = ease(e(qs, 0.28, 0.82));
      zone.style.opacity = gz.toFixed(3);
      zone.style.transform = `translateY(${((1 - gz) * 9).toFixed(2)}vh) scale(${(0.9 + 0.1 * gz).toFixed(3)})`;
      lblA.style.opacity = e(qs, 0.58, 0.82).toFixed(3);
      coordText.style.opacity = e(qs, 0.66, 0.86).toFixed(3);
      const ui = e(qs, 0.55, 0.8).toFixed(3);
      ui3.style.opacity = ui; zoomBtns.style.opacity = ui; ui4.style.opacity = ui;
      const live = qs > 0.6 && m1 < 0.02;                      // bedienbar, sobald der Globus gut sichtbar ist
      where.classList.toggle('live', live);
      globe.setPickEnabled(live && !revealed);
    },
  };
})();
