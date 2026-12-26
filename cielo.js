// Cielo animado de la portada: sol, luna, tipos de nube, lluvia, nieve, niebla y rayos.
// Se mira hacia el norte: el este queda a la derecha. Las nubes se mueven según la velocidad y la dirección del viento.
(root => {
  const canvas = document.getElementById("scene"), hero = document.getElementById("hero"), g = canvas.getContext("2d");
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");
  let s = null, W = 0, H = 0, capas = [], gotas = [], estrellas = [], mascara, anillo = { x: 0, y: 0, r: 0 }, rayo = null, proximo = 0, visible = true, cuadro = 0, antes = 0, t = 0;

  const azar = semilla => () => { semilla = semilla + 0x6d2b79f5 | 0; let x = Math.imul(semilla ^ semilla >>> 15, 1 | semilla); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  const paso = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const lienzo = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  const TABLA = Float32Array.from({ length: 65536 }, azar(7));

  // Ruido suave que se repite a lo ancho, para que las nubes pasen sin cortes.
  function ruido(x, y, nx, semilla, octavas) {
    let suma = 0, peso = .5, total = 0;
    for (let o = 0; o < octavas; o++) {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
      const i0 = (i % nx + nx) % nx, i1 = (i0 + 1) % nx, f0 = (j + semilla + o * 37 & 255) << 8, f1 = (j + 1 + semilla + o * 37 & 255) << 8;
      const p = TABLA[f0 + i0], q = TABLA[f0 + i1], r = TABLA[f1 + i0], z = TABLA[f1 + i1];
      suma += peso * (p + (q - p) * a + (r - p) * b + (p - q - r + z) * a * b); total += peso;
      peso *= .5; x *= 2; y *= 2; nx = Math.min(nx * 2, 256);
    }
    return suma / total;
  }

  // Cada tipo: celdas a lo ancho y a lo alto, bordes de la densidad y opacidad. "grumos" dibuja nubes sueltas con base plana.
  const TIPOS = {
    cirrus: { nx: 3, ny: 14, lo: .5, hi: .8, a: .6, sesgo: 1.4, octavas: 5 },
    velo: { nx: 2, ny: 4, lo: .2, hi: .75, a: .5, octavas: 5 },
    aborregado: { nx: 22, ny: 20, lo: .46, hi: .8, a: .85, octavas: 2 },
    manto: { nx: 3, ny: 4, lo: .22, hi: .62, a: .8, octavas: 5 },
    bancos: { nx: 5, ny: 7, lo: .42, hi: .62, a: .85, octavas: 5 },
    niebla: { nx: 2, ny: 5, lo: .25, hi: .8, a: .75, octavas: 4 },
    cumulus: { grumos: 4, r: 44, a: .95 },
    torres: { grumos: 5, r: 84, a: 1 }
  };
  const texturas = new Map();
  function textura(nombre, luz, sombra, semilla, borde) {
    const clave = [nombre, luz, sombra, semilla, borde].join("|");
    if (texturas.has(clave)) return texturas.get(clave);
    const k = TIPOS[nombre], w = 640, h = 320, c = lienzo(w, h), x2 = c.getContext("2d"), img = x2.createImageData(w, h), d = new Float32Array(w * h), rnd = azar(semilla * 99 + 5);
    if (k.grumos) {
      const bolas = [], base = h * .86;
      for (let i = 0; i < k.grumos; i++) {
        const cx = (i + .2 + rnd() * .6) * w / k.grumos, e = .65 + rnd() * .5, piso = base - (nombre == "torres" ? 0 : rnd() * h * .45);
        for (let j = 0; j < 8; j++) { const q = (j - 3.5) / 3.5; bolas.push([cx + q * k.r * 1.45 * e, piso - k.r * e * (.3 + (1 - q * q) * (.45 + rnd() * .75)), k.r * e * (.5 + rnd() * .4) * (1 - .35 * q * q), piso]); }
      }
      for (const [cx, cy, r, piso] of bolas) for (let y = Math.max(0, cy - r * 1.5 | 0); y < Math.min(h, piso + 8); y++) for (let x = cx - r * 1.5 | 0; x < cx + r * 1.5; x++) {
        const X = (x % w + w) % w, v = (1.25 - Math.hypot(x - cx, y - cy) / r) * paso(piso + 8, piso - 14, y);
        if (v > d[y * w + X]) d[y * w + X] = v;
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (k.grumos) { if (d[i] > 0) d[i] = paso(.12, .75, d[i] + (ruido(x / w * 14, y / h * 7, 14, semilla, 5) - .5) * 1.5); }
      else {
        d[i] = paso(k.lo, k.hi, ruido(x / w * k.nx + (k.sesgo || 0) * y / h, y / h * k.ny, k.nx, semilla, k.octavas));
        if (nombre == "aborregado") d[i] *= paso(.35, .6, ruido(x / w * 3, y / h * 3, 3, semilla + 50, 3));
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, v = d[i]; if (!v) continue;
      // Más claro donde hay poca nube hacia arriba: así la luz viene del cielo.
      let arriba = 0; for (let n = 1; n < 6; n++) arriba += d[Math.max(0, y - n * 6) * w + (x + n * 2) % w];
      const l = 1 - Math.min(1, arriba / 5) * .95;
      for (let n = 0; n < 3; n++) img.data[i * 4 + n] = sombra[n] + (luz[n] - sombra[n]) * l;
      img.data[i * 4 + 3] = 255 * v * k.a * (borde ? paso(0, .4, y / h) : 1);
    }
    x2.putImageData(img, 0, 0); texturas.set(clave, c);
    if (texturas.size > 12) texturas.delete(texturas.keys().next().value);
    return c;
  }

  // Qué capas de nubes lleva cada tiempo: [textura, desde arriba (0 a 1), alto (0 a 1), velocidad, opacidad].
  function nubes() {
    const { cielo, tipo, nubes: n, luz } = s, dia = luz > .4, tibio = Math.round(s.tibio * 3) / 3, tinte = (c, a) => c.map((v, i) => Math.round(v + ([255, 176, 128][i] - v) * a * tibio));
    const gris = dia ? [[205, 216, 227], [104, 122, 141]] : [[96, 114, 136], [32, 44, 60]], blanca0 = dia ? [[255, 255, 255], [150, 182, 212]] : [[128, 146, 172], [44, 60, 86]], blanca = [tinte(blanca0[0], .5), blanca0[1].map((v, i) => Math.round(v + ([140, 92, 128][i] - v) * .7 * tibio))], negra = dia ? [[128, 144, 162], [28, 38, 52]] : [[78, 92, 112], [14, 21, 32]];
    const T = (nombre, color, semilla, borde) => textura(nombre, ...color, semilla, borde), poco = n < 40 ? .8 : 1;
    if (cielo == "rayo") return [[T("manto", negra, 3), 0, 1, .7, .9], [T("torres", negra, 11), .42, .58, 1, 1], [T("torres", negra, 23), -.12, .4, 1.3, .8]];
    if (cielo == "lluvia") return [[T("manto", gris, 3), 0, 1, .7, .75], [T("bancos", negra, 9, 1), .4, .6, 1, .6 + .08 * s.fuerza]];
    if (cielo == "nieve") return [[T("manto", gris, 3), 0, 1, .7, .9]];
    if (cielo == "niebla") return [[T("niebla", gris, 5), 0, 1, .5, .8], [T("niebla", gris, 17, 1), .4, .6, 1, 1]];
    if (n <= 10) return [];
    return {
      Cirrus: [[T("cirrus", blanca, 4), 0, 1, .5, 1]],
      Cirrostratus: [[T("velo", blanca, 6), 0, 1, .5, .8], [T("cirrus", blanca, 4, 1), .3, .7, .7, .7]],
      Altocumulus: [[T("aborregado", blanca, 8), 0, 1, .7, .9]],
      Altostratus: [[T("manto", gris, 3), 0, 1, .6, .9]],
      Nimbostratus: [[T("manto", gris, 3), 0, 1, .7, .9], [T("bancos", negra, 9, 1), .4, .6, 1, .6]],
      Stratocumulus: [[T("bancos", gris, 9), 0, 1, .8, .9], [T("bancos", gris, 21, 1), .4, .6, 1.1, .9]],
      Stratus: [[T("manto", gris, 3), 0, 1, .8, .9], [T("niebla", gris, 5, 1), .4, .6, 1, .7]],
      "Posible cumulonimbus": [[T("manto", gris, 3), 0, 1, .6, .6], [T("torres", gris, 11), .42, .58, 1, 1]]
    }[tipo] || [[T("cumulus", blanca, 12), .6, .4, 1, 1], ...(n > 25 ? [[T("cumulus", blanca, 31), -.04, .3, .7, .8 * poco]] : []), ...(n > 60 ? [[T("cumulus", blanca, 47), .48, .5, 1.4, 1]] : [])];
  }

  function medir() {
    const r = hero.getBoundingClientRect(), e = Math.min(devicePixelRatio || 1, 1.5);
    W = r.width; H = r.height;
    if (canvas.width != Math.round(W * e) || canvas.height != Math.round(H * e)) { canvas.width = Math.round(W * e); canvas.height = Math.round(H * e); }
    g.setTransform(e, 0, 0, e, 0, 0);
    // Detrás del anillo y del texto las nubes se atenúan, para que se lea bien.
    const q = 28; mascara = lienzo(Math.ceil(W / q), Math.ceil(H / q)); const m = mascara.getContext("2d");
    const zonas = [...document.getElementById("now").children].map(el => el.getBoundingClientRect()), im = m.createImageData(mascara.width, mascara.height);
    for (let j = 0; j < mascara.height; j++) for (let i = 0; i < mascara.width; i++) {
      const x = r.left + (i + .5) * q, y = r.top + (j + .5) * q, lejos = Math.min(...zonas.map(b => Math.hypot(Math.max(b.left + 20 - x, x - b.right + 20, 0), Math.max(b.top + 20 - y, y - b.bottom + 20, 0))));
      im.data[(j * mascara.width + i) * 4 + 3] = 255 * (1 - paso(0, 110, lejos));
    }
    m.putImageData(im, 0, 0);
    const b = document.getElementById("disc").getBoundingClientRect();
    anillo = { x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2, r: b.width / 2 };
  }
  function sembrar() {
    const rnd = azar(3), area = W * H / 330000, n = Math.round(area * ({ lluvia: [50, 115, 200, 310, 440], rayo: [120, 180, 260, 350, 450], nieve: [70, 110, 160, 220, 280] }[s.cielo]?.[s.fuerza] || 0));
    gotas = Array.from({ length: Math.min(n, 1200) }, () => ({ x: rnd(), y: rnd(), z: .5 + rnd() * .5, f: rnd() * 6.28 }));
    estrellas = s.luz < .5 && ["sol", "nube"].includes(s.cielo) ? Array.from({ length: Math.round(90 * area * (1 - s.luz * 1.8) * (1 - Math.min(s.nubes, 90) / 100)) }, () => ({ x: rnd(), y: rnd(), r: .5 + rnd() * 1.1, f: rnd() * 6.28 })) : [];
  }
  // El sol y la luna cruzan de derecha a izquierda. Si quedan detrás del anillo, se corren hacia el costado más cercano.
  const solX = () => {
    const x = W * (.88 - .76 * s.hora), libre = anillo.r + 55, dy = solY() - anillo.y;
    if (!anillo.r || Math.hypot(x - anillo.x, dy) >= libre) return x;
    const dx = Math.sqrt(libre * libre - dy * dy);
    return x >= anillo.x && anillo.x + dx < W - 40 ? anillo.x + dx : anillo.x - dx;
  }, solY = () => H - 70 - 30 * Math.sin(Math.PI * s.hora) + 25 * s.tibio;
  // Sol sobreexpuesto, como en una foto: centro blanco, resplandor que se apaga de a poco y destellos finos e irregulares.
  // Con el sol en el horizonte (k = 1) el disco se distingue mejor y la luz es naranja.
  const soles = new Map();
  function luzSolar(k) {
    if (soles.has(k)) return soles.get(k);
    const L = 640, r0 = 21 + 9 * k, mezcla = (a, b, x) => a + (b - a) * x, capa = pinta => { const c = lienzo(L, L), x2 = c.getContext("2d"), im = x2.createImageData(L, L); for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) { const dx = x - L / 2 + .5, dy = y - L / 2 + .5, p = pinta(Math.hypot(dx, dy), Math.atan2(dy, dx) / (2 * Math.PI) + .5); if (p) im.data.set(p, (y * L + x) * 4); } x2.putImageData(im, 0, 0); return c; };
    const centro = [[255, 255, 252], [255, 236, 168]], medio = [[255, 243, 205], [255, 186, 84]], lejos = [[235, 244, 255], [255, 140, 84]], tono = (n, q) => mezcla(q[0][n], q[1][n], k);
    const color = r => { const u = paso(r0 * (.8 - .5 * k), r0 * (2.6 - 1.2 * k), r), v = paso(60, 220, r); return [0, 1, 2].map(n => mezcla(mezcla(tono(n, centro), tono(n, medio), u), tono(n, lejos), v)); };
    const halo = capa(r => {
      if (r > 319) return null;
      const disco = mezcla(5 * Math.exp(-((r / r0) ** 2)), 2.6 * paso(r0 + 7, r0 - 5, r), k), brillo = 1.1 * Math.exp(-r / (30 + 26 * k)) + (.34 + .2 * k) * Math.exp(-r / (105 + 30 * k));
      return [...color(r), 255 * (1 - Math.exp(-disco - brillo)) * paso(319, 150, r)];
    });
    const rayos = capa((r, a) => {
      if (r > 319 || r < r0 * .5) return null;
      const n = paso(.5, .85, ruido(a * 26, 3.3, 26, 21, 3)) * .8 + paso(.55, .8, ruido(a * 9, 7.7, 9, 40, 2)) * .5;
      return [...color(r), 255 * n * (.5 - .3 * k) * Math.exp(-r / 80) * paso(r0 * .5, r0 * 2, r)];
    });
    soles.set(k, [halo, rayos]); return soles.get(k);
  }
  function astro() {
    if (!["sol", "nube"].includes(s.cielo)) return;
    const opaco = { Altostratus: 1, Nimbostratus: 1, Stratus: 1, "Posible cumulonimbus": 1, Stratocumulus: .8 }[s.tipo] || 0;
    if (opaco == 1 && s.nubes >= 80) return;
    const x = solX(), y = solY();
    g.save(); g.globalAlpha = 1 - opaco * .6; g.translate(x, y);
    // Se dibuja de adelante hacia atrás: primero los destellos, después el resplandor con el disco.
    if (s.dia) {
      const [halo, rayos] = luzSolar(Math.round(s.tibio * 4) / 4);
      if (!opaco) for (const [giro, a] of [[t * .012, .75 + .25 * Math.sin(t * .5)], [2 - t * .009, .75 - .25 * Math.sin(t * .5)]]) { g.save(); g.rotate(giro); g.globalAlpha = a; g.drawImage(rayos, -320, -320); g.restore(); }
      g.globalAlpha = 1 - opaco * .5; g.drawImage(halo, -320, -320);
    } else {
      // La luna con su fase de hoy, vista desde el hemisferio sur.
      const f = ((Date.now() / 864e5 - 10962.76) / 29.530588 % 1 + 1) % 1, r = 30;
      g.drawImage(Luna.disco(f * 360), -r, -r, 2 * r, 2 * r);
      const c = g.createRadialGradient(0, 0, r, 0, 0, 120); c.addColorStop(0, "rgba(200,220,255,.28)"); c.addColorStop(1, "rgba(200,220,255,0)"); g.fillStyle = c; g.fillRect(-120, -120, 240, 240);
    }
    g.restore();
  }
  function nuevoRayo() {
    const x0 = W * (.12 + Math.random() * .76), arriba = H - Math.min(240, H * .4), ramas = [];
    const trazo = (x, y, fin, ancho) => { const p = [[x, y]]; while (y < fin) { y += 9 + Math.random() * 17; x += (Math.random() - .5) * 34; p.push([x, y]); if (ancho > 1.5 && Math.random() < .22) trazo(x, y, y + 40 + Math.random() * 70, 1.2); } ramas.push([ancho, p]); };
    trazo(x0, arriba, H + 5, 3); rayo = { ramas, x: x0, y: arriba, t };
  }
  function dibujar(dt) {
    g.clearRect(0, 0, W, H);
    const vx = -Math.sin(s.dir * Math.PI / 180), rumbo = Math.abs(vx) < .25 ? (vx < 0 ? -.25 : .25) : vx;
    const luz = rayo ? Math.max(0, 1 - (t - rayo.t) / .55) : 0;
    for (const c of capas) {
      const alto = c[2] * H, ancho = Math.max(alto * 2, 760); c.x = ((c.x ?? 0) + rumbo * (3 + s.viento * .9) * c[3] * dt) % ancho;
      g.globalAlpha = c[4]; for (let x = c.x - (c.x > 0 ? ancho : 0); x < W; x += ancho) g.drawImage(c[0], x, c[1] * H, ancho + .5, alto);
    }
    g.globalAlpha = 1;
    if (luz) { const c = g.createRadialGradient(rayo.x, rayo.y, 10, rayo.x, rayo.y, 420); c.addColorStop(0, `rgba(214,222,255,${.5 * luz})`); c.addColorStop(1, "rgba(214,222,255,0)"); g.fillStyle = c; g.fillRect(0, 0, W, H); }
    g.globalCompositeOperation = "destination-out"; g.globalAlpha = .62; g.drawImage(mascara, 0, 0, mascara.width * 28, mascara.height * 28);
    // El sol, la luna y las estrellas van detrás de lo ya dibujado.
    g.globalCompositeOperation = "destination-over"; g.globalAlpha = 1;
    astro();
    g.fillStyle = "#fff"; for (const e of estrellas) { g.globalAlpha = .35 + .45 * Math.abs(Math.sin(t * .8 + e.f)); g.beginPath(); g.arc(e.x * W, e.y * H, e.r, 0, 7); g.fill(); } g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    if (s.dia && ["sol", "nube"].includes(s.cielo) && !s.cubierto && s.nubes > 10) { g.globalCompositeOperation = "lighter"; g.globalAlpha = .28 - .16 * s.tibio; g.drawImage(luzSolar(Math.round(s.tibio * 4) / 4)[0], solX() - 320, solY() - 320); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; }
    if (luz) { g.lineJoin = "round"; g.strokeStyle = "#fff"; g.shadowColor = "#b9a8ff"; g.shadowBlur = 16; g.globalAlpha = Math.min(1, luz * 1.6); for (const [a, p] of rayo.ramas) { g.lineWidth = a; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); } g.shadowBlur = 0; g.globalAlpha = 1; }
    if (s.cielo == "nieve") {
      g.fillStyle = "#fff"; for (const o of gotas) { o.y = (o.y + (38 + 34 * o.z) * dt / H) % 1; o.x = (o.x + (rumbo * s.viento * .9 + 14 * Math.sin(t + o.f)) * dt / W + 1) % 1; g.globalAlpha = .35 + .5 * o.z; g.beginPath(); g.arc(o.x * W, o.y * H, 1 + 2.4 * o.z * o.z, 0, 7); g.fill(); }
    } else if (gotas.length) {
      const v = [360, 480, 620, 760, 900][s.fuerza], inclina = Math.max(-.6, Math.min(.6, rumbo * s.viento / 70)), l = [7, 11, 17, 23, 30][s.fuerza];
      g.strokeStyle = "#d6e9fb"; g.lineWidth = [.8, 1, 1.2, 1.35, 1.6][s.fuerza]; g.globalAlpha = [.36, .4, .45, .48, .52][s.fuerza]; g.beginPath();
      for (const o of gotas) { o.y += v * o.z * dt / H; o.x += v * o.z * inclina * dt / W; if (o.y > 1) { o.y -= 1; } o.x = (o.x + 1) % 1; const x = o.x * (W + 40) - 20, y = o.y * (H + 40) - 20; g.moveTo(x, y); g.lineTo(x - inclina * l * o.z, y - l * o.z); }
      g.stroke();
      if (s.fuerza > 2) { const c = g.createLinearGradient(0, H - 90, 0, H); c.addColorStop(0, "rgba(205,222,238,0)"); c.addColorStop(1, "rgba(205,222,238,.3)"); g.globalAlpha = 1; g.fillStyle = c; g.fillRect(0, H - 90, W, 90); }
    }
    g.globalAlpha = 1;
  }
  function animar(ms) {
    cuadro = 0; if (!s || !visible || document.hidden || quieto.matches) return;
    cuadro = requestAnimationFrame(animar);
    if (ms - antes < 30) return; // 30 cuadros por segundo alcanzan y cuidan la batería.
    const dt = Math.min(.1, (ms - antes) / 1000); antes = ms; t += dt;
    if (s.cielo == "rayo" && t > proximo) { nuevoRayo(); proximo = t + 4 + Math.random() * 6; }
    dibujar(dt);
  }
  const seguir = () => { if (!cuadro && s && visible && !document.hidden) { antes = performance.now(); cuadro = requestAnimationFrame(animar); } };
  // Colores del fondo (arriba, a la altura del texto, horizonte) de día, de noche y con el sol en el horizonte.
  const FONDOS = {
    claro: [[[12, 94, 174], [47, 134, 201], [98, 178, 230]], [[7, 20, 38], [24, 52, 88], [40, 74, 116]]],
    gris: [[[64, 86, 107], [95, 116, 136], [122, 142, 160]], [[13, 23, 34], [40, 56, 74], [54, 72, 92]]],
    agua: [[[38, 57, 76], [74, 98, 119], [92, 116, 138]], [[10, 18, 28], [32, 46, 62], [44, 60, 78]]],
    rayo: [[[22, 30, 44], [52, 64, 84], [74, 86, 108]], [[8, 12, 22], [26, 34, 52], [40, 48, 70]]]
  };
  const ALBA = [[52, 84, 146], [140, 100, 140], [250, 176, 132]], OCASO = [[50, 50, 108], [160, 82, 98], [252, 142, 70]];
  function fondo() {
    const f = s.cielo == "rayo" ? "rayo" : s.cielo == "lluvia" ? "agua" : ["nieve", "niebla"].includes(s.cielo) || s.cubierto ? "gris" : "claro", mezcla = (a, b, x) => a.map((v, i) => v + (b[i] - v) * x);
    const tibio = s.tibio * { claro: .95, gris: .4, agua: .25, rayo: .2 }[f], c = FONDOS[f][1].map((n, i) => mezcla(mezcla(n, FONDOS[f][0][i], s.luz), (s.hora < .5 == s.dia ? ALBA : OCASO)[i], tibio));
    const [a, b, z] = c.map(v => `rgb(${v.map(Math.round)})`);
    hero.style.background = `linear-gradient(${a}, ${b} 76%, ${z})`;
  }
  // estado: cielo (sol, nube, lluvia, nieve, niebla, rayo), tipo de nube, nubes (%), fuerza (0 a 4), viento (km/h), dir (grados), dia, hora (0 a 1, avance del día o de la noche),
  // luz (0 noche, 1 pleno día), tibio (0 a 1, sol en el horizonte) y cubierto (nubes que tapan el sol).
  function mostrar(estado) {
    const nuevo = JSON.stringify(estado) != JSON.stringify(s); s = estado;
    medir(); if (nuevo) { const x = capas.map(c => c.x); capas = nubes(); capas.forEach((c, i) => { c.x = x[i] ?? -i * 210; }); sembrar(); fondo(); rayo = null; }
    if (s.cielo == "rayo" && !rayo) { nuevoRayo(); proximo = t + 4; }
    dibujar(0); seguir();
  }
  new ResizeObserver(() => { if (s) { medir(); dibujar(0); } }).observe(hero);
  new IntersectionObserver(e => { visible = e[0].isIntersecting; seguir(); }).observe(hero);
  document.addEventListener("visibilitychange", seguir);
  root.Cielo = { mostrar };
})(globalThis);
