// Arma datos/avisos.json: las alertas del SMN y las crecientes y bajantes vigentes para cada localidad, ya redactadas. El servicio de Cloudflare las manda a los celulares.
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
  for (const p of LOCALIDADES) for (const a of Alarmas.oficiales(p, now)) avisos.push({ loc: p.id, tipo: a.tipo + (a.corto ? "!" : ""), nivel: a.nivel, titulo: `${Alarmas.titulo(a)} en ${p.nombre.replace(/^Centro/, "el Centro")}`, texto: `${Alarmas.cuando(a.franjas[0], now)}. Fuente: SMN.` });
}

// Crecientes: la altura medida o la prevista en los próximos 3 días llega al nivel de alerta.
const ms = t => Date.parse(t + "-03:00"), m = v => v.toFixed(2).replace(".", ","), lejos = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * .82);
const dia = t => new Date(t + "Z").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", timeZone: "UTC" }).replace(",", "");
if (rio) for (const p of LOCALIDADES.filter(p => JUNTO_AL_RIO.includes(p.id))) {
  // La escala más cercana, como en la app. Si es de un río con marea y no tiene pronóstico, otra del mismo río que sí lo tenga.
  const orden = rio.escalas.slice().sort((a, b) => lejos(a, p) - lejos(b, p)), c = orden[0];
  const e = !c?.rio || lejos(c, p) >= .27 ? rio.escalas.find(x => x.nombre == "San Fernando") : c.marea ? orden.find(x => x.rio == c.rio && x.prono?.length) || c : c;
  if (!e || !e.rio && lejos(e, p) > .8) continue; // San Fernando vale solo para la costa del Río de la Plata.
  const o = e.obs.at(-1), medida = o && now - ms(o[0]) < (e.rio && !e.marea ? 7 * 24 : 4) * H ? o : null, vale = e.emitido && now - ms(e.emitido) < (e.rio && !e.marea ? 9 * 24 : 36) * H;
  const alto = vale && (e.prono || []).filter(x => ms(x[0]) >= now && ms(x[0]) <= now + 72 * H).reduce((a, b) => !a || b[1] > a[1] ? b : a, null);
  // Bajantes del Río de la Plata: la altura en San Fernando llega al cero de la escala. El nivel de aguas bajas (0,33 m) se alcanza unas 80 veces por año, y avisarlo siempre cansaría.
  // Medido de 2023 a 2026: el cero o menos, unos 12 episodios por año; 20 cm por debajo del cero, 2 o 3.
  if (!e.rio) {
    const u = e.obs.slice(-2), baja = medida && u.length == 2 && u.every(x => x[1] <= 0) ? medida : null; // Dos mediciones seguidas, por si una falla.
    const bajo = vale && (e.prono || []).filter(x => ms(x[0]) >= now && ms(x[0]) <= now + 72 * H).reduce((a, b) => !a || b[1] < a[1] ? b : a, null);
    const min = baja && !(bajo && bajo[1] < baja[1]) ? baja : bajo;
    if (min && Math.round(min[1] * 100) <= 0) {
      const nivel = min[1] <= -.2 ? 2 : 1, alt = v => `${m(Math.round(v * 100) / 100 || 0).replace("-", "−")} m`, dh = x => `${dia(x[0])} a ${+x[0].slice(11, 13) == 1 ? "la" : "las"} ${x[0].slice(11, 16)}`;
      avisos.push({ loc: p.id, tipo: "bajante", nivel, titulo: `Bajante${nivel == 2 ? " importante" : ""}: el río ${baja ? "está" : "estaría"} muy bajo`,
        texto: `El río en ${e.nombre} ${[baja && `mide ${alt(baja[1])} (${dh(baja)})`, min != baja && `bajaría a ${alt(min[1])} el ${dh(min)}`].filter(Boolean).join(" y ")}. Se considera aguas bajas desde ${m(e.bajas)} m. Fuente: INA.` });
    }
  }
  const top = medida && !(alto && alto[1] > medida[1]) ? medida : alto;
  if (!top || top[1] < e.alerta) continue;
  // Si la medición ya llegó a ese nivel, "está"; si no, "llegaría".
  const nivel = top[1] >= e.evacuacion ? 2 : 1, tope = nivel == 2 ? e.evacuacion : e.alerta, cual = nivel == 2 ? "evacuación" : "alerta", ya = medida && medida[1] >= tope;
  const cuando = x => dia(x[0]) + (e.rio && !e.marea ? "" : ` a las ${x[0].slice(11, 16)}`);
  avisos.push({ loc: p.id, tipo: "creciente", nivel, titulo: `Creciente: el río ${ya ? "está en el" : "llegaría al"} nivel de ${cual}`,
    texto: `${e.rio ? `El río ${e.rio}` : "El río"} en ${e.nombre} ${[ya && `mide ${m(medida[1])} m (${cuando(medida)})`, top != medida && `llegaría a ${m(top[1])} m el ${cuando(top)}`].filter(Boolean).join(" y ")}. El nivel de ${cual} es ${m(tope)} m. Fuente: INA.` });
}

// Calor y frío extremos calculados por SMP, si el SMN no tiene una alerta por lo mismo. El texto aclara que no es oficial. De 8 a 23, para no despertar a nadie.
// Medido con el pronóstico del ECMWF y las mediciones de 20 ciudades (diciembre de 2024 a marzo de 2025, y partes de 2024 y del invierno de 2025), con medio grado de margen:
// calor, acierta 9 de cada 10 avisos y anticipa 6 de cada 10 episodios; frío, 3 de cada 4 en los dos casos.
// El viento no se manda: en Buenos Aires y Ezeiza no anticipó ninguno de 7 días de viento fuerte, en el resto del centro y el norte acertó 2 de 13 avisos, y en el sur 21 de 37.
await import("../ajuste.js");
const previsto = leer("pronostico.json"), hora = new Date(now - 3 * H).getUTCHours();
if (previsto && hora >= 8 && hora < 23 && alertas && !alertas.parcial && now - Date.parse(alertas.actualizado) < 3 * H) {
  const corr = leer("correccion.json"), smn = leer("smn.json"), air = leer("aeropuertos.json"), modelo = leer("modelo.json");
  for (const x of previsto) try {
    const p = LOCALIDADES.find(l => l.id == x.lugar);
    if (!p || p.lat > -20 || p.zona == "Antártida e Islas Malvinas" || now - x.bajado > 3 * H) continue;
    const { otros, ...d } = x, f = Ajuste.temperatura(Ajuste.firme(structuredClone(d), otros, modelo, p.id), corr, smn, p, air);
    for (const a of Alarmas.calcular(p, f, otros, now, .5)) {
      if (a.tipo != "calor" && a.tipo != "frio" || Alarmas.oficiales(p, now).some(o => o.tipo == a.tipo)) continue;
      const loc = t => new Date(t - 3 * H).toISOString().slice(0, 16), a1 = dia(loc(a.desde)), a2 = dia(loc(a.hasta - H));
      avisos.push({ loc: p.id, tipo: a.tipo + "-smp", nivel: 1, titulo: `SMP: posible ${a.tipo == "calor" ? "calor" : "frío"} extremo en ${p.nombre.replace(/^Centro/, "el Centro")}`,
        texto: `${a1 == a2 ? `El ${a1}` : `Del ${a1} al ${a2}`}: ${a.texto[0].toLowerCase() + a.texto.slice(1)} Cálculo de SMP, no es una alerta oficial.` });
    }
  } catch (e) { console.error("Calor y frío en", x.lugar, e.message); }
}

// Lluvia en las próximas 6 horas, para quien eligió recibirla. Van aparte de las alertas oficiales y solo de 7 a 23.
// Medido con 31 aeropuertos (26/9 al 24/12/2026), fuera de la Patagonia y de 7 a 23: con 60 % o más avisa el 38 % de las lluvias (52 % de las fuertes) y llovió en 7 de cada 10 avisos, unos 5 o 6 por mes.
// Con 70 % eran el 29 % (41 %) y casi 8 de cada 10, unos 4 por mes. En la Patagonia queda en 70 %: ahí llovió en 3 de cada 4. Entre 60 y 70 % el aviso dice "puede" en lugar de "es probable".
const lluvias = [];
if (previsto && hora >= 7 && hora < 23) {
  const modelo = leer("modelo.json"), estaciones = Ajuste.estaciones(leer("smn.json"), leer("aeropuertos.json"));
  for (const x of previsto) try {
    const p = LOCALIDADES.find(l => l.id == x.lugar);
    if (!p || !x.otros || now - x.bajado > 2 * H) continue;
    // Si ya llueve cerca, el aviso no sirve.
    if (estaciones.some(e => now - ms(e.obs.hora) < 75 * 6e4 && lejos(e, p) < .2 && Ajuste.llueve(e.obs.estado))) continue;
    const { otros, ...d } = x, f = Ajuste.satelital(Ajuste.observado(Ajuste.firme(d, otros, modelo, p.id), estaciones, p), leer("satelite.json"), p.id).hourly;
    const k = f.time.findIndex(t => ms(t) > now);
    if (!f.prob6 || !(f.prob6[k] >= (p.lat < -40 || p.lat < -37 && p.lon < -65 ? 70 : 60))) continue;
    // Cada valor corresponde a la hora anterior. Se nombran las horas que llegan al 60 % de la más alta.
    const l = [0, 1, 2, 3, 4, 5].map(j => ({ h: (+f.time[k + j].slice(11, 13) + 23) % 24, p: f.precipitation_probability[k + j] ?? 0, c: f.weather_code[k + j] })), alta = Math.max(...l.map(h => h.p)), w = l.filter(h => h.p >= alta * .6);
    const c = w.some(h => h.c >= 95) ? 0 : w.some(h => [71, 73, 75, 77, 85, 86].includes(h.c)) ? 1 : 2, que = f.prob6[k] >= 70 ? "Es probable " + ["una tormenta", "que nieve", "que llueva"][c] : "Puede " + ["haber una tormenta", "nevar", "llover"][c];
    lluvias.push({ loc: p.id, tipo: "pronto", nivel: 1, titulo: `${que} en ${p.nombre.replace(/^Centro/, "el Centro")}`, texto: `Lo más probable es entre las ${w[0].h} y las ${(w.at(-1).h + 1) % 24} h. Pronóstico de SMP.` });
  } catch (e) { console.error("Lluvia en", x.lugar, e.message); }
}
fs.writeFileSync(path.join(site, "datos", "avisos.json"), JSON.stringify({ actualizado: new Date(now - 3 * H).toISOString().slice(0, 16) + "-03:00", avisos, lluvias }));
console.log(avisos.length, "avisos vigentes y", lluvias.length, "de lluvia próxima");
