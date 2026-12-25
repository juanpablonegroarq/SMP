// Rayos cerca de la localidad, detectados por el satélite GOES-19 de la NOAA (sensor GLM). Los prepara scripts/recolectar.py en datos/rayos.json.
const Rayos = (() => {
  const $ = id => document.getElementById(id), rad = Math.PI / 180, PUNTOS = ["norte", "noreste", "este", "sudeste", "sur", "sudoeste", "oeste", "noroeste"];
  let place, data;
  // Resumen de la última media hora: cantidades, el más cercano y si la tormenta se acerca. Vale 75 minutos.
  function cerca(p = place, now = Date.now()) {
    const edad = data && p ? (now - Date.parse(data.hora + ":00-03:00")) / 6e4 : 1 / 0;
    if (!(edad < 75)) return null;
    const cos = Math.cos(p.lat * rad), list = [];
    for (const [la, lo, min, n] of data.rayos) { const y = (la / 100 - p.lat) * 111.2, x = (lo / 100 - p.lon) * 111.2 * cos, km = Math.hypot(x, y); if (km <= 150) list.push({ x, y, km, min, n }); }
    list.sort((a, b) => a.km - b.km);
    const total = r => list.reduce((s, q) => s + (q.km <= r ? q.n : 0), 0), a = list[0];
    // Distancia de la parte más próxima de la tormenta, en la primera y la segunda mitad del período.
    const borde = f => { const l = list.filter(f); return l.length < 8 ? null : l[Math.floor(l.length * .15)].km; }, antes = borde(q => q.min >= 15), ahora = borde(q => q.min < 15), d = antes == null || ahora == null ? 0 : ahora - antes;
    return { edad, hora: data.hora.slice(11), list, n10: total(10), n25: total(25), n50: total(50), n100: total(100), km: a?.km, hacia: a && PUNTOS[Math.round(((Math.atan2(a.x, a.y) / rad + 360) % 360) / 45) % 8], rumbo: d < -8 ? "se acerca" : d > 8 ? "se aleja" : "" };
  }
  const n = v => Math.round(v).toLocaleString("es-AR");
  function render() {
    const c = cerca();
    $("ray").hidden = !c;
    if (!c) return;
    $("ray-t").textContent = c.n100 ? `${c.n100 == 1 ? "Un rayo" : `${n(c.n100)} rayos`} a menos de 100 km en la media hora hasta las ${c.hora}. El más cercano, a ${n(Math.max(1, c.km))} km hacia el ${c.hacia}.${c.rumbo ? ` La tormenta ${c.rumbo}.` : ""}` : `Sin rayos a menos de 100 km en la media hora hasta las ${c.hora}.`;
    const R = 150, k = R / 100, dots = c.list.filter(q => q.km <= 100).sort((a, b) => b.min - a.min);
    $("ray-m").innerHTML = !c.n100 ? "" : `<svg viewBox="-170 -170 340 340" role="img" aria-label="Rayos alrededor de ${place.nombre}, hasta 100 km"><g fill="none" stroke="var(--line)"><circle r="${R}"/><circle r="${R / 2}"/><circle r="${R / 4}"/><path d="M-${R} 0H${R}M0 -${R}V${R}"/></g>${dots.map(q => `<circle cx="${(q.x * k).toFixed(1)}" cy="${(-q.y * k).toFixed(1)}" r="${(2 + Math.min(3, Math.log2(q.n) * .6)).toFixed(1)}" fill="${q.min < 10 ? "var(--ry1)" : q.min < 20 ? "var(--ry2)" : "var(--ry3)"}"/>`).join("")}<circle r="6" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/><g text-anchor="middle"><text y="-155">N</text><text y="165">S</text><text x="161" y="5">E</text><text x="-161" y="5">O</text></g><g class="k"><text x="4" y="${R - 5}">100 km</text><text x="4" y="${R / 2 - 5}">50 km</text></g></svg>`;
  }
  async function refresh() {
    try { const r = await fetch("datos/rayos.json", { cache: "no-cache" }); if (!r.ok) throw Error("HTTP " + r.status); data = await r.json(); } catch (e) { console.error(e); return; }
    if (place) render();
  }
  return { cerca, refresh, go(p) { place = p; render(); } };
})();
