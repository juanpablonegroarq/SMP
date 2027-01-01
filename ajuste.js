// Corrige la lluvia y el cielo del pronóstico con otros modelos y con el satélite. Lo usan la app y el resumen diario.
(root => {
  // Modelos que se comparan con el pronóstico principal.
  const MODELOS = ["gfs_global", "icon_global", "ukmo_global_deterministic_10km", "gem_global", "meteofrance_arpege_world"];
  const cielo = nubes => nubes < 12.5 ? 0 : nubes < 37.5 ? 1 : nubes < 80 ? 2 : 3;
  const debil = (c, mm) => c > 50 && !(mm >= 1);

  // Lluvia del modelo del SMN (WRF, 4 km; datos/modelo.json) para cada hora del pronóstico: [milímetros, porcentaje de la zona con lluvia].
  // Cada valor corresponde a la hora anterior, igual que en Open-Meteo.
  function delSmn(H, modelo, id) {
    const l = modelo?.lluvia?.[id], t0 = Date.parse(modelo?.ciclo + ":00-03:00");
    return H.time.map(t => l?.[(Date.parse(t + ":00-03:00") - t0) / 36e5 - 1] ?? null);
  }
  // Decide si en cada hora llueve. El modelo del SMN vale 2 votos y cada uno de los seis globales, 1: hacen falta 4, o 2 si el europeo da 1 mm o más.
  // Comparado con 31 aeropuertos (26/9 al 26/12/2026): los aciertos suben de 60 a 65 % para el mismo día y de 51 a 56 % para el siguiente, con las mismas falsas alarmas o menos.
  // Donde falta el modelo del SMN, una lluvia de menos de 1 mm por hora se descarta si menos de dos de los otros modelos la dan.
  // Con Aeroparque (20/10 al 24/12/2026, 1583 horas), esa regla bajó las falsas alarmas de 154 a 81 y los aciertos, de 67 a 61.
  function firme(d, otros, modelo, id) {
    const H = d.hourly, O = otros?.hourly, S = region(d.latitude, d.longitude) ? delSmn(H, modelo, id) : [];
    guardar(d, O);
    probabilidad(d, O, S);
    d.base.p = [H.precipitation_probability, H.prob6, H.prob12].map(l => l && [...l]);
    if (!O || !H.cloud_cover) return d;
    const at = new Map(O.time.map((t, k) => [t, k])), seca = new Set(), nueva = new Set();
    H.time.forEach((t, i) => {
      const k = at.get(t), v = k == null ? [] : MODELOS.map(m => O["precipitation_" + m]?.[k]).filter(x => x != null);
      const mm = H.precipitation?.[i], s = S[i], votos = v.filter(x => x >= .1).length + (s?.[1] >= 10 ? 2 : 0);
      if (v.length < 3) return;
      if (s && mm != null) {
        const llueve = votos + (mm >= .1) >= 4 || mm >= 1 && votos >= 2;
        if (llueve && mm < .1) {
          // El europeo no la da: los milímetros son los del SMN o, si son muy pocos, el promedio de los demás.
          const x = Math.max(.1, s[0] >= .1 ? s[0] : v.reduce((a, b) => a + b, 0) / v.length), nieve = H.temperature_2m?.[i] <= 1;
          H.precipitation[i] = Math.round(x * 10) / 10; nueva.add(i);
          if (!(H.weather_code[i] > 50)) H.weather_code[i] = nieve ? 71 : x < .5 ? 51 : x < 2.5 ? 61 : x < 7.6 ? 63 : 65;
          return;
        }
        if (llueve || !(H.weather_code[i] > 50 || mm > 0)) return;
      } else if (!(debil(H.weather_code[i], mm) || H.weather_code[i] <= 50 && mm > 0 && mm < 1) || votos >= 2) return;
      seca.add(i);
      if (H.weather_code[i] > 50) H.weather_code[i] = cielo(H.cloud_cover[i] ?? 50);
      if (H.precipitation) H.precipitation[i] = 0;
    });
    milimetros(d, O, at);
    // El valor de cada hora corresponde a la hora anterior: el de las 17 cubre de 16 a 17.
    const c = d.current, i = c ? H.time.findIndex(t => t > c.time) : -1;
    if (c && seca.has(i) && debil(c.weather_code)) c.weather_code = cielo(H.cloud_cover[i] ?? 50);
    d.daily.time.forEach((t, j) => {
      const h = H.time.map((x, k) => k).filter(k => H.time[k].startsWith(t) && H.weather_code[k] != null), w = d.daily.weather_code[j];
      if (w <= 50 && h.some(k => nueva.has(k))) d.daily.weather_code[j] = Math.max(...h.map(k => H.weather_code[k]));
      if (!debil(w)) return;
      if (h.length && !h.some(k => H.weather_code[k] > 50)) d.daily.weather_code[j] = cielo(h.reduce((s, k) => s + (H.cloud_cover[k] ?? 50), 0) / h.length);
    });
    return d;
  }
  // Milímetros: el total de cada día pasa a ser el valor del medio (mediana) entre los seis modelos, sin cambiar a qué horas llueve. Como mucho se multiplica o divide por 3.
  // Comparado con 11 pluviómetros del INA a menos de 30 km de 11 aeropuertos del norte y de la llanura pampeana (29/9 al 25/12/2026, 949 días):
  // el error medio baja de 2,7 a 2,3 mm para el mismo día y de 3,5 a 2,7 mm para el siguiente. En Cuyo y la Patagonia no hubo mejora clara: ahí no se usa.
  function milimetros(d, O, at) {
    const H = d.hourly, zona = region(d.latitude, d.longitude);
    if (!H.precipitation || zona != PAMPA && zona != NORTE) return;
    const crudo = d.base?.mm ?? H.precipitation, suma = l => l.reduce((a, b) => a + b, 0);
    for (const t of d.daily.time) {
      // Cada valor corresponde a la hora anterior: el día va de la 1 a las 0 del siguiente.
      const k = H.time.indexOf(t + "T00:00"), h = k < 0 ? [] : Array.from({ length: 24 }, (_, j) => k + 1 + j).filter(i => i < H.time.length && H.precipitation[i] != null);
      const total = suma(h.map(i => H.precipitation[i])); if (h.length < 23 || !(total > 0)) continue;
      const m = [crudo, ...MODELOS.map(m => H.time.map(x => O["precipitation_" + m]?.[at.get(x)]))].map(l => h.map(i => l[i])).filter(l => l.every(x => x != null)).map(suma).sort((a, b) => a - b), n = m.length;
      if (n < 4) continue;
      const x = Math.max(1 / 3, Math.min(3, (m[n >> 1] + m[n - 1 >> 1]) / 2 / total));
      for (const i of h) if (H.precipitation[i] >= .1) H.precipitation[i] = Math.max(.1, Math.round(H.precipitation[i] * x * 10) / 10);
    }
  }
  // Probabilidad de que llueva en 1, 6 o 12 horas, según cuántos de los seis modelos dan lluvia y cuántos milímetros promedian.
  // Cada fila es para un pronóstico hecho 0, 1, 3 o 5 días antes. Pesos ajustados con lo que informaron seis aeropuertos (Aeroparque, Ezeiza, El Palomar, San Fernando,
  // Mar del Plata y Santa Fe) del 24/9 al 24/12/2026. La de Open-Meteo exageraba: con 90 % o más, llovía el 55 % de las horas.
  const PAMPA = {
    1: [[-3.78, 4.59, .26], [-3.39, 4.35, .03], [-3.23, 3.67, .3], [-3.13, 3.59, 0]],
    6: [[-3.6, 4.45, .52], [-3.09, 4.36, .07], [-2.77, 3.44, .51], [-2.51, 3.13, .17]],
    12: [[-3.54, 4.21, .65], [-3.14, 4.41, .17], [-2.73, 3.34, .64], [-2.34, 2.75, .46]]
  }, ANTES = [3, 27, 75, 123];
  // Lo mismo para el resto del país, con 21 aeropuertos del 26/9 al 26/12/2026: 11 del norte, 4 de Cuyo y Córdoba y 6 de la Patagonia. Comprobado en semanas distintas de las del ajuste.
  // Para las 12 horas siguientes, el error (Brier) baja de 0,156 a 0,107 en el norte, de 0,131 a 0,096 en Cuyo y de 0,121 a 0,099 en la Patagonia.
  const NORTE = {
    1: [[-4.14, 4.63, .32], [-3.84, 4.01, .25], [-3.64, 3.36, .32], [-3.47, 2.71, .32]],
    6: [[-3.99, 4.16, .64], [-3.74, 3.93, .4], [-3.37, 3.36, .4], [-3.15, 2.79, .42]],
    12: [[-3.89, 3.63, .87], [-3.67, 3.55, .58], [-3.32, 3.18, .53], [-3.12, 2.71, .51]]
  }, CUYO = {
    1: [[-4.11, 4.1, .39], [-3.84, 3.52, .36], [-3.82, 3.2, .49], [-3.55, 2.69, .17]],
    6: [[-4.06, 4.29, .68], [-3.69, 3.8, .57], [-3.45, 3.03, .89], [-3.23, 2.9, .4]],
    12: [[-4.34, 4.58, .76], [-3.79, 3.77, .75], [-3.42, 3.05, .87], [-3.11, 2.66, .56]]
  }, PATAGONIA = {
    1: [[-3.75, 4.51, .64], [-3.55, 4.34, .62], [-3.31, 4.04, .27], [-3.13, 2.97, .58]],
    6: [[-3.27, 4.04, 1.65], [-3.05, 3.77, 1.49], [-2.84, 4.08, .31], [-2.45, 2.68, .82]],
    12: [[-2.95, 3.17, 2.27], [-2.85, 3.4, 1.72], [-2.69, 3.96, .47], [-2.32, 2.73, .82]]
  };
  // Lo mismo, sumando el modelo del SMN, para un pronóstico hecho el mismo día o el anterior: el último peso es para la parte de la zona con lluvia.
  // Ajustado con 31 aeropuertos y las corridas de las 0 y las 12 UTC del 26/9 al 26/12/2026. Para mañana, el error (Brier, 12 horas) baja de 0,125 a 0,120 en el norte y de 0,116 a 0,110 en Cuyo; en el resto cambia poco.
  const CON_SMN = new Map([
    [PAMPA, { 1: [[-3.7, 4.38, 0.35, 0.43], [-3.29, 3.77, 0.09, 1.37]], 6: [[-3.5, 4.36, 0.6, 0.22], [-3.04, 3.93, 0.09, 1.34]], 12: [[-3.64, 4.65, 0.62, 0.09], [-3.23, 4.56, 0.02, 1.17]] }],
    [NORTE, { 1: [[-4.13, 4.48, 0.25, 0.88], [-3.85, 3.82, 0.15, 1.36]], 6: [[-3.94, 3.92, 0.57, 0.98], [-3.77, 3.81, 0.22, 1.39]], 12: [[-3.89, 3.42, 0.74, 1.08], [-3.69, 3.35, 0.35, 1.53]] }],
    [CUYO, { 1: [[-4.13, 3.8, 0.29, 1.23], [-3.88, 3.2, 0.26, 1.84]], 6: [[-4.15, 4.61, 0.01, 1.43], [-3.71, 3.56, 0.23, 1.87]], 12: [[-4.17, 4.25, 0.24, 1.56], [-3.8, 3.44, 0.31, 2.31]] }],
    [PATAGONIA, { 1: [[-3.83, 4.14, 0.45, 1.9], [-3.6, 3.94, 0.55, 1.47]], 6: [[-3.29, 3.64, 1.17, 2.08], [-2.97, 3.28, 1.43, 0.86]], 12: [[-3.03, 3.04, 1.84, 1.65], [-2.71, 2.6, 1.83, 1.16]] }]
  ]);
  // Malvinas, la Antártida y Brasil quedan con la probabilidad de Open-Meteo: ahí no se comprobó.
  function region(lat, lon) {
    if (lat > -20 || lat < -56 || lat < -50 && lon > -62) return null;
    if (lat < -40 || lat < -37 && lon < -65) return PATAGONIA;
    if (lat < -30 && lat > -36 && lon < -63) return CUYO;
    return lat > -30 ? NORTE : PAMPA;
  }
  function probabilidad(d, O, S = [], ahora = Date.now()) {
    const H = d.hourly, PESOS = region(d.latitude, d.longitude);
    if (!O || !H.precipitation || !H.precipitation_probability || !PESOS) return;
    const at = new Map(O.time.map((t, k) => [t, k])), modelos = [H.precipitation, ...MODELOS.map(m => H.time.map(t => O["precipitation_" + m]?.[at.get(t)]))].map(l => [...l]);
    const calcular = (i, n) => {
      let cuantos = 0, mojados = 0, mm = 0;
      for (const l of modelos) { const v = l.slice(i, i + n); if (v.length < n || v.some(x => x == null)) continue; cuantos++; mojados += v.some(x => x >= .1); mm += v.reduce((s, x) => s + x, 0); }
      if (cuantos < 3) return null;
      const x = [1, mojados / cuantos, Math.log1p(mm / cuantos * (n == 1 ? 5 : 1))], s = S.slice(i, i + n);
      const smn = s.length == n && !s.includes(null) ? Math.max(...s.map(z => z[1])) / 100 : null;
      const p = PESOS[n].map((w, k) => 1 / (1 + Math.exp(-(smn != null && k < 2 ? CON_SMN.get(PESOS)[n][k] : w).reduce((s, z, j) => s + z * (x[j] ?? smn), 0))));
      const h = Math.max(ANTES[0], Math.min(ANTES[3], (Date.parse(H.time[i] + ":00-03:00") - ahora) / 36e5)), k = Math.min(2, ANTES.findLastIndex(z => z <= h));
      return Math.round(100 * (p[k] + (p[k + 1] - p[k]) * (h - ANTES[k]) / (ANTES[k + 1] - ANTES[k])));
    };
    const uno = H.time.map((_, i) => calcular(i, 1));
    // prob6 y prob12: probabilidad de que llueva en algún momento de las 6 o 12 horas que empiezan ahí.
    H.prob6 = H.time.map((_, i) => calcular(i, 6)); H.prob12 = H.time.map((_, i) => calcular(i, 12));
    H.precipitation_probability = H.precipitation_probability.map((p, i) => uno[i] ?? p);
    d.calibrada = uno.some(x => x != null); porDia(d);
  }
  // Lo que informan el SMN y los aeropuertos corrige la probabilidad de las horas siguientes: sube si está lloviendo y baja un poco si no.
  // Cada par es [si no llueve, cuánto se suma si llueve], para 1, 2, 3, 4 y 6 horas después; con una estación a más de 5 km solo valen las dos primeras.
  // Medido con 31 aeropuertos (26/9 al 26/12/2026): el error (Brier) de la hora siguiente baja 22 % con el dato del lugar y 10 % con una estación de 10 a 32 km.
  const PROPIA = { 1: [-.93, 2.96], 2: [-.52, 1.84], 3: [-.34, 1.34], 4: [-.27, 1.13], 5: [-.22, 1], 6: [-.18, .88] }, VECINA = { 1: [-.56, 2], 2: [-.35, 1.35] };
  const TRAMOS = { propia: { 6: [-.32, 2.1], 12: [-.23, 1.98] }, vecina: { 6: [-.26, 1.73], 12: [-.18, 1.5] } };
  function observado(d, estaciones, p, ahora = Date.now()) {
    const H = d.hourly, B = d.base?.p;
    if (!B?.[2]) return d;
    [H.precipitation_probability, H.prob6, H.prob12] = B.map(l => [...l]);
    porDia(d);
    const l = estaciones.filter(e => e.obs?.estado && ahora - hora(e.obs) < 75 * 6e4 && ahora - hora(e.obs) > -6e5).map(e => ({ k: km(p, e), t: hora(e.obs), si: llueve(e.obs.estado) })).filter(e => e.k <= 32).sort((a, b) => a.k - b.k || b.t - a.t);
    // Si la más cercana no informa lluvia pero otra a menos de 25 km sí, los datos no alcanzan para corregir.
    const e = l[0];
    if (!e || !e.si && l.some(x => x.si && x.k <= 25)) return d;
    const tabla = e.k <= 5 ? PROPIA : VECINA, tramo = TRAMOS[e.k <= 5 ? "propia" : "vecina"];
    const suma = (v, x) => { const q = Math.max(.005, Math.min(.995, v / 100)); return Math.round(100 / (1 + Math.exp(-Math.log(q / (1 - q)) - x))); };
    H.time.forEach((t, i) => {
      const fin = Date.parse(t + ":00-03:00");
      if (fin <= ahora) return;
      const c = tabla[Math.max(1, Math.ceil((fin - e.t) / 36e5))];
      if (!c) return;
      const x = c[0] + (e.si ? c[1] : 0), parte = x / (tabla[1][0] + (e.si ? tabla[1][1] : 0));
      if (B[0][i] != null) H.precipitation_probability[i] = suma(B[0][i], x);
      for (const [n, l] of [[6, H.prob6], [12, H.prob12]]) if (l[i] != null) l[i] = suma(l[i], (tramo[n][0] + (e.si ? tramo[n][1] : 0)) * parte);
    });
    porDia(d);
    return d;
  }
  // Las nubes que ve el satélite corrigen la probabilidad de las 3 horas siguientes a la imagen: baja si no hay nubes y sube si están encima o se acercan.
  // Cada fila es [base, parte cubierta ahora, parte cubierta si las nubes siguen moviéndose igual], para 1, 2 y 3 horas.
  // Medido con el GOES-19 y 31 aeropuertos (26/9 al 24/12/2026): con 3 a 10 % previsto llovió 0 a 3 % de las veces sin nubes y 7 a 11 % con nubes; con 10 a 20 %, hasta 25 %.
  // El error (Brier) con menos de 20 % previsto baja 1,5 %. En la Patagonia no mejora y no se usa.
  const NUBES = { 1: [-2.82, 1.59, 1.46], 2: [-2.49, 1.18, 1.54], 3: [-2.08, .95, 1.35] };
  function satelital(d, sat, id, ahora = Date.now()) {
    const v = sat?.llega?.lugares?.[id], H = d.hourly, R = region(d.latitude, d.longitude);
    if (!v || !d.base?.p?.[2] || !R || R == PATAGONIA) return d;
    const t0 = Date.parse(sat.llega.desde + ":00-03:00");
    H.time.forEach((t, i) => {
      const fin = Date.parse(t + ":00-03:00"), k = Math.ceil((fin - t0) / 36e5), c = NUBES[k];
      if (fin <= ahora || !c || H.precipitation_probability[i] == null) return;
      const q = Math.max(.005, Math.min(.995, H.precipitation_probability[i] / 100));
      H.precipitation_probability[i] = Math.round(100 / (1 + Math.exp(-Math.log(q / (1 - q)) - c[0] - c[1] * v[0] - c[2] * v[k])));
    });
    porDia(d);
    return d;
  }
  // Temperaturas tal como llegan, para poder corregirlas de nuevo cuando hay una medición nueva.
  function guardar(d, O) {
    const c = d.current, D = d.daily, at = new Map((O?.time || []).map((t, k) => [t, k]));
    d.base = { mm: d.hourly.precipitation && [...d.hourly.precipitation], h: [...d.hourly.temperature_2m], ic: d.hourly.time.map(t => O?.temperature_2m_icon_global?.[at.get(t)] ?? null), t: c?.temperature_2m, st: c?.apparent_temperature, vi: d.hourly.time.map(t => O?.wind_speed_10m_icon_global?.[at.get(t)] ?? null), hi: [...D.temperature_2m_max], lo: [...D.temperature_2m_min] };
  }
  const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111.2;
  // La corrección de una estación vale entera hasta 3 km y se apaga a los 12: más lejos no mejoró el pronóstico de otras estaciones.
  const peso = k => Math.max(0, Math.min(1, (12 - k) / 9));
  // En la Ciudad de Buenos Aires la referencia es el observatorio del SMN en Villa Ortúzar ("Buenos Aires"): vale entero en toda la ciudad.
  // Las demás estaciones se usan solo si le faltan datos.
  const OBSERVATORIO = { lat: -34.5833, lon: -58.4833 }, enCaba = p => p.zona == "Ciudad de Buenos Aires" && km(p, OBSERVATORIO) < 16;
  const pesos = (p, l) => { const o = enCaba(p) && l.find(e => km(e, OBSERVATORIO) < 1.5); return o ? [[1, o]] : l.map(e => [peso(km(p, e)), e]).filter(x => x[0] > 0); };
  // Error medio reciente del pronóstico para el lugar, por hora del día (datos/correccion.json).
  function sesgo(corr, p, serie, ahora) {
    const l = ahora - Date.parse(corr?.actualizado) < 10 * 864e5 ? pesos(p, corr.estaciones.filter(e => e[serie])).map(([w, e]) => [w, e[serie]]) : [], w = Math.max(1, l.reduce((s, x) => s + x[0], 0));
    return h => l.reduce((s, x) => s + x[0] * (x[1][h] ?? 0), 0) / w;
  }
  const hora = o => Date.parse(o.hora + ":00-03:00");
  // Temperatura de una estación del SMN según los aeropuertos: la del propio aeropuerto, si está ahí, o el promedio de los
  // cercanos más la diferencia habitual a esa hora (saltos, en datos/correccion.json).
  function porAire(e, corr, air, ahora) {
    const l = (air?.aeropuertos || []).filter(a => a.temp != null && ahora - hora(a) < 75 * 6e4 && ahora - hora(a) > -6e5), propio = l.find(a => km(a, e) < 4);
    if (propio) return { t: hora(propio), temp: propio.temp, propio: true };
    const saltos = corr?.estaciones.find(x => x.saltos && km(x, e) < 4)?.saltos, c = saltos ? l.filter(a => saltos[a.nombre]?.[+a.hora.slice(11, 13)] != null) : [];
    if (!c.length) return null;
    return { t: Math.max(...c.map(hora)), temp: c.reduce((s, a) => s + a.temp + saltos[a.nombre][+a.hora.slice(11, 13)], 0) / c.length };
  }
  // Última medición del SMN que sirve para el lugar y, si hay informes de aeropuertos más nuevos, la temperatura que indican.
  function medicion(smn, p, ahora, corr, air) {
    const l = (smn?.estaciones || []).map(e => {
      const t = e.obs?.temp == null ? 0 : hora(e.obs), sirve = ahora - t < 4 * 36e5 && ahora - t > -6e5, aire = porAire(e, corr, air, ahora);
      return { lat: e.lat, lon: e.lon, t: sirve ? t : null, temp: sirve ? e.obs.temp : null, aire: aire && !(sirve && aire.t <= t) ? aire : null };
    }).filter(e => e.t || e.aire), nueva = Math.max(...l.map(e => e.t || 0));
    // Si al observatorio le falta más de una hora de datos y no hay aeropuertos, se usa la estación más cercana que esté al día.
    const c = pesos(p, l), [w, e] = (c.length == 1 && !c[0][1].aire && nueva - c[0][1].t > 36e5 ? pesos({ lat: p.lat, lon: p.lon }, l) : c).sort((a, b) => b[0] - a[0])[0] || [];
    return e && { ...e, w };
  }
  // Cuánto pesan los aeropuertos frente a la última medición: más cuanto más vieja es. Medido del 26/11 al 25/12/2026, con la medición atrasada
  // 3 horas: el error medio baja de 0,9° a 0,5° en Villa Ortúzar, de 1,2° a 0,8° en Córdoba y de 1,1° a 0,7° en Mendoza.
  const pesoAire = m => { const h = m.t ? (m.aire.t - m.t) / 36e5 : 9; return Math.max(m.aire.propio ? Math.min(1, h) : 0, h < 1 ? h / 2 : Math.min(.75, .5 + (h - 1) / 8)); };
  const apaga = ms => Math.exp(-Math.max(0, ms - 72e5) / 108e5);
  // Temperatura: promedio de los modelos europeo (ECMWF) y alemán (ICON), menos el error medio de la estación cercana y llevada a la última medición del SMN. El SMN mide cada hora: la diferencia se mantiene entera durante 2 horas, hasta la medición siguiente, y después se apaga en unas 3.
  // Medido con lo pronosticado un día antes, del 24/10 al 24/12/2026: el error medio baja de 1,7° a 1,1° en Villa Ortúzar y de 1,4° a 1,1° en Aeroparque.
  function temperatura(d, corr, smn, p, air, ahora = Date.now()) {
    const B = d.base, H = d.hourly, D = d.daily, c = d.current;
    if (!B || !p) return d;
    viento(d, corr, p, ahora);
    // En Brasil no hay mediciones con qué comprobarlo: queda el modelo principal.
    const mezcla = p.lat < -20 && B.ic.filter(x => x != null).length > 24, dos = sesgo(corr, p, "mezcla", ahora), uno = sesgo(corr, p, "ecmwf", ahora), at = H.time.map(t => Date.parse(t + ":00-03:00"));
    const v = B.h.map((x, i) => x == null ? null : mezcla && B.ic[i] != null ? (x + B.ic[i]) / 2 - dos(+H.time[i].slice(11, 13)) : x - uno(+H.time[i].slice(11, 13)));
    const valor = (l, t) => { const i = Math.floor((t - at[0]) / 36e5), f = (t - at[i]) / 36e5; return l[i] == null ? null : l[i + 1] == null ? l[i] : l[i] + f * (l[i + 1] - l[i]); };
    const m = medicion(smn, p, ahora, corr, air), falta = (temp, t) => { const x = valor(v, t); return x == null ? 0 : Math.max(-6, Math.min(6, temp - x)); };
    const resto = m?.t ? falta(m.temp, m.t) : 0, sin = t => m?.t && t >= m.t ? resto * apaga(t - m.t) : 0;
    const a0 = m?.aire, r0 = a0 ? sin(a0.t) + pesoAire(m) * (falta(a0.temp, a0.t) - sin(a0.t)) : 0;
    const extra = t => !m ? 0 : m.w * (a0 && t > a0.t - 36e5 ? r0 * apaga(t - a0.t) : sin(t));
    H.temperature_2m = v.map((x, i) => x == null ? null : Math.round((x + extra(at[i])) * 10) / 10);
    if (c && B.t != null) {
      const t = Date.parse(c.time + ":00-03:00"), a = valor(v, t), b = valor(B.h, t), q = a == null || b == null ? 0 : a - b + extra(m ? Math.max(t, a0?.t ?? m.t) : t);
      c.temperature_2m = Math.round((B.t + q) * 10) / 10; if (B.st != null) c.apparent_temperature = Math.round((B.st + q) * 10) / 10;
    }
    D.time.forEach((t, j) => {
      const k = H.time.map((x, i) => i).filter(i => H.time[i].startsWith(t) && B.h[i] != null);
      if (k.length < 24 || B.hi[j] == null) return;
      const mx = l => Math.max(...k.map(i => l[i])), mn = l => Math.min(...k.map(i => l[i]));
      D.temperature_2m_max[j] = Math.round((mx(H.temperature_2m) + B.hi[j] - mx(B.h)) * 10) / 10;
      D.temperature_2m_min[j] = Math.round((mn(H.temperature_2m) + B.lo[j] - mn(B.h)) * 10) / 10;
    });
    return d;
  }
  // Viento sostenido para mostrar: promedio de ECMWF e ICON, por cuánto sopla de verdad en la estación cercana a esa hora del día.
  // Medido del 26/11 al 25/12/2026 con lo pronosticado un día antes: el error medio baja de 4,2 a 2,8 km/h en Villa Ortúzar, de 5,7 a 4,0 en San Fernando y de 5,4 a 4,2 en Mar del Plata.
  // Va aparte, en "viento": las alarmas, el río y las ráfagas siguen con el pronóstico sin corregir. En toda la Ciudad de Buenos Aires no vale el observatorio, porque la costa es más ventosa.
  function viento(d, corr, p, ahora) {
    const B = d.base, H = d.hourly, c = d.current, W = H.wind_speed_10m;
    if (!W || !B.vi || !(p.lat < -20) || B.vi.filter(x => x != null).length < 25) return;
    // El viento cambia mucho de un lugar a otro: manda la estación más cercana, y las demás pesan según el cuadrado de la distancia.
    const l = ahora - Date.parse(corr?.actualizado) < 10 * 864e5 ? corr.estaciones.filter(e => e.viento && peso(km(p, e)) > 0).map(e => [1 / (km(p, e) ** 2 + 1), e.viento, peso(km(p, e))]) : [];
    const w = l.reduce((s, x) => s + x[0], 0), f = h => l.length ? 1 + Math.max(...l.map(x => x[2])) * l.reduce((s, x) => s + x[0] * (x[1][h] - 1), 0) / w : 1;
    H.viento = W.map((x, i) => x == null ? null : B.vi[i] == null ? x : Math.round((x + B.vi[i]) / 2 * f(+H.time[i].slice(11, 13)) * 10) / 10);
    if (c?.wind_speed_10m == null) return;
    const i = H.time.findLastIndex(t => t <= c.time);
    c.viento = B.vi[i] == null ? c.wind_speed_10m : Math.round((c.wind_speed_10m + B.vi[i]) / 2 * f(+c.time.slice(11, 13)) * 10) / 10;
  }
  // Temperatura de ahora para el listado de localidades, que no pide el pronóstico por hora.
  function actual(c, corr, smn, p, air, ahora = Date.now()) {
    const t = c.temperature_2m - sesgo(corr, p, "ecmwf", ahora)(+c.time.slice(11, 13)), m = medicion(smn, p, ahora, corr, air);
    if (!m) return t;
    const a = m.t ? t + (m.temp - t) * apaga(ahora - m.t) : t;
    return t + m.w * (a + (m.aire ? pesoAire(m) * (m.aire.temp - a) : 0) - t);
  }
  // Tipo de nube según la presión en su tope (hPa) y su espesor óptico, con los límites del proyecto ISCCP de la NASA.
  // Es el tipo más parecido a lo que se ve desde arriba: una nube alta puede tapar otras más bajas.
  const TIPOS = [
    [440, [[3.6, "Cirrus", "Nubes altas y finas, de hielo. Dejan pasar el sol y suelen indicar buen tiempo, salvo que se vayan engrosando."], [23, "Cirrostratus", "Un velo alto, a veces con un halo alrededor del sol. Suele anticipar un frente, con lluvia en las horas siguientes."], [1 / 0, "Posible cumulonimbus", "Nubes muy altas y espesas, como las de tormenta. Mirá el radar."]]],
    [680, [[3.6, "Altocumulus", "Nubes medias y finas, en grupos. En general, tiempo estable."], [23, "Altostratus", "Una capa media y gris que tapa el sol. Puede llegar antes de una lluvia leve y pareja."], [1 / 0, "Nimbostratus", "Una capa espesa y oscura, típica de la lluvia larga y pareja, casi siempre sin tormenta."]]],
    [1 / 0, [[3.6, "Cumulus", "Nubes bajas y sueltas, de algodón. Si se mantienen chatas, buen tiempo; si crecen hacia arriba, puede haber tormenta."], [23, "Stratocumulus", "Nubes bajas en bancos, con algún claro."], [1 / 0, "Stratus", "Una capa baja, gris y pareja. Puede traer llovizna."]]]
  ];
  // De noche el espesor no es confiable: solo se informa la altura.
  const ALTURAS = ["Nubes altas", "Nubes medias", "Nubes bajas"];
  function tipo(tope, dia) {
    if (!tope) return null;
    const [hpa, espesor] = tope, k = TIPOS.findIndex(x => hpa < x[0]);
    if (!dia || espesor == null) return { nombre: ALTURAS[k], detalle: "" };
    const t = TIPOS[k][1].find(x => espesor < x[0]);
    return { nombre: t[1], detalle: t[2], fina: espesor < 3.6, alta: k == 0 };
  }
  // Qué cambió en las últimas 2 a 4 horas: nubes altas que se engrosan, nubes que crecen o cielo que se abre.
  function cambio(sat, id, dia) {
    const min = x => (Date.parse(sat.hora) - Date.parse(x.hora)) / 6e4, a = sat.antes?.filter(x => min(x) >= 100 && min(x) <= 260).at(-1);
    const n0 = a?.nubes?.[id], n1 = sat.nubes[id], t0 = a?.tope?.[id], t1 = sat.tope?.[id];
    if (n0 == null) return "";
    const h = Math.round(min(a) / 60), hace = `En las últimas ${h} horas`;
    if (n0 - n1 >= 50) return `${hace} el cielo se fue abriendo.`;
    if (!dia || n1 < 50 || t1?.[1] == null) return "";
    if (t1[0] < 440 && t1[1] >= 23 && (n0 <= 10 || t0?.[0] >= 440)) return `${hace} las nubes crecieron mucho en altura: es una señal de tormenta.`;
    if (t1[0] < 680 && t1[1] >= 3.6 && (n0 <= 10 || t0?.[0] < 440 && t0[1] != null && t0[1] < 3.6)) return `${hace} el cielo se cubrió con nubes más espesas: puede acercarse un frente.`;
    return "";
  }
  // Nubes que ve el satélite sobre la localidad (%), si la imagen tiene menos de 75 minutos.
  function visto(sat, id, dia, ahora = Date.now()) {
    const nubes = sat?.nubes?.[id], edad = ahora - Date.parse(sat?.hora + ":00-03:00");
    if (nubes == null || !(edad < 75 * 60e3)) return null;
    const t = nubes > 10 ? tipo(sat.tope?.[id], dia) : null;
    return { nubes, hora: sat.hora.slice(11, 16), texto: nubes <= 10 ? "despejado" : nubes < 80 ? "con algunas nubes" : t?.fina ? "cubierto de nubes finas" : "cubierto de nubes", tipo: t, cambio: cambio(sat, id, dia) };
  }
  // Sin nubes, o solo con cirrus, no puede estar lloviznando.
  const seco = v => !!v && (v.nubes <= 10 || !!v.tipo?.alta && v.tipo.fina);
  // Código del tiempo de ahora. Con otras nubes, la lluvia del pronóstico queda.
  // Los rayos detectados hace menos de 45 minutos deciden si hay tormenta: con rayos encima, sí; sin ninguno a 50 km, es solo lluvia.
  // Una lluvia de menos de 2 mm por hora se descarta si la estación del SMN más cercana acaba de informar que no llueve.
  // Si informó lluvia en la hora anterior, no se descarta: los chaparrones van y vienen. Y si informa lluvia, se muestra aunque el pronóstico no la dé.
  const llueve = estado => /lluvia|llovizna|tormenta|chaparr|nev|graniz/i.test(estado) && !/hora anterior/i.test(estado);
  function ahora(codigo, v, rayos, mm, estado) {
    if (rayos?.edad < 45 && codigo != null) {
      if (rayos.n10 > 1 && !(v?.nubes <= 10)) return Math.max(codigo, 95);
      if (codigo >= 95 && !rayos.n50) codigo = !(mm >= .5) ? 51 : mm < 2 ? 61 : mm < 5 ? 63 : 65;
    }
    if (!(v?.nubes <= 10) && codigo > 50 && codigo < 95 && !(mm >= 2) && estado && !llueve(estado) && !/hora anterior/i.test(estado)) return /despejado/i.test(estado) ? 0 : /algo|liger|sin nubes bajas/i.test(estado) ? 1 : /parcial/i.test(estado) ? 2 : 3;
    if (!(v?.nubes <= 10) && codigo != null && codigo <= 48 && estado && llueve(estado) && !/sin precip/i.test(estado)) return /nev/i.test(estado) ? 71 : /lluvia|tormenta|chaparr/i.test(estado) ? 61 : 51;
    if (!v || codigo == null || codigo == 45 || codigo == 48) return codigo;
    if (v.nubes <= 10) return v.nubes ? 1 : 0;
    if (codigo >= 95) return codigo;
    if (seco(v)) return 2;
    if (codigo > 3) return codigo;
    return v.nubes < 80 ? 2 : v.tipo?.fina === false ? 3 : Math.max(codigo, 2);
  }
  // Lluvia en lo que queda del día, sin hablar de mañana (pedidos de Juan Pablo, 29/12/2026): la misma frase en la app, las portadas y el resumen.
  // El porcentaje es el de la hora más alta, el mismo que se lee en el gráfico: la probabilidad de todo el día junto es mayor, pero no figura en ningún lado y confundía.
  // Cada hora de la lista: h (hora), c (código del tiempo) y p, p6 y p12 (probabilidad en esa hora y en las 6 o 12 que empiezan ahí).
  function lluviaHoy(list) {
    const wet = c => c > 50, l = list.map(h => ({ ...h, p: Math.round(h.p ?? 0) })), p = Math.max(0, ...l.map(h => h.p)), hora = l.find(h => h.p == p)?.h;
    // Si ninguna hora llega al 10 % pero todas juntas suman un 20 % o más, no se afirma que no va a llover: se dice sin número.
    const junto = Math.max(0, ...(list.length < 12 ? list.slice(0, Math.max(0, list.length - 5)).map(h => h.p6 ?? 0) : list.slice(0, list.length - 11).map(h => h.p12 ?? 0)));
    if (p < 10) return { p, text: junto >= 20 ? "Lluvia poco probable hoy." : "Sin lluvia prevista para el resto del día." };
    if (p < 20) return { p, hora, text: `Lluvia poco probable hoy: ${p} % a las ${hora} h.` };
    const w = l.filter(h => wet(h.c) && h.p >= 10 || h.p >= 30 || h.p == p);
    const kind = w.some(h => h.c >= 95) ? "Tormenta" : w.some(h => [71, 73, 75, 77, 85, 86].includes(h.c)) ? "Nieve" : w.some(h => h.c >= 60) || !w.some(h => wet(h.c)) ? "Lluvia" : "Llovizna";
    return { p, hora, text: `${kind} ${p >= 50 ? "probable" : "posible"} entre las ${w[0].h} y las ${w.at(-1).h + 1} h (${w.length > 1 ? "hasta " : ""}${p} %).` };
  }
  // La probabilidad de cada día es la de su hora más alta, para que el listado de días coincida con el gráfico. Cada valor corresponde a la hora anterior.
  function porDia(d) {
    if (!d.calibrada || !d.daily?.precipitation_probability_max) return;
    const P = d.hourly.precipitation_probability;
    d.daily.time.forEach((t, j) => { const k = d.hourly.time.findIndex(x => x.startsWith(t)), v = P.slice(k + 1, k + 25).filter(x => x != null); if (k >= 0 && v.length) d.daily.precipitation_probability_max[j] = Math.max(...v); });
  }
  // Todo lo que informa el estado del tiempo: estaciones del SMN y aeropuertos.
  const estaciones = (smn, air) => [...(smn?.estaciones ?? []), ...(air?.aeropuertos ?? []).map(a => ({ lat: a.lat, lon: a.lon, obs: a }))].filter(e => e.obs?.estado);
  root.Ajuste = { MODELOS, lluviaHoy, estaciones, firme, observado, satelital, temperatura, actual, visto, ahora, seco, llueve, cielo };
})(globalThis);
