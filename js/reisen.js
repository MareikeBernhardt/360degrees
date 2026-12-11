/* ==========================================================
   Screen 6: Reisen-Übersicht
   Das Milchglas (Top 10) wird zum Globus. Jede Reise ist eine Linie, die ihre Orte verbindet (Farbe = Jahr-Familie).
   Beim Scrollen zoomt der Globus auf die Karte (Europa, bei der USA-Reise auf die Westküste). Hover über einer Linie zeigt
   Name und Zahl der Orte, ein Klick wählt die Reise aus ("Ausgewählt", Knopf "Weiter" -> Planung).
   Der Globus ist derselbe wie beim Raten (js/globe.js, create()), nur mit eigener Ebene für die Reiselinien.
   T360.reisen.update(mIn, mZoom, mOut, time) kommt von main.js:
     mIn = Glas -> Globus (Linien wachsen), mZoom = hineinzoomen, mOut = weiter zur Planung (jeweils 0..1)
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const e = (v, a, b) => clamp((v - a) / (b - a));
  const RAD = Math.PI / 180;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sec = $('#reisen'), zone = $('#rsZone'), shadow = $('#rsShadow'), wrap = $('#rsWrap'), cv = $('#rsCv');
  const head = $('#rsHead'), leg = $('#rsLeg'), turn = $('#rsTurn'), selBox = $('#rsSel'), selK = $('#rsSelK'), selN = $('#rsSelN'), selD = $('#rsSelD');
  const nextBtn = $('#rsNext'), tip = $('#rsTip'), cue = $('#rsCue'), cueTxt = $('#rsCueTxt'), sr = $('#rsSr');
  const trips = T.trips;
  if (!sec || !cv || !trips || !trips.length || !T.createGlobe) return;
  const U = T.tripsUtil;

  // ===== EINSTELLUNGEN =====
  const GLOBE_VIEW = { lat: 42, lon: 12 };   // Blick auf den Globus am Anfang (Europa)
  const FIT = 0.6;                           // wie viel vom Kartenfenster (Radius) die Reisen beim Hineinzoomen einnehmen
  const MIN_Z = 1.6, MAX_Z = 14;             // Grenzen für das Hineinzoomen
  const US_VIEW = { lat: 37, lon: -112 };    // Blick, wenn man zur USA-Reise dreht

  const isUS = (t) => t.days[0].lon < -30;
  const usTrips = trips.filter(isUS), euTrips = trips.filter((t) => !isUS(t));

  /* ---------- Hilfen: Blickpunkt und Zoom für eine Gruppe von Reisen ---------- */
  const vec = (lat, lon) => { const la = lat * RAD, lo = lon * RAD; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; };
  function fitView(list) {
    const pts = []; list.forEach((t) => t.places.forEach((p) => pts.push(vec(p.lat, p.lon))));
    if (!pts.length) return { lat: GLOBE_VIEW.lat, lon: GLOBE_VIEW.lon, zoom: MIN_Z };
    let c = [0, 0, 0]; pts.forEach((v) => { c[0] += v[0]; c[1] += v[1]; c[2] += v[2]; });
    const n = Math.hypot(c[0], c[1], c[2]) || 1; c = c.map((x) => x / n);
    let a = 0; pts.forEach((v) => { a = Math.max(a, Math.acos(clamp(v[0] * c[0] + v[1] * c[1] + v[2] * c[2], -1, 1))); });
    const lat = Math.asin(c[2]) / RAD, lon = Math.atan2(c[1], c[0]) / RAD;
    return { lat, lon, zoom: clamp(FIT / Math.sin(Math.min(1.2, a + 3 * RAD)), MIN_Z, MAX_Z) };
  }
  const VIEW_EU = fitView(euTrips), VIEW_US = fitView(usTrips);
  const viewFor = (t) => (t && isUS(t) ? VIEW_US : VIEW_EU);

  /* ---------- Größe und Lage ---------- */
  let D = 800, CX = 0, CY = 0, Z0 = 0.6, lastW = 0, lastH = 0;
  function layout() {
    const W = sec.clientWidth, H = sec.clientHeight, m = W < 700;
    if (W === lastW && H === lastH) return;
    lastW = W; lastH = H;
    D = m ? 1.5 * W : Math.min(1.2 * H, 1.1 * W);
    CX = m ? 0.5 * W : 0.64 * W; CY = m ? 0.57 * H : 0.5 * H;
    Z0 = clamp((m ? 0.84 * W : Math.min(0.74 * H, 0.62 * W)) / D, 0.3, 0.9);
    zone.style.width = zone.style.height = D.toFixed(0) + 'px';
    zone.style.left = (CX - D / 2).toFixed(0) + 'px'; zone.style.top = (CY - D / 2).toFixed(0) + 'px';
    const sd = Z0 * D;                                       // Durchmesser der Kugel; darunter schwebt der Schatten
    shadow.style.width = (0.72 * sd).toFixed(0) + 'px'; shadow.style.height = Math.max(10, 0.075 * sd).toFixed(0) + 'px';
    shadow.style.left = (CX - 0.36 * sd).toFixed(0) + 'px'; shadow.style.top = (CY + 0.5 * sd + 0.055 * sd).toFixed(0) + 'px';
    globe.resize();
    globe.markDirty();
  }
  function hubPose(W, H) {          // so groß und dort liegt der Globus; das Milchglas fährt genau hierhin und wird zum Globus
    const m = W < 700, d0 = m ? 1.5 * W : Math.min(1.2 * H, 1.1 * W);
    const z0 = clamp((m ? 0.84 * W : Math.min(0.74 * H, 0.62 * W)) / d0, 0.3, 0.9);
    return { d: d0 * z0, cx: m ? 0.5 * W : 0.64 * W, cy: m ? 0.57 * H : 0.5 * H };
  }

  /* ---------- Reiselinien auf dem Globus ---------- */
  const st = trips.map(() => ({ frac: 0, hl: 0, scr: [] }));       // Zustand je Reise (Fortschritt der Linie, Hervorhebung, Bildschirmpunkte)
  let selI = -1, hoverI = -1, draw = 0, zoomNow = 1, selAnim = 0, opacity = 0;
  const unit = () => { const s = globe.size(); return s.N / (zone.clientWidth || 1); };   // Canvas-Pixel pro CSS-Pixel

  function trace(g, t) {            // Punkte der Linie (Tagesmittelpunkte), auf der Kugel dicht genug, damit sie der Krümmung folgt
    const out = [], pts = t.days.map((d) => ({ lat: d.lat, lon: d.lon }));
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) { out.push(pts[0]); continue; }
      const a = pts[i - 1], b = pts[i], ang = Math.acos(clamp(vec(a.lat, a.lon).reduce((s, v, k) => s + v * vec(b.lat, b.lon)[k], 0), -1, 1)) / RAD;
      const steps = Math.max(1, Math.ceil(ang / 1.5));
      for (let k = 1; k <= steps; k++) out.push(steps === 1 ? b : g.slerp(a, b, k / steps));
    }
    return out;
  }
  const geo = T.globeUtil;
  const traces = trips.map((t) => trace(geo, t));

  function overlay(ctx, api, time, u) {
    if (opacity <= 0.01) return;
    const s = unit(), z = api.view.zoom, zf = 0.85 + 0.22 * clamp(z, 0.5, 3);
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const order = trips.map((_, i) => i).sort((a, b) => (a === selI) - (b === selI) || (a === hoverI) - (b === hoverI));   // Auswahl und Hover zuletzt (oben)
    order.forEach((i) => {
      const t = trips[i], S = st[i], tr = traces[i];
      S.scr = [];
      const frac = S.frac; if (frac <= 0) return;
      const dim = selI >= 0 && i !== selI ? 0.5 : 1, hl = S.hl;
      const col = t.color;
      // Bildschirmpunkte (für Treffer-Test und Linie)
      const total = Math.max(1, tr.length - 1), upto = frac * total;
      const pts = [];
      for (let k = 0; k <= Math.floor(upto) && k < tr.length; k++) { const p = api.project(tr[k].lat, tr[k].lon, 0); pts.push(p); }
      if (upto % 1 > 0 && Math.floor(upto) + 1 < tr.length) {
        const a = tr[Math.floor(upto)], b = tr[Math.floor(upto) + 1], f = upto % 1;
        const q = api.project(a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f, 0); pts.push(q);
      }
      S.scr = pts;
      const w = (3.1 * zf + 1.9 * hl) * s;
      const path = () => { ctx.beginPath(); let pen = false; for (const p of pts) { if (!p.vis) { pen = false; continue; } if (!pen) { ctx.moveTo(p.px, p.py); pen = true; } else ctx.lineTo(p.px, p.py); } };
      if (pts.length > 1) {
        if (hl > 0.02) { path(); ctx.strokeStyle = col; ctx.globalAlpha = 0.28 * hl * opacity; ctx.lineWidth = w * 3.4; ctx.stroke(); }
        path(); ctx.strokeStyle = col; ctx.globalAlpha = (0.72 + 0.28 * hl) * dim * opacity; ctx.lineWidth = w; ctx.stroke();
      }
      // Orte
      if (frac > 0.2) {
        const r = (3.3 * zf + 1.4 * hl + (t.places.length === 1 ? 1.2 : 0)) * s;
        ctx.globalAlpha = dim * opacity * clamp((frac - 0.2) / 0.3);
        t.places.forEach((p) => {
          const q = api.project(p.lat, p.lon, 0); if (!q.vis) return;
          ctx.beginPath(); ctx.arc(q.px, q.py, r, 0, 6.283); ctx.fillStyle = col; ctx.fill();
          if (hl > 0.3) { ctx.lineWidth = 1.4 * s; ctx.strokeStyle = '#FFF6F6'; ctx.stroke(); }
        });
        // einzelner Ort: Ring, damit man ihn findet (pulsiert, wenn ausgewählt)
        if (t.places.length === 1 || (t.days.length === 1 && t.ext < 30)) {
          const q = api.project(t.days[0].lat, t.days[0].lon, 0);
          if (q.vis) {
            const pu = i === selI ? 0.5 + 0.5 * Math.sin(time / 380) : 0;
            ctx.beginPath(); ctx.arc(q.px, q.py, (9 + 3 * pu + 3 * hl) * s * zf * 0.9, 0, 6.283);
            ctx.lineWidth = 1.6 * s; ctx.strokeStyle = col; ctx.globalAlpha = (0.55 + 0.4 * hl) * dim * opacity; ctx.stroke();
          }
        }
      }
    });
    ctx.restore();
  }

  const globe = T.createGlobe(wrap, cv, {
    overlay, pins: false, zoomButtons: false, minZoom: 0.3,
    landZoom: [1.0, 2.2],
    dragEnabled: () => zoomEase < 0.02 && opacity > 0.6,
  });
  globe.view.zoom = 0.6;
  let zoomEase = 0;

  /* ---------- Treffer-Test ---------- */
  function hit(x, y) {
    const s = unit(), thr = 13 * s;
    let best = -1, bd = thr;
    trips.forEach((t, i) => {
      const S = st[i]; if (S.frac < 0.9) return;
      const pts = S.scr;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k]; if (!a.vis) continue;
        let d = Math.hypot(x - a.px, y - a.py);
        if (k > 0 && pts[k - 1].vis) {
          const b = pts[k - 1], dx = a.px - b.px, dy = a.py - b.py, L2 = dx * dx + dy * dy || 1;
          const u = clamp(((x - b.px) * dx + (y - b.py) * dy) / L2, 0, 1);
          d = Math.min(d, Math.hypot(x - (b.px + u * dx), y - (b.py + u * dy)));
        }
        if (d < bd) { bd = d; best = i; }
      }
      if (pts.length === 1 && pts[0].vis) { const d = Math.hypot(x - pts[0].px, y - pts[0].py); if (d < bd) { bd = d; best = i; } }
    });
    return best;
  }
  let down = null;
  cv.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY }; });
  cv.addEventListener('pointermove', (ev) => {
    if (ev.buttons) { hoverI = -1; tip.style.opacity = 0; return; }
    const c = globe.toCanvas(ev.clientX, ev.clientY), i = hit(c.x, c.y);
    setHover(i, ev.clientX, ev.clientY);
  });
  cv.addEventListener('pointerleave', () => setHover(-1));
  cv.addEventListener('pointerup', (ev) => {
    if (!down) return;
    const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y); down = null;
    if (moved > 6) return;
    const c = globe.toCanvas(ev.clientX, ev.clientY), i = hit(c.x, c.y);
    if (i >= 0) select(i);
  });
  function setHover(i, cx, cy) {
    hoverI = i;
    cv.style.cursor = i >= 0 ? 'pointer' : '';
    if (i < 0) { tip.style.opacity = 0; return; }
    const t = trips[i], r = sec.getBoundingClientRect();
    tip.innerHTML = `<b>${t.name}</b> · ${U.label(t)} · ${U.range(t)}`;
    tip.style.opacity = 1;
    const w = tip.offsetWidth, x = clamp(cx - r.left + 14, 8, r.width - w - 8);
    tip.style.left = x + 'px'; tip.style.top = (cy - r.top - 44) + 'px';
  }

  /* ---------- Auswahl ---------- */
  function select(i) {
    if (i === selI) return;
    selI = i; const t = trips[i];
    selK.textContent = 'Ausgewählt'; selN.textContent = t.name; selN.style.color = '';
    selD.textContent = `${U.range(t)} · ${U.label(t)}`;
    selBox.classList.add('has');
    sr.textContent = `Ausgewählt: ${t.name}, ${U.range(t)}, ${U.label(t)}. Weiter zur Planung.`;
    window.dispatchEvent(new CustomEvent('t360:trip', { detail: { trip: t } }));
  }
  nextBtn.addEventListener('click', () => { if (selI >= 0 && T.goTo) T.goTo('planung'); });
  turn.addEventListener('click', () => {
    const toUS = globe.view.lon > -30;
    globe.animateTo(toUS ? { lat: US_VIEW.lat, lon: US_VIEW.lon, zoom: globe.view.zoom } : { lat: GLOBE_VIEW.lat, lon: GLOBE_VIEW.lon, zoom: globe.view.zoom }, 1200);
  });
  T.selectedTrip = () => (selI >= 0 ? trips[selI] : null);

  /* ---------- Pro Bild ---------- */
  let base = { lat: GLOBE_VIEW.lat, lon: GLOBE_VIEW.lon }, tgt = { lat: VIEW_EU.lat, lon: VIEW_EU.lon, zoom: VIEW_EU.zoom }, lastT = 0, active = false, lastTxt = '';
  function update(mIn, mZoom, mOut, time) {
    const vis = mIn > 0.004 && mOut < 0.999;
    sec.style.visibility = vis ? 'visible' : 'hidden';
    if (!vis) { shadow.style.opacity = 0; if (active) { active = false; globe.setActive(false); } return; }
    if (!active) { active = true; globe.setActive(true); layout(); }
    layout();
    const dt = Math.min(0.1, Math.max(0, (time - (lastT || time)) / 1000)); lastT = time;
    const sm = reduce ? 1 : 1 - Math.exp(-dt * 5);

    // --- Auftritt: Globus blendet ein (das Milchglas fährt gleichzeitig an dieselbe Stelle und blendet aus), Linien wachsen ---
    const gin = ease(e(mIn, 0.55, 0.95)), out = ease(e(mOut, 0, 0.6));
    opacity = gin * (1 - out);
    zone.style.opacity = opacity.toFixed(3);
    draw = e(mIn, 0.6, 1);
    const n = trips.length;
    trips.forEach((t, i) => {
      const start = 0.5 * i / n, S = st[i];
      S.frac = reduce ? (draw > 0 ? 1 : 0) : clamp((draw - start) / 0.5);
      const want = i === selI ? 1 : i === hoverI ? 0.8 : 0;
      S.hl += (want - S.hl) * sm;
    });

    // --- Hineinzoomen: vom Globus zur Karte der gewählten Reise (Europa oder Westküste) ---
    const ez = ease(mZoom); zoomEase = ez;
    shadow.style.opacity = (0.72 * opacity * (1 - e(mZoom, 0, 0.35))).toFixed(3);   // der Schatten gehört zur ganzen Kugel und geht beim Hineinzoomen
    const v = globe.view;
    if (ez < 0.0005) {
      base.lat = v.lat; base.lon = v.lon;
      if (Math.abs(v.zoom - Z0) > 0.0005) { v.zoom = Z0; globe.markDirty(); }
    } else {
      const want = viewFor(selI >= 0 ? trips[selI] : null);
      let dl = want.lon - tgt.lon; dl = ((dl + 540) % 360) - 180;
      tgt.lat += (want.lat - tgt.lat) * sm; tgt.lon += dl * sm; tgt.zoom += (want.zoom - tgt.zoom) * sm;
      let bl = tgt.lon - base.lon; bl = ((bl + 540) % 360) - 180;
      const lat = base.lat + (tgt.lat - base.lat) * ez, lon = base.lon + bl * ez, zoom = Z0 * Math.pow(tgt.zoom / Z0, ez);
      if (Math.abs(lat - v.lat) > 1e-4 || Math.abs(lon - v.lon) > 1e-4 || Math.abs(zoom - v.zoom) > 1e-4) globe.setView(lat, lon, zoom);
    }
    zoomNow = v.zoom;

    // --- Texte und Knöpfe ---
    const live = mIn > 0.9 && mOut < 0.1;
    sec.classList.toggle('live', live);
    head.style.opacity = (gin * (1 - e(mOut, 0, 0.35))).toFixed(3);
    leg.style.opacity = head.style.opacity;
    const globeState = ez < 0.05;
    turn.style.opacity = (live && globeState && usTrips.length ? 1 : 0).toFixed(3);
    turn.style.pointerEvents = live && globeState && usTrips.length ? 'auto' : 'none';
    const txt = globe.view.lon < -30 ? 'Europa →' : '← USA 2024: Globus drehen';
    if (txt !== lastTxt) { turn.textContent = txt.replace('USA 2024', usTrips[0] ? usTrips[0].name : 'USA'); lastTxt = txt; }
    cue.style.opacity = (live && globeState ? 1 : 0).toFixed(3);
    selBox.style.opacity = (gin * (1 - e(mOut, 0, 0.35))).toFixed(3);
    nextBtn.style.opacity = (selI >= 0 ? gin * (1 - e(mOut, 0, 0.3)) : 0).toFixed(3);
    nextBtn.style.pointerEvents = selI >= 0 && live ? 'auto' : 'none';
    nextBtn.tabIndex = selI >= 0 ? 0 : -1;
    tip.style.opacity = hoverI >= 0 && live ? 1 : 0;
  }

  layout();
  globe.setView(GLOBE_VIEW.lat, GLOBE_VIEW.lon, Z0);
  window.addEventListener('resize', () => { lastW = 0; });
  T.reisen = { update, hubPose, select: (i) => select(i), view: () => globe.view };
})();
