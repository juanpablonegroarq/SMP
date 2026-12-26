// Rayos cerca de la localidad, detectados por el satélite GOES-19 de la NOAA (sensor GLM). Los prepara scripts/recolectar.py en datos/rayos.json.
const Rayos = (() => {
  const $ = id => document.getElementById(id), rad = Math.PI / 180, PUNTOS = ["norte", "noreste", "este", "sudeste", "sur", "sudoeste", "oeste", "noroeste"];
  let place, data;
  // El sensor cubre hasta unos 53 grados del punto que tiene debajo el satélite (0°, 75,2° O): Ushuaia, Malvinas y la Antártida quedan afuera.
  const ve = p => Math.cos(p.lat * rad) * Math.cos((p.lon + 75.2) * rad) > Math.cos(53 * rad);
  // Resumen de la última media hora: cantidades, el más cercano y si la tormenta se acerca. Vale 75 minutos.
  function cerca(p = place, now = Date.now()) {
    const edad = data && p && ve(p) ? (now - Date.parse(data.hora + ":00-03:00")) / 6e4 : 1 / 0;
    if (!(edad < 75)) return null;
    const cos = Math.cos(p.lat * rad), list = [];
    for (const [la, lo, min, n] of data.rayos) { const y = (la / 100 - p.lat) * 111.2, x = (lo / 100 - p.lon) * 111.2 * cos, km = Math.hypot(x, y); if (km <= 200) list.push({ x, y, km, min, n }); }
    list.sort((a, b) => a.km - b.km);
    const total = r => list.reduce((s, q) => s + (q.km <= r ? q.n : 0), 0), a = list[0];
    // Distancia de la parte más próxima de la tormenta, en la primera y la segunda mitad del período.
    const lim = a?.km <= 100 ? 150 : 200, borde = f => { const l = list.filter(q => q.km <= lim && f(q)); return l.length < 8 ? null : l[Math.floor(l.length * .15)].km; }, antes = borde(q => q.min >= 15), ahora = borde(q => q.min < 15), d = antes == null || ahora == null ? 0 : ahora - antes;
    return { edad, hora: data.hora.slice(11), list, n10: total(10), n25: total(25), n50: total(50), n100: total(100), km: a?.km, hacia: a && PUNTOS[Math.round(((Math.atan2(a.x, a.y) / rad + 360) % 360) / 45) % 8], rumbo: d < -8 ? "se acerca" : d > 8 ? "se aleja" : "" };
  }
  const n = v => Math.round(v).toLocaleString("es-AR");
  // Los datos llegan hasta 210 km de cada localidad: lejos de todas, como puede pasar con "Mi ubicación", el mapa muestra menos o no se muestra.
  const lejos = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(b.lat * rad)) * 111.2;
  const alcance = () => { const d = 210 - Math.min(...LOCALIDADES.map(l => lejos(l, place))); return d >= 200 ? 200 : d >= 100 ? 100 : 0; };
  // Algunas localidades para orientarse, sin que se pisen los nombres.
  function nombres(R, k, cos) {
    const out = [], choca = (x, y, w) => Math.abs(x) < w / 2 + 14 && Math.abs(y) < 20 || out.some(o => Math.abs(o.x - x) < (o.w + w) / 2 + 6 && Math.abs(o.y - y) < 24) || Math.abs(x - 22) < w / 2 + 26 && [.25, .5, 1].some(f => Math.abs(y - R * k * f) < 18);
    for (const l of LOCALIDADES.map(l => ({ nombre: l.nombre.replace(/ \(.*| de la Veracruz/, ""), x: (l.lon - place.lon) * 111.2 * cos * k, y: (place.lat - l.lat) * 111.2 * k })).sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y))) {
      const w = l.nombre.length * 5.6;
      if (out.length < 6 && Math.hypot(Math.abs(l.x) + w / 2, l.y) < R * k && !choca(l.x, l.y, w)) out.push({ ...l, w });
    }
    return out.map(o => `<circle cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="2"/><text x="${o.x.toFixed(1)}" y="${(o.y - 5).toFixed(1)}">${o.nombre}</text>`).join("");
  }
  // El mapa se muestra siempre que haya datos recientes, aunque no haya rayos.
  function render() {
    const c = cerca(), R = alcance();
    $("ray").hidden = false;
    if (!ve(place)) { $("ray-t").textContent = "El satélite que detecta los rayos no llega a cubrir este lugar."; $("ray-m").innerHTML = ""; return; }
    if (!c || !R) { $("ray-t").textContent = R ? "No tengo datos recientes de rayos." : "No tengo datos de rayos para este lugar."; $("ray-m").innerHTML = ""; return; }
    const hasta = `en la media hora hasta las ${c.hora}`, cual = `a ${n(Math.max(1, c.km))} km hacia el ${c.hacia}.${c.rumbo ? ` La tormenta ${c.rumbo}.` : ""}`;
    $("ray-t").textContent = c.n100 ? `${c.n100 == 1 ? "Un rayo" : `${n(c.n100)} rayos`} a menos de 100 km ${hasta}. El más cercano, ${cual}` : c.km <= R ? `Sin rayos a menos de 100 km ${hasta}. El más cercano cayó ${cual}` : `Sin rayos a menos de ${R} km ${hasta}.`;
    const k = 150 / R, dots = c.list.filter(q => q.km <= R).sort((a, b) => b.min - a.min);
    $("ray-m").innerHTML = `<svg viewBox="-170 -170 340 340" role="img" aria-label="Mapa de rayos alrededor de ${place.nombre}, hasta ${R} km"><g fill="none" stroke="var(--line)"><circle r="150"/><circle r="75"/><circle r="37.5"/><path d="M-150 0H150M0 -150V150"/></g>${dots.map(q => `<circle cx="${(q.x * k).toFixed(1)}" cy="${(-q.y * k).toFixed(1)}" r="${((2 + Math.min(3, Math.log2(q.n) * .6)) * (R > 100 ? .8 : 1)).toFixed(1)}" fill="${q.min < 10 ? "var(--ry1)" : q.min < 20 ? "var(--ry2)" : "var(--ry3)"}"/>`).join("")}<g class="l" text-anchor="middle">${nombres(R, k, Math.cos(place.lat * rad))}</g><circle r="6" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/><g text-anchor="middle"><text y="-155">N</text><text y="165">S</text><text x="161" y="5">E</text><text x="-161" y="5">O</text></g><g class="k"><text x="4" y="145">${R} km</text><text x="4" y="70">${R / 2} km</text><text x="4" y="32.500">${R / 4} km</text></g></svg>`;
  }
  async function refresh() {
    try { const r = await fetch("datos/rayos.json", { cache: "no-cache" }); if (!r.ok) throw Error("HTTP " + r.status); data = await r.json(); } catch (e) { console.error(e); return; }
    if (place) render();
  }
  return { cerca, refresh, go(p) { place = p; render(); } };
})();
