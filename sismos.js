// Sismos cerca de la localidad, según el INPRES, y riesgo sísmico de la zona. Los sismos los prepara scripts/recolectar.py en datos/sismos.json.
const Sismos = (() => {
  const $ = id => document.getElementById(id), rad = Math.PI / 180, PUNTOS = ["norte", "noreste", "este", "sudeste", "sur", "sudoeste", "oeste", "noroeste"], R = 300;
  // Zona sísmica del reglamento INPRES-CIRSOC 103, por departamento. Las localidades de la zona 0 (peligrosidad muy reducida) no figuran.
  // Los departamentos de Ushuaia y de Futaleufú (Esquel) abarcan varias zonas.
  const ZONA = { mendoza: 4, "san-juan": 4, salta: 3, "san-salvador-de-jujuy": 3, "san-miguel-de-tucuman": 2, catamarca: 2, "la-rioja": 2, "san-luis": 2, "villa-la-angostura": 2, "el-bolson": 2, esquel: [1, 2], cordoba: 1, "santiago-del-estero": 1, neuquen: 1, "rio-gallegos": 1, "el-calafate": 1, ushuaia: [1, 3] };
  const PELIGRO = ["muy reducida", "reducida", "moderada", "elevada", "muy elevada"];
  let place, data;
  const n = v => Math.round(v).toLocaleString("es-AR"), mg = v => v.toFixed(1).replace(".", ","), at = s => Date.parse(s.hora + ":00-03:00");
  const lejos = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(b.lat * rad)) * 111.2;
  const zona = p => ZONA[p.id] ?? (p.id == "aqui" ? LOCALIDADES.filter(l => ZONA[l.id] && lejos(l, p) < 30).sort((a, b) => lejos(a, p) - lejos(b, p)).map(l => ZONA[l.id])[0] : undefined);
  function cercanos(p, dias, now = Date.now()) {
    return (data?.sismos || []).filter(s => now - at(s) < dias * 864e5).map(s => {
      const y = (s.lat - p.lat) * 111.2, x = (s.lon - p.lon) * 111.2 * Math.cos(p.lat * rad);
      return { ...s, x, y, km: Math.hypot(x, y), hacia: PUNTOS[Math.round(((Math.atan2(x, y) / rad + 360) % 360) / 45) % 8] };
    }).filter(s => s.km <= R).sort((a, b) => at(b) - at(a));
  }
  // Los que importan en la portada: de las últimas 24 horas, sentidos o fuertes y no muy lejos. Uno automático de menos de 4 puede ser un error.
  const importa = s => s.sentido && s.km <= 200 || s.mg >= 4.5 && Math.hypot(s.km, s.prof) <= 200 || s.mg >= 5.5;
  const cuando = s => { const dia = t => new Date(t - 3 * 36e5).toISOString().slice(0, 10), d = Math.round((Date.parse(dia(Date.now())) - Date.parse(dia(at(s)))) / 864e5); return `${d == 0 ? "hoy" : d == 1 ? "ayer" : `el ${new Date(s.hora.slice(0, 10) + "T12:00").toLocaleDateString("es-AR", { day: "numeric", month: "long" })}`} a las ${s.hora.slice(11, 16)}`; };
  const donde = s => s.km < 5 ? "en la zona" : `a ${n(s.km)} km hacia el ${s.hacia}`;
  function mapa(l) {
    const k = 150 / R, cos = Math.cos(place.lat * rad), edad = s => (Date.now() - at(s)) / 864e5, out = [];
    const nombres = LOCALIDADES.map(q => ({ t: q.nombre.replace("San Fernando del Valle de ", "").replace("San Miguel de T", "T").replace("San Salvador de J", "J"), x: (q.lon - place.lon) * 111.2 * cos * k, y: (place.lat - q.lat) * 111.2 * k })).filter(q => Math.hypot(q.x, q.y) > 14 && Math.hypot(q.x, q.y) < 135);
    for (const q of nombres) if (out.length < 5 && !out.some(o => Math.abs(o.x - q.x) < 60 && Math.abs(o.y - q.y) < 16)) out.push(q);
    return `<svg viewBox="-170 -170 340 340" role="img" aria-label="Mapa de sismos alrededor de ${place.nombre}, hasta ${R} km"><g fill="none" stroke="var(--line)"><circle r="150"/><circle r="100"/><circle r="50"/><path d="M-150 0H150M0 -150V150"/></g>`
      + [...l].sort((a, b) => b.mg - a.mg).map(s => `<circle cx="${(s.x * k).toFixed(1)}" cy="${(-s.y * k).toFixed(1)}" r="${Math.max(3, 3 + (s.mg - 2.5) * 3.4).toFixed(1)}" fill="${s.sentido ? "var(--sis)" : "var(--sis2)"}" fill-opacity="${edad(s) < 1 ? .95 : edad(s) < 7 ? .6 : .3}" stroke="var(--bg)" stroke-width=".8"/>`).join("")
      + `<g class="l" text-anchor="middle">${out.map(o => `<circle cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="2"/><text x="${o.x.toFixed(1)}" y="${(o.y - 5).toFixed(1)}">${o.t}</text>`).join("")}</g><circle r="5" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/><g text-anchor="middle"><text y="-155">N</text><text y="165">S</text><text x="161" y="5">E</text><text x="-161" y="5">O</text></g><g class="k"><text x="4" y="145">300 km</text><text x="4" y="95">200 km</text><text x="4" y="45">100 km</text></g></svg>`;
  }
  function render() {
    const z = zona(place), l = cercanos(place, 30), ver = z != null || place.lat < -20 && l.some(importa);
    $("sis").hidden = !ver; $("sismo").replaceChildren();
    if (!ver) return;
    const viejo = !data || Date.now() - Date.parse(data.actualizado) > 6 * 36e5, a = [].concat(z ?? []), top = viejo ? null : l.filter(s => Date.now() - at(s) < 864e5 && importa(s)).sort((x, y) => y.mg - x.mg)[0];
    $("sis-z").innerHTML = !a.length ? "" : a.length > 1 ? `<b>Zona sísmica ${a[0]} a ${a[1]} de 4</b><span>Peligrosidad entre ${PELIGRO[a[0]]} y ${PELIGRO[a[1]]}, según el lugar</span>` : `<b>Zona sísmica ${a[0]} de 4</b><span>Peligrosidad ${PELIGRO[a[0]]}</span>`;
    $("sis-e").innerHTML = a.length ? [1, 2, 3, 4].map(i => `<i class="${i <= a.at(-1) ? i > a[0] ? "medio" : "si" : ""}"></i>`).join("") : "";
    if (viejo) { $("sis-t").textContent = "No tengo datos recientes de sismos."; $("sis-m").replaceChildren(); $("sis-l").replaceChildren(); return; }
    // El archivo empieza a guardar los sismos desde que se publicó: el período es el que de verdad cubre, hasta 30 días.
    const dias = Math.min(30, Math.max(1, Math.floor((Date.now() - Date.parse(data.desde + ":00-03:00")) / 864e5))), sent = l.filter(s => s.sentido).length, lapso = dias == 1 ? "en el último día" : `en los últimos ${dias} días`;
    $("sis-t").textContent = l.length ? `${l.length == 1 ? "Un sismo" : `${l.length} sismos`} a menos de ${R} km ${lapso}. ${sent ? sent == 1 ? "Uno se sintió." : `${sent} se sintieron.` : "Ninguno figura como sentido."}` : `Sin sismos registrados a menos de ${R} km ${lapso}.`;
    $("sis-m").innerHTML = mapa(l);
    $("sis-l").innerHTML = l.slice(0, 6).map(s => `<li${s.sentido ? ' class="s"' : ""}><b>${mg(s.mg)}</b><div><span>${donde(s)[0].toUpperCase() + donde(s).slice(1)}</span><small>${cuando(s)[0].toUpperCase() + cuando(s).slice(1)}, a ${n(s.prof)} km de profundidad${s.sentido ? ". Se sintió" : ""}${s.auto ? ". Dato automático, sin revisar" : ""}</small></div></li>`).join("");
    if (top) { $("sismo").innerHTML = `<button type="button"><span>Sismo de magnitud ${mg(top.mg)} ${donde(top)}, ${cuando(top)}</span></button>`; }
  }
  async function refresh() {
    try { const r = await fetch("datos/sismos.json", { cache: "no-cache" }); if (!r.ok) throw Error("HTTP " + r.status); data = await r.json(); } catch (e) { console.error(e); }
    if (place) render();
  }
  $("sismo").onclick = () => $("sis").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  return { refresh, cercanos, go(p) { place = p; render(); } };
})();
