# SMP

El tiempo por localidad en el AMBA, el interior bonaerense, Santa Fe, Villa La Angostura y Pipa (Brasil): pronóstico por hora, por día, a 3 días y a una semana, radar y alturas del Río de la Plata y del Paraná en Santa Fe.

- **Sumar una localidad:** agregá una línea en `localidades.js`. Si está lejos del AMBA, sumá también una estación del SMN cercana en `scripts/recolectar.py`. El Río de la Plata solo se muestra cerca de Buenos Aires; para otro río, sumá su escala en `ESCALAS_DIARIAS`.
- **Datos:** `scripts/recolectar.py` baja las mediciones del SMN y las alturas del INA. Está programado tres veces por hora, pero GitHub suele ejecutarlo más o menos una vez por hora; después publica la app (`.github/workflows/publicar.yml`).
- **Portadas para compartir:** al publicar, `scripts/paginas.mjs` crea una página por localidad con su título y su imagen. Antes, `scripts/portadas.mjs` abre la app con el pronóstico del momento y saca una foto de cada portada. Si falta una, se usa `og.png`.
- **Mareas:** `mareas.js` las calcula con Open-Meteo para las localidades de su lista (Pipa), con un ajuste a la tabla local.
- **Resumen diario de CABA:** `resumen.html` lo muestra listo para copiar; `node scripts/resumen.mjs` lo escribe en la terminal.
- **Fuentes:** Open-Meteo (uso no comercial), SMN, INMET (Brasil), INA y Ventusky.

Si el repositorio pasa 60 días sin cambios, GitHub pausa la actualización automática. Se reactiva desde la pestaña Actions.
