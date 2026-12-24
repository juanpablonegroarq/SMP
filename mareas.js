// Pleamares y bajamares calculadas con el nivel del mar de Open-Meteo (modelo de Météo-France, cada hora y con celdas de unos 8 km).
// El modelo da la marea de mar abierto y la altura sobre el nivel medio. Los ajustes la llevan a la tabla que se usa en cada lugar:
// minutos que se suman a la pleamar y a la bajamar, y metros que se suman a la altura.
// Pipa: comparado con las 120 mareas de diciembre de 2026 de la tabla local, queda a menos de 11 minutos y 8 cm de cada una.
const MAREAS = { pipa: { alta: 43, baja: 33, nivel: 1.1, tabla: "https://www.vivepipa.com/es/tabla-de-mareas/" } };
const Mareas = (() => {
  const $ = id => document.getElementById(id), MIN = 6e4, H = 36e5, num = v => Math.max(0, v).toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  let place, tides = [];
  // Las horas se manejan como si fueran UTC: Pipa y la Argentina tienen la misma, UTC-3.
  const now = () => Date.parse(new Date().toLocaleString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).replace(" ", "T") + "Z");
  const hour = t => new Date(t).toISOString().slice(11, 16), day = t => new Date(t).toLocaleDateString("es-AR", { weekday: "short", day: "numeric", timeZone: "UTC" });
  const key = () => "smp:marea:" + place.id;
  // Máximos y mínimos de la serie horaria, con la hora afinada por una parábola y redondeada a 5 minutos.
  function peaks(time, h, fix) {
    const out = [];
    for (let i = 1; i < h.length - 1; i++) {
      const [a, b, c] = [h[i - 1], h[i], h[i + 1]], up = b >= a && b > c, down = b <= a && b < c;
      if (a == null || b == null || c == null || !up && !down) continue;
      const d = (a - c) / (2 * (a - 2 * b + c)), t = Date.parse(time[i] + ":00Z") + d * H + (up ? fix.alta : fix.baja) * MIN;
      out.push({ t: Math.round(t / (5 * MIN)) * 5 * MIN, v: b - (a - c) * d / 4 + fix.nivel, up });
    }
    return out;
  }
  // Altura en un momento: curva suave entre dos mareas.
  function level(t) {
    const k = tides.findIndex(x => x.t > t);
    if (k < 1) return null;
    const a = tides[k - 1], b = tides[k];
    return a.v + (b.v - a.v) * (1 - Math.cos(Math.PI * (t - a.t) / (b.t - a.t))) / 2;
  }
  function render() {
    const t = now(), next = tides.filter(x => x.t > t);
    $("mar").hidden = !place || !MAREAS[place.id];
    if ($("mar").hidden) return;
    $("mar-tabla").href = MAREAS[place.id].tabla;
    const ok = next.length > 1 && level(t) != null;
    $("mar-d").hidden = !ok;
    if (!ok) { $("mar-t").textContent = "Mareas"; $("mar-f").replaceChildren(); $("mar-c").replaceChildren(); $("mar-e").hidden = false; return; }
    $("mar-e").hidden = true;
    $("mar-t").textContent = `La marea está ${next[0].up ? "subiendo" : "bajando"} hasta las ${hour(next[0].t)}`;
    const facts = [[num(level(t)) + " m", "Ahora, aproximado"], ...next.slice(0, 4).map(x => [hour(x.t), `${x.up ? "Pleamar" : "Bajamar"}, ${num(x.v)} m${day(x.t) == day(t) ? "" : ", " + day(x.t)}`])];
    $("mar-f").innerHTML = facts.map(f => `<div><b>${f[0]}</b><span>${f[1]}</span></div>`).join("");
    const days = new Map();
    for (const x of tides) if (day(x.t) == day(t) || x.t > t) days.set(day(x.t), [...(days.get(day(x.t)) || []), x]);
    const row = list => list.map(x => `${hour(x.t)} (${num(x.v)} m)`).join("<br>") || "–";
    $("mar-p").innerHTML = [...days].slice(0, 7).map(([d, l]) => `<tr><td>${d}</td><td>${row(l.filter(x => x.up))}</td><td>${row(l.filter(x => !x.up))}</td></tr>`).join("");
    draw(t);
  }
  function draw(t) {
    const box = $("mar-c"), W = box.clientWidth; if (!W) return;
    const from = t - 3 * H, to = t + (W < 560 ? 24 : 45) * H, x = q => (q - from) / (to - from) * W, y = v => 190 - v / 3 * 150;
    const pts = []; for (let q = from; q <= to; q += 20 * MIN) { const v = level(q); if (v != null) pts.push([x(q), y(v)]); }
    if (!pts.length) return;
    const line = pts.map(p => p.map(v => v.toFixed(1)).join()).join(" "), marks = tides.filter(q => q.t > from && q.t < to), edge = q => Math.min(W - 20, Math.max(20, x(q)));
    const dawn = Math.ceil(from / (24 * H)) * 24 * H;
    box.innerHTML = `<svg role="img" aria-label="Curva de la marea de las próximas horas"><polygon fill="var(--rain)" opacity=".18" points="${pts[0][0]},196 ${line} ${pts.at(-1)[0]},196"/><polyline fill="none" stroke="var(--rain)" stroke-width="2" points="${line}"/><path stroke="var(--line)" d="M0 196.500H${W}"/>
${[dawn, dawn + 24 * H].filter(q => q < to).map(q => `<path stroke="var(--line)" d="M${x(q)} 16V196"/><text x="${Math.min(W - 44, x(q) + 5)}" y="14">${day(q)}</text>`).join("")}
${marks.map(q => `<circle cx="${x(q.t)}" cy="${y(q.v)}" r="4" fill="var(--rain)"/><text class="v" text-anchor="middle" x="${edge(q.t)}" y="${y(q.v) - 10}">${num(q.v)} m</text><text text-anchor="middle" x="${edge(q.t)}" y="214">${hour(q.t)}</text>`).join("")}
<path stroke="var(--ink)" d="M${x(t)} 30V196"/><text class="v" x="${x(t)}" y="26" text-anchor="middle">Ahora</text></svg>`;
  }
  async function load() {
    const p = place, fix = MAREAS[p.id];
    try {
      const r = await fetch("https://marine-api.open-meteo.com/v1/marine?" + new URLSearchParams({ latitude: p.lat, longitude: p.lon, hourly: "sea_level_height_msl", past_days: 1, forecast_days: 8, timezone: "America/Argentina/Buenos_Aires" }), { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw Error("HTTP " + r.status);
      const { hourly } = await r.json();
      if (place != p) return;
      tides = peaks(hourly.time, hourly.sea_level_height_msl, fix);
      try { localStorage.setItem(key(), JSON.stringify(tides)); } catch {}
    } catch (e) {
      if (place != p) return;
      console.error(e);
      if (!tides.length) try { tides = JSON.parse(localStorage.getItem(key())) || []; } catch {}
    }
    render();
  }
  new ResizeObserver(() => { if (tides.length) draw(now()); }).observe($("mar-c"));
  return {
    go(p) { place = p; tides = []; $("mar").hidden = true; if (MAREAS[p.id]) load(); },
    refresh() { if (place && MAREAS[place.id]) load(); },
  };
})();
