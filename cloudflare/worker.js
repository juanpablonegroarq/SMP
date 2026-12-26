// Servicio para SMP: entrega los últimos informes de los aeropuertos (METAR, de la NOAA) en el formato de datos/aeropuertos.json.
// Va en Cloudflare Workers. No usa claves ni guarda datos de quien consulta. El mismo criterio está en leer_metar(), de scripts/recolectar.py.
const SITIO = "https://juanpablonegroarq.github.io";
const FUENTE = "https://aviationweather.gov/api/data/metar?format=json&hours=2&ids=";
const AEROPUERTOS = {
  SABE: "Aeroparque", SAEZ: "Ezeiza", SADP: "El Palomar", SADF: "San Fernando", SADM: "Morón", SADJ: "Mariano Moreno", SADL: "La Plata",
  SAAJ: "Junín", SAAV: "Santa Fe", SAZM: "Mar del Plata", SAZT: "Tandil", SAZV: "Villa Gesell", SAZS: "Bariloche",
};
const hora = ms => new Date(ms - 3 * 36e5).toISOString().slice(0, 16);

export function leer(crudo) {
  const limpio = crudo.replace(/^(METAR|SPECI) /, "").replace(" COR ", " ");
  const cuerpo = limpio.split(/\s(?:RMK|TEMPO|BECMG|NOSIG)\b/)[0].split(/\s+/).slice(2);
  let estado = [["OVC", "Cubierto"], ["BKN", "Nublado"], ["SCT", "Parcialmente nublado"], ["FEW", "Algo nublado"]].find(([k]) => cuerpo.some(x => x.startsWith(k)))?.[1] ?? "Despejado";
  let lluvia = 0, tormenta = false;
  for (const x of cuerpo) {
    const m = x.match(/^([+-]?)(MI|BC|PR|SH|TS|FZ)?((?:DZ|RA|SN|SG|PL|GR|GS)*)$/);
    if (!m || !(m[2] || m[3])) continue;
    if (m[2] == "TS") tormenta = true;
    if (m[3].includes("RA")) lluvia = Math.max(lluvia, { "-": 1, "": 3, "+": 8 }[m[1]]);
    else if (m[3].includes("DZ")) lluvia = Math.max(lluvia, 0.3);
    else if (m[3].includes("SN")) return { estado: estado + " con nevada", lluvia: 0 };
  }
  if (lluvia) estado += tormenta ? " con tormenta y lluvia" : lluvia >= 1 ? " con lluvia" : " con llovizna";
  else if (tormenta) estado += " con tormenta sin precipitación";
  else if (/\sRE\w*(?:RA|DZ)\b/.test(limpio)) estado += " con lluvia en la hora anterior";
  return { estado, lluvia };
}

export default {
  async fetch(pedido) {
    const cabeceras = { "access-control-allow-origin": SITIO, "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" };
    const responder = (cuerpo, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: cabeceras });
    if (pedido.method != "GET") return responder({ error: "solo GET" }, 405);
    try {
      // Cloudflare guarda la respuesta dos minutos: aunque haya muchas personas mirando, a la NOAA le llega un solo pedido.
      const r = await fetch(FUENTE + Object.keys(AEROPUERTOS).join(), { headers: { "user-agent": "weather-app" }, cf: { cacheTtl: 120, cacheEverything: true } });
      if (!r.ok) throw Error("la fuente respondió " + r.status);
      const ultimo = {};
      for (const x of await r.json()) if (AEROPUERTOS[x.icaoId] && x.obsTime > (ultimo[x.icaoId]?.obsTime ?? 0)) ultimo[x.icaoId] = x;
      const aeropuertos = Object.entries(ultimo).map(([k, x]) => ({ nombre: AEROPUERTOS[k], lat: x.lat, lon: x.lon, hora: hora(x.obsTime * 1000), ...leer(x.rawOb) }));
      if (!aeropuertos.length) throw Error("no llegó ningún informe");
      return responder({ actualizado: hora(Date.now()) + "-03:00", aeropuertos });
    } catch (e) {
      return responder({ error: e.message }, 502);
    }
  },
};
