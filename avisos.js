// Alertas al celular (Web Push). El envío lo hace cloudflare/worker.js; acá se activan, se cambian de localidad y se dan de baja.
const Avisos = (() => {
  const $ = id => document.getElementById(id), URL_SERVICIO = "https://smp-aeropuertos.juanpablonegroarq.workers.dev/push";
  let place = null, clave = "", conLluvia = false, quiere = true, sub = null, ocupado = false, nota = "", pasos = false;
  const guardado = () => { try { return JSON.parse(localStorage.getItem("smp:avisos")); } catch { return null; } };
  const guardar = v => { try { v ? localStorage.setItem("smp:avisos", JSON.stringify(v)) : localStorage.removeItem("smp:avisos"); } catch { } };
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform == "MacIntel" && navigator.maxTouchPoints > 1;
  const instalada = navigator.standalone === true || matchMedia("(display-mode:standalone)").matches;
  const sirve = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window, falta = iphone && !instalada;
  // El SMN no emite alertas para Brasil, y no está comprobado que las emita para la Antártida y las Malvinas.
  const lugar = () => { const l = place?.id == "aqui" ? place.cerca : place; return l && l.zona != "Brasil" && l.zona != "Antártida e Islas Malvinas" ? l : null; };
  const pedir = async (ruta, datos) => { const r = await fetch(URL_SERVICIO + ruta, { signal: AbortSignal.timeout(15000), ...(datos ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(datos) } : {}) }); if (!r.ok) throw Error("HTTP " + r.status); return r.json(); };
  const alta = (s, l, lluvia) => { const j = s.toJSON(); return pedir("/alta", { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, loc: l.id, nombre: l.nombre, lluvia: conLluvia && !!lluvia }); };
  const listo = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(Error("el navegador no activó el service worker")), 10000))]);
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

  function render() {
    const l = lugar(), g = sub && guardado(), box = $("avisar");
    box.hidden = !l && !g || !clave || !sirve && !falta;
    if (box.hidden) return;
    const aca = g && l && g.loc == l.id, boton = (t, f, c) => { const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.disabled = ocupado; b.className = c || ""; b.onclick = f; return b; };
    $("avisar-t").textContent = g ? `Recibís las alertas de ${g.nombre}` : `Alertas de ${l.nombre} en tu celular`;
    $("avisar-p").textContent = g ? "Te llegan a este dispositivo, aunque tengas SMP cerrada." : `Te avisamos cuando el SMN emita una alerta${JUNTO_AL_RIO.includes(l.id) ? ", se espere una creciente o una bajante del río" : ""} o SMP calcule calor o frío extremos, aunque tengas la app cerrada.`;
    $("avisar-b").replaceChildren(...[!g && boton(ocupado ? "Activando…" : "Recibir alertas", falta ? () => { pasos = !pasos; render(); } : activar), g && l && !aca && boton(ocupado ? "Cambiando…" : `Cambiar a ${l.nombre}`, activar), g && boton("Dejar de recibir", baja, "menor")].filter(Boolean));
    // El aviso de lluvia es aparte y se puede sacar sin perder las alertas.
    $("avisar-l").hidden = !conLluvia; $("avisar-c").checked = g ? !!g.lluvia : quiere; $("avisar-c").disabled = ocupado;
    $("avisar-i").hidden = !(falta && pasos); $("avisar-n").textContent = nota;
  }
  async function hacer(f) { if (ocupado) return; ocupado = true; nota = ""; render(); try { await f(); } catch (e) { console.error(e); nota = "No se pudo completar. Probá de nuevo en un rato."; } ocupado = false; render(); }
  const activar = () => hacer(async () => {
    const l = lugar(), permiso = await Notification.requestPermission();
    if (permiso != "granted") { nota = permiso == "denied" ? "Las notificaciones de SMP están bloqueadas. Podés permitirlas en los ajustes del dispositivo o del navegador." : ""; return; }
    const reg = await listo();
    let s = await reg.pushManager.getSubscription();
    // Si la suscripción se hizo con otra clave del servicio, no sirve: se hace de nuevo.
    const k = s?.options?.applicationServerKey, igual = k && String(new Uint8Array(k)) == String(bytes(clave));
    if (s && !igual) { await s.unsubscribe(); s = null; }
    s ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clave) });
    const g = sub && guardado(), lluvia = conLluvia && (g ? !!g.lluvia : quiere);
    await alta(s, l, lluvia);
    sub = s; guardar({ loc: l.id, nombre: l.nombre, e: s.endpoint, lluvia });
  });
  $("avisar-c").onchange = e => {
    const g = sub && guardado(), si = e.target.checked;
    if (!g) { quiere = si; return; }
    hacer(async () => { await alta(sub, { id: g.loc, nombre: g.nombre }, si); guardar({ ...g, lluvia: si }); nota = si ? "Listo, también te vamos a avisar cuando sea probable que llueva." : "Listo, solo vas a recibir las alertas."; });
  };
  const baja = () => hacer(async () => {
    const s = sub; await pedir("/baja", { endpoint: s.endpoint }); await s.unsubscribe(); sub = null; guardar(null); nota = "Listo, no vas a recibir más alertas en este dispositivo.";
  });
  async function empezar() {
    if (!sirve && !falta) return;
    try {
      ({ clave, lluvia: conLluvia = false } = await pedir("/clave"));
      render(); // La tarjeta no espera al service worker: en algunos navegadores tarda o no llega.
      if (sirve) {
        sub = await (await listo()).pushManager.getSubscription();
        const g = guardado(), l = g && LOCALIDADES.find(x => x.id == g.loc);
        // El navegador puede cambiar la dirección de envío: se avisa al servicio.
        if (sub && l && g.e != sub.endpoint) { await alta(sub, l, g.lluvia); guardar({ ...g, e: sub.endpoint }); }
      }
    } catch (e) { console.warn("Alertas al celular: todavía no disponibles.", e.message); }
    render();
  }
  empezar();
  return { go(p) { place = p; nota = ""; render(); } };
})();
