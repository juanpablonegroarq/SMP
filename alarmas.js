// Alarmas: primero las alertas oficiales del SMN (datos/alertas.json) y, si no hay para ese fenómeno, un aviso propio cuando el pronóstico pasa los umbrales.
const Alarmas = (() => {
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt()};`), n = v => Math.round(v).toLocaleString("es-AR");
  const NIVEL = ["", "amarilla", "naranja", "roja"], NOMBRE = { tormenta: "tormentas", viento: "viento", zonda: "viento Zonda", lluvia: "lluvia", nieve: "nevadas", calor: "calor extremo", frio: "frío extremo", otro: "tiempo severo" };
  // Calor y frío, por estación: máxima y mínima que supera el 10, 5 y 1 % de los días de octubre a marzo (calor) o de abril a septiembre (frío), 1961-2010.
  // Calculado con los registros del SMN en GHCN-Daily (NOAA). Para Buenos Aires da 32,2 y 22,0; el SMN usa 32,3 y 22.
  const CLIMA = [
    ["Buenos Aires", -34.58, -58.48, [32.2, 33.5, 36, 22, 23.1, 25.1], [12.6, 11.4, 9.4, 3.7, 2.3, .1]],
    ["Aeroparque", -34.56, -58.42, [31.3, 32.3, 34.5, 22.7, 23.8, 25.3], [13, 11.5, 9.7, 5, 3.7, 1.7]],
    ["Ezeiza", -34.82, -58.54, [33.4, 34.8, 37, 20, 21.2, 23.4], [12.9, 11.5, 9.4, .2, -1, -3.4]],
    ["La Plata", -34.97, -57.9, [32, 33.6, 35.6, 20.4, 21.5, 23], [12.1, 10.8, 9, .6, -.6, -2.4]],
    ["Junín", -34.55, -60.93, [33.7, 34.8, 37.2, 19, 20, 21.6], [13, 11.3, 8.9, -1, -2, -4.6]],
    ["Pehuajó", -35.87, -61.9, [32.7, 34.1, 36.8, 18.6, 19.7, 21.8], [11.2, 9.9, 7.5, -.9, -2.4, -5.1]],
    ["Coronel Suárez", -37.43, -61.88, [33, 34.2, 36, 17, 18.5, 20.1], [10, 8.9, 7.6, -3, -4.5, -7]],
    ["Las Flores", -36.03, -59.1, [32.5, 33.5, 35.2, 17.9, 19, 21], [12.5, 11.3, 9.5, -1.5, -3.3, -5.3]],
    ["Dolores", -36.35, -57.73, [32.2, 33.6, 36, 19, 20, 21.6], [11.9, 10.5, 9, -1, -2, -4]],
    ["Mar del Plata", -37.93, -57.58, [30.6, 32.3, 34.9, 17.7, 18.8, 20.3], [10.4, 9.3, 7.9, -.5, -1.7, -3.9]],
    ["Tandil", -37.23, -59.25, [31.5, 32.6, 34.9, 16.9, 17.9, 19.8], [10.6, 9.2, 7.6, -2.4, -3.6, -6.1]],
    ["Paraná", -31.78, -60.48, [33.8, 35, 37.3, 21, 22, 24], [13.5, 11.9, 9.6, 2.5, .8, -1.9]],
    ["Bariloche", -41.15, -71.16, [28, 29.6, 32, 10, 11.1, 13.4], [5.4, 4, 1.6, -7, -8.3, -11]],
  ];
  // Umbrales de lluvia (mm en 12 y en 24 h) y de viento (sostenido y ráfagas, km/h) del SMN por región: smn.gob.ar/sites/default/files/Umbrales.pdf
  const REGION = p => p.lat < -39 ? { mm12: [15, 30, 60], mm24: [30, 60, 90], viento: [65, 90, 110], rafaga: [80, 110, 140] }
    : { mm12: p.lat > -33.4 ? [40, 80] : [40, 70], mm24: [1e9, 1e9, p.lat > -33.4 ? 200 : 175], viento: [55, 75, 90], rafaga: [65, 90, 110] };
  const nivel = (v, u) => u.filter(x => v >= x).length, at = t => Date.parse(t + ":00-03:00");
  let place, data, propias = [];

  // Avisos propios para las próximas 72 horas, con el pronóstico horario y diario de Open-Meteo y la lluvia de otros modelos.
  function calcular(p, f, otros, now = Date.now()) {
    const H = f.hourly, D = f.daily, U = REGION(p), out = [], i0 = H.time.findIndex(t => at(t) > now), N = Math.min(H.time.length, i0 + 72);
    if (i0 < 0) return out;
    // Lluvia: el total de 12 o 24 horas. Al menos dos de los otros modelos tienen que dar la mitad.
    let top = null;
    const suma = (v, i, h) => { let s = 0; for (let k = i; k < Math.min(i + h, N); k++) s += v[k] ?? 0; return s; };
    const apoyo = (i, h, mm) => { const m = Object.entries(otros?.hourly || {}).filter(([k, v]) => k.startsWith("precipitation") && v.some(x => x != null)); return m.length < 2 || m.filter(([, v]) => suma(v, i, h) >= mm / 2).length >= 2; };
    for (let i = i0; i < N; i++) for (const [h, u] of [[12, U.mm12], [24, U.mm24]]) {
      const mm = suma(H.precipitation, i, h), k = nivel(mm, u);
      if (k && (!top || k > top.nivel || k == top.nivel && mm > top.mm) && apoyo(i, h, mm)) top = { tipo: "lluvia", nivel: k, mm, desde: at(H.time[i]) - 36e5, hasta: at(H.time[Math.min(i + h, N) - 1]), texto: `Se esperan unos ${n(mm)} mm en ${h} horas.` };
    }
    if (top) out.push(top);
    // Viento: dos horas seguidas por encima del umbral, sostenido o en ráfagas.
    const g = i => Math.max(nivel(H.wind_speed_10m[i] ?? 0, U.viento), nivel(H.wind_gusts_10m[i] ?? 0, U.rafaga));
    let v = null;
    for (let i = i0; i < N - 1; i++) {
      const k = Math.min(g(i), g(i + 1));
      if (!k || v && at(H.time[i]) > v.hasta + 6 * 36e5) continue;
      v ||= { tipo: "viento", nivel: 0, desde: at(H.time[i]) - 36e5, r: 0 };
      v.nivel = Math.max(v.nivel, k); v.hasta = at(H.time[i + 1]); v.r = Math.max(v.r, H.wind_gusts_10m[i] ?? 0, H.wind_gusts_10m[i + 1] ?? 0);
    }
    if (v) out.push({ ...v, texto: `Se esperan ráfagas de hasta ${n(v.r)} km/h.` });
    // Calor y frío: la máxima y la mínima tienen que ser extremas para el lugar, y se mira cuántos días seguidos dura.
    const e = CLIMA.map(c => [Math.hypot(c[1] - p.lat, (c[2] - p.lon) * Math.cos(p.lat * Math.PI / 180)) * 111, c]).sort((a, b) => a[0] - b[0])[0];
    if (e[0] <= 160) for (const [tipo, u, s] of [["calor", e[1][3], 1], ["frio", e[1][4], -1]]) {
      const hoy = new Date(now - 3 * 36e5).toISOString().slice(0, 10), dias = D.time.map((t, j) => ({ t, hi: D.temperature_2m_max[j], lo: D.temperature_2m_min[j] })).filter(d => d.t >= hoy && d.hi != null && d.lo != null).slice(0, 5);
      const g = d => [0, 1, 2].filter(q => s * d.hi >= s * u[q] && s * d.lo >= s * u[q + 3]).length, solo = d => tipo == "calor" ? d.hi >= u[2] : d.lo <= u[5];
      let mejor = null;
      for (let a = 0; a < Math.min(3, dias.length); a++) for (let b = a; b < dias.length; b++) {
        const r = dias.slice(a, b + 1), k = r.map(g), m = Math.min(...k), L = r.length;
        const q = L > 1 && m == 3 || L > 2 && m >= 2 ? 3 : L > 1 && m >= 2 || L > 2 && m >= 1 ? 2 : L > 1 && m >= 1 || L == 1 && solo(r[0]) ? 1 : 0;
        if (q && (!mejor || q > mejor.nivel || q == mejor.nivel && L > mejor.L)) mejor = { tipo, nivel: q, L, desde: at(r[0].t + "T00:00"), hasta: at(r.at(-1).t + "T00:00") + 864e5, texto: tipo == "calor" ? `Máximas de hasta ${n(Math.max(...r.map(d => d.hi)))}° y mínimas que no bajan de ${n(Math.min(...r.map(d => d.lo)))}°.` : `Mínimas de hasta ${n(Math.min(...r.map(d => d.lo)))}° y máximas que no pasan de ${n(Math.max(...r.map(d => d.hi)))}°.` };
      }
      if (mejor) out.push(mejor);
    }
    return out;
  }

  // Oficiales vigentes para un lugar. Une las franjas seguidas del mismo nivel.
  function oficiales(p, now = Date.now()) {
    const id = p.sat ?? p.id, g = new Map();
    for (const a of data?.alertas || []) {
      if (!a.ids.includes(id) || Date.parse(a.hasta) <= now) continue;
      const k = a.tipo + (a.corto ? "!" : ""), x = { ...a, desde: Date.parse(a.desde), hasta: Date.parse(a.hasta) };
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(x);
    }
    return [...g.values()].map(l => {
      const f = [];
      for (const a of l.sort((a, b) => a.desde - b.desde)) { const u = f.findLast(x => x.nivel == a.nivel && a.desde <= x.hasta + 6e4); if (u) u.hasta = Math.max(u.hasta, a.hasta); else f.push({ ...a }); }
      const m = f.reduce((a, b) => b.nivel > a.nivel ? b : a);
      return { ...m, franjas: f };
    }).sort((a, b) => b.corto - a.corto || b.nivel - a.nivel);
  }
  const CUBRE = { lluvia: ["lluvia", "tormenta"], viento: ["viento", "zonda", "tormenta"], calor: ["calor"], frio: ["frio"] };

  // "hasta la medianoche", "desde las 6 de mañana hasta las 12".
  function cuando(a, now) {
    const loc = t => new Date(t - 3 * 36e5), dia = t => Math.floor((t - 3 * 36e5) / 864e5), hoy = dia(now);
    const nom = d => d == hoy ? "" : d == hoy + 1 ? " de mañana" : ` del ${loc(d * 864e5 + 6 * 36e5).toLocaleDateString("es-AR", { weekday: "long", timeZone: "UTC" })}`;
    const hm = t => `${loc(t).getUTCHours() == 1 ? "la" : "las"} ${loc(t).getUTCHours()}${loc(t).getUTCMinutes() ? ":" + String(loc(t).getUTCMinutes()).padStart(2, "0") : ""}`;
    const fin = (t, ref) => { const d = dia(t - 6e4), q = d == ref ? "" : d == hoy ? " de hoy" : nom(d); return loc(t).getUTCHours() + loc(t).getUTCMinutes() ? hm(t) + q : "la medianoche" + q; };
    return a.desde <= now ? `Hasta ${fin(a.hasta, hoy)}` : `Desde ${hm(a.desde)}${nom(dia(a.desde)) || " de hoy"} hasta ${fin(a.hasta, dia(a.desde))}`;
  }
  const ICONO = {
    tormenta: '<path d="M10 25h20a7 7 0 0 0 1-14 10 10 0 0 0-19-1 8 8 0 0 0-2 15z"/><path d="M22 22l-6 9h6l-3 8"/>', lluvia: '<path d="M10 25h20a7 7 0 0 0 1-14 10 10 0 0 0-19-1 8 8 0 0 0-2 15z"/><path d="M13 30l-2 6M21 30l-2 6M29 30l-2 6"/>',
    viento: '<path d="M4 15h20a5 5 0 1 0-5-5M4 22h28a5 5 0 1 1-5 5M4 29h13a4 4 0 1 1-4 4"/>', nieve: '<path d="M20 5v30M7 12.500l26 15M33 12.500l-26 15"/>',
    calor: '<path d="M16 24V9a4 4 0 0 1 8 0v15a8 8 0 1 1-8 0z"/><path d="M20 14v16"/>', frio: '<path d="M16 24V9a4 4 0 0 1 8 0v15a8 8 0 1 1-8 0z"/><path d="M20 26v4"/>', otro: '<path d="M20 5l17 30H3zM20 16v9M20 30v.1"/>',
  };
  ICONO.zonda = ICONO.viento;
  const icono = t => `<svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round">${ICONO[t]}</svg>`;
  const pasos = s => { const l = s.split(/(?:^|\s)\d+\s*-\s+/).map(x => x.trim()).filter(Boolean); return l.length > 1 ? `<ul>${l.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : s ? `<p>${esc(s)}</p>` : ""; };
  const titulo = a => { const c = a.corto ? "Aviso inmediato del SMN" : `Alerta ${NIVEL[a.nivel]}`, h = a.tipo != "otro" && /granizo/i.test(a.titulo + a.texto); return `${c} por ${a.tipo == "otro" ? a.titulo.toLowerCase() : (a.corto && a.tipo == "tormenta" ? "tormentas fuertes" : NOMBRE[a.tipo])}${h ? " con posible granizo" : ""}`; };

  const POSIBLE = a => ({ viento: "viento fuerte", lluvia: "lluvia abundante" })[a.tipo] || NOMBRE[a.tipo];

  function render(now = Date.now()) {
    const of = oficiales(place, now), sin = propias.filter(a => !of.some(o => CUBRE[a.tipo].includes(o.tipo) && o.franjas.some(f => f.desde < a.hasta && f.hasta > a.desde)));
    $("alertas").innerHTML = of.map(a => `<article class="n${a.nivel}">${icono(a.tipo)}<div><h2>${esc(titulo(a))}</h2>${a.franjas.map(f => `<p>${cuando(f, now)}${a.franjas.length > 1 ? `: nivel ${NIVEL[f.nivel].replace(/a$/, f.nivel == 2 ? "a" : "o")}` : ""}.</p>`).join("")}<details><summary>Qué se espera y qué hacer</summary>${a.texto ? `<p>${esc(a.texto)}</p>` : ""}${pasos(a.consejos)}<p>Fuente: <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener">Servicio Meteorológico Nacional</a>.</p></details></div></article>`).join("") +
      sin.map(a => `<article class="smp n${a.nivel}">${icono(a.tipo)}<div><h2>Atención: posible ${POSIBLE(a)}</h2><p>${cuando(a, now)}. ${esc(a.texto)}</p><p class="f">Cálculo de SMP con el pronóstico. No es una alerta oficial.</p></div></article>`).join("");
    // Resumen en la portada, para que se vea sin bajar.
    const m = [...of, ...sin].reduce((a, b) => !a || b.nivel > a.nivel && !(a.titulo && !b.titulo) ? b : a, null), q = of.length + sin.length - 1;
    $("chapa").innerHTML = m ? `<button type="button" class="${m.titulo ? `n${m.nivel}` : `smp p${m.nivel}`}">${esc(m.titulo ? titulo(m) : `Atención: posible ${POSIBLE(m)}`)}${q ? ` y ${q} más` : ""}</button>` : "";
    const edad = data ? (now - Date.parse(data.actualizado)) / 36e5 : 1 / 0, ar = place.lat < -20;
    $("sinalertas").innerHTML = !ar || of.length ? "" : (place.sat ?? place.id) && edad < 3 && !data.parcial ? `Sin alertas del SMN para ${esc(place.nombre)}, según los datos de las ${data.actualizado.slice(11, 16)}.` : 'No tengo datos recientes de alertas para este lugar. Miralas en la <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener">página del SMN</a>.';
  }
  async function refresh() {
    try { const r = await fetch("datos/alertas.json", { cache: "no-cache" }); if (!r.ok) throw Error("HTTP " + r.status); data = await r.json(); } catch (e) { console.error(e); }
    if (place) render();
  }
  $("chapa").onclick = () => $("alertas").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  return { refresh, calcular, oficiales, cuando, titulo, usar(d) { data = d; }, go(p) { place = p; propias = []; render(); }, pronostico(f, otros) { propias = calcular(place, f, otros); render(); } };
})();
