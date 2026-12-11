/* ==========================================================
   Haupt-Steuerung: Scroll-Fortschritt, Hintergrund-Blur,
   Übergänge zwischen den Screens, Positionierung des Rings

   Reihenfolge der Screens:
     1 Start (360°)  ->  2 Intro "Worum geht's?"  ->  3 Suchanfragen (Glas)  ->  4 meistgesuchter Ort
     ->  5 Top 10  ->  6 Reisen (Globus -> Karte, eine Reise wählen)  ->  7 Planung der Reise
     ->  8 bis n: die Reise Tag für Tag (Karte links, Ring mit den Schritten rechts)
     ->  danach: Fazit (Stempel), Reisen im Vergleich (Sternbilder), Schritte pro Jahr (Streifen)
   Die alten Screens (Koordinate ziehen, Raten, Jahresrad, Uhrzeit, Schritte, Orte, Sankey, Karte, Abschluss)
   liegen im Ordner parked/ und kommen später zurück.
   ========================================================== */
(function () {
  const T = window.T360;
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const e = (v, a, b) => clamp((v - a) / (b - a));

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hero = $('#hero'), intro = $('#intro'), scroller = $('#scroller');
  const blobs = [...document.querySelectorAll('.blob')];

  /* ---------- Hintergrund: Position der Farbflächen je Scroll-Fortschritt ----------
     Pro Fläche: Liste von Posen [x%, y%, scale] bei p = 0, 0.5, 1. */
  const POSES = [
    [[62, 52, 1.0], [28, 42, 1.25], [66, 70, 1.1]],   // navy (groß)
    [[12, 12, 1.0], [82, 18, 1.1],  [20, 78, 1.0]],   // lila
    [[2, 104, 1.0], [48, 96, 1.1],  [94, 10, 0.9]],   // hellgrau
    [[30, 22, 1.0], [62, 64, 1.2],  [40, 34, 1.0]],   // weiß (klein, Glanzlicht)
    [[24, 92, 1.0], [84, 88, 1.0],  [8, 46, 1.2]],    // dunkel
  ];
  function pose(list, p) {
    const f = clamp(p) * (list.length - 1);
    const i = Math.min(list.length - 2, Math.floor(f));
    const t = ease(f - i);
    const v = [lerp(list[i][0], list[i + 1][0], t), lerp(list[i][1], list[i + 1][1], t), lerp(list[i][2], list[i + 1][2], t)];
    const K = 0.4;                                     // Bewegung abschwächen: nur ein Teil des Weges wird zurückgelegt
    return [lerp(list[0][0], v[0], K), lerp(list[0][1], v[1], K), lerp(list[0][2], v[2], K)];
  }
  // zusätzliche Verschiebung beim Weiterscrollen (je Fläche: x%, y%, scale); r = 0..2 mit DR, darüber mit DR2
  const DR = [[7, -5, 0.05], [-9, 6, 0.05], [5, 7, 0.07], [-7, -7, 0.05], [-5, 9, 0.04]];
  const DR2 = [[-6, 8, 0.04], [7, -7, 0.04], [-4, -6, 0.05], [8, 5, 0.04], [6, -8, 0.04]];
  const DRIFT = 2.2, DRIFT_X = 9000, DRIFT_Y = 11000;   // Treiben ohne Scrollen: Weite in % der Bildgröße, Dauer (kleiner = schneller)
  const LATE_MOVE = 6;                                   // Bewegung beim Scrollen in den Tage-Screens und danach (in % der Bildgröße)
  function paintBackground(p, time, r, q) {
    const W = window.innerWidth, H = window.innerHeight;
    blobs.forEach((el, i) => {
      let [x, y, s] = pose(POSES[i], p);
      const r1 = Math.min(r, 2), r2 = Math.max(0, r - 2);
      x += DR[i][0] * r1 + DR2[i][0] * r2; y += DR[i][1] * r1 + DR2[i][1] * r2; s += DR[i][2] * r1 + DR2[i][2] * r2;
      // langsames Treiben, damit der Hintergrund auch ohne Scrollen lebt (dezent)
      const dx = Math.sin(time / DRIFT_X + i * 1.7) * DRIFT, dy = Math.cos(time / DRIFT_Y + i * 2.3) * DRIFT;
      // ab den Tage-Screens (q = Tage-Scroll, auch in Fazit, Raten und Finale) wandern die Flächen beim Scrollen weiter, hin und her statt immer weiter weg
      const w = Math.min(1, Math.max(0, q + 0.55) / 3);
      x += Math.sin(q * 0.55 + i * 1.9) * LATE_MOVE * w; y += Math.cos(q * 0.45 + i * 2.4) * LATE_MOVE * w; s += Math.sin(q * 0.4 + i * 1.3) * 0.03 * w;
      el.style.transform = `translate(${(x + dx) / 100 * W}px, ${(y + dy) / 100 * H}px) translate(-50%, -50%) scale(${s})`;
    });
  }

  /* ---------- Ring um die 0 positionieren ---------- */
  function placeRing() {
    const t = $('#t360'), svg = $('#logo360');
    if (!t || !t.getNumberOfChars) return;
    const ext = t.getExtentOfChar(2);                       // dritte Ziffer = die 0
    const fs = parseFloat(t.getAttribute('font-size'));
    const baseY = parseFloat(t.getAttribute('y'));
    const cx = ext.x + ext.width / 2, cy = baseY - fs * 0.36;
    const R = ext.width * 0.58, r = R * 0.40;
    const front = `M ${-R} 0 A ${R} ${r} 0 0 0 ${R} 0`;
    const back = `M ${R} 0 A ${R} ${r} 0 0 0 ${-R} 0`;
    svg.querySelectorAll('.ring-front').forEach((p) => p.setAttribute('d', front));
    svg.querySelectorAll('.ring-back').forEach((p) => p.setAttribute('d', back));
    svg.querySelectorAll('.ringT').forEach((g) => g.setAttribute('transform', `translate(${cx} ${cy}) rotate(-28)`));
    $('#sub').setAttribute('x', t.getExtentOfChar(0).x + 4);
    if (reduce) svg.classList.add('static');
    svg.classList.add('ready');
  }
  const fontsReady = document.fonts && document.fonts.load
    ? Promise.all([document.fonts.load('190px "Bruno Ace"'), document.fonts.load('600 26px "Akshar"'), document.fonts.load('700 40px "Akshar"')]).catch(() => {})
    : Promise.resolve();
  fontsReady.then(() => requestAnimationFrame(placeRing));
  window.addEventListener('resize', () => requestAnimationFrame(placeRing));

  /* ---------- Scroll-Strecken (in Bildschirmhöhen H; Anfang, Länge) ----------
     p      0.0 bis 1.7   Start -> Intro (Text "Worum geht's?")
     m2     2.5 + 0.9     Intro -> Glas (Suchanfragen)          danach Pause 1,4 (Suchanfragen-Screen)
     m3     4.8 + 0.9     Glas -> meistgesuchter Ort            danach Pause 1,4 (Top 1 Ort)
     m4     7.1 + 0.9     meistgesuchter Ort -> Top 10
     m5     8.4 + 1.2     Top 10: Diagramm läuft nach oben
     m6     9.7 + 0.9     Top 10: rauszoomen, alle Jahre        danach Pause 1,4 (Übersicht)
     m7    12.0 + 0.9     Top 10 -> Reisen (Glas wird zum Globus, Linien wachsen)   danach Pause 1,8 (Reisen auf dem Globus, Reise antippen)
     mz    14.7 + 1.2     Reisen: auf die Karte zoomen
     mp0   16.4 + 0.9     Reisen -> Planung (erst wenn eine Reise gewählt ist)
     mp1   17.6 + 1.8     Planung: Spalten füllen sich
     mt    19.6 + 0.5     Planung -> Tag 1 (Karte und Ring erscheinen)
     danach pro Tag eine Bildschirmhöhe (Karte wächst mit, Ring füllt sich); die Länge der Seite setzt js/tage.js
     danach 9 bis 11 Reise-Fazit, Reisen im Vergleich, Schritte pro Jahr (js/ende.js, je 1,6 Bildschirmhöhen), Raten, Finale
     Die Pausen sind die Lücken zwischen den Strecken: dort bleibt der Screen stehen. Länge verändern = alle späteren Anfänge, Y0 und die Seitenhöhe
     (css: #scroller, #scroller.has-trip; js/tage.js: BASE_VH = Y0 + 0.45) um dasselbe verschieben. */
  const SEG = {
    m2: [2.5, 0.9], m3: [4.8, 0.9], m4: [7.1, 0.9], m5: [8.4, 1.2], m6: [9.7, 0.9], m7: [12.0, 0.9],
    mz: [14.7, 1.2], mp0: [16.4, 0.9], mp1: [17.6, 1.8], mt: [19.6, 0.5],
  };
  const Y0 = 20.15;                 // Tag-Screens: Tag d ist bei y = Y0 + (d - 0.05) fertig (siehe js/tage.js); davor läuft der Übergang
  const P_LEN = 1.7;                // Start -> Intro: so viele Bildschirmhöhen (ohne Sternenscreen)
  const KEYS = Object.keys(SEG);
  const raw = {}, sm = {};
  KEYS.forEach((k) => { raw[k] = 0; sm[k] = 0; });
  let target = 0, p = 0, lastT = 0, bgP = -1, bgR = -1, bgQ = 0, bgT = 0, sy = 0, dayU = -1;
  function readScroll() {
    const H = window.innerHeight, y = window.scrollY;
    sy = y / H;
    target = clamp(y / (P_LEN * H));
    KEYS.forEach((k) => { raw[k] = clamp((y - SEG[k][0] * H) / (SEG[k][1] * H)); });
  }
  // Sobald eine Reise gewählt ist, wird die Seite länger (Planung kommt dazu)
  window.addEventListener('t360:trip', () => { scroller.classList.add('has-trip'); readScroll(); });
  window.addEventListener('scroll', readScroll, { passive: true });
  window.addEventListener('resize', readScroll);
  readScroll(); p = target; dayU = sy - Y0;

  // Sprung zu einem Screen (Knopf "Weiter")
  T.goTo = (name) => {
    const H = window.innerHeight, y = name === 'planung' ? (SEG.mp1[0] + 0.02) * H : 0;
    window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
  };

  function loop(time) {
    p += (target - p) * (reduce ? 1 : 0.12);
    if (Math.abs(target - p) < 0.0005) p = target;

    const heroA = 1 - clamp((p - 0.08) / 0.24);
    hero.style.opacity = heroA.toFixed(3);
    hero.style.transform = `translateY(${(-(1 - heroA) * 28).toFixed(1)}px)`;
    hero.style.visibility = heroA <= 0 ? 'hidden' : 'visible';

    const uiA = clamp((p - 0.40) / 0.20);

    const dt = Math.min(0.25, Math.max(0, (time - (lastT || time)) / 1000)); lastT = time;
    const mk = reduce ? 1 : 1 - Math.exp(-dt * 5.5);       // zeitbasiert: gleich schnell bei jeder Bildrate
    KEYS.forEach((k) => { sm[k] += (raw[k] - sm[k]) * mk; if (Math.abs(raw[k] - sm[k]) < 0.0008) sm[k] = raw[k]; });
    const { m2, m3, m4, m5, m6, m7, mz, mp0, mp1, mt } = sm;
    dayU += ((sy - Y0) - dayU) * (reduce ? 1 : mk); if (Math.abs((sy - Y0) - dayU) < 0.0008) dayU = sy - Y0;

    // Intro liegt auf dem normalen Blur-Hintergrund
    const introA = uiA * (1 - e(m2, 0, 0.4));
    intro.style.opacity = introA.toFixed(3);
    intro.style.visibility = introA <= 0.001 ? 'hidden' : 'visible';
    intro.classList.toggle('live', introA > 0.9);

    // Hintergrund nur neu setzen, wenn sich etwas bewegt (Scroll) oder alle ~70 ms (langsames Treiben)
    const rr = m2 + m3 + m4 + m5 * 0.5 + m6 * 0.5 + m7 + mz * 0.5 + mp0 + mp1 * 0.5 + mt * 0.5 + Math.min(1.5, Math.max(0, dayU + 0.55) * 0.12);
    if (Math.abs(p - bgP) > 0.0004 || Math.abs(rr - bgR) > 0.0004 || Math.abs(dayU - bgQ) > 0.0004 || time - bgT > 70) { paintBackground(p, time, rr, dayU); bgP = p; bgR = rr; bgQ = dayU; bgT = time; }

    T.yearsFade = e(m7, 0, 0.3);                           // die Jahres-Knöpfe gehen mit dem Weg zu den Reisen
    if (T.searches) T.searches.update(m2, time, m3, m4, m7, 0, 0, 0, 0);
    if (T.top) T.top.update(m3, m4, m5, time, m6, m7);
    if (T.reisen) T.reisen.update(m7, mz, mp0, time);
    if (T.planung) T.planung.update(mp0, mp1, time, mt);
    if (T.tage) T.tage.update(mt, dayU, time);
    if (T.ende) T.ende.update(dayU, time);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
