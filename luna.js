// Luna y fenómenos astronómicos de cada localidad, calculados en el equipo con Astronomy Engine (astronomia.js, licencia MIT).
// Lluvias de estrellas: calendario 2027 de la IMO. [nombre, longitud del sol en el máximo, ascensión recta y declinación del radiante en grados, meteoros por hora en condiciones ideales]
const LLUVIAS = [["Cuadrántidas", 283.15, 230, 49, 80], ["Líridas", 32.32, 271, 34, 18], ["Eta Acuáridas", 45.5, 338, -1, 50], ["Delta Acuáridas del sur", 128, 340, -16, 25], ["Perseidas", 140, 48, 58, 110], ["Oriónidas", 208, 95, 16, 20], ["Leónidas", 235.27, 152, 22, 15], ["Gemínidas", 262.2, 112, 33, 150]];
const Luna = (() => {
  const $ = id => document.getElementById(id), H = 36e5, D = 24 * H, TZ = "America/Argentina/Buenos_Aires", rad = Math.PI / 180;
  const hour = t => new Date(t).toLocaleTimeString("es-AR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const date = (t, o) => new Date(t).toLocaleDateString("es-AR", { timeZone: TZ, weekday: "short", day: "numeric", month: "long", ...o }).replace(",", "");
  const day = t => new Date(t).toLocaleDateString("sv-SE", { timeZone: TZ }), n = v => Math.round(v).toLocaleString("es-AR");
  const FASES = ["Luna nueva", "Cuarto creciente", "Luna llena", "Cuarto menguante"], PLANETAS = { Mercury: "Mercurio", Venus: "Venus", Mars: "Marte", Jupiter: "Júpiter", Saturn: "Saturno" };
  let place, clouds, lib, cache = {};

  // Mares y cráteres de la cara visible: [latitud, longitud, radio en grados, brillo que suman o restan].
  const MANCHAS = [[35, -18, 24, -.3], [27, 18, 15, -.32], [8, 30, 19, -.32], [17, 59, 10, -.34], [-6, 50, 15, -.26], [-15, 34, 10, -.22], [-20, -16, 19, -.22], [-24, -39, 11, -.3], [22, -56, 26, -.28], [-2, -44, 24, -.25], [-8, -24, 16, -.2], [57, -22, 12, -.16], [57, 8, 12, -.16], [13, 4, 10, -.2], [4, -14, 14, -.16], [-43, -11, 5, .16], [-43, -11, 26, .08], [10, -20, 6, .2], [8, -38, 5, .16], [24, -47, 3, .2]]
    .map(([la, lo, r, v]) => [Math.cos(la * rad) * Math.sin(lo * rad), Math.sin(la * rad), Math.cos(la * rad) * Math.cos(lo * rad), r * rad, v]);
  let relieve;
  function brillo() {
    if (relieve) return relieve;
    const S = 128, out = new Float32Array(S * S), wave = (x, y, k) => Math.sin(x * k + 1.7 * Math.sin(y * k * .8)) * Math.sin(y * k * 1.1 + 1.3 * Math.sin(x * k * .7));
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = (i + .5) / S * 2 - 1, y = 1 - (j + .5) / S * 2, q = 1 - x * x - y * y;
      if (q < 0) continue;
      const z = Math.sqrt(q), wob = .035 * wave(x, y, 7) + .02 * wave(y, x, 17);
      let dark = 0, light = 0;
      for (const [a, b, c, r, v] of MANCHAS) { const d = Math.acos(Math.min(1, x * a + y * b + z * c)) + (v < 0 ? wob : 0), q1 = Math.max(0, Math.min(1, (r - d) / (r * .55))), k = q1 * q1 * (3 - 2 * q1); v < 0 ? dark += (v - dark) * k * (dark > v ? 1 : .15) : light += v * k * k; }
      out[j * S + i] = .86 + dark + light + .022 * wave(x, y, 13) + .016 * wave(x, y, 34) + .014 * wave(y, x, 55);
    }
    return relieve = out;
  }
  const discos = {};
  // Dibuja la luna con su fase (0 a 360 grados desde la luna nueva), como se ve desde el sur o el norte.
  function disco(fase, sur = true, S = 160) {
    const id = [Math.round(fase), sur, S].join();
    if (discos[id]) return discos[id];
    const c = document.createElement("canvas"); c.width = c.height = S;
    const g = c.getContext("2d"), im = g.createImageData(S, S), B = brillo(), sx = Math.sin(fase * rad), sz = -Math.cos(fase * rad), px = 2 / S;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      let x = (i + .5) * px - 1, y = 1 - (j + .5) * px; const rr = Math.hypot(x, y);
      if (rr >= 1) continue;
      if (sur) { x = -x; y = -y; }
      const z = Math.sqrt(1 - rr * rr), sun = x * sx + z * sz, lit = Math.max(0, Math.min(1, sun * 5 + .1)) ** .7;
      const bx = (x + 1) * 64 - .5, by = (1 - y) * 64 - .5, x0 = Math.max(0, Math.min(126, bx | 0)), y0 = Math.max(0, Math.min(126, by | 0)), u = Math.max(0, Math.min(1, bx - x0)), v = Math.max(0, Math.min(1, by - y0)), at = (a, b) => B[b * 128 + a] || .8;
      const m = (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v;
      const w = m * (.07 + .97 * lit) * (.88 + .12 * z), k = (j * S + i) * 4;
      im.data[k] = 250 * w + 8; im.data[k + 1] = 246 * w + 12; im.data[k + 2] = 232 * w + 22; im.data[k + 3] = 255 * Math.min(1, (1 - rr) * S / 2);
    }
    g.putImageData(im, 0, 0);
    return discos[id] = c;
  }

  const load = () => lib ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "astronomia.js"; s.onload = ok; s.onerror = () => { lib = null; no(Error("astronomia.js")); }; document.head.append(s); });
  const sky = (b, t, o) => { const e = Astronomy.Equator(b, t, o, true, true); return Astronomy.Horizon(t, o, e.ra, e.dec, "normal"); };
  const PUNTOS = ["norte", "noreste", "este", "sudeste", "sur", "sudoeste", "oeste", "noroeste"], hacia = az => "hacia el " + PUNTOS[Math.round(az / 45) % 8];
  const phaseName = f => f < 5 || f > 355 ? "Luna nueva" : f < 85 ? "Luna creciente" : f < 95 ? "Cuarto creciente" : f < 175 ? "Gibosa creciente" : f < 185 ? "Luna llena" : f < 265 ? "Gibosa menguante" : f < 275 ? "Cuarto menguante" : "Luna menguante";

  // Fenómenos de los próximos 12 meses que se ven desde el lugar, ordenados por fecha.
  function events(o, from) {
    const A = Astronomy, end = +from + 365 * D, list = [], add = (t, k, name, text, extra) => { if (t > +from - 2 * H && t < end) list.push({ t, k, name, text, ...extra }); };
    for (let e = A.SearchLocalSolarEclipse(from, o); +e.peak.time.date < end; e = A.NextLocalSolarEclipse(e.peak.time, o)) {
      const pct = Math.round(e.obscuration * 100), a = e.partial_begin, b = e.partial_end, ini = a.altitude > 0 ? `, de ${hour(a.time.date)}` : ", desde la salida del sol", fin = b.altitude > 0 ? ` a ${hour(b.time.date)}` : " hasta la puesta";
      if (e.peak.altitude <= 0 || pct < 1) continue;
      const min = e.total_begin && Math.round((e.total_end.time.date - e.total_begin.time.date) / 6e4);
      add(+e.peak.time.date, "sol", { annular: "Eclipse anular de sol", total: "Eclipse total de sol" }[e.kind] || "Eclipse parcial de sol", `${e.kind == "annular" ? `Se ve el anillo de fuego desde las ${hour(e.total_begin.time.date)}, durante ${min} minutos. ` : e.kind == "total" ? `El sol queda cubierto por completo desde las ${hour(e.total_begin.time.date)}, durante ${min} minutos. ` : ""}La luna tapa hasta el ${pct} % del sol${ini}${fin}.`, { aviso: `Miralo solo con anteojos para eclipses certificados (ISO 12312-2)${e.kind == "annular" ? ", también durante el anillo" : ""}.`, pct, top: true });
    }
    for (let e = A.SearchLunarEclipse(from); +e.peak.date < end; e = A.NextLunarEclipse(e.peak)) {
      const t = +e.peak.date, half = (e.kind == "penumbral" ? e.sd_penum : e.sd_partial) * 6e4;
      if (sky("Moon", e.peak, o).altitude < 3) continue;
      add(t, "luna", { total: "Eclipse total de luna", partial: "Eclipse parcial de luna" }[e.kind] || "Eclipse penumbral de luna", e.kind == "penumbral" ? "La luna llena se oscurece apenas: es difícil de notar a simple vista." : `La sombra de la Tierra cubre ${e.kind == "total" ? "toda la luna" : `hasta el ${Math.round(e.obscuration * 100)} % de la luna`}, de ${hour(t - half)} a ${hour(t + half)}. Se ve sin protección.`, { top: e.kind != "penumbral" });
    }
    for (const [name, lon, ra, dec, zhr] of LLUVIAS) {
      const p = A.SearchSunLongitude(lon, new Date(+from - D), 370);
      if (!p) continue;
      A.DefineStar("Star1", ra / 15, dec, 1000);
      let best;
      for (let t = Math.ceil((+p.date - 14 * H) / (H / 2)) * H / 2; t <= +p.date + 14 * H; t += H / 2) {
        const at = A.MakeTime(new Date(t));
        if (sky("Sun", at, o).altitude > -12) continue;
        const h = sky("Star1", at, o); if (!best || h.altitude > best.alt) best = { t, alt: h.altitude, az: h.azimuth, at };
      }
      if (!best || best.alt < 12) continue;
      const moon = sky("Moon", best.at, o).altitude > 0 && A.Illumination("Moon", best.at).phase_fraction, rate = Math.max(5, Math.round(zhr * Math.sin(best.alt * rad) / 5) * 5);
      add(best.t, "lluvia", `Lluvia de estrellas: ${name}`, `Mejor momento, cerca de las ${hour(best.t)}, ${hacia(best.az)}. ${moon > .4 ? "La luz de la luna va a tapar muchas." : `Hasta unas ${rate} por hora con cielo muy oscuro; en la ciudad se ven muchas menos.`}`);
    }
    for (let q = A.SearchMoonQuarter(from); +q.time.date < end; q = A.NextMoonQuarter(q)) {
      if (q.quarter != 2) continue;
      const km = A.GeoMoon(q.time).Length() * 149597870.7;
      if (km < 36e4) add(+q.time.date, "luna", "Superluna", `Luna llena cerca de la Tierra, a ${n(km / 1000) } mil km. Se ve un poco más grande y brillante.`);
    }
    const B = Object.keys(PLANETAS), geo = (b, t) => A.GeoVector(b, t, true), night = (b, t) => sky("Sun", t, o).altitude < -7 && sky(b, t, o).altitude > 8;
    // Acercamientos: se busca el momento de la noche con los dos astros más juntos.
    const close = (a, b, t0, t1, max) => { let r; for (let t = Math.ceil(t0 / (H / 2)) * H / 2; t < t1; t += H / 2) { const at = A.MakeTime(new Date(t)); if (!night(b, at) || !night(a, at)) continue; const s = A.AngleBetween(geo(a, at), geo(b, at)); if (s < max && (!r || s < r.s)) r = { t, s, az: sky(b, at, o).azimuth }; } return r; };
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
      let p1 = 99, p2 = 99;
      for (let t = +from - D; t < end; t += D) {
        const at = A.MakeTime(new Date(t)), s = A.AngleBetween(geo(B[i], at), geo(B[j], at));
        if (p2 > p1 && s > p1 && p1 < 2) { const r = close(B[i], B[j], t - 2.5 * D, t + D / 2, 2); if (r) add(r.t, "planeta", `${PLANETAS[B[i]]} y ${PLANETAS[B[j]]}, muy juntos`, `A ${r.s.toLocaleString("es-AR", { maximumFractionDigits: 1 })}° uno del otro. Se ven cerca de las ${hour(r.t)}, ${hacia(r.az)}.`); }
        p2 = p1; p1 = s;
      }
    }
    // La luna junto a los planetas brillantes, en los próximos 60 días.
    for (const b of ["Venus", "Mars", "Jupiter", "Saturn"]) for (let t = +from; t < +from + 60 * D; t += D) {
      const s = d => { const at = A.MakeTime(new Date(t + d * D)); return A.AngleBetween(geo("Moon", at), geo(b, at)); };
      if (s(0) < s(-1) && s(0) <= s(1)) { const r = close("Moon", b, t - D, t + D, 6); if (r) add(r.t, "planeta", `La luna, cerca de ${PLANETAS[b]}`, `Se ven juntos cerca de las ${hour(r.t)}, ${hacia(r.az)}.`); }
    }
    for (const b of ["Mars", "Jupiter", "Saturn"]) { const t = A.SearchRelativeLongitude(b, 0, from); add(+t.date, "planeta", `${PLANETAS[b]}, en su mejor momento`, "Está en oposición: brilla más y se ve toda la noche."); }
    const sur = o.latitude < 0, y = from.getUTCFullYear();
    for (const s of [A.Seasons(y), A.Seasons(y + 1)]) for (const [k, a, b] of [["mar_equinox", "otoño", "primavera"], ["jun_solstice", "invierno", "verano"], ["sep_equinox", "primavera", "otoño"], ["dec_solstice", "verano", "invierno"]]) add(+s[k].date, "sol", `Empieza ${sur && a == "primavera" || !sur && b == "primavera" ? "la" : "el"} ${sur ? a : b}`, `${k.includes("equinox") ? "Equinoccio" : "Solsticio"}, a las ${hour(s[k].date)}. ${k.includes("equinox") ? "El día y la noche duran casi lo mismo." : (k[0] == "j") == sur ? "Es el día más corto del año." : "Es el día más largo del año."}`);
    return list.sort((a, b) => a.t - b.t);
  }
  // Planetas que se ven a simple vista esta noche.
  function tonight(o, now) {
    const A = Astronomy, set = A.SearchRiseSet("Sun", o, -1, now, 1), dark = sky("Sun", A.MakeTime(now), o).altitude < -4 ? now : set?.date;
    const rise = dark && A.SearchRiseSet("Sun", o, 1, dark, 1)?.date;
    if (!rise) return "";
    const out = [];
    for (const b in PLANETAS) {
      const seen = []; for (let t = Math.ceil(+dark / (H / 4)) * H / 4; t < +rise; t += H / 4) { const at = A.MakeTime(new Date(t)); if (sky("Sun", at, o).altitude < -6 && sky(b, at, o).altitude > 10) seen.push(t); }
      if (seen.length < 2) continue;
      const a = seen[0] < +dark + 1.5 * H, z = seen.at(-1) > +rise - 1.5 * H;
      out.push(`${PLANETAS[b]} (${a && z ? "toda la noche" : a ? `hasta las ${hour(seen.at(-1))}` : `desde las ${hour(seen[0])}`})`);
    }
    return out.length ? `Planetas a simple vista esta noche: ${out.join(", ").replace(/, ([^,]*)$/, " y $1")}.` : "Esta noche no hay planetas fáciles de ver a simple vista.";
  }
  // Nubes previstas a la hora del fenómeno, si entra en el pronóstico.
  const clouded = t => { const k = new Date(t).toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T").slice(0, 13), i = clouds?.time.findIndex(x => x.startsWith(k)) ?? -1, v = i < 0 ? null : clouds.cloud_cover?.[i]; return v == null ? "" : ` Pronóstico para esa hora: ${v < 30 ? "cielo despejado" : v < 70 ? "algunas nubes" : "nublado"}.`; };
  const pic = (f, cls) => `<img class="${cls}" alt="" src="${disco(f, place.lat < 0).toDataURL()}">`;
  const ICON = { sol: '<circle cx="12" cy="12" r="9" fill="#ffc928"/><circle cx="15.500" cy="10" r="7.500" fill="var(--bg)" stroke="var(--soft)"/>', luna: '<path fill="var(--soft)" d="M15 3a9 9 0 1 0 0 18 10 10 0 0 1 0-18z"/>', lluvia: '<path stroke="var(--rain)" stroke-width="2" stroke-linecap="round" d="M21 3 9 15M22 11l-7 7M13 2 6 9"/><circle cx="6.500" cy="17.500" r="3" fill="var(--rain)"/>', planeta: '<circle cx="12" cy="12" r="5.500" fill="var(--temp)"/><ellipse cx="12" cy="12" rx="11" ry="3.500" fill="none" stroke="var(--temp)" stroke-width="1.500" transform="rotate(-20 12 12)"/>', estacion: '<circle cx="12" cy="12" r="5" fill="#ffc928"/><path stroke="#ffc928" stroke-width="2" stroke-linecap="round" d="M12 1.500v2.500M12 20v2.500M1.500 12H4M20 12h2.500M4.600 4.600l1.700 1.700M17.700 17.700l1.700 1.700M4.600 19.400l1.700-1.700M17.700 6.300l1.700-1.700"/>' };
  const item = e => `<li><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[e.name.startsWith("Empieza") ? "estacion" : e.k]}</svg><div><span>${date(e.t)}</span><b>${e.name}</b><p>${e.text}${e.name.startsWith("Empieza") ? "" : clouded(e.t)}${e.aviso ? ` <strong>${e.aviso}</strong>` : ""}</p></div></li>`;
  async function render() {
    const p = place;
    try { await load(); } catch (e) { console.error(e); return; }
    if (p != place) return;
    const A = Astronomy, now = new Date(), o = new A.Observer(p.lat, p.lon, 20), at = A.MakeTime(now), f = A.MoonPhase(at), id = [p.lat, p.lon, day(now)].join();
    if (cache.id != id) cache = { id, list: events(o, now), planets: tonight(o, now) };
    const start = new Date(day(now) + "T00:00:00-03:00"), io = d => A.SearchRiseSet("Moon", o, d, start, 1)?.date;
    $("luna-i").replaceChildren(); $("luna-i").innerHTML = pic(f, "l");
    $("luna-n").textContent = phaseName(f);
    const sale = io(1), pone = io(-1);
    $("luna-d").textContent = `Iluminada al ${n(A.Illumination("Moon", at).phase_fraction * 100)} %. ${sale || pone ? "Hoy " + [sale && [+sale, "sale"], pone && [+pone, "se pone"]].filter(Boolean).sort((a, b) => a[0] - b[0]).map(x => `${x[1]} a las ${hour(x[0])}`).join(" y ") + "." : ""}`;
    let q = A.SearchMoonQuarter(now), html = "";
    for (let i = 0; i < 4; i++, q = A.NextMoonQuarter(q)) html += `<div>${pic(q.quarter * 90, "s")}<b>${FASES[q.quarter]}</b><span>${date(q.time.date, { month: "short" })}, ${hour(q.time.date)}</span></div>`;
    $("luna-f").innerHTML = html;
    $("luna-p").textContent = cache.planets;
    const list = cache.list.filter(e => e.t > +now - 2 * H), first = list.slice(0, 5), top = list.find(e => e.top);
    if (top && !first.includes(top)) first[4] = top;
    $("astro").innerHTML = first.map(item).join(""); $("astro-m").innerHTML = list.filter(e => !first.includes(e)).map(item).join("");
    $("luna").hidden = false;
  }
  return { disco, go(p) { place = p; clouds = null; $("luna").hidden = true; setTimeout(() => { if (place == p) render(); }, 600); }, nubes(h) { clouds = h; if (!$("luna").hidden) render(); }, refresh() { if (place) render(); } };
})();
