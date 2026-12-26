// Servicio para SMP, con dos direcciones:
//   /     últimos informes de los aeropuertos (METAR, de la NOAA), en el formato de datos/aeropuertos.json.
//   /smn  última medición de cada estación del SMN (datos abiertos), que se renueva cada hora.
// Va en Cloudflare Workers. No usa claves ni guarda datos de quien consulta. El mismo criterio está en leer_metar() y observaciones(), de scripts/recolectar.py.
const SITIO = "https://juanpablonegroarq.github.io";
const FUENTE = "https://aviationweather.gov/api/data/metar?format=json&hours=2&ids=";
const AEROPUERTOS = {
  SABE: "Aeroparque", SAEZ: "Ezeiza", SADP: "El Palomar", SADF: "San Fernando", SADM: "Morón", SADJ: "Mariano Moreno",
  SADL: "La Plata", SAAJ: "Junín", SAAV: "Santa Fe", SAZM: "Mar del Plata", SAZT: "Tandil", SAZV: "Villa Gesell",
  SAZS: "Bariloche", SACO: "Córdoba", SAME: "Mendoza", SASA: "Salta", SANT: "Tucumán", SANC: "Catamarca",
  SARE: "Resistencia", SARC: "Corrientes", SAAP: "Paraná", SARF: "Formosa", SASJ: "Jujuy", SAZR: "Santa Rosa",
  SANL: "La Rioja", SAAC: "Concordia", SAAG: "Gualeguaychú", SARL: "Paso de los Libres", SARP: "Posadas", SAZN: "Neuquén", SAVV: "Viedma", SANU: "San Juan", SAOU: "San Luis",
  SAWG: "Río Gallegos", SANE: "Santiago del Estero", SAWH: "Ushuaia", SAVT: "Trelew", SAWB: "Base Marambio", EGYP: "Mount Pleasant",
};
const hora = ms => new Date(ms - 3 * 36e5).toISOString().slice(0, 16);

export function leer(crudo) {
  const limpio = crudo.replace(/^(METAR|SPECI) /, "").replace(" COR ", " ");
  const cuerpo = limpio.split(/\s(?:RMK|TEMPO|BECMG|NOSIG)\b/)[0].split(/\s+/).slice(2);
  let estado = [["OVC", "Cubierto"], ["BKN", "Nublado"], ["SCT", "Parcialmente nublado"], ["FEW", "Algo nublado"]].find(([k]) => cuerpo.some(x => x.startsWith(k)))?.[1] ?? (cuerpo.includes("CAVOK") ? "Sin nubes bajas" : "Despejado");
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

const SMN = "https://ssl.smn.gob.ar/dpd/zipopendata.php?dato=tiepre";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// Texto del primer archivo de un ZIP.
export async function abrir(zip) {
  const v = new DataView(zip);
  let f = zip.byteLength - 22;
  while (f >= 0 && v.getUint32(f, true) != 0x06054b50) f--;
  if (f < 0) throw Error("el SMN no devolvió un ZIP");
  const c = v.getUint32(f + 16, true), metodo = v.getUint16(c + 10, true), largo = v.getUint32(c + 20, true), l = v.getUint32(c + 42, true);
  const desde = l + 30 + v.getUint16(l + 26, true) + v.getUint16(l + 28, true), datos = new Blob([zip.slice(desde, desde + largo)]);
  const crudo = await new Response(metodo ? datos.stream().pipeThrough(new DecompressionStream("deflate-raw")) : datos).arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(crudo); } catch { return new TextDecoder("latin1").decode(crudo); }
}
export function observaciones(texto) {
  const numero = s => { const v = parseFloat(s?.replace(",", ".")); return Number.isFinite(v) ? v : null; }, salida = {};
  for (const linea of texto.split("\n")) {
    const c = linea.trim().replace(/\/$/, "").split(";").map(x => x.trim());
    if (c.length < 10) continue;
    const [d, m, a] = c[1].split("-"), mes = MESES.indexOf(m?.toLowerCase()) + 1;
    if (!mes) continue;
    salida[c[0]] = { hora: `${a}-${String(mes).padStart(2, "0")}-${d.padStart(2, "0")}T${c[2]}`, estado: c[3], temp: numero(c[5]), humedad: numero(c[7]), viento: c[8].split(/\s+/).join(" ") };
  }
  return salida;
}

export default {
  async fetch(pedido) {
    const cabeceras = { "access-control-allow-origin": SITIO, "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" };
    const responder = (cuerpo, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: cabeceras });
    if (pedido.method != "GET") return responder({ error: "solo GET" }, 405);
    try {
      if (new URL(pedido.url).pathname == "/smn") {
        const r = await fetch(SMN, { headers: { "user-agent": "weather-app" }, cf: { cacheTtl: 180, cacheEverything: true } });
        if (!r.ok) throw Error("el SMN respondió " + r.status);
        const obs = observaciones(await abrir(await r.arrayBuffer()));
        if (!Object.keys(obs).length) throw Error("no llegó ninguna medición");
        return responder({ actualizado: hora(Date.now()) + "-03:00", obs });
      }
      // Cloudflare guarda la respuesta dos minutos: aunque haya muchas personas mirando, a la NOAA le llega un solo pedido.
      const r = await fetch(FUENTE + Object.keys(AEROPUERTOS).join(), { headers: { "user-agent": "weather-app" }, cf: { cacheTtl: 120, cacheEverything: true } });
      if (!r.ok) throw Error("la fuente respondió " + r.status);
      const ultimo = {};
      for (const x of await r.json()) if (AEROPUERTOS[x.icaoId] && x.obsTime > (ultimo[x.icaoId]?.obsTime ?? 0)) ultimo[x.icaoId] = x;
      const aeropuertos = Object.entries(ultimo).map(([k, x]) => ({ nombre: AEROPUERTOS[k], lat: x.lat, lon: x.lon, hora: hora(x.obsTime * 1000), temp: Number.isFinite(x.temp) ? x.temp : null, ...leer(x.rawOb) }));
      if (!aeropuertos.length) throw Error("no llegó ningún informe");
      return responder({ actualizado: hora(Date.now()) + "-03:00", aeropuertos });
    } catch (e) {
      return responder({ error: e.message }, 502);
    }
  },
};
