/* ==========================================================
   Screen 16: Wie weit sind meine Orte voneinander entfernt?
   Eine Karte nur mit den Orten der Liste von "mein Ort" (z. B. "Holland"). Von "mein Ort" führen Linien mit Entfernungen
   zu allen anderen Orten der Liste. Tippe einen anderen Ort an, dann gehen die Linien von dort aus.
   - Beim Scrollen fährt die Kamera von selbst zu den Orten, die dicht beieinander liegen (z. B. mehrere Sehenswürdigkeiten
     einer Stadt) und wieder zurück. Dort stehen kurze Abstände ("140 m", "1,5 km").
   - Zusätzlich: ziehen verschiebt die Karte, Strg + Mausrad (oder die Knöpfe +, –) zoomt, ⌂ zeigt wieder alle Orte.
   - Die Beschriftung passt sich dem Zoom an: im Überblick nur der nächste und der weiteste Ort, beim Hineinzoomen Meter und
     die Abstände der Nachbarn. Pfeile am Rand zeigen Orte außerhalb des Bildes (Tippen fährt dorthin).
   Grundkarte: Länderflächen aus data/countries.js (Natural Earth). Für Straßen bei starkem Zoom kann unten (TILES) eine
   Kartenkachel-Adresse eingetragen werden. Ohne Eintrag bleibt es bei Fläche und Raster.
   Daten: T360.places (js/orte.js), "mein Ort" aus T360.game.place. T360.karte.update(m14, m15, m16, time) kommt von main.js:
     m14 = Sankey -> Karte (Linien wachsen aus), m15 = Kamerafahrt (0..1), m16 = Karte -> Abschluss (0..1)
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const lerp = (a, b, t) => a + (b - a) * t;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = window.matchMedia('(pointer: coarse)').matches;

  const sec = $('#searches'), root = $('#karte'), cv = $('#kaCv'), PL = T.places, CO = window.COUNTRIES;
  if (!root || !cv || !PL || !sec || !CO) return;
  const ctx = cv.getContext('2d');
  const head1 = $('#kaHead'), head1P = $('#kaP'), head2 = $('#kaHead2'), tip = $('#kaTip'), note = $('#kaNote'), sr = $('#kaSr');
  const bIn = $('#kaIn'), bOut = $('#kaOut'), bHome = $('#kaHome'), ctl = $('#kaCtl'), chip = $('#kaMine');

  /* ---------- Einstellungen ---------- */
  const TILES = '';                          // z. B. 'https://basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}.png' (Namensnennung unten beachten)
  const TILE_ATTR = '© OpenStreetMap-Mitwirkende, © CARTO';
  const TILE_FROM = 6;                       // ab diesem Zoom blenden die Kacheln ein
  const MAX_ZOOM = 18, MAX_TOUR_CLUSTERS = 4;
  const LABELS_BASE = 2;                     // so viele Linien tragen im Überblick eine Zahl (nächster und weitester Ort)
  const FONT = '"Akshar", sans-serif';
  const COL = { 2026: [251, 101, 75], 2025: [153, 157, 199], 2024: [217, 217, 217], 0: [138, 143, 194] };
  const WEISS = [255, 246, 246], NAVY = [33, 35, 78], LILA = [153, 157, 199];
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  /* ---------- Karten-Mathematik (Web-Mercator, Welt = 0..1) ---------- */
  const PI = Math.PI, RAD = PI / 180;
  const mx = (lon) => (lon + 180) / 360;
  const my = (lat) => { const s = Math.sin(clamp(lat, -85.05, 85.05) * RAD); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * PI); };
  const wrap = (d) => d - Math.round(d);
  const scaleOf = (z) => 256 * Math.pow(2, z);
  const hav = (a, b) => {
    const dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const dfmt = (km) => {
    if (km < 1) { const m = km * 1000; return `${m < 100 ? Math.round(m) : Math.round(m / 10) * 10} m`; }
    if (km < 10) return `${km.toFixed(1).replace('.', ',')} km`;
    return `${Math.round(km).toLocaleString('de-DE')} km`;
  };
  // Punkte auf dem Großkreis (damit lange Linien richtig gebogen sind)
  const vec = (p) => { const a = p.lat * RAD, b = p.lon * RAD; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; };
  function gcPoints(a, b, n) {
    const A = vec(a), B = vec(b), dot = clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1), om = Math.acos(dot), so = Math.sin(om), out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, k0 = so < 1e-9 ? 1 - t : Math.sin((1 - t) * om) / so, k1 = so < 1e-9 ? t : Math.sin(t * om) / so;
      const x = k0 * A[0] + k1 * B[0], y = k0 * A[1] + k1 * B[1], z = k0 * A[2] + k1 * B[2];
      out.push([Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD]);
    }
    return out;
  }

  /* ---------- Länderflächen vorrechnen (einmal) ---------- */
  const ANTARKTIS = my(-60);
  const land = [];
  CO.forEach((c) => c.p.forEach((poly) => {
    const rings = poly.map((r) => { const n = r.length >> 1, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[2 * i] = mx(r[2 * i]); a[2 * i + 1] = my(r[2 * i + 1]); } return a; });
    let x0 = 9, y0 = 9, x1 = -9, y1 = -9; const o = rings[0];
    for (let i = 0; i < o.length; i += 2) { if (o[i] < x0) x0 = o[i]; if (o[i] > x1) x1 = o[i]; if (o[i + 1] < y0) y0 = o[i + 1]; if (o[i + 1] > y1) y1 = o[i + 1]; }
    land.push({ rings, x0, y0, x1, y1 });
  }));

  /* ---------- Zustand ---------- */
  let W = 0, H = 0, dpr = 1, mob = false, lastKey = '';
  let list = [], mineI = 0, selI = 0, lastPlace, lastListKey = '';
  let tour = [], ovCam = null, cluSets = [];
  const cam = { x: 0.5, y: 0.5, z: 2 };               // aktuelle Kamera (Mitte in Weltkoordinaten, Zoomstufe)
  const goal = { x: 0.5, y: 0.5, z: 2 };              // Ziel der manuellen Bedienung
  let manual = false, manualAt = 0, M15 = 0, M14 = 0, M16 = 0, vis = false, gate = false, lastT = 0, selT = -1, hoverI = -1, tipI = -2, arrows = [];
  let drag = null, mouseX = -1, mouseY = -1, lastCue = '';

  /* ---------- Orte der Liste, Abstände, Gruppen ---------- */
  function build() {
    const pl = T.game && T.game.place;
    const m = pl ? PL.items.find((i) => i.name === pl.name && Math.abs(i.lat - pl.lat) < 1e-4 && Math.abs(i.lon - pl.lon) < 1e-4) || PL.items.find((i) => i.name === pl.name) : null;
    const key = m ? m.liste + '|' + m.name : '';
    if (key === lastListKey && list.length) return;
    lastListKey = key; lastKey = '';
    const liste = m ? m.liste : PL.items[0].liste;
    list = PL.items.filter((i) => i.liste === liste).map((i) => ({ name: i.name, liste: i.liste, y: i.y, lat: i.lat, lon: i.lon, wx: mx(i.lon), wy: my(i.lat), cid: -1, pop: 0 }));
    mineI = Math.max(0, m ? list.findIndex((i) => i.name === m.name && Math.abs(i.lat - m.lat) < 1e-4) : 0);
    selI = mineI; selT = -1; manual = false; hoverI = -1; chip.classList.remove('on');
    const n = list.length;
    list.forEach((a, i) => { a.d = list.map((b) => hav(a, b)); });
    // Gruppen: Orte, die dicht beieinander liegen (Einzelverkettung)
    let ext = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) ext = Math.max(ext, list[i].d[j]);
    const thr = clamp(ext * 0.03, 1.5, 60), par = list.map((_, i) => i);
    const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (list[i].d[j] < thr) par[find(i)] = find(j);
    const g = {}; for (let i = 0; i < n; i++) (g[find(i)] = g[find(i)] || []).push(i);
    cluSets = Object.values(g); cluSets.forEach((c, k) => c.forEach((i) => { list[i].cid = k; }));
    buildHTML();
  }
  function buildHTML() {
    const m = list[mineI];
    head1P.textContent = `Das sind alle Orte meiner Liste „${m.liste}“. Tippe einen Ort an, dann führen Linien zu allen anderen. Zoome hinein, dann erscheinen Meter.`;
    const near = nearestTo(mineI), far = farthestFrom(mineI);
    sr.textContent = `Karte der Liste ${m.liste} mit ${list.length} Orten. Mein Ort ${m.name}. Der nächste Ort ist ${list[near].name}, ${dfmt(m.d[near])} entfernt, der weiteste ${list[far].name}, ${dfmt(m.d[far])} entfernt.`;
  }
  const nearestTo = (i) => { let b = -1; list.forEach((p, j) => { if (j !== i && (b < 0 || list[i].d[j] < list[i].d[b])) b = j; }); return b < 0 ? i : b; };
  const farthestFrom = (i) => { let b = -1; list.forEach((p, j) => { if (j !== i && (b < 0 || list[i].d[j] > list[i].d[b])) b = j; }); return b < 0 ? i : b; };

  /* ---------- Layout, Kamera ---------- */
  function sizeCanvas() {
    const w = sec.clientWidth, h = sec.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d; mob = W < 700; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; lastKey = '';
  }
  // Kamera so wählen, dass die Orte in das Rechteck passen
  function fit(ids, rect, zMax) {
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    ids.forEach((i) => { const p = list[i]; x0 = Math.min(x0, p.wx); x1 = Math.max(x1, p.wx); y0 = Math.min(y0, p.wy); y1 = Math.max(y1, p.wy); });
    const sx = (x1 - x0) * 256, sy = (y1 - y0) * 256;
    const z = Math.min(zMax, sx > 0 ? Math.log2(rect.w / sx) : 99, sy > 0 ? Math.log2(rect.h / sy) : 99);
    const s = scaleOf(z);
    return { x: (x0 + x1) / 2 - (rect.x + rect.w / 2 - W / 2) / s, y: (y0 + y1) / 2 - (rect.y + rect.h / 2 - H / 2) / s, z, bx0: x0, bx1: x1, by0: y0, by1: y1 };
  }
  function layout() {
    const key = `${W}x${H}|${lastListKey}`; if (key === lastKey) return; lastKey = key;
    const all = list.map((_, i) => i);
    // Überblick: Platz unten rechts für die Überschrift lassen
    const rOv = mob ? { x: W * 0.1, y: H * 0.3, w: W * 0.8, h: H * 0.44 } : { x: W * 0.07, y: H * 0.13, w: W * 0.86, h: H * 0.46 };
    ovCam = fit(all, rOv, 15); ovCam.z = Math.max(1.2, ovCam.z);
    // Fahrt: Überblick -> Gruppen (nächste zuerst, die Gruppe mit "mein Ort" zuerst) -> Überblick
    const rZ = mob ? { x: W * 0.14, y: H * 0.28, w: W * 0.72, h: H * 0.5 } : { x: W * 0.16, y: H * 0.2, w: W * 0.68, h: H * 0.6 };
    const dm = (c) => (c.includes(mineI) ? -1 : Math.min(...c.map((i) => list[mineI].d[i])));
    let cl = cluSets.filter((c) => c.length >= 2).sort((a, b) => dm(a) - dm(b)).slice(0, MAX_TOUR_CLUSTERS);
    if (!cl.length && list.length > 1) cl = [[mineI, nearestTo(mineI)]];
    tour = [{ cam: ovCam, ids: all }].concat(cl.map((c) => ({ cam: fit(c, rZ, 17), ids: c }))).concat([{ cam: ovCam, ids: all }]);
    if (!manual) { cam.x = goal.x = ovCam.x; cam.y = goal.y = ovCam.y; cam.z = goal.z = ovCam.z; }
  }
  function autoCam(m15) {
    const k = tour.length - 1; if (k < 1) return ovCam;
    const u = clamp(m15) * k, i = Math.min(k - 1, Math.floor(u)), f = u - i;
    const A = tour[i].cam, B = tour[i + 1].cam, t = ease(e(f, 0.38, 1));       // erst kurz stehen, dann fahren
    // beim Fahren zwischendurch etwas herauszoomen, damit man die Strecke sieht
    const both = fit(tour[i].ids.concat(tour[i + 1].ids), { x: W * 0.1, y: H * 0.15, w: W * 0.8, h: H * 0.62 }, 20);
    const zLow = Math.min(A.z, B.z), dip = Math.max(0, zLow - both.z) * 0.85 * Math.sin(PI * t);
    return { x: lerp(A.x, B.x, t), y: lerp(A.y, B.y, t), z: lerp(A.z, B.z, t) - dip };
  }

  /* ---------- Projektion ---------- */
  const sc = () => scaleOf(cam.z);
  const pxOf = (wx, wy, s) => [(wrap(wx - cam.x)) * s + W / 2, (wy - cam.y) * s + H / 2];
  const pt = (p, s) => pxOf(p.wx, p.wy, s);
  const zoomRel = () => Math.pow(2, cam.z - (ovCam ? ovCam.z : cam.z));
  const mPerPx = () => 40075016 * Math.cos(latOf(cam.y) * RAD) / scaleOf(cam.z);
  const latOf = (wy) => Math.atan(Math.sinh(PI * (1 - 2 * wy))) / RAD;

  /* ---------- Zeichnen ---------- */
  const tiles = new Map();
  function tileImg(z, x, y) {
    const k = `${z}/${x}/${y}`; let t = tiles.get(k);
    if (!t) { t = new Image(); t.crossOrigin = 'anonymous'; t.src = TILES.replace('{z}', z).replace('{x}', x).replace('{y}', y); t.onload = () => { t.ok = true; }; tiles.set(k, t); if (tiles.size > 300) tiles.delete(tiles.keys().next().value); }
    return t;
  }
  function drawTiles(a) {
    if (!TILES || a <= 0.01) return;
    const z = clamp(Math.round(cam.z), 0, 19), n = 2 ** z, s = sc(), ts = s / n;
    const x0 = Math.floor((cam.x - W / 2 / s) * n), x1 = Math.floor((cam.x + W / 2 / s) * n), y0 = Math.max(0, Math.floor((cam.y - H / 2 / s) * n)), y1 = Math.min(n - 1, Math.floor((cam.y + H / 2 / s) * n));
    ctx.globalAlpha = a;
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const im = tileImg(z, ((tx % n) + n) % n, ty);
      if (im.ok) ctx.drawImage(im, (tx / n - cam.x) * s + W / 2, (ty / n - cam.y) * s + H / 2, ts + 0.6, ts + 0.6);
    }
    ctx.globalAlpha = 1;
  }
  function drawLand(a) {
    if (a <= 0.01) return;
    const s = sc();
    ctx.fillStyle = rgba(WEISS, 0.17 * a); ctx.strokeStyle = rgba(WEISS, 0.34 * a); ctx.lineWidth = 0.9;
    for (let k = -1; k <= 1; k++) {
      const off = Math.floor(cam.x) + k;
      ctx.beginPath();
      for (let li = 0; li < land.length; li++) {
        const L = land[li];
        if (L.y0 > ANTARKTIS) continue;                                  // Antarktis weglassen (ihr Rand läuft sonst als Linie quer über die Karte)
        const px0 = (L.x0 - cam.x + off) * s + W / 2 - 4, px1 = (L.x1 - cam.x + off) * s + W / 2 + 4, py0 = (L.y0 - cam.y) * s + H / 2 - 4, py1 = (L.y1 - cam.y) * s + H / 2 + 4;
        if (px1 < 0 || px0 > W || py1 < 0 || py0 > H) continue;
        for (let r = 0; r < L.rings.length; r++) {
          const a2 = L.rings[r]; let lx = -1e9, ly = -1e9, started = false;
          for (let i = 0; i < a2.length; i += 2) {
            const x = (a2[i] - cam.x + off) * s + W / 2, y = (a2[i + 1] - cam.y) * s + H / 2;
            if (started && Math.abs(x - lx) + Math.abs(y - ly) < 1.1 && i < a2.length - 2) continue;
            if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
            lx = x; ly = y;
          }
          ctx.closePath();
        }
      }
      ctx.fill('evenodd'); ctx.stroke();
    }
  }
  function niceLen(maxM) { const p = Math.pow(10, Math.floor(Math.log10(maxM))); const f = maxM / p; return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p; }
  function drawGrid(a) {
    if (a <= 0.01) return;
    const mpp = mPerPx(), gm = niceLen(mpp * 120), gp = gm / mpp, s = sc();
    ctx.strokeStyle = rgba(WEISS, 0.06 * a); ctx.lineWidth = 1; ctx.beginPath();
    const ox = ((cam.x * s) % gp + gp) % gp, oy = ((cam.y * s) % gp + gp) % gp;
    for (let x = W / 2 - ox - Math.ceil(W / 2 / gp) * gp; x < W + gp; x += gp) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = H / 2 - oy - Math.ceil(H / 2 / gp) * gp; y < H + gp; y += gp) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
  }
  function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // Beschriftungen dürfen sich nicht überlappen
  let used = [];
  const hit = (r) => used.some((u) => r.x < u.x + u.w && r.x + r.w > u.x && r.y < u.y + u.h && r.y + r.h > u.y);
  const inView = (r, m = 4) => r.x > m && r.y > m && r.x + r.w < W - m && r.y + r.h < H - m;
  function pill(x, y, txt, o = {}) {                     // (x, y) = Mitte; liefert false, wenn kein Platz ist
    ctx.font = `${o.bold === false ? 400 : 700} ${mob ? 12.5 : 14.5}px ${FONT}`;
    const w = ctx.measureText(txt).width + 18, h = mob ? 22 : 26, r = { x: x - w / 2, y: y - h / 2, w, h };
    if (!o.force && (hit(r) || !inView(r))) return false;
    used.push({ x: r.x - 2, y: r.y - 2, w: w + 4, h: h + 4 });
    ctx.globalAlpha = o.a == null ? 1 : o.a;
    rrect(r.x, r.y, w, h, h / 2); ctx.fillStyle = rgba(NAVY, 0.86); ctx.fill(); ctx.strokeStyle = rgba(WEISS, 0.26); ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = o.col || rgba(WEISS, 1); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 0.5);
    ctx.globalAlpha = 1; return true;
  }
  function name(x, y, txt, o = {}) {                     // Ortsname neben dem Punkt, rechts oder links
    ctx.font = `700 ${mob ? 13 : (o.big ? 17 : 15)}px ${FONT}`;
    const w = ctx.measureText(txt).width + 2, h = 18, gap = o.gap || 11;
    const cands = o.left ? [[-w - gap, 0], [gap, 0]] : [[gap, 0], [-w - gap, 0], [-w / 2, -gap - 10], [-w / 2, gap + 4]];
    for (const [dx, dy] of cands) {
      const r = { x: x + dx, y: y + dy - h / 2, w, h };
      if (hit(r) || !inView(r, 2)) continue;
      used.push(r);
      ctx.globalAlpha = o.a == null ? 1 : o.a; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.shadowColor = rgba(NAVY, 0.8); ctx.shadowBlur = 5; ctx.fillStyle = rgba(WEISS, 1); ctx.fillText(txt, r.x, y + dy + 0.5); ctx.shadowBlur = 0; ctx.globalAlpha = 1; return true;
    }
    return false;
  }
  // sichtbarer Teil einer Strecke (Rechteck-Ausschnitt), t in 0..1 entlang der Linie
  function clipT(ax, ay, bx, by) {
    let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay, m = 4;
    const edge = (p, q) => { if (p === 0) return q >= 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
    if (edge(-dx, ax - m) && edge(dx, W - m - ax) && edge(-dy, ay - m) && edge(dy, H - m - ay)) return [t0, t1];
    return null;
  }

  function draw(time) {
    const s = sc();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const zl = cam.z, rootA = (1 - e(M16, 0, 0.45)) * e(M14, 0.18, 0.5);
    root.style.opacity = rootA.toFixed(3);
    // Grundkarte: Flächen, bei starkem Zoom Raster (und Kacheln, wenn eingetragen)
    const landA = (1 - e(zl, 9, 11.5)) * e(M14, 0.22, 0.6);
    const tileA = TILES ? e(zl, TILE_FROM, TILE_FROM + 1.5) : 0;
    ctx.fillStyle = rgba(NAVY, 0.2 * e(M14, 0.2, 0.5)); ctx.fillRect(0, 0, W, H);
    drawLand(landA * (1 - tileA * 0.6)); drawTiles(tileA); drawGrid(e(zl, 8.5, 11) * (1 - tileA));
    const rel = zoomRel(), selP = list[selI], sp = pt(selP, s);
    used = []; arrows = [];
    const introP = e(M14, 0.42, 1), selA = selT < 0 ? 1 : clamp((time - selT) / 900), prog = Math.min(introP, selA);
    // Rang nach Abstand zum gewählten Ort (nächster = 0)
    const ord = list.map((_, i) => i).filter((i) => i !== selI).sort((a, b) => selP.d[a] - selP.d[b]);
    const nord = ord.length, g = 0.7, near = ord[0], far = ord[nord - 1];
    const pxs = list.map((p) => pt(p, s));
    const lineQ = (rank) => clamp(prog * (1 + g) - (nord > 1 ? rank / (nord - 1) : 0) * g);

    // Linien
    ord.forEach((j, rank) => {
      const q = lineQ(rank); if (q <= 0.001) return;
      const hi = j === near || j === far || j === hoverI;
      const dpx = Math.hypot(pxs[j][0] - sp[0], pxs[j][1] - sp[1]);
      const n = selP.d[j] < 30 ? 1 : clamp(Math.ceil(selP.d[j] / 150), 2, 40);
      const pts = gcPoints(selP, list[j], n).map(([la, lo]) => pxOf(mx(lo), my(la), s));
      // Linie bis zum Anteil q zeichnen
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      const upto = q * (pts.length - 1);
      for (let i = 1; i < pts.length; i++) {
        if (i <= upto) ctx.lineTo(pts[i][0], pts[i][1]);
        else { const f = upto - (i - 1); if (f > 0) ctx.lineTo(lerp(pts[i - 1][0], pts[i][0], f), lerp(pts[i - 1][1], pts[i][1], f)); break; }
      }
      ctx.strokeStyle = rgba(WEISS, hi ? 0.92 : 0.36); ctx.lineWidth = hi ? 1.9 : 1.1; ctx.stroke();
    });

    // Nachbarn untereinander (nur bei starkem Zoom): gestrichelt, mit Abstand
    const seen = {};
    if (rel > 5.5 && prog >= 1) {
      const vs = list.map((_, i) => i).filter((i) => i !== selI && pxs[i][0] > 0 && pxs[i][0] < W && pxs[i][1] > 0 && pxs[i][1] < H);
      vs.forEach((a) => {
        let b = -1; vs.forEach((c) => { if (c !== a && (b < 0 || list[a].d[c] < list[a].d[b])) b = c; });
        if (b < 0) return; const k = a < b ? a + '-' + b : b + '-' + a; if (seen[k]) return; seen[k] = 1;
        ctx.setLineDash([4, 5]); ctx.strokeStyle = rgba(WEISS, 0.42); ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(pxs[a][0], pxs[a][1]); ctx.lineTo(pxs[b][0], pxs[b][1]); ctx.stroke(); ctx.setLineDash([]);
        seen[k] = [a, b];
      });
    }

    // Punkte
    const yr = T.year || 2026;
    const dotsA = e(M14, 0.3, 0.55);
    list.forEach((p, i) => {
      const xy = pxs[i]; if (xy[0] < -20 || xy[0] > W + 20 || xy[1] < -20 || xy[1] > H + 20) return;
      let rankQ = 1;
      if (i !== selI) { const rk = ord.indexOf(i); rankQ = clamp((lineQ(rk) - 0.78) / 0.22); } else rankQ = 1;
      const a = dotsA * (i === selI ? 1 : rankQ); if (a <= 0.01) return;
      const c = COL[p.y] || COL[0], dim = p.y && p.y !== yr ? 0.62 : 1, pop = 1 + 0.5 * Math.sin(PI * clamp(rankQ)) * (prog < 1 ? 1 : 0), r = (mob ? 4.6 : 5.6) * pop;
      const gr = ctx.createRadialGradient(xy[0], xy[1], 0, xy[0], xy[1], r * 3.4); gr.addColorStop(0, rgba(c, 0.55 * a * dim)); gr.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(xy[0], xy[1], r * 3.4, 0, 7); ctx.fill();
      ctx.globalAlpha = a; ctx.fillStyle = rgba(c, dim); ctx.strokeStyle = rgba(WEISS, 0.95); ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(xy[0], xy[1], r, 0, 7); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
      if (i === hoverI) { ctx.strokeStyle = rgba(WEISS, 0.9); ctx.beginPath(); ctx.arc(xy[0], xy[1], r + 5, 0, 7); ctx.stroke(); }
    });
    // gewählter Ort: Ringe, kleiner Puls
    {
      const pulse = 0.5 + 0.5 * Math.sin(time / 520), r = mob ? 11 : 14;
      ctx.globalAlpha = dotsA; ctx.strokeStyle = rgba(WEISS, 0.95); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(sp[0], sp[1], r, 0, 7); ctx.stroke();
      ctx.strokeStyle = rgba(WEISS, 0.2 + 0.25 * pulse); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(sp[0], sp[1], r + 9 + 3 * pulse, 0, 7); ctx.stroke();
      ctx.fillStyle = rgba(COL[selP.y] || COL[0], 1); ctx.beginPath(); ctx.arc(sp[0], sp[1], mob ? 5.2 : 6.4, 0, 7); ctx.fill(); ctx.strokeStyle = rgba(WEISS, 1); ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
      used.push({ x: sp[0] - r - 6, y: sp[1] - r - 6, w: 2 * r + 12, h: 2 * r + 12 });
    }

    // Bereiche, die Beschriftungen frei lassen: Jahres-Knöpfe, Überschrift, Knöpfe und Maßstab, Mini-Übersicht
    used.push({ x: W - 120, y: 0, w: 120, h: 90 }, { x: W * 0.96 - 310, y: H * 0.945 - 52, w: 310, h: 58 }, { x: 0, y: H - (mob ? 200 : 300), w: mob ? 150 : 200, h: mob ? 200 : 300 });
    if (rel < 2.6) used.push(mob ? { x: 0, y: 0, w: W, h: H * 0.26 } : { x: W * 0.96 - Math.min(W * 0.46, 640), y: H * 0.83 - 210, w: Math.min(W * 0.46, 640), h: 210 });
    else used.push(mob ? { x: 0, y: 0, w: W, h: H * 0.2 } : { x: W * 0.04, y: H * 0.07 - 10, w: Math.min(W * 0.34, 470), h: 130 }, { x: W - 190 - W * 0.04, y: 80, w: 200, h: 144 });
    // Beschriftungen (nur wenn die Linien stehen)
    if (prog >= 0.98 && rootA > 0.5) {
      const named = {};
      const la = selT < 0 ? e(M14, 0.9, 1) : e(time - selT, 700, 1000);
      ctx.globalAlpha = 1;
      // gewählter Ort zuerst benennen
      name(sp[0] - (mob ? 14 : 19), sp[1] - 2, (selI === mineI ? 'mein Ort: ' : '') + selP.name, { left: true, a: dotsA, gap: 0, big: true });
      // Reihenfolge der Zahlen an den Linien: nächster, weitester, dann nach Abstand; wie viele hängt vom Zoom ab
      const maxL = Math.round(LABELS_BASE + Math.max(0, Math.log2(rel)) * 2.6 + (rel > 5.5 ? 4 : 0));
      const prio = []; if (near != null) prio.push(near); if (far != null && far !== near) prio.push(far);
      ord.forEach((j) => { if (!prio.includes(j)) prio.push(j); });
      let placed = 0; const cluLab = {};
      for (const j of prio) {
        if (placed >= maxL) break;
        const onS = pxs[j][0] > 0 && pxs[j][0] < W && pxs[j][1] > 0 && pxs[j][1] < H;
        if (!onS && cluLab[list[j].cid]) continue;                          // Ziel außerhalb des Bildes: pro Gruppe nur eine Zahl
        const a = sp, b = pxs[j], ct = clipT(a[0], a[1], b[0], b[1]); if (!ct) continue;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * (ct[1] - ct[0]), forced = (j === near || j === far) && rel < 3;
        const txt = (j === near && rel < 2.4 ? list[j].name + ' · ' : '') + dfmt(selP.d[j]);
        let ok = false;
        const wTxt = txt.length * 7.6 + 24;
        if (len > wTxt + 36) {
          for (const f of [0.5, 0.36, 0.64, 0.25, 0.75]) {
            const t = lerp(ct[0], ct[1], f); if (pill(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, txt, { a: la })) { ok = true; break; }
          }
        }
        if (!ok && (forced || len <= wTxt + 36)) {                                 // kurze Linie: Zahl daneben, mit Strich
          const ux = (b[0] - a[0]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1), uy = (b[1] - a[1]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
          for (const [ox, oy] of [[0.7, 1.1], [-0.7, 1.1], [0.7, -1.1], [-0.7, -1.1], [1.4, 0.2], [-1.4, 0.2]]) {
            const cx = b[0] + (ox * (wTxt / 2 + 26)), cy = b[1] + oy * 30 + uy * 8; if (pill(cx, cy, txt, { a: la, bold: true })) { ctx.strokeStyle = rgba(WEISS, 0.55 * la); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(b[0] + ux * 6, b[1] + uy * 6); ctx.lineTo(cx - Math.sign(ox) * 4, cy + (oy > 0 ? -12 : 12)); ctx.stroke(); ok = true; break; }
          }
        }
        if (ok) { placed++; cluLab[list[j].cid] = 1; if ((j === near || j === far || rel > 3) && !named[j]) { named[j] = 1; name(b[0], b[1], list[j].name, { a: la }); } }
      }
      // Namen bei starkem Zoom für alle sichtbaren Orte
      if (rel > 4.5) list.forEach((p, i) => { if (i !== selI && !named[i] && pxs[i][0] > 0 && pxs[i][0] < W && pxs[i][1] > 0 && pxs[i][1] < H) { named[i] = 1; name(pxs[i][0], pxs[i][1], p.name, { a: la }); } });
      // Abstände der Nachbarn
      Object.keys(seen).forEach((k) => { const ab = seen[k]; if (ab === 1) return; const a = ab[0], b = ab[1]; pill((pxs[a][0] + pxs[b][0]) / 2, (pxs[a][1] + pxs[b][1]) / 2 + 17, dfmt(list[a].d[b]), { bold: false, col: rgba(LILA, 1), a: la }); });
      // Pfeile zu Orten außerhalb des Bildes
      if (rel > 2.6) {
        const groups = {};
        list.forEach((p, i) => { if (i === selI) return; const xy = pxs[i]; if (xy[0] < 14 || xy[0] > W - 14 || xy[1] < 14 || xy[1] > H - 14) (groups[p.cid] = groups[p.cid] || []).push(i); });
        const gl = Object.values(groups).filter((m) => m.every((i) => pxs[i][0] < 14 || pxs[i][0] > W - 14 || pxs[i][1] < 14 || pxs[i][1] > H - 14)).map((m) => { m.sort((a, b) => selP.d[a] - selP.d[b]); return m; }).sort((a, b) => selP.d[a[0]] - selP.d[b[0]]).slice(0, 5);
        gl.forEach((m) => {
          const j = m[0], cxp = m.reduce((a, i) => a + pxs[i][0], 0) / m.length, cyp = m.reduce((a, i) => a + pxs[i][1], 0) / m.length;
          const ox = clamp(sp[0], 60, W - 60), oy = clamp(sp[1], 60, H - 60), dx = cxp - ox, dy = cyp - oy, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
          const mg = mob ? 40 : 70, tx = ux > 0 ? (W - mg - ox) / ux : ux < 0 ? (mg - ox) / ux : 1e9, ty = uy > 0 ? (H - mg - oy) / uy : uy < 0 ? (mg - oy) / uy : 1e9, tt = Math.min(tx, ty);
          const ax = ox + ux * tt, ay = oy + uy * tt, txt = list[j].name + (m.length > 1 ? ` +${m.length - 1}` : '') + ' · ' + dfmt(selP.d[j]);
          ctx.font = `700 ${mob ? 12.5 : 14.5}px ${FONT}`; const w = ctx.measureText(txt).width + 2, left = ux > 0.2;
          const r = { x: left ? ax - w - 22 : ax + 22, y: ay - 11, w, h: 22 };
          if (hit(r) || !inView(r, 2)) return; used.push(r);
          ctx.save(); ctx.translate(ax, ay); ctx.rotate(Math.atan2(uy, ux)); ctx.fillStyle = rgba(WEISS, la); ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-7, -8); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.restore();
          ctx.globalAlpha = la; ctx.fillStyle = rgba(WEISS, 1); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.shadowColor = rgba(NAVY, 0.8); ctx.shadowBlur = 5; ctx.fillText(txt, r.x, ay + 0.5); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
          arrows.push({ ids: m, x: r.x - 6, y: r.y - 4, w: r.w + 40, h: r.h + 8 });
        });
      }
    }

    // Mini-Übersicht (oben rechts), wenn hineingezoomt
    const miniA = e(rel, 2.2, 3.4) * rootA;
    if (miniA > 0.02 && ovCam && !mob) {
      const mw = 168, mh = 128, x0 = W - mw - W * 0.04, y0 = 86, k = Math.min((mw - 24) / Math.max(1e-9, (ovCam.bx1 - ovCam.bx0) * 256), (mh - 24) / Math.max(1e-9, (ovCam.by1 - ovCam.by0) * 256));
      const sx = (wx) => x0 + mw / 2 + (wx - (ovCam.bx0 + ovCam.bx1) / 2) * 256 * k, sy = (wy) => y0 + mh / 2 + (wy - (ovCam.by0 + ovCam.by1) / 2) * 256 * k;
      ctx.globalAlpha = miniA; rrect(x0, y0, mw, mh, 16); ctx.fillStyle = rgba(NAVY, 0.7); ctx.fill(); ctx.strokeStyle = rgba(WEISS, 0.25); ctx.lineWidth = 1; ctx.stroke();
      list.forEach((p) => { ctx.fillStyle = rgba(COL[p.y] || COL[0], 1); ctx.beginPath(); ctx.arc(sx(p.wx), sy(p.wy), 2.4, 0, 7); ctx.fill(); });
      const vw = W / s, vh = H / s; ctx.strokeStyle = rgba(WEISS, 0.95); ctx.lineWidth = 1.4;
      const rx = sx(cam.x - vw / 2), ry = sy(cam.y - vh / 2), rw = vw * 256 * k, rh = vh * 256 * k;
      ctx.save(); rrect(x0, y0, mw, mh, 16); ctx.clip(); ctx.strokeRect(rx, ry, Math.max(4, rw), Math.max(4, rh)); ctx.restore(); ctx.globalAlpha = 1;
    }
    // Maßstab
    {
      const mpp = mPerPx(), len = niceLen(mpp * 140), px = len / mpp, x = mob ? 178 : 58, y = H - (mob ? 112 : 66);
      ctx.globalAlpha = rootA; ctx.strokeStyle = rgba(WEISS, 0.9); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x, y); ctx.lineTo(x + px, y); ctx.lineTo(x + px, y - 5); ctx.stroke();
      ctx.font = `600 12.5px ${FONT}`; ctx.fillStyle = rgba(WEISS, 0.95); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(len >= 1000 ? `${(len / 1000).toLocaleString('de-DE')} km` : `${len} m`, x, y - 10); ctx.globalAlpha = 1;
    }
  }

  /* ---------- Eingabe ---------- */
  function canvasXY(ev) { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
  function pickDot(x, y) {
    const s = sc(); let b = -1, bd = (coarse ? 22 : 14) ** 2;
    list.forEach((p, i) => { const xy = pt(p, s), d = (xy[0] - x) ** 2 + (xy[1] - y) ** 2; if (d < bd) { bd = d; b = i; } });
    return b;
  }
  const manualFrom = () => { if (!manual) { goal.x = cam.x; goal.y = cam.y; goal.z = cam.z; } manual = true; manualAt = M15; };
  function zoomAt(px, py, dz) {
    manualFrom();
    const z0 = goal.z, z1 = clamp(z0 + dz, Math.max(0.8, (ovCam ? ovCam.z : 1) - 0.8), MAX_ZOOM), s0 = scaleOf(z0), s1 = scaleOf(z1);
    const wx = goal.x + (px - W / 2) / s0, wy = goal.y + (py - H / 2) / s0;
    goal.z = z1; goal.x = wx - (px - W / 2) / s1; goal.y = wy - (py - H / 2) / s1;
  }
  function select(i) { if (i === selI || i < 0) return; selI = i; selT = performance.now(); chip.classList.toggle('on', selI !== mineI); }
  function flyTo(ids) { manualFrom(); const c = fit(ids.concat([selI]).length > 6 ? ids : ids.concat([selI]), mob ? { x: W * 0.14, y: H * 0.28, w: W * 0.72, h: H * 0.5 } : { x: W * 0.16, y: H * 0.2, w: W * 0.68, h: H * 0.6 }, 17); goal.x = c.x; goal.y = c.y; goal.z = c.z; }
  cv.addEventListener('wheel', (ev) => { if (!gate) return; if (!ev.ctrlKey) return; ev.preventDefault(); const [x, y] = canvasXY(ev); zoomAt(x, y, -ev.deltaY * (ev.deltaMode ? 0.05 : 0.0075)); }, { passive: false });
  cv.addEventListener('pointerdown', (ev) => {
    if (!gate) return; const [x, y] = canvasXY(ev); drag = { x, y, cx: cam.x, cy: cam.y, moved: false, id: ev.pointerId, touch: ev.pointerType === 'touch' };
    if (!drag.touch) cv.setPointerCapture && cv.setPointerCapture(ev.pointerId);
  });
  cv.addEventListener('pointermove', (ev) => {
    const [x, y] = canvasXY(ev); mouseX = x; mouseY = y;
    if (drag && !drag.touch) {
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) > 5) { drag.moved = true; manualFrom(); cv.style.cursor = 'grabbing'; }
      if (drag.moved) { const s = scaleOf(cam.z); cam.x = goal.x = drag.cx - (x - drag.x) / s; cam.y = goal.y = drag.cy - (y - drag.y) / s; }
    }
  });
  const endDrag = (ev) => {
    if (!drag) return; const d = drag; drag = null; cv.style.cursor = '';
    if (!d.moved && gate) { const [x, y] = canvasXY(ev); const i = pickDot(x, y); if (i >= 0) select(i); else { const a = arrows.find((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h); if (a) flyTo(a.ids); } }
  };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', () => { drag = null; cv.style.cursor = ''; });
  cv.addEventListener('pointerleave', () => { mouseX = mouseY = -1; });
  bIn.addEventListener('click', () => zoomAt(W / 2, H / 2, 1)); bOut.addEventListener('click', () => zoomAt(W / 2, H / 2, -1));
  bHome.addEventListener('click', () => { manualFrom(); goal.x = ovCam.x; goal.y = ovCam.y; goal.z = ovCam.z; });
  chip.addEventListener('click', () => { selI = mineI; selT = performance.now(); chip.classList.remove('on'); });
  window.addEventListener('t360:roll', () => { lastListKey = ''; });

  /* ---------- Tooltip beim Darüberfahren ---------- */
  function updateTip() {
    let i = -1; if (gate && mouseX >= 0 && !(drag && drag.moved)) i = pickDot(mouseX, mouseY);
    hoverI = i; cv.style.cursor = i >= 0 ? 'pointer' : (drag && drag.moved ? 'grabbing' : (gate ? 'grab' : ''));
    if (i === tipI) { if (i >= 0) { const xy = pt(list[i], sc()); tip.style.transform = `translate(${xy[0]}px, ${xy[1] - 16}px) translate(-50%, -100%)`; } return; } tipI = i;
    if (i < 0) { tip.style.opacity = '0'; return; }
    const p = list[i], xy = pt(p, sc());
    tip.innerHTML = i === selI ? `<b>${p.name}</b><br>${i === mineI ? 'mein Ort' : 'gewählter Ort'} · ${p.y ? p.y + ' besucht' : 'noch nicht besucht'}` : `<b>${p.name}</b><br>${dfmt(list[selI].d[i])} von ${list[selI].name}<br>${p.y ? p.y + ' besucht' : 'noch nicht besucht'}`;
    tip.style.transform = `translate(${xy[0]}px, ${xy[1] - 16}px) translate(-50%, -100%)`; tip.style.opacity = '1';
  }

  /* ---------- Hauptschleife ---------- */
  function update(m14, m15, m16, time) {
    const on = m14 > 0.004 && m16 < 0.985;
    if (on !== vis) { vis = on; root.style.visibility = on ? 'visible' : 'hidden'; if (!on) { tip.style.opacity = '0'; tipI = -2; } }
    if (!on) { gate = false; return; }
    M14 = m14; M15 = m15; M16 = m16;
    sizeCanvas(); build(); layout();
    const dt = Math.min(0.1, Math.max(0, (time - (lastT || time)) / 1000)); lastT = time;
    gate = m14 > 0.97 && m16 < 0.04; root.classList.toggle('on', gate);
    // Scrollen holt die Kamera zurück in die Kamerafahrt
    if (manual && Math.abs(m15 - manualAt) > 0.004) manual = false;
    const g = manual ? goal : autoCam(m15), k = reduce ? 1 : 1 - Math.exp(-dt * (manual ? 9 : 12));
    cam.x += (g.x - cam.x) * k; cam.y += (g.y - cam.y) * k; cam.z += (g.z - cam.z) * k;
    if (Math.abs(g.z - cam.z) < 0.0005 && Math.abs(g.x - cam.x) < 1e-9 && Math.abs(g.y - cam.y) < 1e-9) { cam.x = g.x; cam.y = g.y; cam.z = g.z; }
    updateTip(); draw(time);
    // Texte
    const rel = zoomRel(), zoomed = e(rel, 2.2, 3.2) * (1 - e(m16, 0, 0.3));
    head1.style.opacity = (e(m14, 0.5, 0.85) * (1 - zoomed) * (1 - e(m16, 0, 0.3))).toFixed(3);
    head2.style.opacity = (e(m14, 0.5, 0.85) * zoomed).toFixed(3);
    note.style.opacity = (e(m14, 0.7, 1) * (1 - e(m16, 0, 0.3)) * 0.9).toFixed(3);
    ctl.style.opacity = (e(m14, 0.7, 1) * (1 - e(m16, 0, 0.3))).toFixed(3); ctl.style.pointerEvents = gate ? 'auto' : 'none';
    chip.style.pointerEvents = gate ? 'auto' : 'none';
    const cue = TILES ? `Entfernungen in Luftlinie. Karte: ${TILE_ATTR}.` : 'Entfernungen in Luftlinie.';
    const hintTxt = coarse ? cue + ' Mit + und – zoomen.' : cue + ' Ziehen verschiebt, Strg + Mausrad zoomt.';
    if (hintTxt !== lastCue) { note.textContent = hintTxt; lastCue = hintTxt; }
  }
  T.karte = { update, pos: () => list.map((p) => pt(p, sc())), dbg: () => ({ cam, ovCam, n: list.length, W, H, tour: tour.map((t) => ({ z: t.cam.z, n: t.ids.length })), manual, M14, M15 }) };
})();
