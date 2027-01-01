// Crecientes y bajantes: alturas observadas y pronosticadas por el INA (datos/rio.json).
// Las escalas con "rio" son de otro río: se miden una vez por día y su pronóstico es semanal, salvo las que tienen "marea", que se muestran como las del Río de la Plata.
const Rio = (() => {
  const $ = id => document.getElementById(id), num = v => v.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let data, place, sel, river, wk;
  const short = t => `${new Date(t + "Z").toLocaleDateString("es-AR", { weekday: "short", timeZone: "UTC" })} ${+t.slice(8, 10)}/${+t.slice(5, 7)}`;
  const nowKey = () => new Date().toLocaleString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).replace(" ", "T").slice(0, 16);
  const ms = t => Date.parse(t + "Z"), when = t => `${new Date(t + "Z").toLocaleDateString("es-AR", { weekday: "short", day: "numeric", timeZone: "UTC" })} ${t.slice(11, 16)}`;
  const state = (v, e) => v >= e.evacuacion ? "nivel de evacuación" : v >= e.alerta ? "nivel de alerta" : v <= e.bajas ? "aguas bajas" : "nivel normal";
  const near = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * .82);
  // Máximos y mínimos de marea: el valor más alto o más bajo en ±3 horas.
  const peaks = p => p.filter((x, i) => { const w = p.slice(Math.max(0, i - 3), i + 4).map(q => q[1]); return i > 0 && i < p.length - 1 && (x[1] == Math.max(...w) || x[1] == Math.min(...w)) && Math.max(...w) - Math.min(...w) > .05; }).filter((x, i, a) => !i || ms(x[0]) - ms(a[i - 1][0]) > 2 * 36e5);
  // Río que corresponde a la localidad: el de la escala más cercana, si está a menos de 30 km, o el de la Plata cerca de Buenos Aires.
  function choose() {
    const e = data?.escalas.reduce((a, b) => !a || near(b, place) < near(a, place) ? b : a, null);
    river = e?.rio && near(e, place) < .27 ? e.rio : Math.hypot(place.lat + 34.6, place.lon + 58.4) <= .8 ? "" : undefined;
    $("rio").hidden = river == null; $("rio-pla").hidden = $("viento").hidden = river !== ""; $("rio-par").hidden = !river;
  }
  // Altura de ahora en la portada, para las localidades que están sobre el río. Con marea importa que la medición sea reciente: se usa la escala más cercana que esté al día.
  const COSTA = ["vicente-lopez", "san-isidro", "san-fernando", "tigre", "avellaneda", "quilmes", "la-plata", "escobar", "zarate", "campana"], CAUCE = { "San Fernando": "Luján" };
  function cover(t) {
    const el = $("altura"), l = place.id == "aqui" ? place.cerca : place;
    el.replaceChildren();
    if (!data || river == null) return;
    const list = data.escalas.filter(e => (e.rio || "") == river && e.obs.length).sort((a, b) => near(a, place) - near(b, place)), marea = !river || list[0]?.marea;
    if (!list[0] || marea && !(place.zona == "Ciudad de Buenos Aires" || COSTA.includes(l?.id))) return;
    const age = e => (ms(t) - ms(e.obs.at(-1)[0])) / 36e5, e = marea && list.find(x => age(x) < 4 && near(x, place) < .45) || list[0], o = e.obs.at(-1);
    if (age(e) > 7 * 24) return;
    // Tendencia: en la última hora con marea, en los últimos dos días en los demás ríos.
    const h = marea ? 1 : 48, b = e.obs.findLast(p => ms(o[0]) - ms(p[0]) >= h * 36e5), d = b && ms(o[0]) - ms(b[0]) < h * 36e5 * 2 ? o[1] - b[1] : 0, trend = d > .03 ? ", subiendo" : d < -.03 ? ", bajando" : "";
    const c = river || CAUCE[e.nombre], at = o[0].slice(0, 10) != t.slice(0, 10) ? ` el ${+o[0].slice(8, 10)}/${+o[0].slice(5, 7)}` : o[0].slice(11) != "00:00" ? ` a las ${o[0].slice(11, 16)}` : "", over = o[1] >= e.evacuacion ? "Supera el nivel de evacuación" : o[1] >= e.alerta ? "Supera el nivel de alerta" : "";
    const a = document.createElement("button"), v = document.createElement("b"), n = document.createElement("span");
    a.type = "button"; a.onclick = () => $("rio").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    v.textContent = `${num(o[1])} m`; n.textContent = `${c ? "Río " + c : "Río de la Plata"} en ${e.nombre}${at}${trend}`;
    a.append(v, n);
    // Máxima prevista en los próximos 3 días o, donde el INA solo pronostica por semana, en las próximas dos.
    const next = (e.prono || []).filter(p => p[0] >= t), pronto = next.filter(p => ms(p[0]) <= ms(t) + 72 * 36e5), l3 = pronto.length || marea ? pronto : next, top = l3.length && l3.reduce((a, b) => b[1] > a[1] ? b : a);
    if (over) { const s = document.createElement("strong"); s.textContent = over; a.append(s); }
    if (top) { const s = document.createElement("em"); s.textContent = `Máxima prevista: ${num(top[1])} m, ${marea ? when(top[0]).replace(/,? (\d\d:)/, top[0].slice(11, 13) == "01" ? " a la $1" : " a las $1") : short(top[0])}.${top[1] >= e.evacuacion && !(o[1] >= e.evacuacion) ? " Superaría el nivel de evacuación." : top[1] >= e.alerta && !(o[1] >= e.alerta) ? " Superaría el nivel de alerta." : ""}`; a.append(s); }
    el.append(a);
  }
  function render() {
    if (!place) return;
    choose();
    const t = nowKey(); cover(t);
    if (!data || river == null) return;
    const list = data.escalas.filter(e => (e.rio || "") == river && (e.obs.length || e.prono?.length));
    const withP = list.filter(e => e.prono?.some(p => p[0] >= t));
    const e = sel && list.find(x => x.nombre == sel) || (withP.length && !list.some(x => x.rio && !x.marea) ? withP : list).slice().sort((a, b) => near(a, place) - near(b, place))[0];
    if (!e) return fail();
    wk = river && !e.marea;
    const at = wk ? short : when, name = river ? `río ${river}` : "Río de la Plata";
    $("rio-loc").replaceChildren(...list.map(x => new Option(x.nombre + (withP.includes(x) ? "" : " (sin pronóstico)"), x.nombre, false, x == e)));
    // Las crecientes se avisan hasta 3 días antes. Donde el INA solo pronostica a 1 y 2 semanas (Paraná), se usa ese dato.
    const o = e.obs.at(-1), next = (e.prono || []).filter(p => p[0] >= t), pronto = next.filter(p => ms(p[0]) <= ms(t) + 72 * 36e5), plazo = pronto.length || !wk ? pronto : next, top = plazo.length && plazo.reduce((a, b) => b[1] > a[1] ? b : a), low = plazo.length && plazo.reduce((a, b) => b[1] < a[1] ? b : a);
    const before = o && e.obs.findLast(p => ms(o[0]) - ms(p[0]) >= 48 * 36e5), diff = before ? o[1] - before[1] : 0, trend = diff > .03 ? " y subiendo" : diff < -.03 ? " y bajando" : "";
    const over = wk && o ? o[1] >= e.evacuacion ? "nivel de evacuación" : o[1] >= e.alerta ? "alerta" : "" : "";
    const title = wk ? (over ? `El ${river} está en ${over}${trend}` : top && top[1] >= e.alerta ? `El ${river} llegaría al nivel de ${top[1] >= e.evacuacion ? "evacuación" : "alerta"}` : `Altura del río ${river}`) : !plazo.length ? `Alturas del ${name}` : top[1] >= e.alerta ? `Creciente: el río${river ? " " + river : ""} llegaría a ${num(top[1])} m el ${when(top[0])}` : low[1] <= e.bajas ? `Bajante: el río${river ? " " + river : ""} bajaría a ${num(low[1])} m el ${when(low[0])}` : "Sin crecientes ni bajantes fuertes previstas";
    $("rio-t").textContent = title; $("rio").classList.toggle("alerta", !!over || !!plazo.length && top[1] >= e.alerta);
    const facts = [];
    if (o) facts.push([num(o[1]) + " m", `Última medición, ${at(o[0])}: ${state(o[1], e)}`]);
    if (wk) next.forEach(p => facts.push([num(p[1]) + " m", `Previsto para el ${at(p[0])}, entre ${num(p[2])} y ${num(p[3])} m: ${state(p[1], e)}`]));
    else if (plazo.length) facts.push([num(top[1]) + " m", `Máxima prevista, ${when(top[0])}`], [num(low[1]) + " m", `Mínima prevista, ${when(low[0])}`]);
    facts.push([num(e.alerta) + " m", `Alerta; evacuación, ${num(e.evacuacion)} m`]);
    $("rio-f").replaceChildren(...facts.map(f => { const d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span"); b.textContent = f[0]; s.textContent = f[1]; d.append(b, s); return d; }));
    $("rio-p").replaceChildren(...peaks(next).slice(0, 8).map((p, i, a) => { const r = document.createElement("tr"), up = i ? p[1] > a[i - 1][1] : a[1] ? p[1] > a[1][1] : true; for (const c of [when(p[0]), up ? "Sube hasta" : "Baja hasta", num(p[1]) + " m", `${num(p[2])} a ${num(p[3])} m`]) { const d = document.createElement("td"); d.textContent = c; r.append(d); } return r; }));
    $("rio-d").hidden = !next.length || !!wk;
    const old = e.emitido && ms(t) - ms(e.emitido) > (wk ? 9 * 24 : 36) * 36e5;
    $("rio-n").textContent = (next.length ? `Pronóstico del INA emitido el ${at(e.emitido)}${old ? " (desactualizado)" : ""}. ` : "El INA no tiene ahora un pronóstico vigente para esta escala. ") + `Alturas según el cero de la escala de ${e.nombre}, no comparables con las de otro puerto.`;
    draw(e, t);
  }
  function draw(e, t) {
    const box = $("rio-c"), W = box.clientWidth; if (!W) return;
    const from = ms(t) - (wk ? 240 : 24) * 36e5, to = ms(t) + (wk ? 336 : 72) * 36e5, at = wk ? short : when, ob = e.obs.filter(p => ms(p[0]) >= from), pr = (e.prono || []).filter(p => p[0] >= t && ms(p[0]) <= to);
    if (wk && pr.length && ob.length) pr.unshift([ob.at(-1)[0], ob.at(-1)[1], ob.at(-1)[1], ob.at(-1)[1]]);
    const all = [...ob.map(p => p[1]), ...pr.flatMap(p => [p[2], p[3]]), ...(wk ? [e.evacuacion] : [e.bajas]), e.alerta], lo = Math.min(...all) - .1, hi = Math.max(...all) + .25;
    const x = q => 4 + (ms(q) - from) / (to - from) * (W - 8), y = v => 236 - (v - lo) / (hi - lo) * 220, line = a => a.map(p => x(p[0]).toFixed(1) + "," + y(p[1]).toFixed(1)).join(" ");
    const days = [...Array(wk ? 6 : 5)].map((_, i) => new Date(from + i * (wk ? 4 : 1) * 864e5).toISOString().slice(0, 10) + "T00:00").filter(d => ms(d) > from && ms(d) < to);
    box.innerHTML = `<svg role="img" aria-label="${wk ? "Altura medida en los últimos 10 días y prevista para las próximas 2 semanas" : "Altura medida en las últimas 24 horas y prevista para los próximos 3 días"}">
${days.map(d => `<path stroke="var(--line)" d="M${x(d)} 16V236"/><text x="${x(d) + 4}" y="254">${wk ? `${+d.slice(8, 10)}/${+d.slice(5, 7)}` : new Date(d + "Z").toLocaleDateString("es-AR", { weekday: "short", day: "numeric", timeZone: "UTC" })}</text>`).join("")}
${pr.length ? `<polygon fill="var(--rain)" opacity=".18" points="${[...pr.map(p => x(p[0]) + "," + y(p[3])), ...pr.slice().reverse().map(p => x(p[0]) + "," + y(p[2]))].join(" ")}"/>` : ""}
<path stroke="var(--temp)" d="M0 ${y(e.alerta)}H${W}"/><text class="v" ${wk ? `x="4"` : `text-anchor="end" x="${W - 4}"`} y="${y(e.alerta) - 6}">Alerta ${num(e.alerta)} m</text>
${wk ? `<path stroke="var(--temp)" stroke-dasharray="6 4" d="M0 ${y(e.evacuacion)}H${W}"/><text class="v" x="4" y="${y(e.evacuacion) - 6}">Evacuación ${num(e.evacuacion)} m</text>` : `<path stroke="var(--soft)" stroke-dasharray="4 4" d="M0 ${y(e.bajas)}H${W}"/><text class="v" text-anchor="end" x="${W - 4}" y="${y(e.bajas) - 6}">Aguas bajas ${num(e.bajas)} m</text>`}
<polyline fill="none" stroke="var(--ink)" stroke-width="2" points="${line(ob)}"/><polyline fill="none" stroke="var(--rain)" stroke-width="2" points="${line(pr)}"/>${wk ? pr.slice(1).map(p => `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="4" fill="var(--rain)"/><text class="v" text-anchor="middle" x="${Math.min(W - 24, x(p[0]))}" y="${y(p[1]) - 10}">${num(p[1])}</text>`).join("") : ""}
<path stroke="var(--ink)" d="M${x(t)} 16V236"/><text class="v" x="${x(t) - 6}" y="28" text-anchor="end">Medido</text><text class="v" x="${x(t) + 6}" y="28">Previsto</text></svg><div class="tip" hidden></div>`;
    const pts = [...ob, ...pr], tip = box.querySelector(".tip");
    box.onpointermove = box.onpointerdown = ev => {
      if (!pts.length) return;
      const px = ev.clientX - box.getBoundingClientRect().left, p = pts.reduce((a, b) => Math.abs(x(b[0]) - px) < Math.abs(x(a[0]) - px) ? b : a);
      tip.hidden = false; tip.textContent = `${at(p[0])}: ${num(p[1])} m`; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(p[0]) - tip.offsetWidth / 2)) + "px";
    };
    box.onpointerleave = () => tip.hidden = true;
  }
  function fail() { $("rio-t").textContent = river ? `Río ${river}` : "Río de la Plata"; $("rio-n").textContent = "Las alturas del INA no están disponibles en este momento."; $("rio-d").hidden = true; $("rio-f").replaceChildren(); $("rio-c").replaceChildren(); }
  $("rio-loc").onchange = e => { sel = e.target.value; render(); };
  const ro = new ResizeObserver(render); ro.observe($("rio-c"));
  return { async refresh() { try { const r = await fetch("datos/rio.json", { cache: "no-cache" }); if (!r.ok) throw Error("HTTP " + r.status); data = await r.json(); render(); } catch (e) { console.error(e); if (!data) fail(); } }, go(p) { place = p; sel = null; render(); } };
})();
