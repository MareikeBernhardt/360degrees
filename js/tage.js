/* ==========================================================
   Screen 8 bis n: die Reise, Tag für Tag (jeder Tag hat einen eigenen Screen)
   Links eine Karte: sie zeigt die Orte des aktuellen Tages (orange) und den bisherigen Weg (lila). Beim nächsten Tag
   zoomt sie raus und wächst mit; der Abstand zum letzten Ort steht an der neuen Strecke.
   Rechts: "Tag n", Datum, besuchte Orte und ein Ring. In der Mitte stehen alle Schritte der Reise, außen hat jeder
   Tag einen Abschnitt (Größe = Anteil an den Gesamtschritten). Tage, die noch nicht dran sind, bleiben ein grauer Ring.
   T360.tage.update(mIn, dayU, time) kommt von main.js:
     mIn  = Planung -> Tag-Screens (0..1)
     dayU = Scroll-Position in Tagen (Tag d ist fertig bei dayU = d - 0.05, davor läuft der Übergang)
   Daten: T360.trips (js/trips.js), window.SCHRITTE (Schritte je Tag, Apple Health), window.CITIES (Städtenamen für die Karte)
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sec = $('#tage'), cv = $('#tgCv'), ring = $('#tgRing'), scroller = $('#scroller');
  if (!sec || !cv || !T.trips) return;
  const ctx = cv.getContext('2d');
  const dayEl = $('#tgDay'), dateEl = $('#tgDate'), hintEl = $('#tgHint'), dayAEl = $('#tgDayA'), dateAEl = $('#tgDateA'), blkA = $('#tgA'), listEl = $('#tgList'), kEl = $('#tgK'), info = $('#tgInfo'), leg = $('#tgLeg'), cue = $('#tgCue'), cueTxt = $('#tgCueTxt'), sr = $('#tgSr');
  const U = T.tripsUtil, RAD = Math.PI / 180;
  const NS = 'http://www.w3.org/2000/svg';
  const COL = { orange: '#FB654B', weiss: '#FFF6F6', lila: '#999DC7', navy: '#21234e', grau: '#D9D9D9' };
  const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

  // ===== EINSTELLUNGEN =====
  const ALL_DAYS_UP_TO = 12;      // bis so viele Reisetage stehen kleine Tagesnummern am Ring (bei längeren Reisen zu eng)
  const MAX_LABELS = 6;           // so viele Tage bekommen am Ring ihre eigene Zahl; bei mehr Tagen am Stück werden die Tage ohne Ort zu einer Zahl zusammengefasst
  const MIN_EXTENT_KM = 380;      // so viel Land zeigt die Karte mindestens (ein einzelner Ort wird nicht riesig herangezoomt)
  const RING_R = 148, RING_W = 60; // Ring: Mittellinie und Dicke (innen 118, außen 178; dicker = RING_W erhöhen)
  const GAP_DEG = 1.8;            // Lücke zwischen zwei Tagesabschnitten
  const BASE_VH = 20.6;
  const END_VH = 10.9;             // Scroll-Länge nach dem letzten Tag für die Schluss-Screens (js/ende.js, js/raten.js)             // Scroll-Länge vor den Tagen (in Bildschirmhöhen); pro Tag kommt eine dazu (siehe main.js: Y0)
  const OUTLIER_KM = 150;         // ein Ort ohne anderen Ort des Tages in diesem Umkreis (wenn die anderen beieinander liegen) wird nicht in die Strecke eingebaut
  const NOPLACE = 'keine gespeicherten besuchten Orte an diesem Tag';
  const MAX_LIST = 6;             // so viele Orte stehen rechts, der Rest als "+ n weitere" (stehen davor Tage ohne Ort, ist es eine weniger)

  let M = null, W = 0, H = 0, dpr = 1, area = null, key = '', shown = -1, swapTimer = 0, lastDay = -1;

  /* ---------- Hilfen ---------- */
  const fmt = (n) => Math.round(n).toLocaleString('de-DE').replace(/\./g, ' ');
  const isoOf = (k) => new Date(k * 86400000).toISOString().slice(0, 10);
  function stepsOf(date) {
    const S = window.SCHRITTE, arr = S && S.tage && S.tage[date.slice(0, 4)]; if (!arr) return null;
    const d = Math.round((Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) - Date.UTC(+date.slice(0, 4), 0, 1)) / 86400000);
    const v = arr[d]; return v == null ? null : v;
  }
  const dateLabel = (date) => {
    const d = new Date(date + 'T12:00:00Z');
    return `${WD[d.getUTCDay()]}, ${d.getUTCDate()}. ${U.MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  };
  // nächste Stadt (aus window.CITIES) im Umkreis, sonst null
  function cityNear(lat, lon, maxKm) {
    const C = window.CITIES || []; let best = null, bd = maxKm;
    for (let i = 0; i < C.length; i++) {
      const c = C[i]; if (Math.abs(c[1] - lat) > 0.6 || Math.abs(c[2] - lon) > 0.9) continue;
      const d = U.km({ lat, lon }, { lat: c[1], lon: c[2] }); if (d < bd) { bd = d; best = c[0]; }
    }
    return best;
  }
  const short = (s, n = 24) => (s.length > n ? s.slice(0, n - 1).trim() + '…' : s);
  const centroid = (ps) => ({ lat: ps.reduce((s, p) => s + p.lat, 0) / ps.length, lon: ps.reduce((s, p) => s + p.lon, 0) / ps.length });

  /* ---------- Modell einer Reise ---------- */
  function buildModel(t) {
    const a = U.dayNum(t.start), b = U.dayNum(t.end), byDate = {};
    t.days.forEach((d) => { byDate[d.date] = d.places; });
    const cal = [];
    for (let k = a; k <= b; k++) { const date = isoOf(k); cal.push({ date, steps: stepsOf(date), places: byDate[date] || [] }); }
    const hasSteps = cal.some((c) => c.steps > 0);
    const weights = cal.map((c) => (hasSteps ? c.steps || 0 : 1));
    const total = weights.reduce((s, x) => s + x, 0) || 1;
    let acc = 0; cal.forEach((c, i) => { c.a0 = (acc / total) * 360; acc += weights[i]; c.a1 = (acc / total) * 360; });
    // Ein Screen je Tag mit Ort. Tage ohne Ort davor gehören mit auf diesen Screen (Tag 8 und Tag 9 stehen zusammen)
    const idx = cal.map((c, i) => i).filter((i) => cal[i].places.length);
    if (!idx.length) idx.push(cal.length - 1);
    // Orte eines Tages: nächster Nachbar ab dem letzten Ort des Vortags (die echte Reihenfolge im Tag ist unbekannt)
    let last = null, lastC = -1, c0 = 0; const screens = [];
    idx.forEach((ci) => {
      const day = cal[ci];
      // Ausreißer: ein Ort, der von allen anderen Orten des Tages weit weg liegt (z. B. eine Gebirgsregion wie "Carpathian Mountains"),
      // bekommt einen Punkt, aber keine Verbindungslinie und wird nicht zum Startpunkt des nächsten Tages
      const near = day.places.map((p) => day.places.filter((q) => q !== p && U.km(p, q) < OUTLIER_KM).length);
      const out = near.some((n) => n > 0) ? day.places.filter((p, i) => near[i] === 0) : [];
      let rest = day.places.filter((p) => !out.includes(p)), ord = [], from = last || rest[0] || null;
      while (rest.length) {
        let bi = 0, bd = 1e9; rest.forEach((p, i) => { const d = from ? U.km(from, p) : 0; if (d < bd) { bd = d; bi = i; } });
        const p = rest.splice(bi, 1)[0]; ord.push(p); from = p;
      }
      // Gruppen (Städte) bilden: aufeinanderfolgende Orte unter 35 km
      const groups = [];
      ord.forEach((p) => { const g = groups[groups.length - 1]; if (g && U.km(g.ps[g.ps.length - 1], p) < 35) g.ps.push(p); else groups.push({ ps: [p] }); });
      groups.forEach((g) => { const c = centroid(g.ps); g.lat = c.lat; g.lon = c.lon; g.name = cityNear(c.lat, c.lon, 30) || short(g.ps[0].name); });
      const prev = last, legKm = prev && ord.length ? U.km(prev, ord[0]) : 0;
      const prevName = prev ? (cityNear(prev.lat, prev.lon, 30) || `Tag ${lastC + 1}`) : '';
      screens.push({ c: ci, c0, day, ord, out, all: ord.concat(out), groups, prev, legKm, prevName }); c0 = ci + 1;
      if (ord.length) { last = ord[ord.length - 1]; lastC = ci; }
    });
    return { t, cal, screens, hasSteps, total, n: screens.length };
  }

  /* ---------- Ansicht (Karte) je Screen ---------- */
  function mapArea() {
    const m = W < 700;
    return m ? { cx: 0.5 * W, cy: 0.27 * H, aw: 0.84 * W, ah: 0.3 * H } : { cx: 0.31 * W, cy: 0.52 * H, aw: 0.5 * W, ah: 0.74 * H };
  }
  function computeViews() {
    if (!M) return; area = mapArea();
    M.screens.forEach((s, i) => {
      // alle Orte bis einschließlich dieses Tages (und der letzte Ort davor)
      const pts = []; M.screens.slice(0, i + 1).forEach((q) => q.all.forEach((p) => pts.push(p)));
      if (s.prev) pts.push(s.prev);
      if (!pts.length) { s.view = i ? M.screens[i - 1].view : { lat0: 48, lon0: 11, ppk: 1 }; return; }
      let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
      pts.forEach((p) => { la0 = Math.min(la0, p.lat); la1 = Math.max(la1, p.lat); lo0 = Math.min(lo0, p.lon); lo1 = Math.max(lo1, p.lon); });
      const lat0 = (la0 + la1) / 2, lon0 = (lo0 + lo1) / 2;
      const dx = Math.max(MIN_EXTENT_KM, (lo1 - lo0) * 111.32 * Math.cos(lat0 * RAD)), dy = Math.max(MIN_EXTENT_KM, (la1 - la0) * 111.32);
      s.view = { lat0, lon0, ppk: Math.min(area.aw / (dx * 1.18), area.ah / (dy * 1.18)) };
    });
  }
  const mixView = (a, b, k) => ({ lat0: a.lat0 + (b.lat0 - a.lat0) * k, lon0: a.lon0 + (b.lon0 - a.lon0) * k, ppk: Math.exp(Math.log(a.ppk) + (Math.log(b.ppk) - Math.log(a.ppk)) * k) });

  /* ---------- Karte zeichnen ---------- */
  function drawMap(d, q) {
    const S = M.screens[d], v = d ? mixView(M.screens[d - 1].view, S.view, q) : S.view;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const kx = 111.32 * Math.cos(v.lat0 * RAD) * v.ppk, ky = 111.32 * v.ppk;
    const X = (lon) => area.cx + (lon - v.lon0) * kx, Y = (lat) => area.cy - (lat - v.lat0) * ky;
    // sichtbarer Ausschnitt in Grad
    const dLon = (W * 0.7) / kx, dLat = (H * 0.7) / ky;
    const vb = [v.lon0 - dLon, v.lat0 - dLat, v.lon0 + dLon, v.lat0 + dLat];
    ctx.fillStyle = 'rgba(139,142,168,.38)'; ctx.strokeStyle = 'rgba(255,246,246,.4)'; ctx.lineWidth = 1.2; ctx.lineJoin = 'round';
    ctx.beginPath();
    (window.COUNTRIES || []).forEach((c) => {
      const b = c.b; if (b[2] < vb[0] || b[0] > vb[2] || b[3] < vb[1] || b[1] > vb[3]) return;
      c.p.forEach((poly) => poly.forEach((r) => {
        let px = 0, py = 0, first = true;
        for (let i = 0; i < r.length; i += 2) {
          const x = X(r[i]), y = Y(r[i + 1]);
          if (first) { ctx.moveTo(x, y); px = x; py = y; first = false; continue; }
          if (Math.abs(x - px) + Math.abs(y - py) < 0.9 && i < r.length - 2) continue;
          ctx.lineTo(x, y); px = x; py = y;
        }
        ctx.closePath();
      }));
    });
    ctx.fill(); ctx.stroke();

    // bisheriger Weg: gepunktete Linie durch die Tages-Mittelpunkte (ohne den heutigen Tag)
    const past = []; for (let i = 0; i < d; i++) if (M.screens[i].ord.length) { const c = centroid(M.screens[i].ord); past.push([X(c.lon), Y(c.lat)]); }
    if (S.prev) { const pe = [X(S.prev.lon), Y(S.prev.lat)]; if (!past.length || past[past.length - 1][0] !== pe[0]) past.push(pe); }
    if (past.length > 1) {
      ctx.save(); ctx.setLineDash([1, 9]); ctx.lineCap = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(153,157,199,.95)';
      ctx.beginPath(); past.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.restore();
    }
    // frühere Orte
    for (let i = 0; i < d; i++) M.screens[i].all.forEach((p) => {
      ctx.beginPath(); ctx.arc(X(p.lon), Y(p.lat), 5.5, 0, 6.283); ctx.fillStyle = COL.lila; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = COL.navy; ctx.setLineDash([]); ctx.stroke();
    });
    // heutige Strecke (wächst mit q) und Orte
    const route = [];
    if (S.prev) route.push([X(S.prev.lon), Y(S.prev.lat)]);
    S.ord.forEach((p) => route.push([X(p.lon), Y(p.lat)]));
    let tot = 0; const seg = [];
    for (let i = 1; i < route.length; i++) { const l = Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]); seg.push(l); tot += l; }
    const reach = tot * clamp(q / 0.8);
    if (route.length > 1) {
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = COL.orange; ctx.lineWidth = 3.6; ctx.beginPath(); ctx.moveTo(route[0][0], route[0][1]);
      let run = 0;
      for (let i = 1; i < route.length; i++) {
        const l = seg[i - 1];
        if (run + l <= reach) { ctx.lineTo(route[i][0], route[i][1]); run += l; }
        else { const f = l ? (reach - run) / l : 0; ctx.lineTo(route[i - 1][0] + (route[i][0] - route[i - 1][0]) * f, route[i - 1][1] + (route[i][1] - route[i - 1][1]) * f); break; }
      }
      ctx.stroke(); ctx.restore();
    }
    S.all.forEach((p, i) => {
      let thr;
      if (i >= S.ord.length) thr = 0.8; else if (!S.prev) thr = S.ord.length > 1 ? i / (S.ord.length - 1) * 0.6 : 0; else { let s = 0; for (let k = 0; k <= i; k++) s += seg[k] || 0; thr = tot ? s / tot * 0.8 : 0; }
      const k = ease(clamp((q - thr * 0.9) / 0.2)); if (k <= 0) return;
      const x = X(p.lon), y = Y(p.lat);
      const g = ctx.createRadialGradient(x, y, 0, x, y, 20 * k); g.addColorStop(0, 'rgba(251,101,75,.45)'); g.addColorStop(1, 'rgba(251,101,75,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 20 * k, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, 7.5 * k, 0, 6.283); ctx.fillStyle = COL.orange; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = COL.weiss; ctx.stroke();
    });

    // Beschriftungen (Schild mit Städtename) und Abstand
    const pill = (txt, x, y, color, bold, alpha) => {
      ctx.save(); ctx.globalAlpha = alpha; ctx.font = `${bold ? 700 : 400} 14.5px Akshar, sans-serif`;
      const w = ctx.measureText(txt).width + 20, h = 26, r = 13, x0 = Math.max(8, Math.min(x - w / 2, W - w - 8)), y0 = y - h / 2; x = x0 + w / 2;
      ctx.beginPath(); ctx.moveTo(x0 + r, y0); ctx.arcTo(x0 + w, y0, x0 + w, y0 + h, r); ctx.arcTo(x0 + w, y0 + h, x0, y0 + h, r); ctx.arcTo(x0, y0 + h, x0, y0, r); ctx.arcTo(x0, y0, x0 + w, y0, r); ctx.closePath();
      ctx.fillStyle = 'rgba(33,35,78,.82)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,246,246,.25)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 1); ctx.restore();
    };
    const la = ease(e(q, 0.55, 0.95));
    S.out.forEach((p) => { if (la > 0) pill(short(p.name, 20), X(p.lon), Y(p.lat) - 28, COL.orange, true, la); });
    S.groups.forEach((g, i) => { if (la > 0) pill(g.name, X(g.lon) + (i % 2 ? -62 : 64), Y(g.lat) + (i % 2 ? -34 : 36), COL.orange, true, la); });
    if (S.prev && la > 0) {
      const pn = S.prevName; if (!S.groups.some((g) => g.name === pn)) pill(pn, X(S.prev.lon) + 56, Y(S.prev.lat) + 34, COL.lila, false, la * 0.9);
      if (S.legKm >= 8 && S.ord.length) {
        const a = [X(S.prev.lon), Y(S.prev.lat)], b = [X(S.ord[0].lon), Y(S.ord[0].lat)];
        pill(`${Math.round(S.legKm)} km seit ${S.prevName}`, (a[0] + b[0]) / 2 - 70, (a[1] + b[1]) / 2 + 6, COL.weiss, true, la);
      }
    }
  }

  /* ---------- Ring (SVG) ---------- */
  const el = (n, a) => { const x = document.createElementNS(NS, n); Object.keys(a || {}).forEach((k) => x.setAttribute(k, a[k])); return x; };
  let rFuture, rPast = [], rCur = [], rNums = [], rLabs = [], rCenterN, rCenterS1, rCenterS2, rHalo;
  function arcPath(a0, a1, r) {
    if (a1 - a0 < 0.05) return '';
    const p = (a) => [r * Math.sin(a * RAD), -r * Math.cos(a * RAD)];
    const s = p(a0), t = p(Math.min(a1, a0 + 359.99));
    return `M${s[0].toFixed(2)},${s[1].toFixed(2)}A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${t[0].toFixed(2)},${t[1].toFixed(2)}`;
  }
  function buildRing() {
    ring.innerHTML = '';
    rHalo = el('circle', { r: RING_R + RING_W / 2 + 8, fill: COL.navy, 'fill-opacity': '.35' }); ring.appendChild(rHalo);
    rFuture = el('path', { fill: 'none', stroke: COL.grau, 'stroke-opacity': '.2', 'stroke-width': RING_W }); ring.appendChild(rFuture);
    rPast = M.cal.map(() => { const p = el('path', { fill: 'none', stroke: COL.lila, 'stroke-opacity': '.78', 'stroke-width': RING_W }); ring.appendChild(p); return p; });
    rCur = M.cal.map(() => { const p = el('path', { fill: 'none', stroke: COL.orange, 'stroke-width': RING_W }); ring.appendChild(p); return p; });
    rNums = M.cal.map((c, i) => {
      if (M.cal.length > ALL_DAYS_UP_TO) return null;
      const m = ((c.a0 + c.a1) / 2) * RAD, r = RING_R + RING_W / 2 + 15;
      const t = el('text', { x: (r * Math.sin(m)).toFixed(1), y: (-r * Math.cos(m) + 5).toFixed(1), 'font-size': 15, fill: COL.lila, 'text-anchor': 'middle', 'font-family': 'Akshar, sans-serif', opacity: 0 });
      t.textContent = String(i + 1); ring.appendChild(t); return t;
    });
    rLabs = [];
    for (let j = 0; j < MAX_LABELS; j++) {
      const lead = el('polyline', { fill: 'none', stroke: COL.orange, 'stroke-width': 1.6, opacity: 0 }), k = el('text', { 'font-size': 20, 'font-weight': 700, fill: COL.orange, 'font-family': 'Akshar, sans-serif', opacity: 0 }), v = el('text', { 'font-size': 18, fill: COL.weiss, 'font-family': 'Akshar, sans-serif', opacity: 0 });
      ring.appendChild(lead); ring.appendChild(k); ring.appendChild(v); rLabs.push({ lead, k, v });
    }
    rCenterN = el('text', { y: -4, 'font-size': 34, fill: COL.orange, 'text-anchor': 'middle', 'font-family': 'Bruno Ace, sans-serif' }); ring.appendChild(rCenterN);
    rCenterS1 = el('text', { y: 28, 'font-size': 17, fill: COL.weiss, 'text-anchor': 'middle', 'font-family': 'Akshar, sans-serif' }); ring.appendChild(rCenterS1);
    rCenterS2 = el('text', { y: 49, 'font-size': 17, fill: COL.weiss, 'text-anchor': 'middle', 'font-family': 'Akshar, sans-serif' }); ring.appendChild(rCenterS2);
    rCenterN.textContent = M.hasSteps ? fmt(M.total) : `${M.cal.length} Tage`;
    rCenterS1.textContent = M.hasSteps ? 'Schritte auf' : `${U.range(M.t)}`;
    rCenterS2.textContent = M.hasSteps ? 'der ganzen Reise' : 'keine Schritte gespeichert';
    if (!M.hasSteps) { rCenterS1.setAttribute('font-size', 15); rCenterS2.setAttribute('font-size', 15); }
  }
  const groupDays = (S) => { const a = []; for (let i = S.c0; i <= S.c; i++) a.push(i); return a; };
  const rangeLabel = (a, b) => (a === b ? `Tag ${a + 1}` : `Tag ${a + 1}–${b + 1}`);
  function drawRing(d, q) {
    const S = M.screens[d], c = S.c, c0 = S.c0, first = M.cal[c0], day = M.cal[c];
    for (let i = 0; i < M.cal.length; i++) {
      const k = M.cal[i];
      rPast[i].setAttribute('d', i < c0 ? arcPath(k.a0 + GAP_DEG / 2, Math.max(k.a0 + GAP_DEG / 2 + 0.4, k.a1 - GAP_DEG / 2), RING_R) : '');
      if (rNums[i]) rNums[i].setAttribute('opacity', i < c0 && k.a1 - k.a0 > 7 ? 0.85 : 0);
      // Tage des heutigen Screens: alle orange, der Bereich wächst gemeinsam von vorn nach hinten
      const endAng = first.a0 + (day.a1 - first.a0) * q;
      const inG = i >= c0 && i <= c, hi = Math.min(k.a1, endAng);
      rCur[i].setAttribute('d', inG && q > 0.001 && hi > k.a0 ? arcPath(k.a0 + GAP_DEG / 2, Math.max(k.a0 + GAP_DEG / 2 + 0.4, hi - (hi >= k.a1 ? GAP_DEG / 2 : 0)), RING_R) : '');
    }
    const end = first.a0 + (day.a1 - first.a0) * q;
    rFuture.setAttribute('d', end < 359.5 ? arcPath(Math.max(end, first.a0), 360, RING_R) : '');
    // Beschriftung am wachsenden Abschnitt: bei 1 Tag oder einem langen Bereich eine Beschriftung, sonst für jeden Tag eine eigene Zahl
    const ro = RING_R + RING_W / 2, nG = c - c0 + 1;
    const dayItem = (i) => ({ k: `Tag ${i + 1}`, a0: M.cal[i].a0, a1: M.cal[i].a1, steps: M.cal[i].steps || 0 });
    const items = nG <= MAX_LABELS ? groupDays(S).map(dayItem)
      : [{ k: rangeLabel(c0, c - 1), a0: first.a0, a1: M.cal[c - 1].a1, steps: groupDays(S).slice(0, -1).reduce((t, i) => t + (M.cal[i].steps || 0), 0) }, dayItem(c)];
    const endA = first.a0 + (day.a1 - first.a0) * q, lab = [];
    items.forEach((it, j) => {
      const hi = Math.min(it.a1, endA), prog = it.a1 > it.a0 ? clamp((hi - it.a0) / (it.a1 - it.a0)) : (q > 0 ? 1 : 0);
      const mid = ((it.a0 + Math.max(it.a0, hi)) / 2) * RAD, sn = Math.sin(mid), cs = Math.cos(mid), right = sn >= 0;
      const p0 = [(ro + 6) * sn, -(ro + 6) * cs], p1 = [(ro + 30) * sn, -(ro + 30) * cs];
      lab.push({ j, it, prog, right, p0, p1, lx: clamp(p1[0] + (right ? 20 : -20), -300, 300), ly: clamp(p1[1], -232, 222), sn });
    });
    // Beschriftungen auf derselben Seite dürfen sich nicht überlappen: nach unten wegschieben
    [true, false].forEach((side) => {
      const L = lab.filter((x) => x.right === side).sort((x, y) => x.ly - y.ly);
      for (let i = 1; i < L.length; i++) if (L[i].ly - L[i - 1].ly < 44) L[i].ly = L[i - 1].ly + 44;
      for (let i = L.length - 1; i >= 0; i--) { const lim = i === L.length - 1 ? 214 : L[i + 1].ly - 44; if (L[i].ly > lim) L[i].ly = lim; }   // unten am Rand wieder nach oben schieben
    });
    for (let j = 0; j < MAX_LABELS; j++) {
      const o = rLabs[j], x = lab[j];
      if (!x) { [o.lead, o.k, o.v].forEach((n) => n.setAttribute('opacity', 0)); continue; }
      const a = ease(e(x.prog, 0.25, 0.7)), tx = x.lx + (x.right ? 8 : -8), anc = x.right ? 'start' : 'end';
      o.lead.setAttribute('points', `${x.p0[0].toFixed(1)},${x.p0[1].toFixed(1)} ${x.p1[0].toFixed(1)},${x.p1[1].toFixed(1)} ${x.lx.toFixed(1)},${x.ly.toFixed(1)}`);
      o.k.setAttribute('x', tx.toFixed(1)); o.k.setAttribute('y', (x.ly - 3).toFixed(1)); o.k.setAttribute('text-anchor', anc);
      o.v.setAttribute('x', tx.toFixed(1)); o.v.setAttribute('y', (x.ly + 19).toFixed(1)); o.v.setAttribute('text-anchor', anc);
      o.k.textContent = x.it.k;
      o.v.textContent = M.hasSteps ? (x.it.steps ? `${fmt(x.it.steps * x.prog)}${W < 700 ? '' : ' Schritte'}` : 'keine Daten') : '';
      [o.lead, o.k, o.v].forEach((n) => n.setAttribute('opacity', a.toFixed(3)));
    }
  }

  /* ---------- Texte rechts ---------- */
  function setText(d) {
    const S = M.screens[d], c = S.c;
    const n = c - S.c0 + 1, empty = groupDays(S).filter((i) => !M.cal[i].places.length);
    // Block oben: Tage ohne Ort (als Bereich) mit Hinweis; Block darunter: der Tag mit den besuchten Orten
    if (empty.length) {
      const e0 = empty[0], e1 = empty[empty.length - 1];
      dayAEl.textContent = rangeLabel(e0, e1);
      dateAEl.textContent = e0 === e1 ? dateLabel(M.cal[e0].date) : `${dateLabel(M.cal[e0].date)} bis ${dateLabel(M.cal[e1].date)}`;
      hintEl.textContent = e0 === e1 ? NOPLACE : NOPLACE.replace('diesem Tag', 'diesen Tagen');
    }
    blkA.style.display = empty.length ? '' : 'none';
    info.classList.toggle('two', !!empty.length);
    dayEl.textContent = `Tag ${c + 1}`; dateEl.textContent = dateLabel(S.day.date);
    listEl.innerHTML = '';
    if (!S.all.length) {
      listEl.classList.add('none'); kEl.style.display = 'none';
      const li = document.createElement('li'); li.textContent = 'Heute habe ich keinen neuen Ort gespeichert. Aber gelaufen bin ich trotzdem.'; listEl.appendChild(li);
    } else {
      listEl.classList.remove('none'); kEl.style.display = '';
      const cap = empty.length ? MAX_LIST - 1 : MAX_LIST, sh = S.all.length > cap ? S.all.slice(0, cap - 1) : S.all;
      sh.forEach((p) => { const li = document.createElement('li'); li.textContent = p.name; listEl.appendChild(li); });
      if (sh.length < S.all.length) { const li = document.createElement('li'); li.className = 'more'; li.textContent = `+ ${S.all.length - sh.length} weitere`; listEl.appendChild(li); }
    }
    sr.textContent = (empty.length ? `${rangeLabel(empty[0], empty[empty.length - 1])}: ${NOPLACE}. ` : '') + `Tag ${c + 1}, ${dateLabel(S.day.date)}. ` + (S.all.length ? `Besucht: ${S.all.map((p) => p.name).join(', ')}. ` : 'Kein neuer Ort. ') + (M.hasSteps && S.day.steps != null ? `${fmt(S.day.steps)} Schritte.` : '');
  }
  function swapText(d) {
    if (shown === d) return;
    if (shown < 0 || reduce) { shown = d; setText(d); info.classList.remove('swap'); return; }
    shown = d; info.classList.add('swap');
    clearTimeout(swapTimer); swapTimer = setTimeout(() => { setText(shown); info.classList.remove('swap'); }, 170);
  }

  /* ---------- Größe ---------- */
  function resize() {
    W = sec.clientWidth; H = sec.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
    computeViews(); key = '';
  }
  window.addEventListener('resize', () => { resize(); });

  /* ---------- Reise gewählt ---------- */
  window.addEventListener('t360:trip', (ev) => {
    M = buildModel(ev.detail.trip); shown = -1; key = ''; lastDay = -1;
    buildRing(); resize();
    scroller.style.height = ((BASE_VH + M.n + END_VH) * 100) + 'vh';        // so viele Bildschirmhöhen, wie Tage-Screens plus Vorlauf
    cueTxt.textContent = 'weiter';
  });

  /* ---------- Pro Bild ---------- */
  function update(mIn, dayU, time) {
    const outA = M ? ease(e(dayU - (M.n - 0.5), 0, 0.55)) : 0;          // nach dem letzten Tag geht der Screen in das Fazit über (js/ende.js)
    const vis = !!M && mIn > 0.004 && outA < 0.999;
    sec.style.visibility = vis ? 'visible' : 'hidden';
    if (!vis) return;
    if (!W) resize();
    const a = ease(e(mIn, 0.15, 1));
    sec.style.opacity = (a * (1 - outA)).toFixed(3);
    const n = M.n, d = clamp(Math.floor(dayU + 0.55), 0, n - 1);
    const q = reduce ? (dayU - (d - 0.55) > 0.25 ? 1 : 0) : ease(clamp((dayU - (d - 0.55)) / 0.5));
    swapText(d);
    const k = d + ':' + Math.round(q * 500) + ':' + W + ':' + H;
    if (k !== key) { key = k; drawMap(d, q); drawRing(d, q); }
    // Hinweis "weiter" am unteren Rand, solange noch Tage kommen
    const nextDay = d < n - 1 ? M.screens[d + 1].c0 + 1 : 0;
    cueTxt.textContent = nextDay ? `Tag ${nextDay}` : 'Fazit';
    cue.style.opacity = (q > 0.98 ? a * (1 - outA) : 0).toFixed(3);
  }
  T.tage = { update, count: (t) => buildModel(t).n, n: () => (M ? M.n : 0), model: () => M };
})();
