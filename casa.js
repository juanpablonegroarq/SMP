// Recuadro de una estación particular. Solo aparece en los dispositivos donde se abrió su enlace privado (#mi-estacion=...). En la app instalada, que guarda sus datos aparte, se pega tocando cinco veces el logo.
// El código del enlace se guarda en el dispositivo y viaja en una cabecera; el servicio (cloudflare/worker.js, /casa) no entrega nada sin ella.
const Casa = (() => {
  const $ = id => document.getElementById(id), DIR = "https://smp-aeropuertos.juanpablonegroarq.workers.dev/casa";
  let datos = null, abierto = false, nota = "", toques = [];
  const clave = () => { try { return localStorage.getItem("smp:casa") || ""; } catch { return ""; } };
  const guardar = v => { try { v ? localStorage.setItem("smp:casa", v) : localStorage.removeItem("smp:casa"); } catch { } };
  const num = (x, d = 0) => x.toLocaleString("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d });
  // Toma el código del enlace y lo saca enseguida de la barra de direcciones.
  const tomar = t => { const m = /#mi-estacion=([\w-]{30,64})/.exec(t); if (m) guardar(m[1]); return !!m; };
  const deLaBarra = () => { if (!tomar(location.hash)) return false; history.replaceState(history.state, "", location.pathname + location.search); return true; };
  deLaBarra();
  function render() {
    const c = clave(), l = datos?.lecturas || [], m = l.at(-1);
    $("casa").hidden = !c && !abierto; $("casa-f").hidden = !!c; $("casa-v").hidden = !c;
    $("casa-n").textContent = nota;
    if (!c) return;
    $("casa-d").hidden = !m;
    if (!m) { if (datos) $("casa-n").textContent = datos.error ? `Sin mediciones: ${datos.error}.` : "Todavía no hay mediciones."; return; }
    const t = l.map(x => x[1]), viejo = Date.now() - m[0] > 45 * 6e4, hora = new Date(m[0]).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hour12: false, ...(viejo ? { day: "numeric", month: "numeric" } : {}) });
    $("casa-t").textContent = num(m[1], 1) + "°";
    $("casa-l").innerHTML = [["Humedad", m[2] != null && num(m[2]) + " %"], ["Viento", m[3] != null && num(m[3]) + " km/h" + (m[4] > m[3] + .5 ? `, ráfaga ${num(m[4])}` : "")], ["Presión", m[5] != null && Math.round(m[5]) + " hPa"], ["Lluvia de hoy", m[6] != null && num(m[6], 1) + " mm"], [l[0][0] < Date.now() - 23 * 36e5 ? "Últimas 24 h" : "Desde que mide", `${num(Math.min(...t), 1)}° a ${num(Math.max(...t), 1)}°`]].filter(x => x[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    if (!nota) $("casa-n").textContent = viejo ? `Atención: la última medición es del ${hora}.` : `Medido a las ${hora}. Este recuadro es privado.`;
  }
  async function refresh() {
    const c = clave(); if (!c) return render();
    try {
      const r = await fetch(DIR, { headers: { "x-clave": c }, cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (r.status == 401) { guardar(""); datos = null; abierto = true; nota = "Ese enlace ya no sirve. Pegá el nuevo."; return render(); }
      if (!r.ok) throw Error("HTTP " + r.status);
      datos = await r.json(); nota = "";
    } catch (e) { console.warn("Mi estación: no disponible.", e.message); nota = "No se pudo leer la estación. Se vuelve a probar en un rato."; }
    render();
  }
  $("casa-f").onsubmit = e => { e.preventDefault(); if (!tomar($("casa-c").value)) { nota = "Ese no es el enlace de la estación."; return render(); } $("casa-c").value = ""; nota = "Leyendo la estación…"; render(); refresh(); };
  $("casa-x").onclick = () => { guardar(""); datos = null; abierto = false; nota = ""; render(); };
  const abrir = () => { abierto = true; render(); $("casa").scrollIntoView({ block: "center" }); if (!clave()) $("casa-c").focus(); };
  document.querySelector('img[src$="logo.svg"]')?.addEventListener("click", () => { const t = Date.now(); toques = [...toques.filter(x => t - x < 3000), t]; if (toques.length >= 5) { toques = []; abrir(); } });
  addEventListener("hashchange", () => { if (deLaBarra()) refresh(); });
  return { refresh };
})();
