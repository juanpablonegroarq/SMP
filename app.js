"use strict";
{
const $ = id => document.getElementById(id), API = "https://api.open-meteo.com/v1/forecast", TZ = "America/Argentina/Buenos_Aires";
const n = v => v == null || !isFinite(v) ? "–" : (Math.round(v) + 0).toLocaleString("es-AR");
const CODES = [[[0],"Despejado","sol"],[[1],"Mayormente despejado","sol"],[[2],"Parcialmente nublado","algo"],[[3],"Nublado","nube"],[[45,48],"Niebla","niebla"],[[51,53,55,56,57],"Llovizna","lluvia"],[[61,80],"Lluvia débil","lluvia"],[[63,81],"Lluvia moderada","lluvia"],[[65,82],"Lluvia fuerte","lluvia"],[[66,67],"Lluvia helada","lluvia"],[[71,73,75,77,85,86],"Nieve","nieve"],[[95,96,97,99],"Tormenta","rayo"]];
const wx = c => { const f = CODES.find(x => x[0].includes(c)); return f ? { t: f[1], k: f[2] } : { t: "Sin datos", k: "nube" }; };
const CLOUD = '<path fill="#c9d6e2" stroke="#7f95a9" d="M18 46a10 10 0 0 1 1-20 14 14 0 0 1 27-1 10.500 10.500 0 0 1 1 21z"/>';
const icon = (k, day = 1) => {
  const star = day ? '<circle cx="32" cy="32" r="13" fill="#ffc928"/><path stroke="#ffc928" stroke-width="4" stroke-linecap="round" d="M32 8v5M32 51v5M8 32h5M51 32h5M15 15l3 3M46 46l3 3M15 49l3-3M46 18l3-3"/>' : '<path fill="#f3d97a" stroke="#b99a35" d="M40 12a21 21 0 1 0 12 30A18 18 0 0 1 40 12z"/>';
  const extra = { nieve: '<path stroke="#7fb4e6" stroke-width="5" stroke-linecap="round" d="M22 53v.1M33 53v.1M44 53v.1M27 60v.1M39 60v.1"/>', lluvia: '<path stroke="#4d9fe6" stroke-width="4" stroke-linecap="round" d="M22 51l-2 6M33 51l-2 6M44 51l-2 6"/>', rayo: '<path fill="#ffc928" stroke="#b98a00" d="M35 42l-9 11h6l-3 9 11-13h-7l4-7z"/>', niebla: '<path stroke="#8fa3b5" stroke-width="4" stroke-linecap="round" d="M16 52h32M22 59h22"/>' }[k] || "";
  return k == "sol" ? star : k == "algo" ? `<g transform="translate(14 -6) scale(.8)">${star}</g>${CLOUD}` : CLOUD + extra;
};
const svg = (c, day) => `<svg viewBox="0 0 64 64" role="img" aria-label="${wx(c).t}">${icon(wx(c).k, day)}</svg>`;
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let aqui = null; // La ubicación del celular, como una localidad más. No está en LOCALIDADES porque cambia en cada equipo.
const find = id => id == "aqui" ? aqui : LOCALIDADES.find(l => l.id === id);
const zones = [...new Set(LOCALIDADES.map(l => l.zona))];
let cur, data, smn, air, sat, inmet, hours = [], days = [], req = 0, tick = 0, view = store.get("smp:vista") || "hora", dayAt = 0;

async function api(params) {
  const r = await fetch(API + "?" + new URLSearchParams({ timezone: TZ, ...params }), { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error("HTTP " + r.status);
  return r.json();
}
$("loc").innerHTML = (navigator.geolocation ? '<option value="aqui">Mi ubicación</option>' : "") + zones.map(z => `<optgroup label="${z}">${LOCALIDADES.filter(l => l.zona == z).map(l => `<option value="${l.id}">${l.nombre}</option>`).join("")}</optgroup>`).join("");

// Nombre del tiempo de ahora: si llueve, con su grado según los milímetros de esta hora.
// Milímetros con que se nombra la lluvia: los que informa un aeropuerto cercano para la hora actual o, si no, los del pronóstico.
const amount = h => h.visto ?? h.mm;
const rainName = (w, h) => w.k == "lluvia" && w.t != "Lluvia helada" && h.c < 95 && amount(h) >= .1 ? kind(h)[0] : w.t;
// Lluvia en lo que queda del día de hoy, sin pasar de la medianoche.
const deHoy = h => h.filter(x => x.t.slice(0, 10) == h[0].t.slice(0, 10)).map(x => ({ ...x, h: +x.t.slice(11, 13) }));
function headline(h, raining) {
  if (!h.length) return "";
  const hoy = deHoy(h);
  // Con menos de 20 % la portada no menciona la lluvia (pedido de Juan Pablo, 29/12/2026).
  if (!raining) { const r = Ajuste.lluviaHoy(hoy); return r.p < 20 ? "" : r.text; }
  if (hoy.length < 2) return "";
  if (kind(hoy[1])) return "Sigue en las próximas horas.";
  const r = Ajuste.lluviaHoy(hoy.slice(1));
  return r.text.startsWith("Sin") ? "Más tarde, sin lluvia prevista." : r.p < 20 ? "" : r.text.replace(/^./, c => "Más tarde, " + c.toLowerCase());
}
// Pasado el mediodía se suma algo de mañana, solo si cambia el tiempo: pasa a ser probable que llueva, deja de serlo o la máxima varía 6° o más.
// Usa los mismos valores que el listado de días.
function manana(D, d0, hoy, hora) {
  const p = D.precipitation_probability_max?.[d0 + 1], t = D.temperature_2m_max[d0 + 1] - D.temperature_2m_max[d0], l = [];
  if (hora < 12 || D.time[d0 + 1] == null) return "";
  if (p >= 50 && hoy < 50) l.push(`${{ rayo: "tormenta", nieve: "nieve" }[wx(D.weather_code[d0 + 1]).k] || "lluvia"} probable (${n(p)} %)`);
  else if (p != null && p < 20 && hoy >= 50) l.push(p < 10 ? "sin lluvia prevista" : "lluvia poco probable");
  if (Math.abs(t) >= 6) l.push(`${t < 0 ? "más fresco" : "más calor"}, con ${n(D.temperature_2m_max[d0 + 1])}° de máxima`);
  return l.length ? ` Mañana, ${l.join(" y ")}.` : "";
}
// Cielo animado de la portada, con el tiempo de ahora.
function scene(c, k, seen, D, d0) {
  const mm = amount(hours[0]) ?? 0, code = Ajuste.ahora(c.weather_code, seen, Rayos.cerca(cur), hours[0].mm ?? 0, measured(cur)), min = t => +t.slice(11, 13) * 60 + +t.slice(14, 16), a = min(D.sunrise[d0]), b = min(D.sunset[d0]), m = min(c.time);
  const hora = c.is_day ? (m - a) / (b - a) : ((m - b + 1440) % 1440) / (1440 - b + a);
  const cielo = ["lluvia", "nieve", "rayo", "niebla"].includes(k) ? k : code < 2 ? "sol" : "nube";
  const tipo = { "Nubes altas": "Cirrus", "Nubes medias": "Altocumulus", "Nubes bajas": "Stratocumulus" }[seen?.tipo?.nombre] || seen?.tipo?.nombre || (code == 3 ? "Stratocumulus" : "Cumulus");
  const fuerza = mm >= .1 ? grade(RAIN, mm) : { 55: 1, 61: 1, 80: 1, 95: 1, 63: 2, 73: 2, 81: 2, 96: 2, 65: 3, 67: 3, 75: 3, 82: 3, 86: 3, 99: 3 }[code] ?? 0;
  // Minutos desde el amanecer y desde el atardecer: el cielo cambia de color de 35 minutos antes a una hora después, y al revés.
  const rampa = (x, p, q) => Math.max(0, Math.min(1, (x - p) / (q - p))), luz = m < (a + b) / 2 ? rampa(m - a, -35, 45) : rampa(b - m, -35, 45);
  const d = m < (a + b) / 2 ? m - a : b - m, tibio = d < 5 ? rampa(d, -45, 0) : 1 - rampa(d, 15, 75);
  Cielo.mostrar({ luz, tibio, cubierto: k == "nube", cielo, tipo, nubes: seen?.nubes ?? [0, 25, 55, 100][code] ?? 100, fuerza, viento: c.viento ?? c.wind_speed_10m ?? 0, dir: c.wind_direction_10m ?? 90, dia: !!c.is_day, hora: Math.max(0, Math.min(1, hora)) });
}
function render() {
  Ajuste.temperatura(data, corr, smn, cur, air);
  Ajuste.observado(data, stations(), cur);
  Ajuste.satelital(data, sat, cur.sat ?? cur.id);
  Luna.nubes(data.hourly);
  const c = data.current, H = data.hourly, D = data.daily, seen = Ajuste.visto(sat, cur.sat ?? cur.id, c.is_day);
  // Al abrir sin conexión, las horas ya pasadas no se muestran.
  const nowKey = new Date().toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T").slice(0, 13);
  let i = H.time.findIndex(t => t.slice(0, 13) >= nowKey);
  if (i < 0) i = H.time.length;
  // Open-Meteo da la lluvia de la hora anterior: la de las 14 cae entre las 13 y las 14. Por eso se toma la hora siguiente.
  hours = H.time.slice(i, i + 72).map((t, j) => ({ t, v: H.temperature_2m[i + j], p: H.precipitation_probability[i + j + 1], p12: H.prob12?.[i + j + 1], p6: H.prob6?.[i + j + 1], c: H.weather_code[i + j + 1], mm: H.precipitation?.[i + j + 1], w: H.wind_speed_10m[i + j], vto: (H.viento ?? H.wind_speed_10m)[i + j], d: H.wind_direction_10m[i + j], g: H.wind_gusts_10m?.[i + j + 1] }));
  // Si el satélite ve el cielo despejado o solo cirrus, la lluvia débil prevista para esta hora no se muestra.
  const code = Ajuste.ahora(c.weather_code, seen, Rayos.cerca(cur), hours[0]?.mm, measured(cur)), w = wx(code);
  if (Ajuste.seco(seen) && hours[0]?.c > 50 && !(hours[0].mm >= 1)) Object.assign(hours[0], { c: Ajuste.ahora(0, seen), mm: 0 });
  // Si llueve, el grado de esta hora es el que informa el aeropuerto más cercano.
  const obs = airRain(cur);
  if (obs && ["lluvia", "rayo"].includes(w.k) && hours[0]) hours[0].visto = obs.lluvia;
  const luego = headline(hours, ["lluvia", "nieve", "rayo"].includes(w.k));
  // Si llueve ahora pero el pronóstico da seca la hora que empieza, el círculo muestra igual la lluvia de este momento.
  if (["lluvia", "nieve", "rayo"].includes(w.k) && hours[0] && (!kind(hours[0]) || !(hours[0].mm >= .1))) Object.assign(hours[0], { c: hours[0].c > 50 ? hours[0].c : code, mm: Math.max(hours[0].mm ?? 0, .1) });
  const d0 = D.time.indexOf(nowKey.slice(0, 10));
  if (!hours.length || d0 < 0) return false;
  $("hero").className = { lluvia: "agua", nieve: "gris", rayo: "agua", nube: "gris", niebla: "gris" }[w.k] || (c.is_day ? "" : "noche");
  if (!c.is_day && $("hero").className != "noche") $("hero").className += " oscuro";
  $("sky").innerHTML = icon(w.k, c.is_day);
  bigTemp(n(c.temperature_2m)); $("sens").textContent = `Sensación ${n(c.apparent_temperature)}°`; ring();
  const queda = Ajuste.lluviaHoy(deHoy(hours)).p, llueve = ["lluvia", "nieve", "rayo"].includes(w.k);
  $("say").textContent = (rainName(w, hours[0]) + ". " + luego).trim() + manana(D, d0, llueve ? 100 : queda, +nowKey.slice(11, 13));
  $("meta").textContent = `Datos de las ${c.time.slice(11, 16)}.`;
  const dir = ["norte","noreste","este","sudeste","sur","sudoeste","oeste","noroeste"][Math.round(c.wind_direction_10m / 45) % 8];
  $("facts").innerHTML = [["Viento del " + dir, n(c.viento ?? c.wind_speed_10m) + " km/h"], ["Ráfagas", n(Math.max(c.wind_gusts_10m, c.viento ?? 0)) + " km/h"], ["Humedad", n(c.relative_humidity_2m) + " %"], ["Presión", n(c.pressure_msl) + " hPa"], ["UV máximo de hoy", n(D.uv_index_max[d0])], ["Sale y se pone el sol", D.sunrise[d0].slice(11, 16) + " a " + D.sunset[d0].slice(11, 16)]].map(f => `<div><b>${f[1]}</b><span>${f[0]}</span></div>`).join("");
  days = D.time.map((t, j) => ({ t, j, lo: D.temperature_2m_min[j], hi: D.temperature_2m_max[j] })).slice(d0).filter(d => d.lo != null && d.hi != null);
  wind(); showView(); showSmn();
  $("main").hidden = false; draw(); drawRain(); scene(c, w.k, seen, D, d0); return true;
}
const dayName = (d, k) => k == 0 ? "Hoy" : k == 1 ? "Mañana" : new Date(d.t + "T12:00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric" });
const km = e => Math.hypot(e.lat - cur.lat, (e.lon - cur.lon) * Math.cos(cur.lat * Math.PI / 180)) * 111;
// Estación más cercana, hasta 100 km: más lejos no representa a la localidad.
// Estado del cielo que midió el SMN hace menos de 75 minutos a menos de 15 km.
const stations = () => { const m = Ajuste.estaciones(smn, air); return [...m, ...Vecinos.estaciones(m)]; };
const measured = l => {
  const d = e => Math.hypot(e.lat - l.lat, (e.lon - l.lon) * Math.cos(l.lat * Math.PI / 180)) * 111;
  // Se suman los informes de los aeropuertos; si hay dos del mismo lugar, vale el más nuevo.
  const todas = stations();
  const cerca = todas.filter(e => !todas.some(x => x.obs.hora > e.obs.hora && Math.hypot(x.lat - e.lat, x.lon - e.lon) < .04) && Date.now() - Date.parse(e.obs.hora + ":00-03:00") < 75 * 6e4 && d(e) <= 25).sort((a, b) => d(a) - d(b)), e = cerca[0];
  if (!e || d(e) > 15) return;
  // Si la más cercana no informa lluvia pero otra a menos de 25 km sí, no alcanza para decir que no llueve.
  return !Ajuste.llueve(e.obs.estado) && cerca.some(x => Ajuste.llueve(x.obs.estado)) ? undefined : e.obs.estado;
};
// Lluvia que informa el aeropuerto más cercano, a menos de 15 km y hace menos de una hora, con los milímetros por hora de su grado.
const airRain = l => {
  const d = a => Math.hypot(a.lat - l.lat, (a.lon - l.lon) * Math.cos(l.lat * Math.PI / 180)) * 111;
  const a = (air?.aeropuertos ?? []).filter(a => d(a) <= 15 && Date.now() - Date.parse(a.hora + ":00-03:00") < 60 * 6e4).sort((a, b) => d(a) - d(b))[0];
  return a?.lluvia > 0 ? a : null;
};
const nearest = list => list.filter(e => km(e) <= 100).sort((a, b) => km(a) - km(b))[0];

function showView() {
  if (!["hora", "dia", "tres", "semana"].includes(view)) view = "hora";
  document.querySelectorAll("#tabs button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v == view));
  $("v-chart").hidden = view != "hora" && view != "tres"; $("v-dia").hidden = view != "dia"; $("days").hidden = view != "tres" && view != "semana";
  if (!data) return;
  const list = view == "tres" ? hours : hours.slice(0, 24);
  $("rows").innerHTML = list.map((h, j) => `<tr><td>${j == 0 || h.t.slice(11, 13) == "00" ? h.t.slice(8, 10) + "/" + h.t.slice(5, 7) + " " : ""}${h.t.slice(11, 16)}</td><td>${n(h.v)}°</td><td>${n(h.p)} %</td><td>${h.mm == null ? "–" : mm(h.mm)} mm</td><td>${n(h.vto)} km/h</td></tr>`).join("");
  const D = data.daily, shown = view == "tres" ? days.slice(0, 3) : days, lo = Math.min(...shown.map(d => d.lo)), span = Math.max(...shown.map(d => d.hi)) - lo || 1;
  const st = smn && nearest(smn.estaciones.filter(e => e.dias.length));
  $("days").innerHTML = shown.map((d, k) => {
    const o = st?.dias.find(x => x.d == d.t);
    return `<div class="day"><span>${dayName(d, k)}</span>${svg(D.weather_code[d.j], 1)}<span class="r" title="Probabilidad de lluvia">${n(D.precipitation_probability_max[d.j])} %</span><b>${n(d.lo)}°</b><div class="track"><i style="left:${(d.lo - lo) / span * 100}%;width:${(d.hi - d.lo) / span * 100}%"></i></div><b>${n(d.hi)}°</b>${o ? `<small>Modelo del SMN${km(st) > 25 ? " en " + st.nombre : ""}: ${n(o.min)}° a ${n(o.max)}°, ${o.mm.toLocaleString("es-AR")} mm de lluvia</small>` : ""}</div>`;
  }).join("");
  dayAt = Math.min(dayAt, days.length - 1);
  $("dsel").innerHTML = days.map((d, k) => `<button type="button" data-k="${k}" aria-pressed="${k == dayAt}">${dayName(d, k)}</button>`).join("");
  const H = data.hourly, base = H.time.indexOf(days[dayAt].t + "T00:00");
  $("parts").innerHTML = ["Madrugada", "Mañana", "Tarde", "Noche"].map((name, q) => {
    const at = [...Array(6)].map((_, i) => base + q * 6 + i), take = k => at.map(i => H[k][i]).filter(v => v != null), t = take("temperature_2m"), p = at.map(i => H.precipitation_probability[i + 1]).filter(v => v != null), w = take(H.viento ? "viento" : "wind_speed_10m");
    if (!t.length) return "";
    return `<div>${svg(Math.max(...take("weather_code")), q == 1 || q == 2)}<b>${n(Math.min(...t))}° a ${n(Math.max(...t))}°</b>${name}<span>${wx(Math.max(...take("weather_code"))).t}</span><span>Lluvia ${H.prob6?.[base + q * 6 + 1] ?? (p.length ? n(Math.max(...p)) : "–")} %</span><span>Viento hasta ${n(Math.max(...w))} km/h</span></div>`;
  }).join("");
}
function showSmn() {
  const now = Date.now(), fresh = smn?.estaciones.filter(e => e.obs?.temp != null && now - Date.parse(e.obs.hora + ":00-03:00") < 3 * 36e5) || [], e = cur.zona == "Ciudad de Buenos Aires" && fresh.find(x => x.nombre == "Buenos Aires") || nearest(fresh);
  rain(e);
  $("medido").textContent = e ? `Medido por el SMN en ${e.nombre == "Buenos Aires" ? "el observatorio de Villa Ortúzar" : e.nombre}${km(e) > 25 ? `, a ${n(km(e))} km,` : ""} a las ${e.obs.hora.slice(11, 16)}: ${e.obs.temp.toLocaleString("es-AR")}°, ${e.obs.estado.toLowerCase()}.` : "";
  if (!e && inmet?.id == cur.id && now - inmet.at < 3 * 36e5) $("medido").textContent = `Medido por el INMET en ${inmet.nombre}, a ${inmet.km} km, a las ${inmet.hora}: ${inmet.temp.toLocaleString("es-AR")}°${inmet.mm > 0 ? `, con ${inmet.mm.toLocaleString("es-AR")} mm de lluvia en la última hora` : ""}.`;
  const v = Ajuste.visto(sat, cur.sat ?? cur.id, data.current.is_day);
  $("nubes").textContent = v ? `Cielo visto por satélite a las ${v.hora}: ${v.texto}. ${v.tipo ? `${v.tipo.nombre}${v.tipo.detalle ? `: ${v.tipo.detalle[0].toLowerCase()}${v.tipo.detalle.slice(1)}` : "."}` : ""} ${v.cambio}`.replace(/ +/g, " ").trim() : "";
}
// Aviso: solo lo que pasa ahora (rayos cerca o lluvia). Lo que viene se dice una sola vez, arriba, en headline().
function rain(e) {
  const ray = Rayos.cerca(cur), code = Ajuste.ahora(data.current.weather_code, Ajuste.visto(sat, cur.sat ?? cur.id, data.current.is_day), ray, hours[0]?.mm, measured(cur)), falling = ["lluvia", "nieve", "rayo"].includes(wx(code).k);
  const seen = e && km(e) <= 25 && Date.now() - Date.parse(e.obs.hora + ":00-03:00") < 1.5 * 36e5 && /lluvia|llovizna|tormenta|chaparr/i.test(e.obs.estado) && !/hora anterior/i.test(e.obs.estado);
  const cerca = ray?.edad < 45 && ray.n25 > 1;
  $("aviso").className = cerca || seen || falling ? "si" : "";
  $("aviso").textContent = cerca ? `Rayos a ${n(Math.max(1, ray.km))} km de ${cur.nombre} a las ${ray.hora}. Si escuchás truenos, entrá a un lugar cerrado.` : falling && hours[0]?.visto ? `${rainName(wx(code), hours[0])} en ${cur.nombre}, según el informe de ${airRain(cur).nombre} de las ${airRain(cur).hora.slice(11)}.` : seen ? `Llueve: el SMN lo midió en ${e.nombre} a las ${e.obs.hora.slice(11, 16)}.` : falling ? (stations().some(e => e.lat == cur.lat && e.lon == cur.lon && /la gente/.test(e.obs.estado)) ? `Llueve en ${cur.nombre}, según avisó la gente del lugar.` : `${rainName(wx(code), hours[0])} en ${cur.nombre}, según el pronóstico.`) : "";
}
// Viento que empuja el agua: del este al sur la hace subir; del oeste al norte, bajar.
function wind() {
  const run = (a, b) => { let k = 0; for (let i = 0; i < Math.min(48, hours.length); i++) { k = hours[i].w >= 30 && hours[i].d >= a && hours[i].d <= b ? k + 1 : 0; if (k == 6) return hours[i - 5].t; } };
  const up = run(90, 180), down = run(270, 360), at = t => `${t.slice(8, 10)}/${t.slice(5, 7)} a las ${t.slice(11, 16)}`;
  $("viento").textContent = up ? `Viento sostenido del sudeste desde el ${at(up)}: puede hacer crecer el río.` : down ? `Viento sostenido del noroeste desde el ${at(down)}: puede provocar una bajante.` : "";
}
function draw() {
  const box = $("chart"), W = box.clientWidth, long = view == "tres", list = long ? hours : hours.slice(0, 24); if (!W || !list.length) return;
  const L = 16, R = 16, x = j => L + j * (W - L - R) / Math.max(1, list.length - 1), v = list.map(h => h.v), lo = Math.min(...v), hi = Math.max(...v);
  const y = t => 150 - (t - lo) / (hi - lo || 1) * 100, bw = Math.max(2, (W - L - R) / list.length - (long ? 1 : 3)), step = W < 560 ? 4 : 2;
  const marks = [...new Set([v.indexOf(hi), v.indexOf(lo)])];
  box.innerHTML = `<svg role="img" aria-label="Temperatura entre ${n(lo)} y ${n(hi)} grados y probabilidad de lluvia de las próximas horas"><text x="0" y="14">Temperatura, °C</text>
<polyline fill="none" stroke="var(--temp)" stroke-width="2" stroke-linejoin="round" points="${list.map((h, j) => x(j) + "," + y(h.v)).join(" ")}"/>
${marks.map(j => `<circle cx="${x(j)}" cy="${y(v[j])}" r="5" fill="var(--temp)" stroke="var(--bg)" stroke-width="2"/><text class="v" text-anchor="middle" x="${Math.min(W - 16, Math.max(16, x(j)))}" y="${y(v[j]) + (v[j] == hi ? -12 : 22)}">${n(v[j])}°</text>`).join("")}
<text x="0" y="194">Probabilidad de lluvia, %</text>${list.map((h, j) => { const b = (h.p || 0) * .5; return `<rect x="${x(j) - bw / 2}" y="${258 - b}" width="${bw}" height="${b}" rx="${Math.min(3, b / 2)}" fill="var(--rain)"/>`; }).join("")}
<path stroke="var(--line)" d="M0 258.500H${W}"/>${list.map((h, j) => long ? (h.t.slice(11, 13) == "00" ? `<path stroke="var(--line)" d="M${x(j)} 30V258"/><text x="${Math.min(W - 40, x(j) + 3)}" y="278">${new Date(h.t + ":00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric" })}</text>` : "") : j % step ? "" : `<text x="${x(j)}" y="278" text-anchor="middle">${h.t.slice(11, 13)}</text>`).join("")}<path id="cross" stroke="var(--soft)" d=""/></svg><div id="tip" class="tip" hidden></div>`;
  box.onpointermove = box.onpointerdown = e => {
    const j = Math.max(0, Math.min(list.length - 1, Math.round((e.clientX - box.getBoundingClientRect().left - L) / (W - L - R) * (list.length - 1)))), h = list[j], tip = $("tip");
    $("cross").setAttribute("d", `M${x(j)} 34V258`); tip.hidden = false;
    tip.textContent = `${h.t.slice(11, 16)}: ${n(h.v)}°, lluvia ${n(h.p)} %`;
    tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(j) - tip.offsetWidth / 2)) + "px";
  };
  box.onpointerleave = () => { $("tip").hidden = true; $("cross").setAttribute("d", ""); };
}
// Lluvia por hora de las próximas 12: la altura es la cantidad y el color, el tipo; abajo va la probabilidad. Sin lluvia no se muestra.
const mm = v => v.toLocaleString("es-AR", { maximumFractionDigits: 1 });
// Grado de lluvia según los milímetros de cada hora: [desde, nombre, color]. Las tormentas tienen su propia escala.
const RAIN = [[0, "Llovizna", "var(--r1)"], [.5, "Lluvia débil", "var(--r2)"], [2, "Lluvia moderada", "var(--r3)"], [5, "Lluvia fuerte", "var(--r4)"], [10, "Lluvia muy fuerte", "var(--r5)"]];
const STORM = [[0, "Tormenta con poca lluvia", "var(--t1)"], [2, "Tormenta", "var(--t2)"], [10, "Tormenta con lluvia fuerte", "var(--t3)"]];
const grade = (list, v) => list.findLastIndex(x => (v ?? 0) >= x[0]);
function kind(h) {
  if (wx(h.c).k == "nieve") return h.mm >= .1 ? ["Nieve", "var(--nv)"] : null;
  const storm = h.c >= 95;
  if (!storm && !(amount(h) >= .1)) return null;
  if (h.g >= 75 || storm && amount(h) >= 15) return ["Temporal", "var(--t4)"];
  const list = storm ? STORM : RAIN;
  return list[grade(list, amount(h))].slice(1);
}
// Color de cada temperatura, en tramos de 2° (más anchos bajo -32°): [desde, color]. Es la escala que eligió Juan Pablo, con los rojos oscuros de la anterior por encima de 34°; los tramos de 3° a -6° no se veían en su imagen y están completados. También da el color del número.
const TEMPS = [[40, "#5a0a20"], [39, "#680b1e"], [38, "#760c1b"], [37, "#840e19"], [36, "#920f16"], [35, "#a01014"], [34, "#db4b42"], [32, "#e37949"], [30, "#e68b4a"], [28, "#eda84d"], [26, "#f3bf52"], [24, "#f6d75b"], [22, "#f4e65f"], [20, "#f5ee60"], [18, "#e2e9bd"], [16, "#c8d967"], [14, "#a2c96c"], [12, "#75b360"], [10, "#4e8c59"], [8, "#65957f"], [6, "#6dbb94"], [4, "#70b572"],
  [2, "#8fc99d"], [0, "#aedcc4"], [-2, "#c3e6e6"], [-4, "#b0daeb"], [-6, "#9bcbe9"], [-8, "#86bde6"], [-10, "#759fd1"], [-12, "#617bb8"], [-14, "#5562a8"], [-16, "#51559f"], [-18, "#6a549e"], [-20, "#7e569d"], [-22, "#8f569d"], [-24, "#a15aa0"], [-26, "#985099"], [-28, "#884594"], [-30, "#724183"], [-32, "#5a3e6e"], [-35, "#585584"], [-40, "#5a6992"], [-45, "#5a7b9e"], [-50, "#5f8cab"], [-55, "#5f9db6"], [-99, "#63abc1"]];
function warm(v) {
  const fill = TEMPS.find(t => v >= t[0])[1], [r, g, b] = [1, 3, 5].map(i => (parseInt(fill.slice(i, i + 2), 16) / 255) ** 2.2);
  return [fill, .2126 * r + .7152 * g + .0722 * b > .2 ? "#10253a" : "#fff"];
}
// Los dígitos van centrados: el signo menos y el de grados cuelgan a los costados, sin ocupar lugar.
function bigTemp(v) {
  const [, minus, digits] = /^([-−]?)(.*)$/.exec(v);
  $("temp").innerHTML = `<span>${minus && `<i class="menos">${minus}</i>`}${digits}<i>°</i></span>`;
}
// Anillo de la portada: una vuelta son 12 horas. Afuera, una barra por hora: el color es la intensidad y el largo, los milímetros.
// Adentro, la línea blanca de cada hora se llena según la probabilidad. Después, las horas, como en un reloj, y en el borde, la temperatura de cada una.
// En los anillos de lluvia y temperatura, el tramo de cada hora va desde su número hasta el de la siguiente.
// Rosa de los vientos: un tramo de 45 grados, justo por dentro del anillo de las horas, del lado de donde viene el viento. Va de blanco (calma) a negro (60 km/h o más). Con menos de 2 km/h no hay tramo.
const ROSA = { r: 145, w: 12 };
function rosa(w, arc) {
  const { r, w: ancho } = ROSA, pts = [["N", 180, 35], ["E", 325, 180], ["S", 180, 325], ["O", 35, 180]].map(([l, x, y]) => `<text x="${x}" y="${y}" dy=".36em">${l}</text>`).join("");
  const k = Math.min(1, (w?.v ?? 0) / 60), g = Math.round(255 * (1 - k)), d = w && arc(r, w.dir - 22.5, w.dir + 22.5);
  return `<circle cx="180" cy="180" r="145" fill="none" stroke="#fff" stroke-width="12" opacity=".08"/>${!w || w.v < 2 ? "" : `<g class="viento"><path d="${d}" stroke="${k < .5 ? "#0b1420" : "#fff"}" stroke-width="${ancho + 2}"/><path d="${d}" stroke="rgb(${g},${g},${g})" stroke-width="${ancho}"/></g>`}<g class="rosa" text-anchor="middle">${pts}</g>`;
}
function ring() {
  const list = hours.slice(0, 12), ok = list.length == 12 && list.every(h => h.mm != null), hh = j => list[j].t.slice(11, 13) + " h", wet = ok && list.some(kind);
  $("disc").classList.toggle("con-lluvia", wet);
  $("total").textContent = wet ? `${mm(list.reduce((s, h) => s + h.mm, 0))} mm en 12 h` : "";
  if (!ok) { $("anillo").innerHTML = $("vto").textContent = ""; return; }
  const at = (r, deg) => { const a = (deg - 90) * Math.PI / 180; return [180 + r * Math.cos(a), 180 + r * Math.sin(a)].map(v => v.toFixed(1)); };
  const arc = (r, a, b) => `M${at(r, a)}A${r} ${r} 0 0 1 ${at(r, b)}`, R = 108;
  const bars = list.map((h, j) => {
    const r = kind(h), out = R + (r ? 6 + 23 * Math.min(1, Math.sqrt(h.mm / 15)) : 8), a = j * 30 + 1.5, b = a + 27;
    return `<path d="${arc(out, a, b)}L${at(R, b)}A${R} ${R} 0 0 0 ${at(R, a)}Z" ${r ? `fill="${r[1]}" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"` : 'fill="#fff" opacity=".28"'}/><g fill="none" stroke="#fff" stroke-width="6"><path opacity=".25" d="${arc(99, a, b)}"/>${h.p > 0 ? `<path d="${arc(99, a, a + 27 * h.p / 100)}"/>` : ""}</g>`;
  }).join("");
  const heat = list.map((h, j) => {
    if (h.v == null) return "";
    const [fill, ink] = warm(Math.round(h.v)), [x, y] = at(192, j * 30 + 15);
    return `<path fill="none" stroke="${fill}" stroke-width="24" d="${arc(192, j * 30 + 1.5, j * 30 + 28.5)}"/><text class="t" fill="${ink}" text-anchor="middle" x="${x}" y="${y}" dy=".36em">${n(h.v)}°</text>`;
  }).join("");
  // Salida (amarilla) y puesta (celeste) del sol, en su minuto, dentro del anillo de las horas. Donde ese día el sol no sale o no se pone (Marambio), no hay línea.
  const D = data.daily, sun = D.sunrise.flatMap((up, i) => { const down = D.sunset[i], h = up && down ? (Date.parse(down) - Date.parse(up)) / 36e5 : 0; return h > .1 && h < 23.9 ? [["Sale el sol", up], ["Se pone el sol", down]] : []; })
    .map(([k, t]) => [k, t, (Date.parse(t) - Date.parse(list[0].t)) / 36e5]).filter(x => x[2] >= 0 && x[2] < 12);
  const rays = sun.map(x => `<path class="sol${x[0] == "Sale el sol" ? "" : " pone"}" d="M${at(153, x[2] * 30)}L${at(177, x[2] * 30)}"/>`).join("");
  const c = data.current, v = c.viento ?? c.wind_speed_10m, wind = v == null || c.wind_direction_10m == null ? null : { v: +n(v), dir: c.wind_direction_10m, de: ["norte","noreste","este","sudeste","sur","sudoeste","oeste","noroeste"][Math.round(c.wind_direction_10m / 45) % 8] };
  $("vto").textContent = wind ? `Viento ${wind.v} km/h` : "";
  $("anillo").innerHTML = `<title>Temperatura de las próximas 12 horas: ${list.map((h, j) => `${hh(j)}, ${n(h.v)}°`).join("; ")}. Lluvia de las próximas 12 horas: ${wet ? list.map((h, j) => kind(h) ? `${hh(j)}, ${kind(h)[0].toLowerCase()}, ${mm(h.mm)} mm, ${n(h.p)} %` : "").filter(Boolean).join("; ") : "sin lluvia prevista"}.${sun.map(x => ` ${x[0]} a las ${x[1].slice(11, 16)}.`).join("")}${wind ? ` Viento del ${wind.de}, ${wind.v} km/h.` : ""}</title>${heat}${bars}${rosa(wind, arc)}<circle cx="180" cy="180" r="165" fill="none" stroke="#fff" stroke-width="24" opacity=".16"/>${rays}<g id="aguja">${NEEDLE}</g><g class="hs" text-anchor="middle">${list.map((h, j) => { const [x, y] = at(165, j * 30); return `<text ${j ? "" : 'class="a" '}x="${x}" y="${y}" dy=".36em">${hh(j).slice(0, 2)}</text>`; }).join("")}</g>`;
  needle();
}
// Dibujo de la aguja, como la de un cuentavueltas: el resplandor, la cuña roja, la base negra y su filo metálico.
const NEEDLE = `<defs><linearGradient id="agR" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#ff3a22"/><stop offset=".42" stop-color="#ff5a38"/><stop offset=".5" stop-color="#ffc2a8"/><stop offset=".58" stop-color="#f02a16"/><stop offset="1" stop-color="#b3150c"/></linearGradient><linearGradient id="agN" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#4a5058"/><stop offset=".35" stop-color="#1a1d21"/><stop offset="1" stop-color="#050607"/></linearGradient></defs><path class="luz" d="M179 4H181L183.7 88H176.3Z"/><path fill="url(#agR)" d="M179 4.6Q180 3.4 181 4.6L183.7 88H176.3Z"/><path fill="url(#agN)" d="M175.7 82H184.3L185 97Q185 101 180 101Q175 101 175 97Z"/><path fill="#d5dade" d="M175.7 82H184.3L184.360 83.3H175.64Z"/>`;
// Aguja de la hora actual: sale del número de esta hora y llega al de la siguiente a medida que pasan los minutos.
function needle() {
  const g = $("aguja"), h = hours?.[0];
  if (g && h) g.setAttribute("transform", `rotate(${((Date.now() - Date.parse(h.t.slice(0, 13) + ":00:00-03:00")) / 12e4).toFixed(2)} 180 180)`);
}
function drawRain() {
  const list = hours.slice(0, 12), box = $("lluvia-c"), ok = list.length == 12 && list.every(h => h.mm != null) && list.reduce((s, h) => s + h.mm, 0) >= .1;
  $("lluvia").hidden = !ok;
  if (!ok) return;
  const total = list.reduce((s, h) => s + h.mm, 0), top = list.reduce((a, b) => b.mm > a.mm ? b : a), hh = t => t.slice(11, 13), end = t => String((+hh(t) + 1) % 24).padStart(2, "0");
  $("lluvia-t").textContent = `Se esperan ${mm(total)} mm en total${top.mm < 1 ? ", muy poca cantidad." : `. Lo más fuerte, entre las ${hh(top.t)} y las ${end(top.t)} h.`}`;
  const W = box.clientWidth;
  if (!W) return;
  const cw = W / list.length, bw = Math.min(56, cw - 4), max = Math.max(4, top.mm), x = j => cw * (j + .5), y = v => 128 - v / max * 100;
  box.innerHTML = `<svg role="img" aria-label="Lluvia por hora. ${$("lluvia-t").textContent}">${list.map((h, j) => { const b = 128 - y(h.mm), r = Math.min(4, b / 2, bw / 2), l = x(j) - bw / 2; return (h.mm >= .1 ? `<path fill="${kind(h)[1]}"${kind(h)[0] == "Nieve" ? ' stroke="var(--soft)"' : ""} d="M${l} 128v${r - b}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V128z"/><text class="v" x="${x(j)}" y="${y(h.mm) - 7}" text-anchor="middle">${mm(h.mm)}</text>` : "") + `<text x="${x(j)}" y="148" text-anchor="middle">${hh(h.t)}</text><text class="p" x="${x(j)}" y="168" text-anchor="middle">${n(h.p)}</text>`; }).join("")}<path stroke="var(--line)" d="M0 128.500H${W}"/></svg><div class="tip" hidden></div>`;
  const tip = box.lastChild;
  box.onpointermove = box.onpointerdown = e => {
    const j = Math.max(0, Math.min(list.length - 1, Math.floor((e.clientX - box.getBoundingClientRect().left) / cw))), h = list[j];
    tip.hidden = false; tip.textContent = `${hh(h.t)} a ${end(h.t)} h: ${h.mm >= .1 ? `${mm(h.mm)} mm, ${wx(h.c).k == "nieve" ? "nieve" : kind(h)[0].toLowerCase()}` : "sin lluvia apreciable"} (${n(h.p)} %)`;
    tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(j) - tip.offsetWidth / 2)) + "px";
  };
  box.onpointerleave = () => tip.hidden = true;
}
async function load() {
  const me = ++req, id = cur.id, key = "smp:" + id;
  try {
    const at = { latitude: cur.lat, longitude: cur.lon, forecast_days: 8 };
    const [d, others, own] = await Promise.all([api({ ...at, current: "temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m", hourly: "temperature_2m,precipitation,precipitation_probability,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m", daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset" }), api({ ...at, hourly: "precipitation,temperature_2m,wind_speed_10m", models: Ajuste.MODELOS }).catch(e => console.error(e)), fetch("datos/modelo.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).catch(() => null)]);
    if (me != req) return;
    d.daily = Object.fromEntries(Object.entries(d.daily).map(([k, a]) => [k, a.slice(0, 7)]));
    data = Ajuste.firme(d, others, own, cur.sat ?? cur.id); store.set(key, d); $("note").textContent = ""; render(); Alarmas.pronostico(data, others);
  } catch (e) {
    if (me != req) return;
    console.error(e); data = store.get(key);
    const ok = data && render();
    if (ok) Alarmas.pronostico(data);
    $("note").innerHTML = `<div class="in">${ok ? `Sin conexión con el servicio. Se muestra lo último guardado, del ${data.current.time.slice(8, 10)}/${data.current.time.slice(5, 7)} a las ${data.current.time.slice(11, 16)}.` : "No se pudo obtener el tiempo. Revisá la conexión; la app reintenta sola."}</div>`;
    if (!ok) { data = null; bigTemp("–"); $("sens").textContent = $("vto").textContent = $("total").textContent = ""; $("anillo").innerHTML = $("sky").innerHTML = ""; $("say").textContent = "Sin datos por ahora."; $("aviso").textContent = ""; }
  }
}
function drawZones(now) {
  $("zones").innerHTML = zones.map(z => `<div><h3>${z}</h3>${LOCALIDADES.map((l, i) => { const c = now?.[i]?.current, code = c && Ajuste.ahora(c.weather_code > 50 && c.weather_code < 58 && c.precipitation < .1 ? Ajuste.cielo(c.cloud_cover) : c.weather_code, Ajuste.visto(sat, l.id, c.is_day), Rayos.cerca(l), c.precipitation * 4, measured(l)); return l.zona != z ? "" : `<a href="${l.id}/" data-id="${l.id}"${l == cur ? ' aria-current="true"' : ""}><span>${l.nombre}</span>${c ? svg(code, c.is_day) : ""}<b>${c ? n(l == cur && data ? data.current.temperature_2m : Ajuste.actual(c, corr, smn, l, air)) + "°" : "–"}</b></a>`; }).join("")}</div>`).join("");
}
// "Tus lugares": hasta cuatro localidades elegidas, guardadas solo en el equipo, con el tiempo de ahora y lo que queda del día.
let suyas = [], suyasTick = 0;
const elegidas = () => (store.get("smp:lugares") || []).map(find).filter(Boolean).slice(0, 4);
async function loadTuyas() {
  const l = elegidas(); drawTuyas(); if (!l.length) return;
  suyasTick = Date.now();
  try {
    const at = { latitude: l.map(x => x.lat), longitude: l.map(x => x.lon), forecast_days: 2 };
    const [d, others, own] = await Promise.all([api({ ...at, current: "temperature_2m,is_day,weather_code,wind_speed_10m", hourly: "temperature_2m,precipitation,precipitation_probability,weather_code,cloud_cover,wind_speed_10m", daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" }), api({ ...at, hourly: "precipitation,temperature_2m,wind_speed_10m", models: Ajuste.MODELOS }).catch(e => console.error(e)), fetch("datos/modelo.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).catch(() => null)]);
    const o = [].concat(others ?? []);
    suyas = [].concat(d).map((x, k) => ({ id: l[k].id, d: Ajuste.firme(x, o[k], own, l[k].id) }));
  } catch (e) { console.error(e); suyasTick = 0; }
  drawTuyas();
}
function drawTuyas() {
  const l = elegidas(), box = $("tuyas"), falta = cur && cur != aqui && !l.includes(cur) && l.length < 4;
  $("tuyas-t").hidden = !l.length; box.hidden = !l.length && !falta;
  $("tuyas-l").innerHTML = l.map(p => {
    const s = suyas.find(x => x.id == p.id); let r = "<b>–</b>";
    if (s) {
      const d = Ajuste.satelital(Ajuste.observado(Ajuste.temperatura(structuredClone(s.d), corr, smn, p, air), stations(), p), sat, p.id), H = d.hourly, c = d.current, key = new Date().toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T").slice(0, 13);
      const h = H.time.map((t, k) => ({ t, h: +t.slice(11, 13), p: H.precipitation_probability[k + 1], p6: H.prob6?.[k + 1], p12: H.prob12?.[k + 1], c: H.weather_code[k + 1], mm: H.precipitation?.[k + 1] })).filter(x => x.t.slice(0, 13) >= key && x.t.slice(0, 10) == key.slice(0, 10)), ll = h.length ? Ajuste.lluviaHoy(h).p : 0, j = Math.max(0, d.daily.time.indexOf(key.slice(0, 10)));
      const code = Ajuste.ahora(c.weather_code, Ajuste.visto(sat, p.id, c.is_day), Rayos.cerca(p), h[0]?.mm, measured(p));
      r = `${svg(code, c.is_day)}<b>${n(p == cur && data ? data.current.temperature_2m : c.temperature_2m)}°</b><small>${n(d.daily.temperature_2m_min[j])}° a ${n(d.daily.temperature_2m_max[j])}°${ll >= 20 ? `<br>Lluvia: ${n(ll)} %` : ""}</small>`;
    }
    return `<li><a href="${p.id}/" data-id="${p.id}"${p == cur ? ' aria-current="true"' : ""}><span>${p.nombre}</span>${r}</a><button type="button" data-x="${p.id}" aria-label="Sacar ${p.nombre} de tus lugares">×</button></li>`;
  }).join("");
  $("tuyas-mas").hidden = !falta; if (falta) $("tuyas-mas").textContent = `Agregar ${cur.nombre} a tus lugares`;
}
$("tuyas-mas").onclick = () => { store.set("smp:lugares", [...elegidas().map(x => x.id), cur.id]); loadTuyas(); };
$("tuyas-l").onclick = e => {
  const x = e.target.closest("[data-x]"), a = e.target.closest("a");
  if (x) { store.set("smp:lugares", elegidas().map(l => l.id).filter(id => id != x.dataset.x)); drawTuyas(); $("tuyas-mas").focus(); }
  else if (a && !(e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); visit(a.dataset.id); }
};
let now, corr, zoneTick = 0;
// Una consulta por localidad: se repite cada media hora para no agotar el límite diario de Open-Meteo.
// El listado pide el tiempo de todas las localidades: solo cuando se lo está por ver, para no gastar el límite diario de Open-Meteo.
let zonesSeen = false;
async function loadZones() {
  if (!zonesSeen) return;
  zoneTick = Date.now();
  try { const r = await api({ latitude: LOCALIDADES.map(l => l.lat), longitude: LOCALIDADES.map(l => l.lon), current: "temperature_2m,weather_code,is_day,precipitation,cloud_cover" }); now = [].concat(r); }
  catch (e) { console.error(e); zoneTick = 0; }
  drawZones(now);
}
// Cada localidad tiene su dirección, /SMP/tigre/, para que al compartirla se vea su portada. Las viejas, /SMP/#tigre, siguen andando.
const ROOT = new URL(document.baseURI).pathname;
function visit(id) {
  if (id == "aqui") { locate(); return; }
  if (id == cur?.id) return;
  try { history.pushState(null, "", ROOT + id + "/"); } catch { location.hash = id; return; }
  go();
}
function go(first) {
  const inPath = location.pathname.startsWith(ROOT) && find(location.pathname.slice(ROOT.length).split("/")[0]), next = find(location.hash.slice(1)) || inPath || (history.state == "aqui" && aqui) || (first && find(store.get("smp:ultima"))) || cur || LOCALIDADES[0];
  if (inPath != next || location.hash || location.search) try { history.replaceState(next == aqui ? "aqui" : null, "", ROOT + (next == aqui ? "" : next.id + "/")); } catch {}
  if (next == cur) return;
  cur = next; data = null; hours = [];
  store.set("smp:ultima", cur.id); $("loc").value = cur.id; document.title = `${cur.titulo || cur.nombre}: SMP`;
  $("place").textContent = cur.titulo || cur.nombre; bigTemp("–"); $("sens").textContent = $("vto").textContent = $("total").textContent = ""; $("anillo").innerHTML = $("sky").innerHTML = ""; $("say").textContent = "Buscando el tiempo…"; $("meta").textContent = ""; $("main").hidden = true;
  $("aviso").textContent = ""; $("aviso").className = "";
  const br = cur.zona == "Brasil";
  $("oficial").href = br ? "https://portal.inmet.gov.br/" : "https://www.smn.gob.ar/alertas";
  $("oficial").textContent = br ? "Instituto Nacional de Meteorología de Brasil (INMET)" : "Servicio Meteorológico Nacional";
  $("links").innerHTML = [["Ventusky", `https://www.ventusky.com/?p=${cur.lat};${cur.lon};9&l=radar`], ["Windguru", "https://www.windguru.cz/"], ["AccuWeather", "https://www.accuweather.com/"], ...(br ? [] : [["Radar del SMN", "https://www.smn.gob.ar/radar"]])].map(l => `<a href="${l[1]}">${l[0]}</a>`).join("");
  drawZones(now); drawTuyas(); load(); loadInmet(); Rio.go(cur); Caida.refresh(cur); Mareas.go(cur); Rayos.go(cur); Alarmas.go(cur); Avisos.go(cur); Vecinos.go(cur); Luna.go(cur); Sismos.go(cur); Camaras.go(cur); ventusky(); if (!first) scrollTo(0, 0);
}
// Ubicación del celular. Se redondea a 0,01 grados (cerca de 1 km) antes de usarla y se guarda solo en el equipo.
function setHere({ lat, lon }) {
  const d = l => Math.hypot(l.lat - lat, (l.lon - lon) * Math.cos(lat * Math.PI / 180)) * 111, near = LOCALIDADES.reduce((a, b) => d(b) < d(a) ? b : a), k = d(near);
  aqui = { id: "aqui", nombre: "tu ubicación", titulo: k < 12 ? `Tu ubicación, cerca de ${near.nombre}` : k < 150 ? `Tu ubicación, a ${n(k)} km de ${near.nombre}` : "Tu ubicación", zona: k < 150 ? near.zona : "", lat, lon, sat: k < 12 ? near.id : "", cerca: k < 12 ? near : null };
}
function locate(silent) {
  const say = t => { $("note").innerHTML = t && `<div class="in">${t}</div>`; };
  if (!silent) say("Buscando tu ubicación…");
  navigator.geolocation.getCurrentPosition(({ coords: c }) => {
    if (silent && cur != aqui) return;
    const p = { lat: +c.latitude.toFixed(2), lon: +c.longitude.toFixed(2) }, same = aqui && aqui.lat == p.lat && aqui.lon == p.lon;
    say("");
    if (same && cur == aqui) return;
    if (!same) { setHere(p); store.set("smp:gps", p); store.set("smp:aqui", null); }
    try { history[silent ? "replaceState" : "pushState"]("aqui", "", ROOT); } catch {}
    go(silent);
  }, e => {
    console.warn(e.message); if (silent) return;
    $("loc").value = cur.id;
    say(e.code == 1 ? "SMP no tiene permiso para usar tu ubicación. Podés darlo en los ajustes del navegador o elegir una localidad del listado." : "No se pudo obtener tu ubicación. Probá de nuevo o elegí una localidad del listado.");
  }, { maximumAge: 5 * 60e3, timeout: 15000 });
}
// Dirección del servicio en vivo (cloudflare/worker.js), sin barra final. Si está vacía o falla, se usan los archivos publicados.
const LIVE = "https://smp-aeropuertos.juanpablonegroarq.workers.dev";
async function loadAir() {
  for (const url of [LIVE, "datos/aeropuertos.json"]) if (url) try {
    const r = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw Error("HTTP " + r.status);
    air = await r.json();
    return;
  } catch (e) { console.error(e); }
}
async function loadSmn() {
  await loadAir();
  try { const r = await fetch("datos/correccion.json", { cache: "no-cache" }); if (r.ok) corr = await r.json(); } catch (e) { console.error(e); }
  try { const r = await fetch("datos/smn.json", { cache: "no-cache" }); if (!r.ok) throw Error("HTTP " + r.status); smn = await r.json(); } catch (e) { console.error(e); return; }
  // Con el servicio en vivo, la medición de cada hora llega sin esperar la próxima actualización de GitHub.
  if (LIVE) try {
    const r = await fetch(LIVE + "/smn", { cache: "no-cache", signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw Error("HTTP " + r.status);
    const { obs } = await r.json();
    for (const e of smn.estaciones) { const o = obs[e.nombre] ?? obs[`${e.nombre} Airport (Islas Malvinas)`] ?? obs[e.nombre.replace("de los", "De Los")]; if (o && !(e.obs?.hora >= o.hora)) e.obs = o; }
  } catch (e) { console.error(e); }
  if (data) render();
  drawZones(now); drawTuyas();
}
// Nubes que ve el satélite GOES-19 sobre cada localidad.
async function loadSat() {
  const rays = Promise.all([Rayos.refresh(), Alarmas.refresh(), Sismos.refresh()]);
  try { const r = await fetch("datos/satelite.json", { cache: "no-cache" }); if (!r.ok) throw Error("HTTP " + r.status); sat = await r.json(); } catch (e) { console.error(e); }
  await rays;
  if (data) render();
  drawZones(now); drawTuyas();
}
// Brasil: última medición de la estación automática del INMET más cercana al municipio. Las horas vienen en UTC.
async function loadInmet() {
  const p = cur;
  if (!p.ibge) return;
  try {
    const r = await fetch("https://apiprevmet3.inmet.gov.br/estacao/proxima/" + p.ibge, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw Error("HTTP " + r.status);
    const { estacao: e, dados: d } = await r.json(), h = String(d.HR_MEDICAO).padStart(4, "0"), at = Date.parse(`${d.DT_MEDICAO}T${h.slice(0, 2)}:${h.slice(2)}:00Z`), temp = parseFloat(d.TEM_INS);
    if (!isFinite(at) || !(temp > -30 && temp < 55)) return;
    const mm = parseFloat(d.CHUVA);
    inmet = { id: p.id, at, temp, mm: mm < 300 ? mm : 0, km: Math.round(e.DISTANCIA_EM_KM), nombre: e.NOME.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()), hora: new Date(at).toLocaleTimeString("es-AR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }) };
  } catch (e) { console.error(e); return; }
  if (data && cur == p) showSmn();
}
function ventusky() {
  const at = `${cur.lat};${cur.lon}`;
  $("vf").innerHTML = `<iframe title="Radar de lluvia de Ventusky" loading="lazy" src="https://embed.ventusky.com/?p=${at};8&l=radar&pin=${at};dot;${encodeURIComponent(cur.nombre)}"></iframe>`;
}
$("tabs").onclick = e => { const v = e.target.dataset.v; if (!v) return; view = v; store.set("smp:vista", v); showView(); draw(); };
$("dsel").onclick = e => { const k = e.target.dataset.k; if (k == null) return; dayAt = +k; showView(); $("dsel").children[k].focus(); };
$("loc").onchange = e => visit(e.target.value);
$("zones").onclick = e => { const a = e.target.closest("a"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); visit(a.dataset.id); };
addEventListener("hashchange", () => go());
addEventListener("popstate", () => go());
// Menú para compartir: el texto lleva el tiempo de la localidad elegida y su enlace. La hora en el enlace evita que WhatsApp repita una portada vieja.
// Desde "Mi ubicación" se comparte la localidad más cercana, nunca la posición.
const shared = () => { const p = cur == aqui ? aqui.cerca : cur, name = p?.nombre || "SMP"; return { url: new URL(`${p ? p.id + "/" : ""}?h=${new Date().toLocaleString("sv-SE", { timeZone: TZ }).replace(/\D/g, "").slice(4, 10)}`, document.baseURI).href, text: data ? `${name}, ${data.current.time.slice(11, 16)} h: ${n(data.current.temperature_2m)}°. ${$("say").textContent}` : `El tiempo en ${name}` }; };
function menu(open) {
  $("smenu").hidden = !open; $("share").setAttribute("aria-expanded", open);
  if (!open) return;
  const { url, text } = shared();
  $("s-wa").href = "https://wa.me/?text=" + encodeURIComponent(text + "\n" + url);
  $("s-copy").textContent = "Copiar enlace"; $("s-more").hidden = !navigator.share; $("s-wa").focus();
}
$("share").onclick = () => menu($("smenu").hidden);
$("s-wa").onclick = () => setTimeout(() => menu(false));
$("s-copy").onclick = async () => {
  const { url, text } = shared();
  try { await navigator.clipboard.writeText(text + "\n" + url); $("s-copy").textContent = "Copiado"; } catch { $("s-copy").textContent = "No se pudo copiar"; }
  setTimeout(() => menu(false), 1200);
};
$("s-more").onclick = () => { menu(false); navigator.share({ title: "SMP", ...shared() }).catch(() => {}); };
document.addEventListener("click", e => { if (!$("sbox").contains(e.target)) menu(false); });
document.addEventListener("keydown", e => { if (e.key == "Escape" && !$("smenu").hidden) { menu(false); $("share").focus(); } });
const refresh = () => { tick = Date.now(); if (cur == aqui) locate(true); load(); if (tick - zoneTick > 29 * 60e3) loadZones(); if (tick - suyasTick > 29 * 60e3) loadTuyas(); loadSmn(); loadSat(); loadInmet(); Vecinos.refresh(); Casa.refresh(); Caida.refresh(); Rio.refresh(); Mareas.refresh(); Luna.refresh(); Camaras.refresh(); };
const ro = new ResizeObserver(() => { draw(); drawRain(); }); ro.observe($("chart")); ro.observe($("lluvia-c"));
new IntersectionObserver((e, o) => { if (e.some(x => x.isIntersecting)) { o.disconnect(); zonesSeen = true; loadZones(); } }, { rootMargin: "600px" }).observe($("zones"));
const gps = navigator.geolocation && store.get("smp:gps"); if (gps) setHere(gps);
showView(); go(true); if (cur == aqui) locate(true); drawZones(); loadTuyas(); loadSmn(); loadSat(); Vecinos.alCambiar(() => { if (data) render(); }); Vecinos.refresh(); Casa.refresh(); Camaras.refresh(); Rio.refresh(); tick = Date.now();
setInterval(() => { if (!document.hidden) refresh(); }, 10 * 60e3);
// Al cambiar la hora, el anillo se corre sin esperar la próxima actualización.
let shownHour = new Date().getHours();
setInterval(() => { const h = new Date().getHours(); if (document.hidden || !data) return; if (h != shownHour) { shownHour = h; render(); } else needle(); }, 15e3);
// Al volver a la app, los textos se rehacen enseguida con la hora actual: si no, hasta que llega el pronóstico nuevo se leen los de cuando se dejó abierta.
document.addEventListener("visibilitychange", () => { if (document.hidden || Date.now() - tick <= 10 * 60e3) return; if (data) { shownHour = new Date().getHours(); render(); } refresh(); });
addEventListener("online", refresh);
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(console.error);
}
