# SMP

El tiempo por localidad en el AMBA: pronóstico por hora, por día, a 3 días y a una semana, radar y alturas del Río de la Plata.

- **Sumar una localidad:** agregá una línea en `localidades.js`.
- **Datos:** `scripts/recolectar.py` baja las mediciones del SMN y las alturas del INA. GitHub lo ejecuta unas tres veces por hora y publica la app (`.github/workflows/publicar.yml`).
- **Fuentes:** Open-Meteo (uso no comercial), SMN, INA y Ventusky.

Si el repositorio pasa 60 días sin cambios, GitHub pausa la actualización automática. Se reactiva desde la pestaña Actions.
