// Corrige la lluvia y el cielo del pronóstico con otros modelos y con el satélite. Lo usan la app y el resumen diario.
(root => {
  // Modelos que se comparan con el pronóstico principal.
  const MODELOS = ["gfs_global", "icon_global", "ukmo_global_deterministic_10km", "gem_global", "meteofrance_arpege_world"];
  const cielo = nubes => nubes < 12.5 ? 0 : nubes < 37.5 ? 1 : nubes < 80 ? 2 : 3;
  const debil = (c, mm) => c > 50 && c < 95 && !(mm >= 1);

  // Una lluvia de menos de 1 mm por hora se descarta si menos de dos de los otros modelos dan lluvia en esa hora.
  // Comparado con Aeroparque (20/10 al 23/12/2026, 1559 horas): las falsas alarmas bajan de 144 a 76 y los aciertos, de 67 a 61.
  function firme(d, otros) {
    const H = d.hourly, O = otros?.hourly;
    if (!O || !H.cloud_cover) return d;
    const at = new Map(O.time.map((t, k) => [t, k])), seca = new Set();
    H.time.forEach((t, i) => {
      const k = at.get(t), v = k == null ? [] : MODELOS.map(m => O["precipitation_" + m]?.[k]).filter(x => x != null);
      const mm = H.precipitation?.[i];
      if (v.length < 3 || !(debil(H.weather_code[i], mm) || H.weather_code[i] <= 50 && mm > 0 && mm < 1) || v.filter(x => x >= .1).length >= 2) return;
      seca.add(i);
      if (H.weather_code[i] > 50) H.weather_code[i] = cielo(H.cloud_cover[i] ?? 50);
      if (H.precipitation) H.precipitation[i] = 0;
    });
    // El valor de cada hora corresponde a la hora anterior: el de las 17 cubre de 16 a 17.
    const c = d.current, i = c ? H.time.findIndex(t => t > c.time) : -1;
    if (c && seca.has(i) && debil(c.weather_code)) c.weather_code = cielo(H.cloud_cover[i] ?? 50);
    d.daily.time.forEach((t, j) => {
      if (!debil(d.daily.weather_code[j])) return;
      const h = H.time.map((x, k) => k).filter(k => H.time[k].startsWith(t) && H.weather_code[k] != null);
      if (h.length && !h.some(k => H.weather_code[k] > 50)) d.daily.weather_code[j] = cielo(h.reduce((s, k) => s + (H.cloud_cover[k] ?? 50), 0) / h.length);
    });
    return d;
  }
  // Nubes que ve el satélite sobre la localidad (%), si la imagen tiene menos de 75 minutos.
  function visto(sat, id, ahora = Date.now()) {
    const nubes = sat?.nubes?.[id], edad = ahora - Date.parse(sat?.hora + ":00-03:00");
    return nubes == null || !(edad < 75 * 60e3) ? null : { nubes, hora: sat.hora.slice(11, 16), texto: nubes <= 10 ? "despejado" : nubes < 80 ? "con algunas nubes" : "con nubes" };
  }
  // Código del tiempo de ahora. Sin nubes no puede llover; con nubes, la lluvia del pronóstico queda.
  function ahora(codigo, v) {
    if (!v || codigo == null) return codigo;
    if (v.nubes <= 10) return codigo == 45 || codigo == 48 || codigo >= 95 ? codigo : v.nubes ? 1 : 0;
    return codigo <= 1 ? 2 : codigo == 3 && v.nubes < 80 ? 2 : codigo;
  }
  root.Ajuste = { MODELOS, firme, visto, ahora, cielo };
})(globalThis);
