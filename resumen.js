// Arma el texto del resumen diario de CABA. Lo usan resumen.html y scripts/resumen.mjs.
(root => {
  const TZ = "America/Argentina/Buenos_Aires", LINK = "https://juanpablonegroarq.github.io/SMP/centro/";
  const url = "https://api.open-meteo.com/v1/forecast?latitude=-34.6037&longitude=-58.3816&forecast_days=4&timezone=" + encodeURIComponent(TZ) +
    "&hourly=temperature_2m,precipitation,precipitation_probability,weather_code,cloud_cover&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,wind_direction_10m_dominant,wind_gusts_10m_max,sunset";
  const urlModelos = url.split("&hourly")[0] + "&hourly=precipitation,temperature_2m&models=" + Ajuste.MODELOS;
  const NAMES = [[[0], "despejado"], [[1], "mayormente despejado"], [[2], "parcialmente nublado"], [[3], "nublado"], [[45, 48], "niebla"], [[51, 53, 55, 56, 57], "llovizna"], [[61, 63, 65, 66, 67, 80, 81, 82], "lluvia"], [[71, 73, 75, 77, 85, 86], "nieve"], [[95, 96, 97, 99], "tormenta"]];
  const name = c => NAMES.find(x => x[0].includes(c))?.[1] || "sin datos";
  const wet = c => c > 50, r = Math.round, max = a => Math.max(...a), min = a => Math.min(...a);
  const today = now => now.toLocaleDateString("sv-SE", { timeZone: TZ });
  const long = (d, o) => { const s = new Date(d + "T12:00:00Z").toLocaleDateString("es-AR", { timeZone: "UTC", ...o }).replace(",", ""); return s[0].toUpperCase() + s.slice(1); };
  const plus = (d, k) => new Date(Date.parse(d + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);

  function rain(list) {
    // La probabilidad es la de que llueva en algún momento de 12 (o 6) horas dentro del resto del día.
    const part = (list.length < 12 ? list.slice(0, Math.max(0, list.length - 5)).map(h => h.p6) : list.slice(0, list.length - 11).map(h => h.p12)).filter(x => x != null), own = part.length > 0;
    const w = own ? list.filter(h => wet(h.c) && h.p >= 10 || h.p >= 30) : list.filter(h => h.p >= 50 || h.p >= 20 && wet(h.c));
    if (own && max(part) >= 10 && (max(part) < 20 || !w.length)) return `Lluvia ${max(part) < 20 ? "poco probable" : max(part) < 50 ? "posible" : "probable"} en el resto del día (${max(part)} %).`;
    if (!w.length || own && max(part) < 20) return "Sin lluvia prevista para el resto del día.";
    const top = max(own ? part : w.map(h => h.p)), kind = w.some(h => h.c >= 95) ? "Tormenta" : w.some(h => h.c >= 60) || !w.some(h => wet(h.c)) ? "Lluvia" : "Llovizna";
    const a = w[0].h, b = w.at(-1).h + 1;
    return `${kind} ${top >= 50 ? "probable" : "posible"} entre las ${a} y las ${b} h (${own ? "" : "hasta "}${top} %).`;
  }
  // Solo se nombra el río si el pronóstico del INA llega al nivel de alerta en los próximos 3 días, o al de aguas bajas hasta mañana.
  function river(rio, now) {
    const e = rio?.escalas.find(x => !x.rio && x.prono?.length); if (!e) return "";
    const t = now.toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T").slice(0, 16), lim = plus(t.slice(0, 10), 2), lim3 = new Date(Date.parse(t + "Z") + 72 * 36e5).toISOString().slice(0, 16);
    if (Date.parse(t + "Z") - Date.parse(e.emitido + "Z") > 36 * 36e5) return "";
    const p = e.prono.filter(x => x[0] >= t && x[0] <= lim3), q = p.filter(x => x[0] < lim), at = x => `${long(x[0].slice(0, 10), { weekday: "long" }).toLowerCase()} a las ${x[0].slice(11, 16)}`, m = v => v.toFixed(2).replace(".", ",");
    if (!p.length) return "";
    const hi = p.reduce((a, b) => b[1] > a[1] ? b : a), lo = q.length && q.reduce((a, b) => b[1] < a[1] ? b : a);
    return hi[1] >= e.alerta ? `🌊 Creciente del río: ${m(hi[1])} m en ${e.nombre}, ${at(hi)}.` : lo && lo[1] <= e.bajas ? `🌊 Bajante del río: ${m(lo[1])} m en ${e.nombre}, ${at(lo)}.` : "";
  }
  const head = (d, now) => ["*SMP: el tiempo en CABA*", "Datos para el Centro (Obelisco)", `${long(d, { weekday: "long", day: "numeric", month: "long" })}, ${now.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })} h`, ""];
  const foot = src => ["", `Hora por hora y radar: ${LINK}`, `Datos: ${src}`];

  // Open-Meteo da la lluvia de la hora anterior; por eso cada hora toma el valor de la siguiente.
  function text(f, { rio, now = new Date() } = {}) {
    const d = today(now), i = f.daily.time.indexOf(d), D = f.daily, H = f.hourly;
    if (i < 0) throw Error("el pronóstico no incluye el día de hoy");
    const hour = +now.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit" }).slice(0, 2);
    const hs = H.time.map((t, k) => ({ d: t.slice(0, 10), h: +t.slice(11, 13), t: H.temperature_2m[k], p: H.precipitation_probability[k + 1] ?? 0, p12: H.prob12?.[k + 1], p6: H.prob6?.[k + 1], c: H.weather_code[k + 1] })).filter(x => x.d == d && x.h >= hour && x.t != null);
    const parts = [["Por la mañana", 6, 12], ["Por la tarde", 12, 18], ["Por la noche", 18, 24]].map(([n, a, b]) => { const s = hs.filter(x => x.h >= a && x.h < b); if (!s.length) return ""; const lo = r(min(s.map(x => x.t))), hi = r(max(s.map(x => x.t))); return `${n}: ${lo == hi ? lo : `${lo}° a ${hi}`}°, ${name(max(s.map(x => x.c)))}`; });
    const dir = ["norte", "noreste", "este", "sudeste", "sur", "sudoeste", "oeste", "noroeste"][r(D.wind_direction_10m_dominant[i] / 45) % 8], uv = r(D.uv_index_max[i]);
    const next = [1, 2, 3].map(k => i + k).filter(j => D.temperature_2m_max[j] != null).map(j => { const pt = D.precipitation_probability_max[j]; return `${long(D.time[j], { weekday: "long" })}: ${r(D.temperature_2m_min[j])}° a ${r(D.temperature_2m_max[j])}°, ${pt >= 50 ? "lluvia probable" : pt >= 20 && wet(D.weather_code[j]) ? "lluvia posible" : pt >= 20 ? "lluvia poco probable" : "sin lluvia prevista"}${pt >= 20 ? ` (${pt} %)` : ""}`; });
    return [...head(d, now), `🌡️ Mínima ${r(D.temperature_2m_min[i])}°, máxima ${r(D.temperature_2m_max[i])}°`, ...parts.filter(Boolean), "", `☔ ${rain(hs)}`, `💨 Viento del ${dir}, ráfagas de hasta ${r(D.wind_gusts_10m_max[i])} km/h`,
      `☀️ UV máximo ${uv} (${uv >= 11 ? "extremo" : uv >= 8 ? "muy alto" : uv >= 6 ? "alto" : uv >= 3 ? "moderado" : "bajo"})`, river(rio, now), "", "*Próximos días*", ...next, ...foot("Open-Meteo" + (river(rio, now) ? " e INA" : ""))].filter((x, k, a) => x !== "" || a[k - 1] !== "").join("\n");
  }
  // Versión corta con el modelo del SMN, por si Open-Meteo no responde.
  function textSmn(smn, { rio, now = new Date() } = {}) {
    const d = today(now), e = smn.estaciones.find(x => x.nombre == "Buenos Aires"), a = e?.dias.find(x => x.d == d), next = [1, 2, 3].map(k => e?.dias.find(x => x.d == plus(d, k))).filter(Boolean);
    if (!a) throw Error("el SMN no tiene pronóstico para hoy");
    const mm = x => x.mm >= .5 ? `${x.mm.toLocaleString("es-AR")} mm de lluvia` : "sin lluvia prevista", riv = river(rio, now);
    return [...head(d, now), `🌡️ Mínima ${r(a.min)}°, máxima ${r(a.max)}°`, `☔ ${mm(a)[0].toUpperCase() + mm(a).slice(1)}`, riv, "", "*Próximos días*", ...next.map(b => `${long(b.d, { weekday: "long" })}: ${r(b.min)}° a ${r(b.max)}°, ${mm(b)}`), ...foot("modelo del SMN" + (riv ? " e INA" : ""))].filter((x, k, l) => x !== "" || l[k - 1] !== "").join("\n");
  }
  // El mismo pronóstico que muestra la app, con las mismas correcciones, para que los dos textos no se contradigan.
  function armar(f, { otros, modelo, corr, smn, air, rio, now = new Date() } = {}) {
    const d = Ajuste.temperatura(Ajuste.firme(f, otros, modelo, "centro"), corr, smn, Resumen.lugar, air);
    return text(Ajuste.observado(d, Ajuste.estaciones(smn, air), Resumen.lugar, +now), { rio, now });
  }
  root.Resumen = { armar, lugar: { lat: -34.6037, lon: -58.3816, zona: "CABA" }, url, urlModelos, text, textSmn };
})(globalThis);
