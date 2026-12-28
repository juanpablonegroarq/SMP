// Arma datos/avisos.json: las alertas del SMN y las crecientes vigentes para cada localidad, ya redactadas. El servicio de Cloudflare las manda a los celulares.
// Uso: node scripts/avisos.mjs _site
import fs from "node:fs";
import path from "node:path";
const site = process.argv[2], leer = f => { try { return JSON.parse(fs.readFileSync(path.join(site, "datos", f), "utf8")); } catch { return null; } };
globalThis.document = { getElementById: () => ({}) };
const cargar = (f, x) => new Function(fs.readFileSync(path.join(site, f), "utf8") + ";return " + x)();
const { LOCALIDADES, JUNTO_AL_RIO } = cargar("localidades.js", "{ LOCALIDADES, JUNTO_AL_RIO }"), Alarmas = cargar("alarmas.js", "Alarmas");
const now = Date.now(), H = 36e5, avisos = [];

const alertas = leer("alertas.json"), rio = leer("rio.json");
if (alertas && now - Date.parse(alertas.actualizado) < 3 * H) {
  Alarmas.usar(alertas);
  for (const p of LOCALIDADES) for (const a of Alarmas.oficiales(p, now)) avisos.push({ loc: p.id, tipo: a.tipo + (a.corto ? "!" : ""), nivel: a.nivel, titulo: `${Alarmas.titulo(a)} en ${p.nombre}`, texto: `${Alarmas.cuando(a.franjas[0], now)}. Fuente: SMN.` });
}

// Crecientes: la altura medida o la prevista en los próximos 3 días llega al nivel de alerta.
const ms = t => Date.parse(t + "-03:00"), m = v => v.toFixed(2).replace(".", ","), lejos = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * .82);
const dia = t => new Date(t + "Z").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", timeZone: "UTC" }).replace(",", "");
if (rio) for (const p of LOCALIDADES.filter(p => JUNTO_AL_RIO.includes(p.id))) {
  // La escala más cercana, como en la app. Si es de un río con marea y no tiene pronóstico, otra del mismo río que sí lo tenga.
  const orden = rio.escalas.slice().sort((a, b) => lejos(a, p) - lejos(b, p)), c = orden[0];
  const e = !c?.rio || lejos(c, p) >= .27 ? rio.escalas.find(x => x.nombre == "San Fernando") : c.marea ? orden.find(x => x.rio == c.rio && x.prono?.length) || c : c;
  if (!e) continue;
  const o = e.obs.at(-1), medida = o && now - ms(o[0]) < (e.rio && !e.marea ? 7 * 24 : 4) * H ? o : null, vale = e.emitido && now - ms(e.emitido) < (e.rio && !e.marea ? 9 * 24 : 36) * H;
  const alto = vale && (e.prono || []).filter(x => ms(x[0]) >= now && ms(x[0]) <= now + 72 * H).reduce((a, b) => !a || b[1] > a[1] ? b : a, null);
  const top = medida && !(alto && alto[1] > medida[1]) ? medida : alto;
  if (!top || top[1] < e.alerta) continue;
  // Si la medición ya llegó a ese nivel, "está"; si no, "llegaría".
  const nivel = top[1] >= e.evacuacion ? 2 : 1, tope = nivel == 2 ? e.evacuacion : e.alerta, cual = nivel == 2 ? "evacuación" : "alerta", ya = medida && medida[1] >= tope;
  const cuando = x => dia(x[0]) + (e.rio && !e.marea ? "" : ` a las ${x[0].slice(11, 16)}`);
  avisos.push({ loc: p.id, tipo: "creciente", nivel, titulo: `Creciente: el río ${ya ? "está en el" : "llegaría al"} nivel de ${cual}`,
    texto: `${e.rio ? `El río ${e.rio}` : "El río"} en ${e.nombre} ${[ya && `mide ${m(medida[1])} m (${cuando(medida)})`, top != medida && `llegaría a ${m(top[1])} m el ${cuando(top)}`].filter(Boolean).join(" y ")}. El nivel de ${cual} es ${m(tope)} m. Fuente: INA.` });
}
fs.writeFileSync(path.join(site, "datos", "avisos.json"), JSON.stringify({ actualizado: new Date(now - 3 * H).toISOString().slice(0, 16) + "-03:00", avisos }));
console.log(avisos.length, "avisos vigentes");
