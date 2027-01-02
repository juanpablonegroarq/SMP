// Crea la portada de cada localidad (og/<id>.jpg), la imagen que muestra WhatsApp al compartir su enlace.
// Abre la propia app con el pronóstico del momento y saca una foto de la portada.
// Uso: node scripts/portadas.mjs _site (necesita playwright-core y Chrome)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || "playwright-core");
await import("../ajuste.js");
const site = process.argv[2], SITE = "https://juanpablonegroarq.github.io/SMP/", out = path.join(site, "og");
const places = new Function(fs.readFileSync(path.join(site, "localidades.js"), "utf8") + ";return LOCALIDADES")();
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const CSS = `body>*:not(#hero),#loc,#sbox,#chapa,#altura{display:none!important}
#hero{height:630px}#hero .in{position:static;max-width:none;padding:0}
.top h1{position:absolute;z-index:2;left:70px;top:36px}.top img{width:176px;height:176px}
#now{display:block;margin:0;text-align:left}#now>div:last-child{position:absolute;z-index:2;left:70px;top:230px;width:560px}
#place{font-size:58px;font-weight:800;line-height:1.05}#place::before{content:"Pronóstico para";display:block;font-size:38px;font-weight:600;margin-bottom:6px}
#say{font-size:32px;margin-top:20px}#meta{font-size:22px;margin-top:8px}
#disc{position:absolute;z-index:2;right:44px;top:22px;width:530px}
/* La portada queda fija hasta la próxima publicación: sin aguja. */
#aguja{display:none}`;

let batch;
const SAVED = "datos/pronostico.json";
// Un solo pedido con todas las localidades, con las mismas variables que pide la app.
// Open-Meteo a veces rechaza a los servidores de GitHub por exceso de pedidos: entonces se usa el último pronóstico publicado, de hasta 6 horas.
async function forecast(params) {
  let all;
  try {
    // Con actualizaciones seguidas, el pronóstico publicado hace menos de 35 minutos se vuelve a usar, para no agotar el límite de Open-Meteo.
    const recent = await fetch(SITE + SAVED).then(r => r.ok ? r.json() : null).catch(() => null);
    if (recent?.length == places.length && recent.every((d, k) => d.lugar == places[k].id && d.otros) && Date.now() - recent[0].bajado < 35 * 6e4) {
      fs.writeFileSync(path.join(site, SAVED), JSON.stringify(recent));
      return recent;
    }
    all = await fresh(params);
    all.forEach((d, k) => { d.lugar = places[k].id; d.bajado = Date.now(); });
    // Los otros modelos, para confirmar la lluvia; si fallan, la portada sale con el pronóstico principal.
    const extra = await fresh({ forecast_days: params.get("forecast_days"), timezone: params.get("timezone"), hourly: "precipitation,temperature_2m", models: Ajuste.MODELOS.join() }).catch(() => null);
    if (extra) all.forEach((d, k) => { d.otros = { hourly: extra[k].hourly }; });
  }
  catch (e) {
    const r = await fetch(SITE + SAVED), old = r.ok ? await r.json() : [];
    if (old.length != places.length || Date.now() - Date.parse(old[0].current.time + ":00-03:00") > 6 * 36e5) throw e;
    console.warn(`${e.message}. Se usa el pronóstico de las ${old[0].current.time.slice(11)}.`);
    all = old;
  }
  fs.writeFileSync(path.join(site, SAVED), JSON.stringify(all));
  return all;
}
async function fresh(params) {
  const q = new URLSearchParams(params);
  q.set("latitude", places.map(p => p.lat).join()); q.set("longitude", places.map(p => p.lon).join());
  for (let i = 1; ; i++) {
    try {
      const r = await fetch("https://api.open-meteo.com/v1/forecast?" + q, { signal: AbortSignal.timeout(40000) });
      if (!r.ok) throw Error("Open-Meteo respondió " + r.status);
      return await r.json();
    } catch (e) { if (i == 3) throw e; await new Promise(r => setTimeout(r, 15000 * i)); }
  }
}
const leer = f => { try { return JSON.parse(fs.readFileSync(path.join(site, "datos", f))); } catch { return null; } };
const modelo = leer("modelo.json"), sat = leer("satelite.json"), estaciones = Ajuste.estaciones(leer("smn.json"), leer("aeropuertos.json"));
// Probabilidad de lluvia en lo que queda del día y a qué hora, la misma que dice la app. Cada valor corresponde a la hora anterior.
function chance(d) {
  const now = d.current.time.slice(0, 13), H = Ajuste.satelital(Ajuste.observado(Ajuste.firme(structuredClone(d), d.otros, modelo, d.lugar), estaciones, places.find(p => p.id == d.lugar)), sat, d.lugar).hourly;
  return Ajuste.lluviaHoy(H.time.map((t, k) => ({ t, h: +t.slice(11, 13), p: H.precipitation_probability[k + 1], p6: H.prob6?.[k + 1], p12: H.prob12?.[k + 1], c: H.weather_code[k + 1] })).filter(x => x.t.slice(0, 13) >= now && x.t.slice(0, 10) == now.slice(0, 10)));
}
async function draw() {
  const browser = await chromium.launch(process.env.PLAYWRIGHT ? {} : { channel: "chrome" });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, serviceWorkers: "block", colorScheme: "light" })).newPage();
    await page.route("**/*", async route => {
      const u = new URL(route.request().url());
      if (u.hostname.startsWith("fonts.")) return route.continue();
      if (u.href.startsWith(SITE)) {
        const f = path.join(site, u.pathname.slice(new URL(SITE).pathname.length) || "index.html");
        return fs.existsSync(f) ? route.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || "application/octet-stream" }) : route.fulfill({ status: 404 });
      }
      const k = u.hostname == "api.open-meteo.com" ? places.findIndex(p => p.lat == u.searchParams.get("latitude") && p.lon == u.searchParams.get("longitude")) : -1;
      if (k < 0) return route.abort();
      const models = u.searchParams.has("models");
      while (models && !batch) await new Promise(r => setTimeout(r, 50));
      try { batch ??= forecast(u.searchParams); const { otros, ...d } = (await batch)[k]; if (models && !otros) throw Error("sin otros modelos"); await route.fulfill({ json: models ? otros : d, headers: { "access-control-allow-origin": "*" } }); } catch { await route.abort().catch(() => {}); }
    });
    fs.mkdirSync(out, { recursive: true });
    await page.goto(SITE + "#" + places[0].id);
    while (!batch) await page.waitForTimeout(100);
    const all = await batch;
    await page.goto(SITE + "?con-datos#" + places[0].id); // Si el pronóstico tardó, la primera carga pudo quedar sin datos.
    await page.addStyleTag({ content: CSS });
    for (const [k, p] of places.entries()) {
      await page.evaluate(id => { location.hash = id; }, p.id);
      await page.waitForFunction(n => document.getElementById("place").textContent == n && document.querySelector("#anillo path") && document.getElementById("meta").textContent, p.titulo || p.nombre, { timeout: 20000 });
      await page.evaluate(async t => { await document.fonts.ready; const say = document.getElementById("say"); say.textContent = t || say.textContent.split(/(?<=\.) /)[0]; }, (({ p, hora }) => p < 20 ? "" : `Lluvia hoy: ${p} % a las ${hora} h`)(chance(all[k])));
      if (p.vista) await page.evaluate(t => { document.getElementById("place").textContent = t; }, p.vista);
      await page.screenshot({ path: path.join(out, p.id + ".jpg"), type: "jpeg", quality: 84 });
    }
  } finally { await browser.close(); }
}
try { await draw(); console.log(places.length, "portadas creadas"); }
catch (e) {
  // Si falla, quedan las portadas ya publicadas, que llevan su propia hora.
  console.error("No se pudieron crear las portadas:", e.message);
  fs.mkdirSync(out, { recursive: true });
  for (const p of places) {
    const f = path.join(out, p.id + ".jpg");
    if (fs.existsSync(f)) continue;
    const r = await fetch(`${SITE}og/${p.id}.jpg`).catch(() => null);
    if (r?.ok) fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
}
