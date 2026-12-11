/* ==========================================================
   Reisen: werden aus den Besuchsdaten in data/places.js abgeleitet.
   Regeln:
   - Besuche (Feld "besucht") zählen zu einer Reise, wenn zwischen zwei Besuchstagen höchstens GAP_DAYS Tage liegen.
   - Ein einzelner Ort ist auch eine Reise.
   - Der Name kommt aus NAMES (Schlüssel = Startdatum der Reise). Fehlt er, nimmt die Seite die Liste mit den meisten Orten.
   - Planung = alle Orte der Listen dieser Reise, die ich besucht habe (in der Reise) oder die höchstens PLAN_RADIUS_KM
     von einem besuchten Ort entfernt liegen, aber nie besucht wurden (so bleibt z. B. "Athen" bei Interrail drin,
     "Angkor Wat" aus der Liste "Travel Plans" nicht).
   T360.trips = Liste, T360.tripsUtil = Hilfsfunktionen. Die Screens "Reisen" und "Planung" lesen hier.
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const P = window.PLACES || [];

  // ===== EINSTELLUNGEN =====
  const GAP_DAYS = 7;                 // Pause in Tagen, ab der eine neue Reise beginnt
  const PLAN_RADIUS_KM = 700;         // nie besuchte Orte der Reise-Listen zählen zur Planung, wenn sie so nah an einem besuchten Ort liegen
  const NAMES = {                     // Name der Reise nach Startdatum (eigene Namen hier eintragen)
    '2024-09-11': 'USA-Reise',
    '2025-06-06': 'Interrail',
    '2025-07-20': 'Tirol',
    '2025-09-24': 'Prag',
    '2026-08-10': 'Barcelona',
  };
  // Farben der Linien: pro Jahr eine Familie (2024 grau, 2025 lila, 2026 orange), der Reihe nach vergeben
  const COLORS = {
    2024: ['#D9D9D9', '#BEBEC9'],
    2025: ['#8B7BF2', '#999DC7', '#C7B8FF', '#7F8BE8'],
    2026: ['#FF9A5A', '#E8553D', '#FFD08A', '#FFB3A0', '#FB654B'],
  };
  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const MON3 = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

  const RAD = Math.PI / 180;
  const km = (a, b) => {
    const dφ = (b.lat - a.lat) * RAD, dλ = (b.lon - a.lon) * RAD;
    const h = Math.sin(dφ / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dλ / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const dayNum = (s) => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
  const parts = (s) => ({ y: +s.slice(0, 4), m: +s.slice(5, 7), d: +s.slice(8, 10) });

  /* ---------- Reisen bilden ---------- */
  const visited = P.filter((p) => p.besucht).sort((a, b) => (a.besucht < b.besucht ? -1 : a.besucht > b.besucht ? 1 : 0));
  const groups = [];
  visited.forEach((p) => {
    const g = groups[groups.length - 1];
    if (g && dayNum(p.besucht) - dayNum(g[g.length - 1].besucht) <= GAP_DAYS) g.push(p); else groups.push([p]);
  });

  const perYear = {};
  const trips = groups.map((ps, idx) => {
    const start = ps[0].besucht, end = ps[ps.length - 1].besucht, year = +start.slice(0, 4);
    // Name: festgelegt oder Liste mit den meisten Orten
    const cnt = {}; ps.forEach((p) => { cnt[p.liste] = (cnt[p.liste] || 0) + 1; });
    const lists = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
    const name = NAMES[start] || lists[0].replace(/\s*\(.*\)$/, '');
    // Tage (Mittelpunkt je Tag = Linie der Reise; die Reihenfolge innerhalb eines Tages ist unbekannt)
    const dayMap = {};
    ps.forEach((p) => { (dayMap[p.besucht] = dayMap[p.besucht] || []).push(p); });
    const days = Object.keys(dayMap).sort().map((d) => ({
      date: d, places: dayMap[d],
      lat: dayMap[d].reduce((s, p) => s + p.lat, 0) / dayMap[d].length,
      lon: dayMap[d].reduce((s, p) => s + p.lon, 0) / dayMap[d].length,
    }));
    const k = (perYear[year] = (perYear[year] || 0) + 1) - 1;
    const pal = COLORS[year] || COLORS[2026];
    const color = pal[k % pal.length];
    // größter Abstand zweier Orte der Reise
    let ext = 0; ps.forEach((a) => ps.forEach((b) => { ext = Math.max(ext, km(a, b)); }));
    return { id: 't' + idx, idx, name, start, end, year, color, places: ps, days, lists, ext, planned: [], onTrip: [] };
  });

  /* ---------- Planung je Reise ---------- */
  trips.forEach((t) => {
    const inTrip = new Set(t.places);
    const cand = P.filter((p) => t.lists.includes(p.liste));
    // nie besuchter Ort gehört zur Planung, wenn der nächste besuchte Ort der Reise höchstens PLAN_RADIUS_KM entfernt ist UND aus derselben Liste stammt
    const nearestOf = (p) => t.places.reduce((best, v) => { const d = km(p, v); return d < best.d ? { d, v } : best; }, { d: 1e9, v: null });
    t.all = cand.filter((p) => { if (inTrip.has(p)) return true; if (p.besucht) return false; const n = nearestOf(p); return n.d <= PLAN_RADIUS_KM && n.v && n.v.liste === p.liste; });
    t.places.forEach((p) => { if (!t.all.includes(p)) t.all.push(p); });
    // Planung = erste Suche vor dem Start der Reise; "unterwegs" = erste Suche ab Reisebeginn (oder nie gesucht)
    t.planned = t.all.filter((p) => p.erste_suche && p.erste_suche < t.start).sort((a, b) => (a.erste_suche < b.erste_suche ? -1 : 1));
    t.onTrip = t.all.filter((p) => !(p.erste_suche && p.erste_suche < t.start)).sort((a, b) => (a.erste_suche || '9') < (b.erste_suche || '9') ? -1 : 1);
    t.plannedVisited = t.planned.filter((p) => inTrip.has(p)).length;
    t.searches = t.all.reduce((s, p) => s + (p.suchen || 0), 0);
  });

  /* ---------- Hilfen für Texte ---------- */
  function range(t) {
    const a = parts(t.start), b = parts(t.end);
    if (t.start === t.end) return `${a.d}. ${MONTHS[a.m - 1]} ${a.y}`;
    if (a.y === b.y && a.m === b.m) return `${a.d}.–${b.d}. ${MONTHS[a.m - 1]} ${a.y}`;
    if (a.y === b.y) return `${a.d}. ${MON3[a.m - 1]}–${b.d}. ${MON3[b.m - 1]} ${a.y}`;
    return `${a.d}. ${MON3[a.m - 1]} ${a.y}–${b.d}. ${MON3[b.m - 1]} ${b.y}`;
  }
  const label = (t) => `${t.places.length} ${t.places.length === 1 ? 'Ort' : 'Orte'}`;

  // gleiche Namen unterscheiden (z. B. zwei Alpen-Touren)
  const names0 = trips.map((t) => t.name);
  trips.forEach((t, i) => { if (names0.filter((n) => n === names0[i]).length > 1) { const a = parts(t.start); t.name += ` ${MON3[a.m - 1]} ${a.y}`; } });

  T.trips = trips;
  T.tripsUtil = { km, range, label, MON3, MONTHS, parts, dayNum };
})();
