/* ==========================================================
   Screen 14: Wie viele meiner Orte ich besucht habe (alle Jahre zusammen)
   Eine Halbkugel aus Milchglas steht auf einem Horizont. Ihre Fläche ist der Anteil der besuchten Orte (z. B. 77 von 135),
   unterteilt in Bänder nach dem Jahr des letzten Besuchs (innen 2026, unten 2024). Unter dem Horizont spiegelt sich unscharf,
   was noch nicht besucht ist. Der weiße Punkt ist "mein Ort".
   Daten: data/places.js (Feld "besucht"). T360.orte.update(m11, m12, time) kommt von main.js:
     m11 = Schritte -> Orte (Glas wird zur Halbkugel), m12 = Orte -> Sankey (0..1)
   Die Statistik (T360.places) nutzt auch js/sankey.js.
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#searches'), root = $('#orte'), P = window.PLACES;
  if (!root || !sec || !P || !P.length) return;

  /* ---------- Statistik: Kontinent und Jahr des letzten Besuchs je Ort ---------- */
  // Kontinent grob aus den Koordinaten (Istanbul-Ostseite zählt zu Asien, die Westseite zu Europa)
  const cont = (p) => (p.lon < -30 ? 'Nordamerika' : p.lon >= 29 ? 'Asien' : p.lat < 34 ? 'Afrika' : 'Europa');
  const yearOf = (p) => { const m = /^(\d{4})/.exec(p.besucht || ''); return m ? Math.max(2024, +m[1]) : 0; };   // 0 = noch nicht besucht
  const items = P.map((p) => ({ name: p.name, liste: p.liste, k: cont(p), y: yearOf(p), lat: p.lat, lon: p.lon }));
  const count = { 2026: 0, 2025: 0, 2024: 0, 0: 0 };
  items.forEach((i) => { count[i.y]++; });
  const total = items.length, yes = total - count[0];
  T.places = { items, count, total, yes };

  const YEARS = [2024, 2025, 2026];              // Bänder von unten (am Horizont) nach oben
  const fmtPct = (n) => Math.round((100 * n) / total);

  /* ---------- Elemente ---------- */
  const sun = $('#orSun'), halo = $('#orHalo'), blobA = $('#orBlobA'), blobB = $('#orBlobB'), refl = $('#orRefl'), line = $('#orLine');
  const dot = $('#orDot'), dotL = $('#orDotL'), blkY = $('#orYes'), blkN = $('#orNo'), yesN = $('#orYesN'), yesL = $('#orYesL'), noN = $('#orNoN'), noL = $('#orNoL');
  const head = $('#orHead'), note = $('#orNote'), tip = $('#orTip'), sr = $('#orSr');
  const bands = YEARS.map((y) => $('#orB' + y)), legs = YEARS.map((y) => $('#orLg' + y));
  legs.forEach((l, i) => { l.querySelector('span').textContent = `${count[YEARS[i]]} Orte`; });

  /* ---------- Geometrie: Fläche der Kugel über einer waagerechten Linie ---------- */
  // Anteil der Kreisfläche oberhalb einer Linie im Abstand t unter dem Mittelpunkt (t > 0: Linie liegt unterhalb der Mitte)
  const frac = (R, t) => 0.5 + (t * Math.sqrt(Math.max(R * R - t * t, 0)) + R * R * Math.asin(clamp(t / R, -1, 1))) / (Math.PI * R * R);
  function solveT(R, f) {
    let lo = -R, hi = R;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (frac(R, m) < f) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  // Breite der Zahlen links, damit der Abstand zur Kugel genauso groß ist wie rechts zu den Jahres-Beschriftungen
  const mc = document.createElement('canvas').getContext('2d');
  const BAND_MODE = 'area';                                      // 'area' = Fläche im Kreis proportional zur Anzahl (ehrlich), 'height' = Höhe der Bänder proportional
  const GAP = 64;                                                // Abstand Zahlen links <-> Kugel (= Linie + Abstand der Jahres-Beschriftung rechts)
  function blockW(w) {
    const fsN = clamp(w * 0.041, 38, 60), fsL = clamp(w * 0.012, 14, 18);
    mc.font = `600 ${fsL}px Akshar, sans-serif`; const a = mc.measureText('noch nicht besucht · 43 %').width * 1.04;
    mc.font = `400 ${fsN}px "Bruno Ace", sans-serif`; const b = mc.measureText('77').width;
    return Math.max(a, b);
  }
  function geom(w, h) {
    const mob = w < 700;
    const R = mob ? Math.min(0.36 * w, 0.19 * h) : Math.min(0.26 * h, 0.19 * w);
    const bw = mob ? 0 : blockW(w);
    const cx = mob ? w / 2 : Math.min(0.5 * w, 0.045 * w + bw + GAP + R), cy = (mob ? 0.4 : 0.44) * h;
    const share = yes / total, t = solveT(R, share), hy = cy + t, top = cy - R;
    const edges = [hy]; let acc = 0;
    YEARS.forEach((y) => {
      acc += count[y];
      if (BAND_MODE === 'height') edges.push(hy - (hy - top) * (acc / yes));                    // Höhe der Bänder proportional zur Anzahl
      else edges.push(acc >= yes ? top : cy + solveT(R, share - acc / total));                   // Fläche der Bänder proportional zur Anzahl
    });
    return { mob, w, h, R, cx, cy, hy, top, edges, bw };
  }
  // mein Ort (liegt der Besuch im Jahr?) und Lage der Kugel für das Glas aus steps.js/searches.js
  T.orte = { pose13: (w, h) => { const g = geom(w, h); return { d: 2 * g.R * 0.96, cx: g.cx, cy: g.cy }; } };

  let G = null, lastKey = '', W = 0, H = 0, lastPlace, mine = null;
  function readMine() {
    const pl = T.game && T.game.place; if (pl === lastPlace) return; lastPlace = pl; mine = null;
    if (!pl) return;
    const it = items.find((i) => i.name === pl.name && Math.abs(i.lat - pl.lat) < 1e-4 && Math.abs(i.lon - pl.lon) < 1e-4) || items.find((i) => i.name === pl.name);
    mine = it || null;
  }

  function layout() {
    W = sec.clientWidth; H = sec.clientHeight;
    const g = (G = geom(W, H)), R = g.R, S = 2 * R;
    const k = `${W}x${H}`; if (k === lastKey) return; lastKey = k;
    const px = (v) => v.toFixed(1) + 'px';
    sun.style.cssText += `;left:${px(g.cx - R)};top:${px(g.top)};width:${px(S)};height:${px(S)}`;
    bands.forEach((b, i) => { b.style.top = px(g.edges[i + 1] - g.top); b.style.height = px(Math.max(0, g.edges[i] - g.edges[i + 1]) + 0.6); });
    const hpad = 0.18 * R;
    halo.style.cssText += `;left:${px(g.cx - R - hpad)};top:${px(g.top - hpad)};width:${px(S + 2 * hpad)};height:${px(S + 2 * hpad)};clip-path:inset(-300px -300px ${px(g.cy + R + hpad - g.hy)} -300px)`;
    blobA.style.cssText += `;left:${px(g.cx - R * 1.05)};top:${px(g.cy - R * 0.9)};width:${px(R * 1.6)};height:${px(R * 1.6)}`;
    blobB.style.cssText += `;left:${px(g.cx + R * 0.1)};top:${px(g.cy - R * 1.2)};width:${px(R)};height:${px(R)}`;
    refl.style.cssText += `;left:${px(g.cx - R)};top:${px(g.top)};width:${px(S)};height:${px(S)};clip-path:inset(${px(g.hy - g.top)} -300px -300px -300px);-webkit-mask-image:linear-gradient(to bottom,#000 ${px(g.hy - g.top)},transparent ${px(g.hy - g.top + R * 0.95)});mask-image:linear-gradient(to bottom,#000 ${px(g.hy - g.top)},transparent ${px(g.hy - g.top + R * 0.95)})`;
    line.style.cssText += `;left:${px(g.cx - R - 0.08 * R)};top:${px(g.hy)};width:${px(S + 0.16 * R)}`;
    // Zahlen links von der Kugel (Handy: unter der Kugel)
    if (!g.mob) {
      const left = 0.045 * W, wd = g.bw + 6;
      blkY.style.cssText += `;left:${px(left)};width:${px(wd)};top:${px(g.hy - 14)};transform:translateY(-100%)`;
      blkN.style.cssText += `;left:${px(left)};width:${px(wd)};top:${px(g.hy + 26)};transform:none`;
    } else {
      blkY.style.cssText += `;left:${px(0.08 * W)};width:${px(0.4 * W)};top:${px(0.66 * H)};transform:none`;
      blkN.style.cssText += `;left:${px(0.54 * W)};width:${px(0.4 * W)};top:${px(0.66 * H)};transform:none`;
    }
    // Jahresbeschriftungen: am Rand der Kugel auf Höhe des Bandes (Handy: als Reihe unter dem Horizont)
    legs.forEach((l, i) => {
      const ym = (g.edges[i] + g.edges[i + 1]) / 2;
      if (!g.mob) { const xr = g.cx + Math.sqrt(Math.max(R * R - (ym - g.cy) ** 2, 0)) + 10; l.style.left = px(xr); l.style.top = px(ym); }
      else { l.style.left = px(0.08 * W + (2 - i) * 0.3 * W); l.style.top = px(0.6 * H); }
    });
  }

  /* ---------- Hover über den Bändern ---------- */
  let hoverBand = -1;
  sun.addEventListener('pointermove', (ev) => {
    if (!G) return; const r = root.getBoundingClientRect(), y = ev.clientY - r.top, x = ev.clientX - r.left;
    let b = -1; for (let i = 0; i < 3; i++) if (y <= G.edges[i] && y > G.edges[i + 1] && Math.abs(x - G.cx) < Math.sqrt(Math.max(G.R * G.R - (y - G.cy) ** 2, 0))) b = i;
    hoverBand = b;
    if (b < 0) { tip.style.opacity = '0'; return; }
    const y0 = YEARS[b], n = count[y0];
    tip.innerHTML = `<b>${y0}</b><br>${n} Orte (${fmtPct(n)} %) zuletzt in diesem Jahr besucht`;
    tip.style.left = clamp(x, 90, G.w - 90) + 'px'; tip.style.top = Math.max(y - 12, 40) + 'px'; tip.style.opacity = '1';
  });
  sun.addEventListener('pointerleave', () => { hoverBand = -1; tip.style.opacity = '0'; });

  /* ---------- Pro Bild ---------- */
  let vis = false, lastTxt = '', lastDot = '', lastYear = 0;
  function update(m11, m12, time) {
    const on = m11 > 0.004 && m12 < 0.985;
    if (on !== vis) { vis = on; root.style.visibility = on ? 'visible' : 'hidden'; if (!on) tip.style.opacity = '0'; }
    if (!on) return;
    layout(); readMine();
    const g = G, R = g.R;
    const out = 1 - ease(e(m12, 0, 0.3));                         // beim Weg zum Sankey löst sich die Kugel auf
    root.style.opacity = out.toFixed(3);
    const rp = ease(e(m11, 0.38, 0.84));                          // Höhe der Kugel: sie steigt aus dem Horizont, unten (2024) zuerst
    const topCut = (1 - rp) * (g.hy - g.top), botCut = g.cy + R - g.hy;
    sun.style.clipPath = `inset(${topCut.toFixed(1)}px 0 ${botCut.toFixed(1)}px 0)`;
    sun.style.transform = `translateY(${((1 - out) * -14).toFixed(1)}px) scale(${(1 + (1 - out) * 0.04).toFixed(4)})`;
    sun.style.transformOrigin = `50% ${(g.hy - g.top).toFixed(0)}px`;
    sun.style.pointerEvents = m11 > 0.95 && m12 < 0.05 ? 'auto' : 'none';
    halo.style.opacity = (e(m11, 0.45, 0.85) * 0.9).toFixed(3);
    blobA.style.opacity = (e(m11, 0.4, 0.8) * 0.45).toFixed(3); blobB.style.opacity = (e(m11, 0.4, 0.8) * 0.3).toFixed(3);
    refl.style.opacity = (e(m11, 0.7, 1) * 0.9).toFixed(3);
    line.style.transform = `scaleX(${ease(e(m11, 0.28, 0.62)).toFixed(3)})`; line.style.opacity = '1';

    // Jahresband hervorheben: das gewählte Jahr (Knöpfe unten rechts) ist am kräftigsten
    const yr = T.year || 2026;
    if (yr !== lastYear) { lastYear = yr; bands.forEach((b, i) => { b.style.opacity = YEARS[i] === yr ? '1' : '0.72'; }); legs.forEach((l, i) => l.classList.toggle('sel', YEARS[i] === yr)); }

    // Zahlen zählen mit der Höhe hoch
    const nY = Math.round(yes * rp), nN = Math.round((total - yes) * ease(e(m11, 0.5, 0.88)));
    const txt = `${nY}|${nN}`;
    if (txt !== lastTxt) {
      lastTxt = txt; yesN.textContent = String(nY); noN.textContent = String(nN);
      yesL.textContent = `besucht · ${fmtPct(nY)} %`; noL.textContent = `noch nicht besucht · ${fmtPct(nN)} %`;
    }
    blkY.style.opacity = (e(m11, 0.45, 0.75) * out).toFixed(3); blkN.style.opacity = (e(m11, 0.6, 0.9) * out).toFixed(3);

    // Jahres-Beschriftungen erscheinen, wenn das Band erreicht ist
    legs.forEach((l, i) => {
      const ym = (g.edges[i] + g.edges[i + 1]) / 2, f = (g.hy - ym) / Math.max(1, g.hy - g.top);
      l.style.opacity = (e(rp, f - 0.08, f + 0.05) * out * (count[YEARS[i]] ? 1 : 0)).toFixed(3);
    });

    // mein Ort: weißer Punkt im Band seines Besuchsjahres (noch nicht besucht: in der Spiegelung)
    let dy = g.hy + R * 0.28, label = '';
    if (mine) {
      const bi = YEARS.indexOf(mine.y);
      if (bi >= 0) dy = (g.edges[bi] + g.edges[bi + 1]) / 2; label = `mein Ort: ${mine.name}${mine.y ? '' : ' (noch nicht besucht)'}`;
      if (mine.y === 0) label = `mein Ort: ${mine.name} (noch nicht besucht)`;
    }
    const dx = g.cx - 0.28 * Math.sqrt(Math.max(R * R - (dy - g.cy) ** 2, 0));
    const dk = `${dx.toFixed(0)}|${dy.toFixed(0)}|${label}`;
    if (dk !== lastDot) { lastDot = dk; dot.style.left = dx.toFixed(1) + 'px'; dot.style.top = dy.toFixed(1) + 'px'; dotL.style.left = (dx + 20).toFixed(1) + 'px'; dotL.style.top = dy.toFixed(1) + 'px'; dotL.textContent = label; dotL.style.maxWidth = Math.max(80, 1.05 * Math.sqrt(Math.max(R * R - (dy - g.cy) ** 2, 0))) + 'px'; }
    const da = label ? e(m11, 0.9, 1) * out : 0;
    dot.style.opacity = da.toFixed(3); dotL.style.opacity = da.toFixed(3);

    head.style.opacity = (e(m11, 0.5, 0.85) * out).toFixed(3);
    note.style.opacity = (e(m11, 0.6, 0.9) * 0.9 * out).toFixed(3);
    sr.textContent = `${yes} von ${total} gespeicherten Orten habe ich besucht, ${count[2026]} zuletzt in 2026, ${count[2025]} in 2025 und ${count[2024]} in 2024. ${total - yes} habe ich noch nicht besucht.`;
  }
  T.orte.update = update;
})();
