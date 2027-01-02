// Crea una página por localidad dentro del sitio, para que cada enlace compartido tenga su portada.
// Uso: node scripts/paginas.mjs _site
import fs from "node:fs";
import path from "node:path";
const site = process.argv[2], URL_SITE = "https://juanpablonegroarq.github.io/SMP/";
const places = new Function(fs.readFileSync(path.join(site, "localidades.js"), "utf8") + ";return LOCALIDADES")();
const html = fs.readFileSync(path.join(site, "index.html"), "utf8");
const swap = (s, from, to) => { if (s.split(from).length != 2) throw Error("No se encontró una sola vez: " + from); return s.replace(from, () => to); };
const stamp = Math.floor(Date.now() / 6e4); // Dirección nueva en cada publicación: WhatsApp no reutiliza la imagen anterior.
for (const p of places) {
  const url = `${URL_SITE}${p.id}/`, text = `Pronóstico para ${p.vista || p.nombre}`;
  let s = html.replace(/<script>document\.write\(.*?<\/script>/, '<base href="../">');
  if (s == html) throw Error("Falta la base en index.html");
  s = swap(s, 'name="description" content="Pronóstico del tiempo"', `name="description" content="${text}"`);
  s = swap(s, 'property="og:description" content="Pronóstico del tiempo"', `property="og:description" content="${text}"`);
  s = swap(s, `property="og:url" content="${URL_SITE}"`, `property="og:url" content="${url}"`);
  if (fs.existsSync(path.join(site, "og", p.id + ".jpg"))) s = swap(s, `property="og:image" content="${URL_SITE}og.png"`, `property="og:image" content="${URL_SITE}og/${p.id}.jpg?t=${stamp}"`);
  else console.warn("Sin portada propia:", p.id);
  fs.mkdirSync(path.join(site, p.id), { recursive: true });
  fs.writeFileSync(path.join(site, p.id, "index.html"), s);
}
console.log(places.length, "páginas de localidades");
