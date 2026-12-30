// Lluvia acumulada en las últimas 24 horas. Donde hay un pluviómetro a menos de 7 km (INA, datos/pluvio.json) se suma lo medido, y las horas que todavía no informó se estiman.
// En los demás lugares es una estimación: la mediana del total de seis modelos. Comparada con pluviómetros del norte y la llanura pampeana (90 días), erró 2,4 mm por día en promedio; en los días de lluvia, unos 6 mm sobre 10.
const Caida = (() => {
  const $ = id => document.getElementById(id), MOD = ["ecmwf_ifs", "gfs_global", "icon_global", "ukmo_global_deterministic_10km", "gem_global", "meteofrance_arpege_world"];
  const mm = v => v.toLocaleString("es-AR", { maximumFractionDigits: v < 10 ? 1 : 0 }), suma = l => l.reduce((a, b) => a + b, 0);
  const local = ms => new Date(ms - 3 * 36e5).toISOString().slice(0, 13) + ":00";
  const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111;
  const GRADO = [0, .5, 2, 5, 10]; // Los mismos grados de color que el resto de la app.
  let lugar = null, estado = null, pedido = 0;
  // Cada valor es la lluvia de la hora que termina en ese momento. Devuelve las 24 horas completas anteriores a "ahora".
  function calcular(H, estaciones, l, ahora = Date.now()) {
    const horas = [...Array(24).keys()].map(i => local(ahora - (23 - i) * 36e5)), at = new Map(H.time.map((t, i) => [t, i]));
    const modelos = MOD.map(m => horas.map(t => H["precipitation_" + m]?.[at.get(t)])).filter(v => v.every(x => x != null));
    if (modelos.length < 3) return null;
    const tot = modelos.map(suma).sort((a, b) => a - b), n = tot.length, total = (tot[n - 1 >> 1] + tot[n >> 1]) / 2, medio = horas.map((_, i) => suma(modelos.map(v => v[i])) / n), s = suma(medio);
    const est = medio.map(v => s ? v * total / s : 0);
    // Un pluviómetro que marca cero cuando los modelos dan mucha lluvia puede estar tapado: no se usa.
    for (const p of (estaciones || []).map(p => ({ ...p, d: km(p, l) })).filter(p => p.d <= 7).sort((a, b) => a.d - b.d)) {
      const v = horas.map(t => p.horas[t]), fin = v.findLastIndex(x => x != null);
      if (fin < 17 || v.slice(0, fin + 1).filter(x => x == null).length > 2) continue;
      const medido = v.slice(0, fin + 1).map(x => x ?? 0);
      if (suma(medido) < .5 && suma(est.slice(0, fin + 1)) >= 10) continue;
      return { horas, mm: [...medido, ...est.slice(fin + 1)], de: { nombre: p.nombre, d: p.d, hasta: horas[fin], falta: suma(est.slice(fin + 1)) } };
    }
    return { horas, mm: est, de: null, rango: [tot[1], tot[n - 2]] };
  }
  function dibujar() {
    $("caida").hidden = !estado; if (!estado) return;
    const t = suma(estado.mm), de = estado.de, poca = t < .2, hh = x => +x.slice(11, 13);
    $("caida-v").textContent = poca ? (de ? "No llovió" : "Sin lluvia") : t < 1 ? "Menos de 1 mm" : de ? `${mm(t)} mm` : `Unos ${mm(Math.round(t))} mm`;
    $("caida-t").textContent = de ? `Medido por un pluviómetro que publica el INA (${de.nombre}), a ${Math.max(1, Math.round(de.d))} km, hasta ${hh(de.hasta) == 1 ? "la" : "las"} ${hh(de.hasta)} h.${de.hasta != estado.horas[23] ? " Las horas siguientes son estimadas." : ""}` : `${poca ? "Según" : "Es una estimación de"} varios modelos: no hay un pluviómetro cerca con datos en vivo. ${poca ? "Pudo caer algo de lluvia aislada." : `Los modelos dan entre ${mm(Math.round(estado.rango[0]))} y ${mm(Math.round(estado.rango[1]))} mm.`}`;
    const box = $("caida-c"), W = box.clientWidth; box.hidden = poca;
    if (poca || !W) return;
    const cw = W / 24, bw = Math.max(4, cw - 3), max = Math.max(4, ...estado.mm), hoy = estado.horas[23].slice(0, 10), top = estado.mm.indexOf(Math.max(...estado.mm));
    box.innerHTML = `<svg role="img" aria-label="Lluvia caída por hora en las últimas 24 horas: ${$("caida-v").textContent.toLowerCase()}">${estado.mm.map((v, i) => { const b = Math.max(2, v / max * 72), x = cw * i + (cw - bw) / 2, h = (hh(estado.horas[i]) + 23) % 24; return (v >= .1 ? `<path fill="var(--r${GRADO.findLastIndex(x => v >= x) + 1})" d="M${x.toFixed(1)} ${(94 - b).toFixed(1)}h${bw.toFixed(1)}V94h${(-bw).toFixed(1)}z"/>` : "") + (i == top && v >= 1 ? `<text class="v" x="${Math.max(12, Math.min(W - 12, cw * (i + .5)))}" y="${(88 - b).toFixed(1)}" text-anchor="middle">${mm(v)}</text>` : "") + (h % 3 == 0 ? `<text x="${Math.max(8, Math.min(W - 8, cw * (i + .5)))}" y="114" text-anchor="middle">${String(h).padStart(2, "0")}</text>` : ""); }).join("")}<path stroke="var(--line)" d="M0 94.500H${W}"/></svg>`;
  }
  async function refresh(l = lugar) {
    if (!l) return;
    if (l != lugar) { lugar = l; estado = null; dibujar(); }
    const yo = ++pedido;
    try {
      const q = new URLSearchParams({ latitude: l.lat, longitude: l.lon, hourly: "precipitation", models: MOD.join(), past_hours: 26, forecast_hours: 1, timezone: "America/Argentina/Buenos_Aires" });
      const [d, p] = await Promise.all([fetch("https://api.open-meteo.com/v1/forecast?" + q, { signal: AbortSignal.timeout(20000) }).then(r => r.ok ? r.json() : Promise.reject(Error("HTTP " + r.status))), fetch("datos/pluvio.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).catch(() => null)]);
      if (yo != pedido) return;
      estado = d.hourly && calcular(d.hourly, p?.estaciones, l);
    } catch (e) { if (yo != pedido) return; console.warn("Lluvia de 24 horas: no disponible.", e.message); if (estado && estado.horas[23] < local(Date.now() - 2 * 36e5)) estado = null; }
    dibujar();
  }
  new ResizeObserver(dibujar).observe($("caida"));
  return { refresh, calcular };
})();
