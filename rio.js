// Crecientes y bajantes: alturas observadas y pronosticadas por el INA (datos/rio.json).
// Las escalas con "rio" son de otro río: se miden una vez por día y su pronóstico es semanal.
const Rio = (() => {
  const $ = id => document.getElementById(id), num = v => v.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let data, place, sel, river;
  const short = t => `${new Date(t + "Z").toLocaleDateString("es-AR", { weekday: "short", timeZone: "UTC" })} ${+t.slice(8, 10)}/${+t.slice(5, 7)}`;
  const nowKey = () => new Date().toLocaleString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).replace(" ", "T").slice(0, 16);
  const ms = t => Date.parse(t + "Z"), when = t => `${new Date(t + "Z").toLocaleDateString("es-AR", { weekday: "short", day: "numeric", timeZone: "UTC" })} ${t.slice(11, 16)}`;
  const state = (v, e) => v >= e.evacuacion ? "nivel de evacuación" : v >= e.alerta ? "nivel de alerta" : v <= e.bajas ? "aguas bajas" : "nivel normal";
  const near = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * .82);
  // Máximos y mínimos de marea: el valor más alto o más bajo en ±3 horas.
  const peaks = p => p.filter((x, i) => { const w = p.slice(Math.max(0, i - 3), i + 4).map(q => q[1]); return i > 0 && i < p.length - 1 && (x[1] == Math.max(...w) || x[1] == Math.min(...w)) && Math.max(...w) - Math.min(...w) > .05; }).filter((x, i, a) => !i || ms(x[0]) - ms(a[i - 1][0]) > 2 * 36e5);
  // Río que corresponde a la localidad: el de la Plata cerca de Buenos Aires o el de una escala a menos de 30 km.
  function choose() {
    river = Math.hypot(place.lat + 34.6, place.lon + 58.4) <= .8 ? "" : data?.escalas.find(e => e.rio && near(e, place) < .27)?.rio;
    $("rio").hidden = river == null; $("rio-pla").hidden = $("viento").hidden = !!river; $("rio-par").hidden = !river;
  }
  function render() {
    if (!place) return;
    choose();
    if (!data || river == null) return;
    const t = nowKey(), list = data.escalas.filter(e => (e.rio || "") == river && (e.obs.length || e.prono?.length)), at = river ? short : when;
    const withP = list.filter(e => e.prono?.some(p => p[0] >= t));
    const e = sel && list.find(x => x.nombre == sel) || (withP.length ? withP : list).slice().sort((a, b) => near(a, place) - near(b, place))[0];
    if (!e) return fail();
    $("rio-loc").replaceChildren(...list.map(x => new Option(x.nombre + (withP.includes(x) ? "" : " (sin pronóstico)"), x.nombre, false, x == e)));
    const o = e.obs.at(-1), next = (e.prono || []).filter(p => p[0] >= t), top = next.length && next.reduce((a, b) => b[1] > a[1] ? b : a), low = next.length && next.reduce((a, b) => b[1] < a[1] ? b : a);
    const before = o && e.obs.findLast(p => ms(o[0]) - ms(p[0]) >= 48 * 36e5), diff = before ? o[1] - before[1] : 0, trend = diff > .03 ? " y subiendo" : diff < -.03 ? " y bajando" : "";
    const over = river && o ? o[1] >= e.evacuacion ? "nivel de evacuación" : o[1] >= e.alerta ? "alerta" : "" : "";
    const title = river ? (over ? `El ${river} está en ${over}${trend}` : top && top[1] >= e.alerta ? `El ${river} llegaría al nivel de ${top[1] >= e.evacuacion ? "evacuación" : "alerta"}` : `Altura del río ${river}`) : !next.length ? "Alturas del Río de la Plata" : top[1] >= e.alerta ? `Creciente: el río llegaría a ${num(top[1])} m el ${when(top[0])}` : low[1] <= e.bajas ? `Bajante: el río bajaría a ${num(low[1])} m el ${when(low[0])}` : "Sin crecientes ni bajantes fuertes previstas";
    $("rio-t").textContent = title; $("rio").classList.toggle("alerta", !!over || !!next.length && top[1] >= e.alerta);
    const facts = [];
    if (o) facts.push([num(o[1]) + " m", `Última medición, ${at(o[0])}: ${state(o[1], e)}`]);
    if (river) next.forEach(p => facts.push([num(p[1]) + " m", `Previsto para el ${at(p[0])}, entre ${num(p[2])} y ${num(p[3])} m: ${state(p[1], e)}`]));
    else if (next.length) facts.push([num(top[1]) + " m", `Máxima prevista, ${when(top[0])}`], [num(low[1]) + " m", `Mínima prevista, ${when(low[0])}`]);
    facts.push([num(e.alerta) + " m", `Alerta; evacuación, ${num(e.evacuacion)} m`]);
    $("rio-f").replaceChildren(...facts.map(f => { const d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span"); b.textContent = f[0]; s.textContent = f[1]; d.append(b, s); return d; }));
    $("rio-p").replaceChildren(...peaks(next).slice(0, 8).map((p, i, a) => { const r = document.createElement("tr"), up = i ? p[1] > a[i - 1][1] : a[1] ? p[1] > a[1][1] : true; for (const c of [when(p[0]), up ? "Sube hasta" : "Baja hasta", num(p[1]) + " m", `${num(p[2])} a ${num(p[3])} m`]) { const d = document.createElement("td"); d.textContent = c; r.append(d); } return r; }));
    $("rio-d").hidden = !next.length || !!river;
    const old = e.emitido && ms(t) - ms(e.emitido) > (river ? 9 * 24 : 36) * 36e5;
    $("rio-n").textContent = (next.length ? `Pronóstico del INA emitido el ${at(e.emitido)}${old ? " (desactualizado)" : ""}. ` : "El INA no tiene ahora un pronóstico vigente para esta escala. ") + `Alturas según el cero de la escala de ${e.nombre}, no comparables con las de otro puerto.`;
    draw(e, t);
  }
  function draw(e, t) {
    const box = $("rio-c"), W = box.clientWidth; if (!W) return;
    const from = ms(t) - (river ? 240 : 24) * 36e5, to = ms(t) + (river ? 336 : 72) * 36e5, at = river ? short : when, ob = e.obs.filter(p => ms(p[0]) >= from), pr = (e.prono || []).filter(p => p[0] >= t && ms(p[0]) <= to);
    if (river && pr.length && ob.length) pr.unshift([ob.at(-1)[0], ob.at(-1)[1], ob.at(-1)[1], ob.at(-1)[1]]);
    const all = [...ob.map(p => p[1]), ...pr.flatMap(p => [p[2], p[3]]), ...(river ? [e.evacuacion] : [e.bajas]), e.alerta], lo = Math.min(...all) - .1, hi = Math.max(...all) + .25;
    const x = q => 4 + (ms(q) - from) / (to - from) * (W - 8), y = v => 236 - (v - lo) / (hi - lo) * 220, line = a => a.map(p => x(p[0]).toFixed(1) + "," + y(p[1]).toFixed(1)).join(" ");
    const days = [...Array(river ? 6 : 5)].map((_, i) => new Date(from + i * (river ? 4 : 1) * 864e5).toISOString().slice(0, 10) + "T00:00").filter(d => ms(d) > from && ms(d) < to);
    box.innerHTML = `<svg role="img" aria-label="${river ? "Altura medida en los últimos 10 días y prevista para las próximas 2 semanas" : "Altura medida en las últimas 24 horas y prevista para los próximos 3 días"}">
${days.map(d => `<path stroke="var(--line)" d="M${x(d)} 16V236"/><text x="${x(d) + 4}" y="254">${river ? `${+d.slice(8, 10)}/${+d.slice(5, 7)}` : new Date(d + "Z").toLocaleDateString("es-AR", { weekday: "short", day: "numeric", timeZone: "UTC" })}</text>`).join("")}
${pr.length ? `<polygon fill="var(--rain)" opacity=".18" points="${[...pr.map(p => x(p[0]) + "," + y(p[3])), ...pr.slice().reverse().map(p => x(p[0]) + "," + y(p[2]))].join(" ")}"/>` : ""}
<path stroke="var(--temp)" d="M0 ${y(e.alerta)}H${W}"/><text class="v" ${river ? `x="4"` : `text-anchor="end" x="${W - 4}"`} y="${y(e.alerta) - 6}">Alerta ${num(e.alerta)} m</text>
${river ? `<path stroke="var(--temp)" stroke-dasharray="6 4" d="M0 ${y(e.evacuacion)}H${W}"/><text class="v" x="4" y="${y(e.evacuacion) - 6}">Evacuación ${num(e.evacuacion)} m</text>` : `<path stroke="var(--soft)" stroke-dasharray="4 4" d="M0 ${y(e.bajas)}H${W}"/><text class="v" text-anchor="end" x="${W - 4}" y="${y(e.bajas) - 6}">Aguas bajas ${num(e.bajas)} m</text>`}
<polyline fill="none" stroke="var(--ink)" stroke-width="2" points="${line(ob)}"/><polyline fill="none" stroke="var(--rain)" stroke-width="2" points="${line(pr)}"/>${river ? pr.slice(1).map(p => `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="4" fill="var(--rain)"/><text class="v" text-anchor="middle" x="${Math.min(W - 24, x(p[0]))}" y="${y(p[1]) - 10}">${num(p[1])}</text>`).join("") : ""}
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
