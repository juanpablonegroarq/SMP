// Cámaras cercanas a la localidad: las de esta lista, con el reproductor de YouTube de cada canal, y las de Windy,
// que baja scripts/recolectar.py en datos/camaras.json.
const Camaras = (() => {
  const $ = id => document.getElementById(id);
  const YT = "https://www.youtube-nocookie.com/embed/";
  // Si un canal empieza otra transmisión, cambia el código del video: el enlace "web" lleva a la vigente.
  const FIJAS = [
    { id: "paseos", nombre: "Villa Pueyrredón", lat: -34.581, lon: -58.503, ver: YT + "xoyKM6BQceM", de: "Gentileza Paseos y Turismo", web: "https://www.youtube.com/watch?v=xoyKM6BQceM" },
    { id: "uade", nombre: "9 de Julio, UADE", lat: -34.6169, lon: -58.3816, ver: YT + "BSVP7Z0sO2g", de: "UADE", web: "https://www.youtube.com/channel/UCJbgNz5VfETvD_wd4KiF2yQ/live" },
    { id: "mardelsud", nombre: "Mar del Sud", lat: -38.3417, lon: -57.9917, ver: YT + "KGnQshzrwNs", de: "Mar del Sud", web: "https://www.youtube.com/channel/UCBeVyugrRCdu9TYwQlf1aLQ/live" }
  ];
  // Cámaras de Windy que no muestran el cielo.
  const SIN_CIELO = [1691337947];
  let lista = [], cur, vista;
  const km = c => Math.hypot(c.lat - cur.lat, (c.lon - cur.lon) * Math.cos(cur.lat * Math.PI / 180)) * 111;
  // Más lejos de 30 km, el cielo ya puede ser otro.
  const cerca = () => [...FIJAS, ...lista.filter(c => c.ver.startsWith("https://webcams.windy.com/") && !SIN_CIELO.includes(c.id))].filter(c => km(c) <= 30).sort((a, b) => km(a) - km(b)).slice(0, 5);
  function mostrar() {
    if (!cur) return;
    const cs = cerca();
    $("cam").hidden = !cs.length;
    if (!cs.length) { $("cam-f").replaceChildren(); vista = null; return; }
    const c = cs.find(x => x.id == vista?.id) || cs[0], d = Math.round(km(c));
    $("cam-s").hidden = cs.length < 2;
    $("cam-s").replaceChildren(...cs.map(x => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = x.nombre; b.setAttribute("aria-pressed", x == c);
      b.onclick = () => { vista = x; mostrar(); [...$("cam-s").children].find(y => y.getAttribute("aria-pressed") == "true")?.focus(); };
      return b;
    }));
    $("cam-t").textContent = `A ${d < 1 ? "menos de 1" : d} km de ${cur.nombre}.`;
    const a = document.createElement("a");
    a.href = c.web || "https://www.windy.com/webcams/" + c.id; a.textContent = c.de || "windy.com";
    $("cam-p").replaceChildren("Cámara: ", a, ". ");
    $("cam-w").hidden = !!c.de;
    if ($("cam-f").firstChild?.src != c.ver) {
      const f = document.createElement("iframe");
      f.title = `Cámara: ${c.nombre}`; f.loading = "lazy"; f.allowFullscreen = true; f.allow = "autoplay; encrypted-media; picture-in-picture"; f.referrerPolicy = "strict-origin-when-cross-origin"; f.src = c.ver;
      $("cam-f").replaceChildren(f);
    }
    vista = c;
  }
  return {
    go(p) { cur = p; vista = null; mostrar(); },
    async refresh() {
      try { const r = await fetch("datos/camaras.json", { cache: "no-cache" }); if (r.ok) lista = (await r.json()).camaras || []; } catch (e) { console.error(e); }
      mostrar();
    }
  };
})();
