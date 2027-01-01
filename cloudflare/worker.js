// Servicio para SMP, con estas partes:
//   /     últimos informes de los aeropuertos (METAR, de la NOAA), en el formato de datos/aeropuertos.json.
//   /smn  última medición de cada estación del SMN (datos abiertos), que se renueva cada hora.
//   /push  alertas al celular: guarda a quién avisar y, cada minuto (Cron Trigger), manda lo nuevo de datos/avisos.json.
//   /lluvia  respuestas a "¿Está lloviendo ahí?" de la última media hora.
//   Además, cada 10 minutos le pide a GitHub que actualice SMP. Necesita el secreto GITHUB_TOKEN: una clave de GitHub que solo pueda usar Actions en este repositorio.
//   /comparacion  diferencia promedio entre una estación particular y el observatorio del SMN. Es privada: nunca muestra sus mediciones ni dónde está.
//   Necesita los secretos ECOWITT_APP_KEY, ECOWITT_API_KEY y ECOWITT_MAC. Sin ellos no hace nada.
//   /casa  las mediciones de esa estación, solo para quien abrió el enlace privado. El servicio crea ese enlace y lo guarda en KV, en "casa:enlace"; si se borra de ahí, crea otro y el anterior deja de servir.
// Va en Cloudflare Workers. Para /push necesita un espacio KV vinculado con el nombre AVISOS y un Cron Trigger "* * * * *".
// Guarda solo la dirección de envío que da cada navegador, la localidad elegida y si quiere el aviso de lluvia, hasta que la persona se da de baja. El mismo criterio está en leer_metar() y observaciones(), de scripts/recolectar.py.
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

// --- Alertas al celular (Web Push: RFC 8030, 8291 y 8292) ---
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const des64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const utf = s => new TextEncoder().encode(s);
const unir = (...l) => { const r = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { r.set(x, i); i += x.length; } return r; };
const SERVIDORES = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const POR_TANDA = 8; // Una tanda por minuto: el plan gratis da 10 ms de cálculo por ejecución, y cifrar cada mensaje lleva menos de 1 ms.

// Cifra el mensaje para que solo pueda leerlo el navegador que se suscribió.
export async function cifrar(texto, p256dh, auth) {
  const ecdh = { name: "ECDH", namedCurve: "P-256" }, ua = des64(p256dh), sal = crypto.getRandomValues(new Uint8Array(16));
  const par = await crypto.subtle.generateKey(ecdh, true, ["deriveBits"]), publica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const comun = await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", ua, ecdh, false, []) }, par.privateKey, 256);
  const hkdf = async (ikm, salt, info, n) => crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8);
  const ikm = await hkdf(comun, des64(auth), unir(utf("WebPush: info\0"), ua, publica), 32);
  const clave = await crypto.subtle.importKey("raw", await hkdf(ikm, sal, utf("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(ikm, sal, utf("Content-Encoding: nonce\0"), 12), cifrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, clave, unir(utf(texto), new Uint8Array([2])));
  return unir(sal, new Uint8Array([0, 0, 16, 0, 65]), publica, new Uint8Array(cifrado));
}
// Firma que identifica a este servicio ante el servidor de cada navegador.
export async function firmar(origen, clave) {
  const parte = o => b64(utf(JSON.stringify(o))), datos = parte({ typ: "JWT", alg: "ES256" }) + "." + parte({ aud: origen, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITIO + "/SMP/" });
  const k = await crypto.subtle.importKey("jwk", clave.privada, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return `vapid t=${datos}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, utf(datos)))}, k=${clave.publica}`;
}
async function mandar(s, mensaje, clave, firmas) {
  const origen = new URL(s.e).origin;
  firmas[origen] ||= firmar(origen, clave);
  const r = await fetch(s.e, { method: "POST", headers: { authorization: await firmas[origen], "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "21600", urgency: "high" }, body: await cifrar(JSON.stringify(mensaje), s.p, s.a) });
  await r.body?.cancel();
  return r.status;
}
const nombre = async e => "s:" + b64(await crypto.subtle.digest("SHA-256", utf(e)));
const leerAvisos = async () => { const r = await fetch(SITIO + "/SMP/datos/avisos.json", { cf: { cacheTtl: 60, cacheEverything: true } }); if (!r.ok) throw Error("avisos.json respondió " + r.status); return r.json(); };
const mensaje = a => ({ titulo: a.titulo, texto: a.texto, loc: a.loc, tag: a.loc + "-" + a.tipo });

async function push(pedido, env, ruta, responder) {
  const clave = env.AVISOS && await env.AVISOS.get("clave", "json");
  if (!clave) return responder({ error: "las alertas todavía no están activas" }, 503);
  if (ruta == "/push/clave" && pedido.method == "GET") return responder({ clave: clave.publica, lluvia: true });
  if (pedido.method != "POST" || pedido.headers.get("origin") != SITIO) return responder({ error: "pedido no válido" }, 400);
  const c = await pedido.json().catch(() => ({})), e = String(c.endpoint || "");
  let url; try { url = new URL(e); } catch { return responder({ error: "dirección no válida" }, 400); }
  if (url.protocol != "https:" || !SERVIDORES.some(x => x.test(url.hostname))) return responder({ error: "servidor de avisos desconocido" }, 400);
  const id = await nombre(e);
  if (ruta == "/push/baja") { await env.AVISOS.delete(id); return responder({ ok: true }); }
  if (ruta != "/push/alta" || !/^[a-z-]{2,40}$/.test(c.loc) || !/^[\w-]{87}$/.test(c.p256dh) || !/^[\w-]{22}$/.test(c.auth)) return responder({ error: "faltan datos" }, 400);
  const s = { e, p: c.p256dh, a: c.auth, l: c.loc, ...(c.lluvia === true ? { r: 1 } : {}) };
  if (utf(JSON.stringify(s)).length > 1000) return responder({ error: "dirección demasiado larga" }, 400);
  const antes = await env.AVISOS.getWithMetadata(id);
  if (antes.metadata?.l == c.loc) {
    // Solo cambió si quiere o no el aviso de lluvia: se guarda sin mandar nada.
    if (!antes.metadata.r != !s.r) await env.AVISOS.put(id, "", { metadata: s });
    return responder({ ok: true });
  }
  // Primer aviso: confirma que funciona y cuenta lo que ya está vigente. Si no se puede entregar, no se guarda.
  const hay = await leerAvisos().then(d => d.avisos.filter(a => a.loc == c.loc)).catch(() => []);
  const estado = await mandar(s, { titulo: "Alertas activadas", texto: (hay.length ? `Vigentes para ${String(c.nombre || "").slice(0, 60) || "tu localidad"}: ${hay.map(a => a.titulo).join("; ")}.` : `Te vamos a avisar cuando haya alertas para ${String(c.nombre || "").slice(0, 60) || "tu localidad"}.`), loc: c.loc, tag: "alta" }, clave, {});
  if (estado >= 300) return responder({ error: "el servidor de avisos respondió " + estado }, 502);
  await env.AVISOS.put(id, "", { metadata: s });
  return responder({ ok: true });
}

// --- "¿Está lloviendo ahí?": respuestas de la última media hora, sumadas por localidad ---
// De quien contesta se guarda solo un código que cambia cada día y no permite saber quién es: sirve para contar una respuesta por conexión.
async function llueve(pedido, env, responder) {
  const clave = env.AVISOS && await env.AVISOS.get("clave", "json"), ahora = Date.now();
  if (!clave) return responder({ error: "todavía no está activo" }, 503);
  const dia = hora(ahora).slice(0, 10);
  let l = (await env.AVISOS.get("llueve", "json") || []).filter(x => ahora - x.t < 30 * 6e4);
  if (pedido.method == "POST") {
    if (pedido.headers.get("origin") != SITIO) return responder({ error: "pedido no válido" }, 400);
    const c = await pedido.json().catch(() => ({}));
    if (!/^[a-z-]{2,40}$/.test(c.loc) || typeof c.si != "boolean") return responder({ error: "faltan datos" }, 400);
    const k = await crypto.subtle.importKey("raw", utf(clave.privada.d), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const quien = b64(await crypto.subtle.sign("HMAC", k, utf([pedido.headers.get("cf-connecting-ip"), c.loc, dia].join("|")))).slice(0, 16);
    const antes = l.find(x => x.q == quien);
    // Repetir lo mismo enseguida no se guarda. Hay un tope diario para no gastar las escrituras gratuitas que necesitan las alertas.
    if (!antes || antes.s != (c.si ? 1 : 0) || ahora - antes.t > 5 * 6e4) {
      const n = +await env.AVISOS.get("llueve:" + dia) || 0;
      if (n >= 300) return responder({ error: "demasiadas respuestas por hoy" }, 429);
      l = [...l.filter(x => x.q != quien), { l: c.loc, s: c.si ? 1 : 0, q: quien, t: ahora }].slice(-1000);
      await env.AVISOS.put("llueve", JSON.stringify(l), { expirationTtl: 1800 });
      await env.AVISOS.put("llueve:" + dia, String(n + 1), { expirationTtl: 172800 });
    }
  } else if (pedido.method != "GET") return responder({ error: "solo GET o POST" }, 405);
  const lluvia = {};
  for (const x of l) { const d = lluvia[x.l] ||= { si: 0, no: 0, hora: "" }; d[x.s ? "si" : "no"]++; if (hora(x.t) > d.hora) d.hora = hora(x.t); }
  return responder({ lluvia });
}

// Compara lo vigente con lo ya avisado. Avisa de nuevo solo si sube el nivel o si pasaron 12 horas sin esa alerta.
export function novedades(avisos, estado, ahora = Date.now()) {
  const nuevas = []; let cambio = false;
  for (const a of avisos) {
    const k = a.loc + "|" + a.tipo, v = estado[k], vigente = v && ahora - v.t < 12 * 36e5;
    if (!vigente || a.nivel > v.n) nuevas.push(a);
    if (!vigente || a.nivel > v.n || ahora - v.t > 36e5) { estado[k] = { n: vigente ? Math.max(a.nivel, v.n) : a.nivel, t: ahora }; cambio = true; }
  }
  for (const k in estado) if (ahora - estado[k].t > 48 * 36e5) { delete estado[k]; cambio = true; }
  return { nuevas, cambio };
}
export async function revisar(env) {
  const kv = env.AVISOS;
  let clave = await kv.get("clave", "json");
  if (!clave) {
    const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    clave = { publica: b64(await crypto.subtle.exportKey("raw", par.publicKey)), privada: await crypto.subtle.exportKey("jwk", par.privateKey) };
    await kv.put("clave", JSON.stringify(clave));
  }
  const cola = await kv.get("cola", "json") || [], largo = cola.length, estado = await kv.get("estado", "json") || {};
  const datos = await leerAvisos().catch(e => (console.error(e), null));
  // Si los datos son de hace más de 3 horas, no se avisa nada nuevo.
  if (datos && Date.now() - Date.parse(datos.actualizado) < 3 * 36e5) {
    const { nuevas, cambio } = novedades([...datos.avisos, ...(datos.lluvias ?? []).map(a => ({ ...a, solo: true }))], estado);
    if (nuevas.length) {
      let cursor;
      do {
        const l = await kv.list({ prefix: "s:", cursor });
        for (const k of l.keys) for (const a of nuevas) if (k.metadata?.l == a.loc && (!a.solo || k.metadata.r)) cola.push({ k: k.name, s: k.metadata, m: mensaje(a), t: Date.now(), n: 0 });
        cursor = l.list_complete ? null : l.cursor;
      } while (cursor);
    }
    // Primero la cola y después lo avisado: si algo se corta, es preferible repetir un aviso que perderlo.
    if (cola.length > largo) await kv.put("cola", JSON.stringify(cola));
    if (cambio) await kv.put("estado", JSON.stringify(estado));
  }
  if (!cola.length) return;
  const tanda = cola.splice(0, POR_TANDA), firmas = {};
  await Promise.all(tanda.map(async x => {
    if (Date.now() - x.t > 6 * 36e5) return;
    const r = await mandar(x.s, x.m, clave, firmas).catch(() => 599);
    if (r == 404 || r == 410 || r == 403) await kv.delete(x.k);
    else if ((r == 429 || r >= 500) && x.n < 3) cola.push({ ...x, n: x.n + 1 });
  }));
  await kv.put("cola", JSON.stringify(cola));
}

// Pide a GitHub que actualice y publique SMP cada 10 minutos (3, 13, 23, etc.): las imágenes del GOES-19 aparecen unos 12 minutos después de tomadas, en los minutos 2, 12, 22, etc.
// GitHub saltea buena parte de sus propios horarios. Sin la clave no hace nada y SMP se sigue actualizando, pero con más demora.
export async function actualizar(env, momento = Date.now()) {
  if (!env.GITHUB_TOKEN || new Date(momento).getUTCMinutes() % 10 != 3) return "nada";
  const r = await fetch("https://api.github.com/repos/juanpablonegroarq/SMP/actions/workflows/publicar.yml/dispatches", {
    method: "POST", body: JSON.stringify({ ref: "main" }),
    headers: { authorization: "Bearer " + env.GITHUB_TOKEN, accept: "application/vnd.github+json", "content-type": "application/json", "user-agent": "weather-app", "x-github-api-version": "2022-11-28" },
  });
  if (!r.ok) throw Error("GitHub respondió " + r.status);
  return "pedido";
}

// --- Estación particular (nube de Ecowitt), privada ---
// Cada 10 minutos guarda la última medición en KV, y cada media hora la compara con la del SMN de la misma hora.
const REFERENCIA = "Buenos Aires"; // Como nombra el SMN al observatorio de Villa Ortúzar.
export async function medir(env) {
  const q = new URLSearchParams({ application_key: env.ECOWITT_APP_KEY, api_key: env.ECOWITT_API_KEY, mac: env.ECOWITT_MAC.trim(), call_back: "all", temp_unitid: 1, wind_speed_unitid: 7, pressure_unitid: 3, rainfall_unitid: 12, solar_irradiance_unitid: 16 });
  const r = await fetch("https://api.ecowitt.net/api/v3/device/real_time?" + q).catch(() => { throw Error("no se pudo conectar"); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.code !== 0) throw Error(`Ecowitt respondió ${j.code ?? r.status}`); // Sin la dirección: lleva las claves.
  const v = x => { const n = parseFloat(x?.value); return Number.isFinite(n) ? n : null; }, o = j.data?.outdoor;
  if (v(o?.temperature) == null) throw Error("la estación no mandó temperatura");
  const d = j.data, ll = d.rainfall ?? d.rainfall_piezo;
  const lectura = [Number(o.temperature.time) * 1000, v(o.temperature), v(o.humidity), v(j.data.wind?.wind_speed), v(j.data.wind?.wind_gust), v(j.data.pressure?.relative), v(j.data.rainfall?.daily ?? j.data.rainfall_piezo?.daily), v(j.data.rainfall?.rain_rate ?? j.data.rainfall_piezo?.rain_rate)];
  // Lo demás que muestra la estación: solo la última medición, para el recuadro privado.
  const todo = { sensacion: v(o.feels_like), aparente: v(o.app_temp), rocio: v(o.dew_point), rumbo: v(d.wind?.wind_direction), absoluta: v(d.pressure?.absolute), evento: v(ll?.event), hora: v(ll?.hourly), semana: v(ll?.weekly), mes: v(ll?.monthly), anio: v(ll?.yearly), sol: v(d.solar_and_uvi?.solar), uv: v(d.solar_and_uvi?.uvi), tempAdentro: v(d.indoor?.temperature), humAdentro: v(d.indoor?.humidity) };
  return { lectura, todo };
}
// Empareja la medición del SMN con la de la estación más cercana en hora, a 10 minutos como mucho.
export function emparejar(c, obs) {
  if (!obs || obs.temp == null || c.pares.some(p => p[0] == obs.hora)) return false;
  const t = Date.parse(obs.hora + ":00-03:00"), m = c.lecturas.filter(l => Math.abs(l[0] - t) <= 6e5).sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0];
  if (!m) return false;
  const dif = (a, b) => a == null || b == null ? null : Math.round((a - b) * 10) / 10;
  c.pares.push([obs.hora, dif(m[1], obs.temp), dif(m[2], obs.humedad)]);
  c.pares = c.pares.slice(-24 * 45);
  return true;
}
export async function casa(env, momento = Date.now()) {
  const minuto = new Date(momento).getUTCMinutes();
  if (!env.ECOWITT_APP_KEY || !env.ECOWITT_API_KEY || !env.ECOWITT_MAC || minuto % 10 != 8) return "nada";
  if (!await env.AVISOS.get("casa:enlace")) await env.AVISOS.put("casa:enlace", `${SITIO}/SMP/#mi-estacion=${b64(crypto.getRandomValues(new Uint8Array(24)))}`);
  const c = await env.AVISOS.get("casa", "json") || { lecturas: [], pares: [] };
  try {
    const { lectura: m, todo } = await medir(env);
    c.todo = todo;
    if (c.lecturas.at(-1)?.[0] != m[0]) c.lecturas.push(m);
    c.lecturas = c.lecturas.filter(l => momento - l[0] < 24 * 36e5);
    c.error = null;
  } catch (e) { c.error = e.message; }
  if (minuto % 30 == 8) try {
    const r = await fetch(SMN, { headers: { "user-agent": "weather-app" }, cf: { cacheTtl: 180, cacheEverything: true } });
    if (r.ok) emparejar(c, observaciones(await abrir(await r.arrayBuffer()))[REFERENCIA]);
  } catch (e) { console.error(e); }
  await env.AVISOS.put("casa", JSON.stringify(c));
  return "medido";
}
// Solo promedios de días completos y con 20 horas comparadas o más: así no se puede deducir ninguna medición.
export function comparar(c, ahora = Date.now()) {
  const hoy = hora(ahora).slice(0, 10), pares = c.pares.filter(p => p[0].slice(0, 10) < hoy), ultima = c.lecturas.at(-1)?.[0];
  const resumen = l => {
    if (l.length < 20) return { horas: l.length };
    const de = i => { const v = l.map(p => p[i]).filter(x => x != null); if (v.length < 20) return null; const m = v.reduce((a, b) => a + b, 0) / v.length; return { diferencia: +m.toFixed(1), varia: +Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length).toFixed(1) }; };
    return { horas: l.length, temp: de(1), humedad: de(2) };
  };
  const h = p => Number(p[0].slice(11, 13));
  return { recibe: !!ultima && ahora - ultima < 36e5, error: c.error || null, manana: resumen(pares.filter(p => h(p) >= 7 && h(p) < 13)), tarde: resumen(pares.filter(p => h(p) >= 13 && h(p) < 20)), noche: resumen(pares.filter(p => h(p) >= 20 || h(p) < 7)) };
}

async function igual(a, b) {
  const h = async x => new Uint8Array(await crypto.subtle.digest("SHA-256", utf(x))), [x, y] = [await h(a), await h(b)];
  return x.reduce((d, v, i) => d | v ^ y[i], 0) == 0;
}
async function mia(pedido, env, responder) {
  const clave = (env.AVISOS && await env.AVISOS.get("casa:enlace") || "").split("=")[1] || "";
  if (clave.length < 30) return responder({ error: "todavía no hay enlace" }, 503);
  if (!await igual(pedido.headers.get("x-clave") || "", clave)) return responder({ error: "enlace vencido" }, 401);
  const c = await env.AVISOS.get("casa", "json") || { lecturas: [] };
  return responder({ error: c.error || null, lecturas: c.lecturas, todo: c.todo });
}

export default {
  async scheduled(evento, env) {
    // Una tarea no frena a la otra: si GitHub falla, los avisos salen igual.
    const r = await Promise.allSettled([revisar(env), actualizar(env, evento.scheduledTime), casa(env, evento.scheduledTime)]);
    for (const x of r) if (x.status == "rejected") console.error(x.reason);
  },
  async fetch(pedido, env = {}) {
    const cabeceras = { "access-control-allow-origin": SITIO, "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" };
    const responder = (cuerpo, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: cabeceras });
    const ruta = new URL(pedido.url).pathname;
    if (ruta.startsWith("/push/")) {
      Object.assign(cabeceras, { "cache-control": "no-store", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET, POST" });
      if (pedido.method == "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
      try { return await push(pedido, env, ruta, responder); } catch (e) { console.error(e); return responder({ error: "no se pudo completar" }, 502); }
    }
    if (ruta == "/lluvia") {
      Object.assign(cabeceras, { "cache-control": "no-store", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET, POST" });
      if (pedido.method == "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
      try { return await llueve(pedido, env, responder); } catch (e) { console.error(e); return responder({ error: "no se pudo completar" }, 502); }
    }
    if (ruta == "/casa") {
      Object.assign(cabeceras, { "cache-control": "no-store", "access-control-allow-headers": "x-clave", "access-control-allow-methods": "GET" });
      if (pedido.method == "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
      try { return await mia(pedido, env, responder); } catch (e) { console.error(e); return responder({ error: "no se pudo completar" }, 502); }
    }
    if (pedido.method != "GET") return responder({ error: "solo GET" }, 405);
    if (ruta == "/comparacion") {
      if (!env.ECOWITT_APP_KEY || !env.ECOWITT_API_KEY || !env.ECOWITT_MAC) return responder({ error: "faltan las claves" }, 503);
      const c = await env.AVISOS.get("casa", "json");
      return responder(c ? comparar(c) : { recibe: false, error: "todavía no midió" });
    }
    try {
      if (ruta == "/smn") {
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
