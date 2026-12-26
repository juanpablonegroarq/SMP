// Escribe el resumen de hoy en la terminal: node scripts/resumen.mjs
// Antes conviene correr scripts/recolectar.py, que baja los datos del SMN y del río.
import fs from "node:fs";
await import("../ajuste.js");
await import("../resumen.js");
const leer = f => { try { return JSON.parse(fs.readFileSync(new URL("../datos/" + f, import.meta.url))); } catch { return null; } };
const rio = leer("rio.json"), smn = leer("smn.json");
try {
  const r = await fetch(Resumen.url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Error("Open-Meteo respondió " + r.status);
  // Si los otros modelos no responden, sale igual con el pronóstico principal.
  const otros = await fetch(Resumen.urlModelos, { signal: AbortSignal.timeout(20000) }).then(x => x.ok ? x.json() : null).catch(() => null);
  console.log(Resumen.text(Ajuste.temperatura(Ajuste.firme(await r.json(), otros, leer("modelo.json"), "centro"), leer("correccion.json"), smn, Resumen.lugar, leer("aeropuertos.json")), { rio }));
} catch (e) {
  console.error("Se usa el SMN:", e.message);
  console.log(Resumen.textSmn(smn, { rio }));
}
