// Guarda lo que SMP pronostica para mañana y, cuando el día termina, lo compara con lo que midió el SMN.
// El historial viaja con el sitio: cada publicación lo toma de la anterior, le suma lo nuevo y lo vuelve a publicar.
// Uso: node scripts/aciertos.mjs _site (después de las portadas, que dejan el pronóstico de todas las localidades)
import fs from "node:fs";
import path from "node:path";
await import("../ajuste.js");
const site = process.argv[2], URL_SITIO = process.env.SITIO || "https://juanpablonegroarq.github.io/SMP/", ARCHIVO = "datos/aciertos.json", H = 36e5;
const now = Number(process.env.AHORA) || Date.now(), local = ms => new Date(ms - 3 * H).toISOString(), hoy = local(now).slice(0, 10), manana = local(now + 24 * H).slice(0, 10), hora = +local(now).slice(11, 13);
const leer = f => { try { return JSON.parse(fs.readFileSync(path.join(site, "datos", f))); } catch { return null; } };
const LUGARES = new Function(fs.readFileSync(path.join(site, "localidades.js"), "utf8") + ";return LOCALIDADES")().filter(l => l.lon < -53 || l.lat < -40);
const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111;
const CERCA = 12;

// Si el historial existe pero no se puede bajar, se corta la publicación: publicar sin él lo borraría.
async function historial() {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`${URL_SITIO}${ARCHIVO}?x=${now}`, { signal: AbortSignal.timeout(15000) });
      if (r.status == 404) return { pron: {}, medido: {}, horas: {}, dias: {} };
      if (!r.ok) throw Error("HTTP " + r.status);
      return await r.json();
    } catch (e) { if (i == 5) throw e; await new Promise(r => setTimeout(r, 4000 * i)); }
  }
}
const h = await historial();

// 1. Lo que SMP dice para mañana, tomado una vez por día, entre las 8 y las 13 h. Es lo mismo que muestra la app.
try {
  const todos = leer("pronostico.json") ?? [], smn = leer("smn.json"), air = leer("aeropuertos.json"), corr = leer("correccion.json"), modelo = leer("modelo.json"), sat = leer("satelite.json"), est = Ajuste.estaciones(smn, air);
  if (hora >= 8 && hora < 13 && !h.pron[manana]) {
    const p = {}, crudo = {}, tres = (d, i) => [d.temperature_2m_min[i], d.temperature_2m_max[i]].map(x => Math.round(x * 10) / 10).concat(Math.round(d.precipitation_probability_max[i]));
    for (const f of todos) {
      const l = LUGARES.find(x => x.id == f.lugar); if (!l || !f.otros) continue;
      const d = Ajuste.satelital(Ajuste.observado(Ajuste.temperatura(Ajuste.firme(structuredClone(f), f.otros, modelo, l.id), corr, smn, l, air), est, l, now), sat, l.id, now), i = d.daily.time.indexOf(manana);
      if (i > 0) { p[l.id] = tres(d.daily, i); crudo[l.id] = tres(f.daily, f.daily.time.indexOf(manana)); }
    }
    if (Object.keys(p).length > 50) { h.pron[manana] = p; (h.crudo ??= {})[manana] = crudo; }
  }
  // 2. Las horas con informe de una estación cercana, y en cuáles llovió. Cada número lleva un bit por hora.
  for (const l of LUGARES) for (const e of est) {
    if (km(l, e) > CERCA || now - Date.parse(e.obs.hora + ":00-03:00") > 5 * H) continue;
    const [f, t] = e.obs.hora.split("T"), v = ((h.horas[f] ??= {})[l.id] ??= [0, 0]), bit = 1 << +t.slice(0, 2);
    v[0] |= bit; if (Ajuste.llueve(e.obs.estado)) v[1] |= bit;
  }
} catch (e) { console.warn("Aciertos, pronóstico:", e.message); }

// 3. La mínima y la máxima oficiales del SMN, que salen al día siguiente.
try {
  const { inflateRawSync } = await import("node:zlib");
  const zip = async dato => {
    const r = await fetch("https://ssl.smn.gob.ar/dpd/zipopendata.php?dato=" + dato, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw Error(dato + " HTTP " + r.status);
    const b = Buffer.from(await r.arrayBuffer()), fin = b.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
    if (fin < 0) throw Error(dato + ": no es un zip");
    const c = b.readUInt32LE(fin + 16), largo = b.readUInt32LE(c + 20), o = b.readUInt32LE(c + 42), ini = o + 30 + b.readUInt16LE(o + 26) + b.readUInt16LE(o + 28), x = b.subarray(ini, ini + largo);
    return (b.readUInt16LE(c + 10) ? inflateRawSync(x) : x).toString("latin1").split(/\r?\n/);
  };
  const [temp, lista] = await Promise.all([zip("regtemp"), zip("estaciones")]);
  const donde = {};
  // Nombre, provincia, latitud en grados y minutos, longitud en grados y minutos.
  for (const r of lista) { const m = r.match(/^(.{31}).*?\s(-?\d+)\s+(\d+)\s+(-?\d+)\s+(\d+)\s/); if (m) donde[m[1].trim()] = { lat: +m[2] - m[3] / 60, lon: +m[4] - m[5] / 60 }; }
  const dias = {};
  for (const r of temp) { const m = r.match(/^(\d\d)(\d\d)(\d{4})\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(\S.*)$/), e = m && donde[m[6].trim()]; const f = m && `${m[3]}-${m[2]}-${m[1]}`; if (e && f >= local(now - 3 * 24 * H).slice(0, 10)) (dias[f] ??= []).push({ ...e, max: +m[4], min: +m[5] }); }
  for (const f in dias) {
    const p = h.medido[f] = {};
    for (const l of LUGARES) { const e = dias[f].filter(e => km(l, e) <= CERCA).sort((a, b) => km(l, a) - km(l, b))[0]; if (e) p[l.id] = [e.min, e.max]; }
  }
} catch (e) { console.warn("Aciertos, SMN:", e.message); }

// 4. Los días terminados que tienen pronóstico y medición. Lluvia: 1 si alguna hora la informó, 0 si hubo al menos 16 horas con informe y ninguna con lluvia.
// Cada localidad: lo que dijo SMP (mínima, máxima, probabilidad de lluvia), lo medido (mínima, máxima, lluvia) y dos referencias:
// el mismo pronóstico sin las correcciones de SMP y lo medido el día anterior ("mañana será igual que hoy").
const llovio = (f, id) => { const [n, ll] = h.horas[f]?.[id] ?? [0, 0]; return ll ? 1 : n.toString(2).replaceAll("0", "").length >= 16 ? 0 : null; };
for (const f in h.medido) if (f < hoy && h.pron[f]) {
  const d = {}, antes = new Date(Date.parse(f) - 24 * H).toISOString().slice(0, 10);
  for (const id in h.medido[f]) if (h.pron[f][id])
    d[id] = [...h.pron[f][id], ...h.medido[f][id], llovio(f, id), ...(h.crudo?.[f]?.[id] ?? [null, null, null]), ...(h.medido[antes]?.[id] ?? [null, null]), llovio(antes, id)];
  h.dias[f] = d;
}
// 5. El río en San Fernando: la mínima y la máxima que da el INA para mañana y pasado, tomadas una vez por día, y las medidas. Sirve para saber si anticipa bien crecientes y bajantes.
try {
  const e = leer("rio.json")?.escalas.find(x => x.nombre == "San Fernando"), R = h.rio ??= {}, ayer = local(now - 24 * H).slice(0, 10), ex = l => [Math.min(...l.map(x => x[1])), Math.max(...l.map(x => x[1]))].map(x => Math.round(x * 100) / 100);
  if (e?.emitido && hora >= 8 && hora < 13 && now - Date.parse(e.emitido + "-03:00") < 36 * H) for (const n of [1, 2]) {
    const f = local(now + n * 24 * H).slice(0, 10), l = (e.prono ?? []).filter(x => x[0].startsWith(f));
    if (l.length >= 22) (R[f] ??= {})["p" + n] ??= ex(l);
  }
  const o = (e?.obs ?? []).filter(x => x[0].startsWith(ayer));
  if (new Set(o.map(x => x[0].slice(11, 13))).size >= 20) (R[ayer] ??= {}).m = ex(o);
} catch (e) { console.warn("Aciertos, río:", e.message); }
const borrar = (o, n) => { for (const f in o) if (f < local(now - n * 24 * H).slice(0, 10)) delete o[f]; };
borrar(h.pron, 3); borrar(h.crudo ?? {}, 3); borrar(h.medido, 4); borrar(h.horas, 4); // Un día más, para tener el anterior.
borrar(h.dias, 60); borrar(h.rio ?? {}, 400);
fs.writeFileSync(path.join(site, ARCHIVO), JSON.stringify(h));
console.log(`Aciertos: ${Object.keys(h.dias).length} días comparados, pronóstico para ${Object.keys(h.pron).join(", ") || "ninguno"}, ${Object.keys(h.medido[Object.keys(h.medido).sort().at(-1)] ?? {}).length} localidades con medición.`);
