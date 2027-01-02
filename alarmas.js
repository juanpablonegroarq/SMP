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
    ["Bahía Blanca", -38.73, -62.17, [34.3, 35.8, 38.4, 19, 20.3, 22.9], [10.6, 9.2, 7.2, -1.4, -2.9, -5.4]],
    ["Rosario", -32.9, -60.79, [34.2, 35.3, 37.5, 20.5, 21.6, 23.6], [13.9, 12.2, 10, 0, -1.6, -4]],
    ["Reconquista", -29.18, -59.7, [35.3, 36.6, 39.1, 22.8, 23.8, 26], [15.2, 13.5, 11.2, 3.8, 2, -.6]],
    ["Paraná", -31.78, -60.48, [33.8, 35, 37.3, 21, 22, 24], [13.5, 11.9, 9.6, 2.5, .8, -1.9]],
    ["Gualeguaychú", -33.01, -58.61, [35, 36.2, 38.5, 21, 22, 23.6], [14.1, 12.8, 10.1, 1, -.4, -3]],
    ["Monte Caseros", -30.27, -57.65, [36, 37, 38.8, 22.4, 23.4, 25], [15.6, 13.9, 11.6, 4, 2.5, .1]],
    ["Paso de los Libres", -29.69, -57.15, [36, 37.2, 39, 22.2, 23, 24.8], [15.8, 14, 11.2, 3.8, 2, 0]],
    ["Bariloche", -41.15, -71.16, [28, 29.6, 32, 10, 11.1, 13.4], [5.4, 4, 1.6, -7, -8.3, -11]],
    ["Esquel", -42.93, -71.15, [25.8, 27.6, 30.5, 10.4, 11.8, 14.2], [3.6, 1.8, -1.9, -6.5, -8.4, -12.9]],
    ["Santiago del Estero", -27.77, -64.3, [38.4, 40, 42.2, 23, 24.1, 26], [16.5, 14.6, 11.6, .4, -1.5, -4.3]],
    ["Resistencia", -27.45, -59.05, [36.3, 37.5, 39.8, 23.4, 24.4, 26.1], [16.4, 14.6, 12, 3.7, 1.8, -1.2]],
    ["La Rioja", -29.38, -66.82, [38.9, 40.2, 42.5, 23.5, 24.7, 26.8], [16.4, 14.2, 10.4, 1.6, 0, -2.4]],
    ["Córdoba", -31.32, -64.22, [33.5, 34.9, 37.6, 19.5, 20.5, 22.2], [13.4, 11.4, 8.4, .6, -1, -3.8]],
    ["Mendoza", -32.83, -68.78, [35, 36.3, 38.5, 20.5, 21.5, 23.4], [12.1, 10, 6.5, -.7, -1.9, -4.1]],
    ["Santa Rosa", -36.57, -64.27, [34.5, 36, 38.5, 18.6, 19.6, 21.6], [11.1, 9.6, 7.2, -2.1, -3.7, -6.4]],
    ["Neuquén", -38.95, -68.13, [34.4, 35.7, 37.8, 17.6, 18.8, 21], [9.8, 8, 4.8, -3.1, -4.5, -7.2]],
    ["Trelew", -43.2, -65.27, [33, 34.8, 37.6, 16.3, 17.8, 20.3], [9, 7.4, 5, -2.8, -4.4, -7]],
    ["Comodoro Rivadavia", -45.78, -67.5, [29.6, 31.3, 34.5, 16, 17.4, 19.7], [7.5, 6, 3.4, -.4, -1.7, -4]],
    ["El Calafate", -50.33, -72.3, [22.7, 24.3, 26.5, 10.1, 11.3, 13.8], [2.3, .8, -1.2, -5, -6.8, -9.3]],
    ["Río Gallegos", -51.62, -69.28, [23, 24.9, 28, 9.9, 11, 13.4], [2.8, 1.5, -1.2, -5, -7, -11.1]],
    ["Salta", -24.85, -65.48, [31.9, 33.3, 35.9, 18.1, 18.8, 20], [13.9, 11.5, 7.5, -.4, -1.9, -4.6]],
    ["Jujuy", -24.39, -65.1, [35.3, 36.5, 39, 20, 21, 22.1], [15.9, 13.4, 9.3, 2.5, 1, -1.8]],
    ["Formosa", -26.21, -58.23, [37.8, 38.6, 40.2, 24.3, 25.3, 27], [17.9, 16, 13, 6, 4, 1]],
    ["Corrientes", -27.45, -58.76, [36.6, 37.5, 39.7, 23.4, 24.6, 26.3], [17.3, 15.8, 12.9, 4.9, 3, .1]],
    ["Posadas", -27.39, -55.97, [36.2, 37.1, 38.6, 23.5, 24.2, 25.5], [18, 16, 13, 6, 4, 1]],
    ["Catamarca", -28.6, -65.75, [38.5, 39.8, 41.6, 24.4, 25.6, 27.8], [18, 15.8, 11.5, 1.2, -.5, -2.8]],
    ["San Juan", -31.57, -68.42, [38.4, 39.3, 41.6, 21.2, 22.2, 24], [14.8, 12.6, 9, -2, -3.5, -5.8]],
    ["San Luis", -33.27, -66.36, [35, 36, 37.6, 20.3, 21.8, 24], [13.8, 11.3, 7.6, .5, -1, -4]],
    ["Tucumán", -26.84, -65.1, [36.6, 37.5, 40.5, 22, 22.8, 24.5], [16.2, 13.7, 10.1, 3.8, 2.4, 0]],
    ["Viedma", -40.87, -63, [34.5, 36, 38.8, 18, 19.4, 22], [10.7, 9.5, 7.8, -2.6, -4, -6]],
    ["Ushuaia", -54.84, -68.3, [18.1, 19.6, 23, 7.6, 8.5, 10.3], [2.5, 1.5, 0, -3.6, -5.3, -8.6]],
    ["Mount Pleasant", -51.82, -58.45, [19.7, 21, 23, 8.8, 9.8, 11.4], [3, 1.9, .2, -2.4, -3.6, -6.2]],
  ];
  // Umbrales de lluvia (mm en 12 y en 24 h) y de viento (sostenido y ráfagas, km/h) del SMN por región: smn.gob.ar/sites/default/files/Umbrales.pdf
  const REGION = p => {
    const sur = p.lat < -39 || p.lat < -37.5 && p.lon < -68, L = (a, b, r) => ({ mm12: [a, b], mm24: [1e9, 1e9, r] });
    const lluvia = sur ? (p.lon < -71 ? { mm12: [15, 30, 60], mm24: [30, 60, 90] } : { mm12: [10, 40, 60], mm24: [15, 50, 80] })
      : p.lat > -29 && p.lon < -64.6 ? L(30, 60, 125)  // Noroeste
      : p.lat > -36 && p.lon < -65 ? L(30, 50, 100)  // La Rioja y Cuyo
      : p.lat > -30 && p.lon > -59.9 ? L(50, 90, 225)  // Noreste
      : p.lat > -33.4 ? L(40, 80, 200) : L(40, 70, 175);
    return { ...lluvia, viento: sur ? [65, 90, 110] : [55, 75, 90], rafaga: sur ? [80, 110, 140] : [65, 90, 110] };
  };
  const nivel = (v, u) => u.filter(x => v >= x).length, at = t => Date.parse(t + ":00-03:00");
  let place, data, propias = [];

  // Avisos propios de lluvia y viento para las próximas 24 horas, y de calor y frío para los próximos días, con el pronóstico horario y diario de Open-Meteo y la lluvia de otros modelos.
  // "margen": grados de más que se piden para el calor y el frío. Lo usan los avisos al celular.
  function calcular(p, f, otros, now = Date.now(), margen = 0) {
    const H = f.hourly, D = f.daily, U = REGION(p), out = [], i0 = H.time.findIndex(t => at(t) > now), N = Math.min(H.time.length, i0 + 72), M = Math.min(N, i0 + PLAZO);
    // Los umbrales son para el continente y las islas: en la Antártida no se calculan avisos propios.
    if (i0 < 0 || p.lat < -60) return out;
    // Lluvia: el total de 12 o 24 horas. Al menos dos de los otros modelos tienen que dar la mitad.
    let top = null;
    const suma = (v, i, h) => { let s = 0; for (let k = i; k < Math.min(i + h, M); k++) s += v[k] ?? 0; return s; };
    const apoyo = (i, h, mm) => { const m = Object.entries(otros?.hourly || {}).filter(([k, v]) => k.startsWith("precipitation") && v.some(x => x != null)); return m.length < 2 || m.filter(([, v]) => suma(v, i, h) >= mm / 2).length >= 2; };
    for (let i = i0; i < M; i++) for (const [h, u] of [[12, U.mm12], [24, U.mm24]]) {
      const mm = suma(f.base?.mm ?? H.precipitation, i, h), k = nivel(mm, u);
      if (k && (!top || k > top.nivel || k == top.nivel && mm > top.mm) && apoyo(i, h, mm)) top = { tipo: "lluvia", nivel: k, mm, desde: at(H.time[i]) - 36e5, hasta: at(H.time[Math.min(i + h, M) - 1]), texto: `Se esperan unos ${n(mm)} mm en ${h} horas.` };
    }
    if (top) out.push(top);
    // Viento: dos horas seguidas por encima del umbral, sostenido o en ráfagas. Tiene que empezar en las próximas 24 horas; el final puede ser posterior.
    const g = i => Math.max(nivel(H.wind_speed_10m[i] ?? 0, U.viento), nivel(H.wind_gusts_10m[i] ?? 0, U.rafaga));
    let v = null;
    for (let i = i0; i < N - 1; i++) {
      const k = Math.min(g(i), g(i + 1));
      if (!k || !v && i >= M || v && at(H.time[i]) > v.hasta + 6 * 36e5) continue;
      v ||= { tipo: "viento", nivel: 0, desde: at(H.time[i]) - 36e5, r: 0 };
      v.nivel = Math.max(v.nivel, k); v.hasta = at(H.time[i + 1]); v.r = Math.max(v.r, H.wind_gusts_10m[i] ?? 0, H.wind_gusts_10m[i + 1] ?? 0);
    }
    if (v) out.push({ ...v, texto: `Se esperan ráfagas de hasta ${n(v.r)} km/h.` });
    // Calor y frío: la máxima y la mínima tienen que ser extremas para el lugar, y se mira cuántos días seguidos dura.
    const e = CLIMA.map(c => [Math.hypot(c[1] - p.lat, (c[2] - p.lon) * Math.cos(p.lat * Math.PI / 180)) * 111, c]).sort((a, b) => a[0] - b[0])[0];
    if (e[0] <= 160) for (const [tipo, u, s] of [["calor", e[1][3], 1], ["frio", e[1][4], -1]]) {
      // En el extremo sur, un día raro para el lugar puede tener 18°: no se anuncia como calor extremo.
      if (tipo == "calor" && u[0] < 25) continue;
      const hoy = new Date(now - 3 * 36e5).toISOString().slice(0, 10), dias = D.time.map((t, j) => ({ t, hi: D.temperature_2m_max[j], lo: D.temperature_2m_min[j] })).filter(d => d.t >= hoy && d.hi != null && d.lo != null).slice(0, 5);
      const g = d => [0, 1, 2].filter(q => s * d.hi >= s * u[q] + margen && s * d.lo >= s * u[q + 3] + margen).length, solo = d => tipo == "calor" ? d.hi >= u[2] + margen : d.lo <= u[5] - margen;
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

  // Las alertas de lluvia, tormenta y viento se muestran cuando faltan 24 horas o menos para que empiecen (pedido de Juan Pablo, 28/12/2026).
  const PLAZO = 24, CORTAS = ["lluvia", "tormenta", "viento", "zonda"], pronto = (a, now) => !CORTAS.includes(a.tipo) || a.desde <= now + PLAZO * 36e5;
  // Oficiales vigentes para un lugar. Une las franjas seguidas del mismo nivel.
  function oficiales(p, now = Date.now()) {
    const id = p.sat ?? p.id, g = new Map();
    for (const a of data?.alertas || []) {
      if (!a.ids.includes(id) || Date.parse(a.hasta) <= now) continue;
      const k = a.tipo + (a.corto ? "!" : ""), x = { ...a, desde: Date.parse(a.desde), hasta: Date.parse(a.hasta) };
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(x);
    }
    return [...g.values()].map(l => l.filter(a => pronto(a, now))).filter(l => l.length).map(l => {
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
    const id = place.sat ?? place.id, luego = (data?.alertas || []).some(a => a.ids.includes(id) && !pronto({ tipo: a.tipo, desde: Date.parse(a.desde) }, now));
    const edad = data ? (now - Date.parse(data.actualizado)) / 36e5 : 1 / 0, ar = place.lat < -20;
    const isla = place.lat < -60 || place.lat < -50 && place.lon > -62;  // Antártida y Malvinas: sin comprobar que el SMN emita alertas ahí
    $("sinalertas").innerHTML = !ar || of.length ? "" : isla ? 'No pude comprobar si las alertas del SMN incluyen este lugar. Miralas en la <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener">página del SMN</a>.' : id && edad < 3 && !data.parcial ? luego ? `Sin alertas del SMN para ${esc(place.nombre)} en las próximas 24 horas. Hay una para más adelante: <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener">mirala en la página del SMN</a>.` : `Sin alertas del SMN para ${esc(place.nombre)}, según los datos de las ${data.actualizado.slice(11, 16)}.` : 'No tengo datos recientes de alertas para este lugar. Miralas en la <a href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener">página del SMN</a>.';
  }
  async function refresh() {
    try { const r = await fetch("datos/alertas.json", { cache: "no-cache" }); if (!r.ok) throw Error("HTTP " + r.status); data = await r.json(); } catch (e) { console.error(e); }
    if (place) render();
  }
  $("chapa").onclick = () => $("alertas").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  return { refresh, calcular, oficiales, cuando, titulo, usar(d) { data = d; }, go(p) { place = p; propias = []; render(); }, pronostico(f, otros) { propias = calcular(place, f, otros); render(); } };
})();
