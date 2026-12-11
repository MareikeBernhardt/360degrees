/* Meistgesuchte Orte pro Jahr (Top 10), aus Suchverlauf_Auswertung.xlsx / dem Takeout.
   n = Ortsname (groß auf Screen 7), k = Kurzname für die Beschriftung der Balken (optional), c = Suchvorgänge
   (pro Ort höchstens ein Vorgang innerhalb von 30 Minuten; Suchen, angesehene Orte und Routen).
   ACHTUNG Datenschutz: Die ersten Plätze sind Alltagsorte (Zuhause, Schule, Hochschule). Wer das nicht zeigen will, ändert hier einfach n / k. */
window.TOP_PLACES = {
  2026: [
    {n:"Pasing", c:120},
    {n:"Otto-Dischner-Weg, München", k:"Otto-Dischner-Weg",c:76},
    {n:"Feodor-Lynen-Gymnasium Planegg", k:"Feodor-Lynen-Gymnasium",c:63},
    {n:"Hochschule München", c:50},
    {n:"München Hauptbahnhof", c:32},
    {n:"Planegg", c:23},
    {n:"Planegger Straße", c:21},
    {n:"Donaustauf", c:16},
    {n:"Allianz Arena", c:12},
    {n:"Regensburg Hbf", c:11}
  ],
  2025: [
    {n:"Hochschule München", c:35},
    {n:"Budapest", c:20},
    {n:"Görresstraße 44", c:18},
    {n:"Feodor-Lynen-Gymnasium Planegg", k:"Feodor-Lynen-Gymnasium",c:16},
    {n:"Donaustauf", c:14},
    {n:"Sofia", c:13},
    {n:"Platja d'Aro i S'Agaró", k:"Platja d'Aro",c:11},
    {n:"Regensburg Hbf", c:11},
    {n:"Bran Castle", c:10},
    {n:"Nessebar", c:10}
  ],
  2024: [
    {n:"Banana Bungalow Hollywood Hotel & Hostel", k:"Banana Bungalow Hollywood",c:17},
    {n:"ITH San Diego Adventure Hostel", k:"ITH San Diego Hostel",c:17},
    {n:"Clermont-Ferrand-Mittelschule", c:13},
    {n:"Los Angeles", c:12},
    {n:"The Westin Los Angeles Airport", k:"Westin LA Airport",c:12},
    {n:"Dachauplatz", c:11},
    {n:"ITH Los Angeles Beach Hostel", k:"ITH LA Beach Hostel",c:10},
    {n:"Kreuzschule im alten Stadion", k:"Kreuzschule",c:10},
    {n:"Regensburg Hbf", c:10},
    {n:"Santa Barbara", c:9}
  ],
};
