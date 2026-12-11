/* ==========================================================
   Screen 6, 7, 8: das Milchglas
   Es ist EIN Glas, das durch die Screens wandert:
     Screen 6  groß in der Mitte, mit der Zahl der Suchanfragen
     Screen 7  klein links unten, mit dem Rang "1."
     Screen 8  klein links oben (am Rand abgeschnitten), mit "Top 10"
   Die kleinen Punkte am Glas sind die Themen, die danach noch kommen. Sie kreisen beim Scrollen um das Glas;
   beim Weg zu Screen 8 wird einer vom Glas aufgenommen.
   Die Jahres-Knöpfe bleiben stehen und gelten für alle drei Screens (Event "t360:year").
   Zahlen: data/searches.js. T360.searches.update(m2, time, m3, m4) kommt von main.js:
     m2 = Karte -> Glas, m3 = Screen 6 -> 7, m4 = Screen 7 -> 8 (jeweils 0..1)
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#searches'), zone = $('#glassZone'), num = $('#srchNum'), lbl = $('#srchLbl'), sub = $('#srchSub');
  const glassRot = $('#glassRot'), sIn = $('#sIn'), o7 = $('#o7'), o8 = $('#o8'), satsBox = $('#sats');
  const years = $('#years'), next = $('#sNext'), nextTxt = $('#sNextTxt'), sr = $('#srchSr');
  const DATA = window.SEARCH_YEARS;
  if (!sec || !DATA) return;

  // ===== EINSTELLUNGEN =====
  const HALF_TURN = 180;          // wie weit sich das Glas beim Erscheinen dreht (Grad); die Richtung kommt aus SPIN_DEG in overview.js
  const TOPICS_TOTAL = 3;         // Themen ab Screen 7 insgesamt (meistgesucht, Top 10, Reisen):
                                  // auf Screen 7 hängen TOPICS_TOTAL-1 Halbkreise am Glas, auf Screen 8 eins weniger
  const SAT_START = -107;         // Winkel des ersten Halbkreises am Glas (Grad, 0 = rechts, -90 = oben)
  const SAT_STEP = 50;            // Abstand der Halbkreise am Rand (Grad)

  const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  let year = 2026, shown = 0, tw = null, started = false;

  /* ---------- Jahr (gilt für Screen 6, 7 und 8) ---------- */
  const texts = (y) => {
    const d = DATA[y];
    return { label: `Suchanfragen nach Orten in ${y}`, sub: 'Suchen, Orte und Routen' + (d.stand ? ` · bis ${d.stand}` : ' · ganzes Jahr') };
  };
  function applyTexts(y, instant) {
    const t = texts(y);
    const set = () => { lbl.textContent = t.label; sub.textContent = t.sub; lbl.classList.remove('swap'); sub.classList.remove('swap'); };
    if (instant || reduce) { set(); return; }
    lbl.classList.add('swap'); sub.classList.add('swap');
    setTimeout(set, 260);
  }
  function countTo(n, dur) { tw = { from: shown, to: n, t0: null, dur: reduce ? 1 : dur }; }

  years.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const y = +b.dataset.year; if (y === year) return;
    year = y; T.year = y;
    years.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(+x.dataset.year === y)));
    applyTexts(y);
    countTo(DATA[y].n, 1000);
    sr.textContent = `${fmt(DATA[y].n)} Suchanfragen nach Orten in ${y}.`;
    window.dispatchEvent(new CustomEvent('t360:year', { detail: { year: y } }));
  });
  T.year = year;

  /* ---------- Lage des Glases je Screen (Pixel im Bühnen-Koordinatensystem) ---------- */
  const mobile = (W) => W < 700;
  function pose7(W, H) {            // Screen 7: das Glas ragt über die untere linke Ecke hinaus (Ecke liegt im Kreis)
    const m = mobile(W), d = m ? 0.7 * W : Math.min(0.54 * H, 0.5 * W);
    return { d, cx: 0.21 * d, cy: H - 0.21 * d };
  }
  function pose8(W, H) {            // Screen 8: oben links in der Ecke, an den Rändern abgeschnitten
    const m = mobile(W), d = m ? 0.5 * W : Math.min(0.36 * H, 0.3 * W);
    return { d, cx: 0.32 * d, cy: 0.3 * d };
  }
  function pose10(W, H) {           // Screen 10: das Glas sitzt in der Mitte der Grundlinie des Uhrzeit-Halbkreises (Lage und Größe kommen aus clock.js)
    if (T.clock && T.clock.hubPose) return T.clock.hubPose(W, H);
    const d = Math.min(0.5 * H, 0.4 * W); return { d, cx: W / 2, cy: 0.83 * H };
  }
  function pose11(W, H) {           // Screen 11: groß in der Mitte (Lage und Größe aus steps.js)
    if (T.steps && T.steps.pose11) return T.steps.pose11(W, H);
    return { d: 0.46 * H, cx: W / 2, cy: 0.5 * H };
  }
  function pose12(W, H) {           // Screen 12/13: klein in der Mitte, im Monatsdetail links (steht in steps.js)
    if (T.steps && T.steps.hubPose) return T.steps.hubPose(W, H);
    return { d: 0.22 * H, cx: W / 2, cy: 0.52 * H };
  }
  function pose13(W, H) {           // Screen 14: das Glas wird zur Halbkugel (Lage und Größe aus orte.js)
    if (T.orte && T.orte.pose13) return T.orte.pose13(W, H);
    return { d: 0.5 * H, cx: 0.44 * W, cy: 0.44 * H };
  }
  function pose9(W, H) {            // Screen 6 (Reisen): das Glas fährt dorthin, wo der Globus erscheint und wird zu ihm (Lage und Größe aus reisen.js)
    if (T.reisen && T.reisen.hubPose) return T.reisen.hubPose(W, H);
    if (T.wheel && T.wheel.hubPose) return T.wheel.hubPose(W, H);
    const d = Math.min(0.23 * H, 0.2 * W); return { d, cx: W / 2, cy: 0.52 * H };
  }
  const mixPose = (A, B, t) => ({ cx: A.cx + (B.cx - A.cx) * t, cy: A.cy + (B.cy - A.cy) * t, d: A.d * Math.pow(B.d / A.d, t) });

  /* ---------- Halbkreise am Glas = Themen, die noch kommen ----------
     Sie sitzen fest am Rand und gehören zum Glas (sie bewegen sich nur mit ihm, nicht extra). */
  const NS = Math.max(0, TOPICS_TOTAL - 1);
  const sats = [];
  for (let i = 0; i < NS; i++) {
    const el = document.createElement('i'); el.className = 'sat'; el.style.display = 'none';
    satsBox.appendChild(el);
    sats.push({ el, a: SAT_START + i * SAT_STEP });
  }

  let lastShown = -1, lastCue = '';
  function update(m2, time, m3 = 0, m4 = 0, m7 = 0, m8 = 0, m9 = 0, m10 = 0, m11 = 0) {
    const vis = m2 > 0.004 && m7 < 0.999;
    sec.style.visibility = vis ? 'visible' : 'hidden';
    if (!vis) { if (started) { started = false; shown = 0; tw = null; num.textContent = '0'; lastShown = 0; } return; }
    const W = sec.clientWidth, H = sec.clientHeight;
    const gd = zone.offsetWidth, gcx = zone.offsetLeft + gd / 2, gcy = zone.offsetTop + zone.offsetHeight / 2;
    const dir = T.spinDir || 1;

    // --- Pose: Karte -> Glas (Screen 6) -> Screen 7 -> Screen 8 ---
    // Das Glas erscheint dort, wo die Karte gerade verschwindet (gleiche Mitte, gleicher Durchmesser)
    const mg = T.overview && T.overview.geom ? T.overview.geom() : { cx: gcx, cy: gcy, d: gd };
    const mo = T.mapOut ? T.mapOut(Math.min(m2, 0.5)) : { a: 0, sc: 1 };
    const g = ease(e(m2, 0.5, 1)), k0 = (mg.d * mo.sc) / gd;
    const P6 = { d: gd * Math.pow(k0, 1 - g), cx: gcx + (mg.cx - gcx) * (1 - g), cy: gcy + (mg.cy - gcy) * (1 - g) };
    const a = ease(m3), b = ease(m4), cW = ease(m7), cU = ease(m8), cS = ease(m9), cR = ease(m10), cQ = ease(m11);
    const P = mixPose(mixPose(mixPose(mixPose(mixPose(mixPose(mixPose(P6, pose7(W, H), a), pose8(W, H), b), pose9(W, H), cW), pose10(W, H), cU), pose11(W, H), cS), pose12(W, H), cR), pose13(W, H), cQ);
    const bump = 1 + 0.035 * Math.sin(Math.PI * e(m4, 0.25, 0.6));        // kleiner Ruck, wenn das Glas einen Punkt aufnimmt
    const k = (P.d / gd) * bump, tx = P.cx - gcx, ty = P.cy - gcy;
    zone.style.opacity = (ease(e(m2, 0.25, 0.5)) * (1 - ease(e(m7, 0.55, 1)))).toFixed(3);
    zone.style.transform = (Math.abs(k - 1) < 0.0005 && Math.abs(tx) < 0.3 && Math.abs(ty) < 0.3) ? 'none'
      : `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${k.toFixed(4)})`;

    // Farbflächen hinter dem Glas drehen in dieselbe Richtung weiter, auch beim Scrollen zu Screen 7 und 8
    glassRot.style.transform = `rotate(${(mo.a + (dir * HALF_TURN - mo.a) * g + dir * (m3 + m4 + m7 + m8 + m9 + m10 + m11) * 70).toFixed(2)}deg)`;
    sIn.style.transform = g >= 1 ? 'none' : `rotate(${(-dir * HALF_TURN * (1 - g)).toFixed(2)}deg)`;

    // --- Inhalte des Glases: Zahl (6) -> "1." (7) -> "Top 10" (8) ---
    sIn.style.opacity = (e(m2, 0.74, 0.98) * (1 - e(m3, 0, 0.3))).toFixed(3);
    o7.style.opacity = (e(m3, 0.55, 0.85) * (1 - e(m4, 0, 0.3))).toFixed(3);
    o8.style.opacity = (e(m4, 0.5, 0.8) * (1 - e(m7, 0, 0.3))).toFixed(3);

    // --- Halbkreise: wachsen auf dem Weg zu Screen 7 aus dem Rand, Nr. 0 (das nächste Thema) wird auf dem Weg zu Screen 8 vom Glas aufgenommen ---
    const R = gd / 2;
    for (let i = 0; i < sats.length; i++) {
      const s = sats[i];
      let sc = backOut(e(m3, 0.4 + 0.04 * i, 0.8 + 0.04 * i)), dist = R - 1;
      if (i === 0) sc *= 1 - ease(e(m4, 0.1, 0.65));                  // bleibt am Rand des Glases und taucht langsam darin ein
      if (i === 1) sc *= 1 - ease(e(m7, 0.1, 0.65));                  // der nächste Punkt wird beim Weg zum Jahresrad aufgenommen
      if (i === 2) sc *= 1 - ease(e(m8, 0.1, 0.65));                  // und der nächste beim Weg zur Uhrzeit
      if (i === 3) sc *= 1 - ease(e(m9, 0.1, 0.65));                  // zu den Gesamtschritten
      if (i === 4) sc *= 1 - ease(e(m10, 0.1, 0.65));                 // zu den Monaten
      if (sc < 0.01) { if (s.el.style.display !== 'none') s.el.style.display = 'none'; continue; }
      s.el.style.display = '';
      s.el.style.transform = `rotate(${(s.a + 90).toFixed(1)}deg) translate(0, ${(-dist).toFixed(1)}px) scale(${sc.toFixed(3)})`;
    }

    // --- Jahres-Knöpfe: bleiben stehen, rücken ab Screen 7 nach unten rechts (Handy: unten Mitte) ---
    const pw = years.offsetWidth, ph = years.offsetHeight, bx = years.offsetLeft, by = years.offsetTop + ph / 2;
    const m = mobile(W), tgx = m ? W / 2 : W - 0.04 * W - pw / 2, tgy = H - (m ? 0.04 : 0.055) * H - ph / 2;
    years.style.transform = `translate(${((tgx - bx) * a).toFixed(1)}px, ${((tgy - by) * a).toFixed(1)}px) translateX(-50%)`;
    years.style.opacity = (e(m2, 0.78, 1) * (1 - (T.yearsFade || 0))).toFixed(3);
    years.style.pointerEvents = (T.yearsFade || 0) > 0.5 ? 'none' : '';
    sec.classList.toggle('live', m2 > 0.9);

    // --- Hinweis nach unten: wechselt mit dem Screen ---
    const want = m4 > 0.5 ? 'Meine Reisen' : m3 > 0.5 ? `Top 10 in ${year}` : `meistgesuchter Ort in ${year}`;
    if (want !== lastCue) { nextTxt.textContent = want; lastCue = want; }
    const cue = e(m2, 0.85, 1) * (1 - e(m3, 0, 0.25)) + e(m3, 0.8, 1) * (1 - e(m4, 0, 0.25)) + e(T.m6 || 0, 0.9, 1) * (1 - e(m7, 0, 0.2));
    next.style.opacity = (m && m3 > 0.5 ? 0 : clamp(cue)).toFixed(3);

    // --- Zahl zählt hoch, sobald der Text sichtbar wird ---
    if (m2 > 0.74 && !started) { started = true; countTo(DATA[year].n, 1900); applyTexts(year, true); }
    if (tw) {
      if (tw.t0 == null) tw.t0 = time;
      const kk = clamp((time - tw.t0) / tw.dur);
      shown = tw.from + (tw.to - tw.from) * easeOut(kk);
      if (kk >= 1) { shown = tw.to; tw = null; sr.textContent = `${fmt(shown)} Suchanfragen nach Orten in ${year}.`; }
    }
    const t = fmt(shown);
    if (t !== lastShown) { num.textContent = t; lastShown = t; }
  }
  applyTexts(year, true);
  T.orb = { pose7, pose8, pose9, pose10 };
  T.searches = { update };
})();
