/* ==========================================================
   Screen 2: Koordinate ziehen
   1. Knopf gedrückt halten  -> Balken lädt, Sterne funkeln stärker
   2. Knopf loslassen        -> Sterne leuchten sanft auf und ab (kein Blitzen):
                                einzelne Sterne werden heller, andere dunkler
   3. Nach und nach färben sich genau die Sterne weiß, die zur Zahl gehören,
      die übrigen werden wieder grau – in zufälliger Reihenfolge.
   Länger gehalten = längere Phase. Der Ort wird aus der Haltedauer
   bestimmt (window.PLACES, nur Orte mit pool: true).
   Alle Helligkeiten werden weich überblendet (max. ca. 2 Wechsel pro
   Sekunde und Stern, nie alle gleichzeitig) – das ist bewusst schonend.
   ========================================================== */
(function () {
  const T = (window.T360 = window.T360 || {});
  const $ = (s) => document.querySelector(s);
  const btn = $('#holdBtn'), fillEl = $('#chargeFill');
  const caption = $('#caption'), srOut = $('#srOut'), coord = $('#coord');

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const DECIMALS = 4;                    // Nachkommastellen der Koordinate (3 = größere Ziffern, 4 = genauer)
  const MAX_HOLD = 3500;                 // ms bis der Balken voll ist
  const FADE = 3.2;                      // Überblendgeschwindigkeit (je größer, desto schneller)

  const G = (T.game = { phase: 'idle', charge: 0, place: null, enabled: false, floor: 0.16, query: query, maskVersion: 0, fmt: fmt, digits: () => digitIdx });

  let holdStart = 0, mask = null, digitIdx = null;
  let bright = null, target = null, nextAt = null, lockAt = null;     // pro Stern
  let flickerStart = 0, flickerDur = 0, chargeAtRelease = 0, lastTick = 0;
  const pool = (window.PLACES || []).filter((p) => p.pool);

  /* ---------- Eingabe ---------- */
  function down(e) {
    if (!G.enabled || G.phase === 'flicker') return;
    if (e && e.preventDefault) e.preventDefault();
    if (holdStart) return;
    holdStart = performance.now();
    G.phase = 'charging';
    btn.classList.add('down');
    caption.textContent = 'Weiter halten … und dann loslassen.';
  }
  function up() {
    if (!holdStart) return;
    const ms = Math.max(200, performance.now() - holdStart);
    holdStart = 0;
    btn.classList.remove('down');
    release(ms);
  }
  btn.addEventListener('pointerdown', (e) => { btn.setPointerCapture && btn.setPointerCapture(e.pointerId); down(e); });
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) down(e); });
  btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') up(); });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---------- Loslassen: Ort bestimmen, Leuchten starten ---------- */
  function release(ms) {
    const c = clamp(ms / MAX_HOLD);
    chargeAtRelease = 1 - Math.pow(1 - c, 2);
    // Der Ort kommt aus der Haltedauer (Millisekunden) – kein Mensch trifft das absichtlich
    const idx = (Math.imul(Math.floor(ms), 2654435761) >>> 0) % pool.length;
    G.place = pool[idx];

    buildMask(G.place);
    const n = mask.length;
    if (!bright || bright.length !== n) { bright = new Float32Array(n).fill(0.55); target = new Float32Array(n).fill(0.55); }
    nextAt = new Float32Array(n); lockAt = new Float32Array(n);
    flickerDur = 2200 + 3600 * chargeAtRelease;
    flickerStart = performance.now();
    for (let i = 0; i < n; i++) {
      lockAt[i] = flickerDur * (0.35 + 0.65 * Math.random());           // jeder Stern legt sich zu einer anderen Zeit fest
      nextAt[i] = flickerStart + Math.random() * 900;
    }
    G.phase = 'flicker';
    window.dispatchEvent(new CustomEvent('t360:roll'));          // neuer Wurf: Screen 3/4 setzen sich zurück
    btn.classList.add('busy');
    caption.textContent = 'Und los …';
  }

  /* ---------- Ziffern als Raster-Maske ---------- */
  function fmt(n) { return n.toFixed(DECIMALS); }
  function buildMask(place) {
    const { cols, rows } = T.stars.grid();
    const S = 6;                                              // Auflösung beim Abtasten
    const c = document.createElement('canvas');
    c.width = cols * S; c.height = rows * S;
    const g = c.getContext('2d', { willReadFrequently: true });
    const lines = [fmt(place.lat), fmt(place.lon)];
    const fam = '"Akshar", "Arial Narrow", sans-serif';       // schmale, klare Ziffern lesen sich im Raster besser
    const wt = '700';
    g.font = `${wt} 100px ${fam}`;
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    const F = rows * S * 0.40;                                 // Höhe bestimmt die Schriftgröße
    const sx = Math.min(1, (cols * S * 0.9) / (widest * F / 100));   // bei Bedarf schmaler stauchen
    g.font = `${wt} ${F}px ${fam}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = F * 0.045; g.lineJoin = 'round';
    const cy = rows * S * 0.5, gap = F * 0.66;
    g.save(); g.translate(cols * S / 2, 0); g.scale(sx, 1);
    [cy - gap, cy + gap].forEach((y, i) => { g.strokeText(lines[i], 0, y); g.fillText(lines[i], 0, y); });
    g.restore();

    const data = g.getImageData(0, 0, c.width, c.height).data;
    mask = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let cc = 0; cc < cols; cc++) {
        let sum = 0;
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) sum += data[(((r * S + y) * c.width) + (cc * S + x)) * 4 + 3];
        mask[r * cols + cc] = sum / (S * S * 255) > 0.24 ? 1 : 0;
      }
    }
    // Liste der Ziffern-Sterne (für den Übergang zu Screen 3)
    const list = []; for (let i = 0; i < mask.length; i++) if (mask[i]) list.push(i);
    digitIdx = Int32Array.from(list); G.maskVersion++;
  }
  // Bei Größenänderung Maske neu berechnen
  window.addEventListener('t360:grid', () => {
    if (G.place && (G.phase === 'locked' || G.phase === 'flicker')) {
      buildMask(G.place);
      bright = new Float32Array(mask.length); target = new Float32Array(mask.length);
      for (let i = 0; i < mask.length; i++) { bright[i] = target[i] = mask[i] ? 1 : 0; }
      nextAt = new Float32Array(mask.length); lockAt = new Float32Array(mask.length);
      G.phase = 'locked';
    }
  });

  /* ---------- Abfrage pro Stern (wird von stars.js aufgerufen) ----------
     out.b: Helligkeit 0..1 (oder -1 = Spiel noch nicht gestartet), out.pop: kurzer Größen-Puls */
  function query(i, now, out) {
    out.pop = 1;
    if (!bright) { out.b = -1; return; }
    out.b = bright[i];
    if (G.phase === 'locked' || G.phase === 'flicker') {
      const el = now - flickerStart - (lockAt ? lockAt[i] : 0);
      if (mask && mask[i] && el > 0 && el < 600) out.pop = 1 + 0.45 * (1 - el / 600);
    }
  }

  /* ---------- Pro Bild aktualisieren (von main.js) ---------- */
  G.tick = function (now) {
    const dt = Math.min(0.05, Math.max(0, (now - (lastTick || now)) / 1000));
    lastTick = now;
    // Nach dem Festlegen werden die grauen Sterne noch dunkler, damit die Zahl besser heraussticht
    G.floor += ((G.phase === 'locked' ? 0.06 : 0.16) - G.floor) * Math.min(1, dt * 1.2);

    if (G.phase === 'charging' && holdStart) {
      const c = clamp((now - holdStart) / MAX_HOLD);
      G.charge = 1 - Math.pow(1 - c, 2);
    } else if (G.phase === 'flicker') {
      const k = clamp((now - flickerStart) / flickerDur);
      G.charge = chargeAtRelease * (1 - k);                   // Balken läuft während des Leuchtens leer
      updateStars(now, dt);
      if (k >= 1 && now - flickerStart > flickerDur + 900) finish();
    } else if (G.phase === 'locked') {
      G.charge = Math.max(0, G.charge - 0.04);
      if (bright) updateStars(now, dt);
    }
    fillEl.style.transform = `scaleY(${G.charge.toFixed(4)})`;
  };

  function updateStars(now, dt) {
    const el = now - flickerStart;
    const prog = clamp(el / flickerDur);
    const f = Math.min(1, dt * FADE);
    for (let i = 0; i < bright.length; i++) {
      if (G.phase === 'flicker') {
        if (el >= lockAt[i]) {
          target[i] = mask[i] ? 1 : 0;                         // festgelegt: Ziffer = weiß, Rest = grau
        } else if (now >= nextAt[i]) {
          nextAt[i] = now + 450 + Math.random() * 1000;        // jeder Stern wechselt nur ca. alle 0,5–1,5 s
          // Mit der Zeit werden Ziffern-Sterne wahrscheinlicher hell, die anderen unwahrscheinlicher
          const pOn = mask[i] ? 0.28 + 0.5 * prog : 0.28 - 0.2 * prog;
          const r = Math.random();
          target[i] = r < pOn ? 0.55 + 0.45 * Math.random() : (Math.random() < 0.5 ? 0 : 0.2 + 0.2 * Math.random());
        }
      }
      bright[i] += (target[i] - bright[i]) * f;
    }
  }

  function finish() {
    G.phase = 'locked';
    G.charge = 0;
    btn.classList.remove('busy');
    const p = G.place;
    caption.textContent = 'Ein Ort aus meiner Google-Maps-Liste. Wo liegt er?';
    srOut.textContent = `Koordinate: Breite ${fmt(p.lat)}, Länge ${fmt(p.lon)}`;
    window.dispatchEvent(new CustomEvent('t360:place', { detail: p }));
  }

  G.setEnabled = function (on) {
    G.enabled = on;
    coord.classList.toggle('live', on);
  };
})();
