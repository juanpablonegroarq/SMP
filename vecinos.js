// "¿Estás en Tigre? Contanos si llueve." La respuesta va al servicio de Cloudflare (cloudflare/worker.js), sin nombre ni ubicación.
// Cuando dos o más coinciden, y no hay una estación o un aeropuerto a menos de 10 km con datos recientes, valen como una medición: corrigen el tiempo de ahora y la probabilidad de las horas siguientes.
const Vecinos = (() => {
  const $ = id => document.getElementById(id), DIR = "https://smp-aeropuertos.juanpablonegroarq.workers.dev/lluvia";
  let place = null, datos = null, nota = "", ocupado = false, aviso = () => { };
  const lugar = () => place?.id == "aqui" ? place.cerca : place;
  const mias = () => { try { return JSON.parse(localStorage.getItem("smp:llueve")) || {}; } catch { return {}; } };
  const guardar = v => { try { localStorage.setItem("smp:llueve", JSON.stringify(v)); } catch { } };
  // Vale si coinciden al menos dos y son el triple de los que dicen lo contrario.
  const dice = (l, ahora = Date.now()) => {
    const d = datos?.[l?.id];
    if (!d || ahora - Date.parse(d.hora + ":00-03:00") > 30 * 6e4) return null;
    return d.si >= 2 && d.si >= 3 * d.no ? { si: true, hora: d.hora } : d.no >= 2 && d.no >= 3 * d.si ? { si: false, hora: d.hora } : null;
  };
  const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111;
  const vale = (l, medidas) => !medidas.some(e => km(l, e) < 10 && Date.now() - Date.parse(e.obs.hora + ":00-03:00") < 75 * 6e4);
  const estaciones = medidas => LOCALIDADES.map(l => [l, dice(l)]).filter(([l, d]) => d && vale(l, medidas)).map(([l, d]) => ({ lat: l.lat, lon: l.lon, obs: { hora: d.hora, estado: d.si ? "Lluvia, según avisó la gente" : "Parcialmente nublado" } }));
  function render() {
    const l = lugar(), box = $("llueve"); box.hidden = !l || !datos;
    if (box.hidden) return;
    const d = datos[l.id], m = mias()[l.id], hace = m && Math.round((Date.now() - m.t) / 6e4), c = (n, t) => n == 1 ? `1 persona avisó que ${t}` : `${n} personas avisaron que ${t}`;
    $("llueve-t").textContent = `¿Estás en ${l.nombre}?`;
    $("llueve-p").textContent = d && (d.si || d.no) ? `En la última media hora, ${[d.si && c(d.si, "llueve"), d.no && c(d.no, "no llueve")].filter(Boolean).join(" y ")}.` : "Contanos si llueve ahora. Ayuda a corregir SMP donde no hay una estación cerca.";
    for (const [id, si] of [["llueve-si", true], ["llueve-no", false]]) { $(id).disabled = ocupado; $(id).setAttribute("aria-pressed", !!m && hace < 30 && m.si == si); }
    $("llueve-n").textContent = nota;
  }
  async function pedir(cuerpo) {
    const r = await fetch(DIR, { signal: AbortSignal.timeout(10000), ...(cuerpo ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) } : { cache: "no-cache" }) });
    if (!r.ok) throw Error("HTTP " + r.status);
    const j = await r.json(); if (!j.lluvia) throw Error("el servicio todavía no recibe respuestas");
    datos = j.lluvia;
  }
  async function contar(si) {
    const l = lugar(); if (!l || ocupado) return;
    ocupado = true; nota = ""; render();
    try { await pedir({ loc: l.id, si }); guardar({ ...mias(), [l.id]: { si, t: Date.now() } }); nota = "¡Gracias! Podés cambiar la respuesta si el tiempo cambia."; } catch (e) { console.error(e); nota = "No se pudo enviar. Probá de nuevo en un rato."; }
    ocupado = false; render(); aviso();
  }
  $("llueve-si").onclick = () => contar(true); $("llueve-no").onclick = () => contar(false);
  return {
    dice, estaciones,
    go(p) { place = p; nota = ""; render(); },
    async refresh() { try { await pedir(); } catch (e) { console.warn("Respuestas de la gente: no disponibles.", e.message); } render(); aviso(); },
    alCambiar(f) { aviso = f; },
  };
})();
