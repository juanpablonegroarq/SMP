// Corrige la lluvia y el cielo del pronóstico con otros modelos y con el satélite. Lo usan la app y el resumen diario.
(root => {
  // Modelos que se comparan con el pronóstico principal.
  const MODELOS = ["gfs_global", "icon_global", "ukmo_global_deterministic_10km", "gem_global", "meteofrance_arpege_world"];
  const cielo = nubes => nubes < 12.5 ? 0 : nubes < 37.5 ? 1 : nubes < 80 ? 2 : 3;
  const debil = (c, mm) => c > 50 && !(mm >= 1);

  // Una lluvia o tormenta de menos de 1 mm por hora se descarta si menos de dos de los otros modelos dan lluvia en esa hora.
  // Comparado con Aeroparque (20/10 al 24/12/2026, 1583 horas): las falsas alarmas bajan de 154 a 81 y los aciertos, de 67 a 61.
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
  const llueve = estado => /lluvia|llovizna|tormenta|chaparr|nev|graniz/i.test(estado) && !/hora anterior/i.test(estado);
  function ahora(codigo, v, rayos, mm, estado) {
    if (rayos?.edad < 45 && codigo != null) {
      if (rayos.n10 > 1 && !(v?.nubes <= 10)) return Math.max(codigo, 95);
      if (codigo >= 95 && !rayos.n50) codigo = !(mm >= .5) ? 51 : mm < 2 ? 61 : mm < 5 ? 63 : 65;
    }
    if (!(v?.nubes <= 10) && codigo > 50 && codigo < 95 && !(mm >= 2) && estado && !llueve(estado)) return /despejado/i.test(estado) ? 0 : /algo|liger/i.test(estado) ? 1 : /parcial/i.test(estado) ? 2 : 3;
    if (!v || codigo == null || codigo == 45 || codigo == 48) return codigo;
    if (v.nubes <= 10) return v.nubes ? 1 : 0;
    if (codigo >= 95) return codigo;
    if (seco(v)) return 2;
    if (codigo > 3) return codigo;
    return v.nubes < 80 ? 2 : v.tipo?.fina === false ? 3 : Math.max(codigo, 2);
  }
  root.Ajuste = { MODELOS, firme, visto, ahora, seco, cielo };
})(globalThis);
