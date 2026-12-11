/* ==========================================================
   Screen 7: meistgesuchter Ort    ("120 x Pasing")
   Screen 8: Top 10 als Balkendiagramm (Balken hängen von oben nach unten, so lang, dass man scrollen muss)
   Das Jahr kommt von den Knöpfen aus Screen 6 (Event "t360:year"). Daten: data/topplaces.js.
   T360.top.update(m3, m4, m5, time) kommt von main.js:
     m3 = Screen 6 -> 7, m4 = Screen 7 -> 8, m5 = Diagramm läuft nach oben, m6 = Rauszoomen auf alle Jahre (jeweils 0..1)
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#searches'), one = $('#topOne'), sw = $('#t1Sw'), n1 = $('#t1Num'), line1 = $('#t1Line'), nm = $('#t1Name'), cap = $('#t1Cap');
  const tt = $('#topTen'), inner = $('#ttInner'), axisEl = $('#ttAxis'), colsEl = $('#ttCols'), sr = $('#srchSr');
  const TOP = window.TOP_PLACES;
  if (!one || !tt || !TOP) return;

  // ===== EINSTELLUNGEN =====
  const BAR_H = 1.7;       // Länge des längsten Balkens (Platz 1 im stärksten Jahr) in Bildschirmhöhen (größer = mehr scrollen)
  const LR_H = 24;         // Höhe der Platznummer über den Balken (Übersicht)
  const TICK_STEP = 10;    // Abstand der Hilfslinien in Suchanfragen (in allen Jahren gleich)
  let year = 2026;
  const rows = () => TOP[year] || TOP[2026];

  /* ---------- Schriftgröße so wählen, dass der Name in den Platz passt ---------- */
  const mctx = document.createElement('canvas').getContext('2d');
  function wrap(text, fs, maxW) {
    mctx.font = `400 ${fs}px "Bruno Ace", sans-serif`;
    const words = text.split(' '), lines = []; let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (mctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function fit(count, name, maxW, maxH, cap0) {
    for (let fs = cap0; fs > 14; fs *= 0.94) {
      const lines = wrap(name, fs, maxW);
      mctx.font = `400 ${fs}px "Bruno Ace", sans-serif`;
      const ok = lines.every((l) => mctx.measureText(l).width <= maxW) && mctx.measureText(count + ' x').width <= maxW && (lines.length + 1) * fs * 1.12 <= maxH && lines.length <= 3;
      if (ok) return fs * 0.97;
    }
    return 14;
  }

  /* ---------- Screen 7 ---------- */
  let n1Shown = 0, n1Tw = null, n1Done = false;
  function layoutOne() {
    const W = sec.clientWidth, H = sec.clientHeight, m = W < 700, p = T.orb ? T.orb.pose7(W, H) : { cx: 0, d: 0 };
    const left = m ? 0.06 * W : p.cx + p.d / 2 + 0.03 * W, width = m ? 0.88 * W : W - left - 0.04 * W;
    one.style.left = left + 'px'; one.style.width = width + 'px';
    const bh = m ? 0.34 * H : 0.56 * H, mid = m ? 0.36 * H : 0.47 * H;      // Höhe und Mitte des Textblocks
    one.style.top = (mid - bh / 2) + 'px'; one.style.height = bh + 'px';
    const r = rows()[0];
    const fs = fit(r.c, r.n, width, m ? 0.34 * H : 0.56 * H - 40, m ? W * 0.17 : H * 0.17);
    sw.style.setProperty('--fs', fs.toFixed(1) + 'px');
  }
  function setOne(instant) {
    const r = rows()[0];
    const apply = () => {
      nm.textContent = r.n; cap.textContent = `meistgesuchter Ort in ${year}`;
      layoutOne();
      n1Tw = { from: n1Shown, to: r.c, t0: null, dur: reduce || instant ? 1 : 1100 };
      sw.classList.remove('swap');
    };
    if (instant || reduce) { apply(); return; }
    sw.classList.add('swap'); setTimeout(apply, 260);
  }

  /* ---------- Screen 8: Diagramm ----------
     Spalten = Plätze (links "mein Ort", dann Platz 1 bis 10). In jeder Spalte hängen die Balken aller drei Jahre übereinander,
     alle mit demselben Maßstab (Pixel pro Suchanfrage). Screen 8 zeigt nur das gewählte Jahr, am Ende (m6) zoomt es raus und
     die anderen Jahre wachsen leicht transparent dazu. Klick auf einen Balken = Jahr wählen. */
  const YEARS = [2026, 2025, 2024];
  const cols = [];
  const mineBox = $('#ttMine');
  function mkCol(cls, parent) {
    const col = document.createElement('div'); col.className = 'col ' + cls;
    const lab = document.createElement('p'); lab.className = 'lab';
    const ln = document.createElement('span'); ln.className = 'ln';           // Ortsname
    const lr = document.createElement('span'); lr.className = 'lr';           // Platznummer (nur in der Übersicht)
    lab.appendChild(ln); lab.appendChild(lr);
    const stack = document.createElement('div'); stack.className = 'cstack';
    col.appendChild(lab); col.appendChild(stack); parent.appendChild(col);
    return { col, lab, ln, lr, stack };
  }
  const mine = Object.assign(mkCol('mine', mineBox), { cur: 0 });
  mine.bar = document.createElement('div'); mine.bar.className = 'bar mine';
  mine.val = document.createElement('span'); mine.val.className = 'val'; mine.bar.appendChild(mine.val); mine.stack.appendChild(mine.bar);
  for (let i = 0; i < 10; i++) {
    const c = Object.assign(mkCol('rk', colsEl), { i, hover: 0, bars: {} });
    c.lr.textContent = (i + 1) + '.';
    YEARS.forEach((y) => {
      const bar = document.createElement('div'); bar.className = 'bar y' + y;
      const val = document.createElement('span'); val.className = 'val'; bar.appendChild(val);
      c.stack.appendChild(bar);
      c.bars[y] = { bar, val, a: 0, em: 0, len: 0, cc: TOP[y][i].c };
    });
    cols.push(c);
  }
  const G = { y0: 0, ppuFull: 1, ppuFit: 1, maxAll: 1, labH: 0 };
  const TICKS = [];
  function buildTicks() {
    axisEl.innerHTML = ''; TICKS.length = 0;
    for (let v = 0; v <= G.maxAll; v += TICK_STEP) {
      const t = document.createElement('div'); t.className = 'tick' + (v === 0 ? ' zero' : '');
      const sp = document.createElement('span'); sp.textContent = v; t.appendChild(sp);
      axisEl.appendChild(t); TICKS.push({ el: t, v });
    }
  }
  let curEz = 0;
  const labelOf = (y, i) => TOP[y][i].k || TOP[y][i].n;
  function layoutChart() {
    const W = sec.clientWidth, H = sec.clientHeight, m = W < 700;
    const p8 = T.orb ? T.orb.pose8(W, H) : { cy: 0.3 * H, d: 0.3 * H };
    const labH = (m ? 108 : 58) + LR_H;                              // Platz für Ortsname und darunter die Platznummer
    const gap = m ? 3 : Math.min(14, Math.max(4, 0.008 * W));
    const ml = (m ? 0.03 : 0.04) * W, axisW = m ? 30 : 58, xr = (m ? 0.03 : 0.04) * W;
    const cw = (W - ml - axisW - xr - 9 * gap) / 10;                 // Breite einer Spalte (10 Plätze, alle gleich)
    const xl = ml + axisW;
    G.labH = labH;
    G.y0 = p8.cy + p8.d / 2 + 0.035 * H + labH;
    G.maxAll = Math.max.apply(null, YEARS.map((y) => TOP[y][0].c));
    G.ppuFull = BAR_H * H * (m ? 0.9 : 1) / G.maxAll;                       // Pixel pro Suchanfrage beim langen Diagramm
    G.ppuFit = Math.max(1, (H - (m ? 56 : 62) - G.y0) / G.maxAll);          // ... und in der Übersicht (alles auf einem Screen)
    tt.style.setProperty('--y0', G.y0.toFixed(1) + 'px'); tt.style.setProperty('--labh', labH + 'px');
    tt.style.setProperty('--xl', xl.toFixed(1) + 'px'); tt.style.setProperty('--xr', xr.toFixed(1) + 'px');
    tt.style.setProperty('--ml', ml.toFixed(1) + 'px'); tt.style.setProperty('--cw', cw.toFixed(1) + 'px');
    tt.style.setProperty('--lx', ml.toFixed(1) + 'px');
    buildTicks();
  }
  function setChartLabels(instant) {
    const apply = () => { cols.forEach((c) => { c.ln.textContent = labelOf(year, c.i); c.lab.classList.remove('swap'); }); };
    if (instant || reduce) { apply(); return; }
    cols.forEach((c) => c.lab.classList.add('swap')); setTimeout(apply, 260);
  }
  tt.dataset.year = year;
  let lastPlace = null;
  function refreshMine() {
    const pl = T.game && T.game.place;
    if (pl === lastPlace) return; lastPlace = pl;
    mine.ln.textContent = pl ? pl.name : '';
  }
  const mineCount = () => { const pl = T.game && T.game.place; return pl && pl.jahre ? (pl.jahre[year] || 0) : 0; };

  /* Jahr gewechselt im langen Diagramm: derselbe Balken bleibt und wächst/schrumpft auf den neuen Wert (kein Aus- und Einblenden).
     Dafür übernimmt der Balken des neuen Jahres die aktuelle Länge des alten. In der Übersicht (alle Jahre sichtbar) bleibt jeder Balken, wie er ist. */
  function takeOver(from, to) {
    if (curEz > 0.02 || from === to) return;
    cols.forEach((c) => { c.bars[to].cc = c.bars[from].cc; });
  }
  /* ---------- Jahr gewechselt ---------- */
  window.addEventListener('t360:year', (ev) => {
    const old = year;
    year = ev.detail.year; tt.dataset.year = year; takeOver(old, year);
    setOne(); setChartLabels();
    const r = rows();
    sr.textContent = `Meistgesuchter Ort ${year}: ${r[0].n}, ${r[0].c} Suchvorgänge.`;
  });

  /* ---------- Klick auf einen Balken: Jahr wählen (nur in der Übersicht) ---------- */
  function pickYear(c, clientY) {
    const yRel = clientY - c.stack.getBoundingClientRect().top;
    let best = null;
    YEARS.forEach((y) => { const b = c.bars[y]; if (b.a < 0.35) return; if (b.len + 8 >= yRel && (!best || b.len < c.bars[best].len)) best = y; });
    return best;
  }
  colsEl.addEventListener('click', (ev) => {
    if (!tt.classList.contains('ov')) return;
    const el = ev.target.closest('.col.rk'); if (!el) return;
    const c = cols.find((x) => x.col === el), y = c && pickYear(c, ev.clientY);
    if (!y || y === year) return;
    const btn = document.querySelector('#years button[data-year="' + y + '"]'); if (btn) btn.click();
  });
  colsEl.addEventListener('pointermove', (ev) => {
    if (!tt.classList.contains('ov')) return;
    const el = ev.target.closest('.col.rk'), c = el && cols.find((x) => x.col === el);
    cols.forEach((x) => { x.hover = 0; });
    if (c) { const y = pickYear(c, ev.clientY); c.hover = y && y !== year ? y : 0; }
    colsEl.style.cursor = c && c.hover ? 'pointer' : '';
  });
  colsEl.addEventListener('pointerleave', () => { cols.forEach((x) => { x.hover = 0; }); colsEl.style.cursor = ''; });

  /* ---------- Pro Bild ---------- */
  let ready = false, lastT = 0, lastW = 0, lastH = 0, selMaxS = 0, lastOv = false;
  const stateY = {};
  YEARS.forEach((y) => { stateY[y] = { a: 0, em: 0 }; });
  function update(m3, m4, m5, time, m6 = 0, m7 = 0) {
    T.m6 = m6;
    const v7 = m3 > 0.004 && m4 < 0.6, v8 = m4 > 0.004 && m7 < 0.5;
    one.style.visibility = v7 ? 'visible' : 'hidden';
    tt.style.visibility = v8 ? 'visible' : 'hidden';
    tt.style.opacity = (e(m4, 0.45, 0.85) * (1 - e(m7, 0, 0.4))).toFixed(3);
    if (!m3 && !m4) { if (n1Done) { n1Done = false; n1Shown = 0; n1.textContent = '0'; n1Tw = null; } return; }
    const W = sec.clientWidth, H = sec.clientHeight;
    if (!ready || W !== lastW || H !== lastH) { ready = true; lastW = W; lastH = H; layoutOne(); layoutChart(); if (!nm.textContent) { setOne(true); setChartLabels(true); } }
    const dt = Math.min(0.1, Math.max(0, (time - (lastT || time)) / 1000)); lastT = time;

    if (v7) {
      const inn = ease(e(m3, 0.55, 0.95)), out = ease(e(m4, 0, 0.35));
      one.style.opacity = (inn * (1 - out)).toFixed(3);
      one.style.transform = `translateY(${((1 - inn) * 4 - out * 5).toFixed(2)}vh)`;
      if (m3 > 0.7 && !n1Done) { n1Done = true; n1Tw = { from: 0, to: rows()[0].c, t0: null, dur: reduce ? 1 : 1500 }; }
      if (n1Tw) {
        if (n1Tw.t0 == null) n1Tw.t0 = time;
        const k = clamp((time - n1Tw.t0) / n1Tw.dur); n1Shown = n1Tw.from + (n1Tw.to - n1Tw.from) * easeOut(k);
        if (k >= 1) { n1Shown = n1Tw.to; n1Tw = null; }
        n1.textContent = String(Math.round(n1Shown));
      }
    }
    if (!v8) return;
    refreshMine();
    tt.style.opacity = (e(m4, 0.45, 0.85) * (1 - e(m7, 0, 0.4))).toFixed(3);
    const sm = reduce ? 1 : 1 - Math.exp(-dt * 6), ez = ease(m6); curEz = ez;
    const ov = ez > 0.55;
    if (ov !== lastOv) { lastOv = ov; tt.classList.toggle('ov', ov); }
    tt.style.setProperty('--fa', (0.88 - 0.46 * ez).toFixed(3)); tt.style.setProperty('--ta', (0.3 * ez).toFixed(3));

    // Maßstab: beim langen Diagramm G.ppuFull, in der Übersicht G.ppuFit (die Balken schrumpfen = Rauszoomen, die Schrift bleibt gleich)
    const ppu = G.ppuFull + (G.ppuFit - G.ppuFull) * ez;
    selMaxS += (rows()[0].c - selMaxS) * (selMaxS ? sm : 1);
    const curMax = selMaxS + (G.maxAll - selMaxS) * ez;
    const pad = 0.1 * H * (1 - ez) + (W < 700 ? 56 : 62) * ez;
    const need = Math.max(0, G.y0 + curMax * ppu + pad - H);
    inner.style.transform = `translateY(${(-need * m5).toFixed(1)}px)`;

    // Hilfslinien (Schritt immer gleich) und Zahlen links
    TICKS.forEach((t) => {
      t.el.style.top = (G.y0 + t.v * ppu).toFixed(1) + 'px';
      t.el.style.opacity = (t.v === 0 ? 1 : Math.max(clamp((selMaxS + TICK_STEP - t.v) / TICK_STEP), ez)).toFixed(3);
    });

    // Mein Ort
    const gIn = (i) => ease(e(m4, 0.5 + 0.02 * i, 0.95));
    mine.cur += (mineCount() - mine.cur) * sm;
    const mh = mine.cur * ppu * gIn(0);
    mine.col.style.opacity = (1 - ez).toFixed(3);
    mine.bar.style.height = mh.toFixed(1) + 'px';
    mine.bar.style.visibility = mh < 1 ? 'hidden' : '';
    mine.val.textContent = String(Math.round(mine.cur * gIn(0)));

    // Jahre: das gewählte wächst zuerst, die anderen kommen in der Übersicht dazu
    YEARS.forEach((y) => {
      const st = stateY[y], sel = y === year;
      if (ez < 0.02) { st.a = sel ? 1 : 0; st.em = sel ? 1 : 0; }        // langes Diagramm: nur das gewählte Jahr, Wechsel ohne Ein-/Ausblenden
      else { st.a += ((sel ? 1 : ez) - st.a) * sm; st.em += ((sel ? 1 : 0) - st.em) * sm; }
    });
    for (let i = 0; i < 10; i++) {
      const c = cols[i], g = gIn(i);
      let maxLen = 0;
      const rects = [];
      YEARS.forEach((y) => {
        const b = c.bars[y], st = stateY[y], cnt = TOP[y][i].c;
        b.a = st.a;
        b.cc += (cnt - b.cc) * sm;
        b.len = b.cc * ppu * st.a * g;
        if (b.len > maxLen) maxLen = b.len;
        b.bar.style.height = b.len.toFixed(1) + 'px';
        b.bar.style.opacity = (0.66 + 0.34 * st.em + (c.hover === y ? 0.25 : 0)).toFixed(3);
        b.bar.style.zIndex = y === year ? 5 : 3 - YEARS.indexOf(y) * 0.1;
        b.bar.style.visibility = b.len < 1 ? 'hidden' : '';
        b.val.textContent = String(Math.round(b.cc * st.a * g));
        b.val.style.opacity = (st.em > 0.5 ? (st.em - 0.5) * 2 : 0).toFixed(3);
      });
      // Platznummer unter dem Ortsnamen (nur in der Übersicht): ihre Höhe wächst, der Name rutscht nach oben
      c.lr.style.height = (ez * LR_H).toFixed(1) + 'px'; c.lr.style.opacity = ez.toFixed(3);
      c.stack.style.height = (maxLen + 4).toFixed(1) + 'px';
    }
  }
  setOne(true); setChartLabels(true);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { layoutOne(); });
  T.top = { update };
})();
