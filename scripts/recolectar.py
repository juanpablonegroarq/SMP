#!/usr/bin/env python3
"""Baja los datos del SMN, del INA y del satélite GOES-19 y los deja en datos/smn.json, datos/rio.json, datos/satelite.json, datos/rayos.json, datos/alertas.json y datos/aeropuertos.json.

Hace falta porque esos servicios no están pensados para que un navegador los lea desde otra página.
Si una fuente falla, se conserva su archivo anterior.
"""
import datetime as dt
import hashlib
import html
import io
import json
import math
import os
import pathlib
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
import zipfile

DATOS = pathlib.Path(__file__).resolve().parent.parent / "datos"
AR = dt.timezone(dt.timedelta(hours=-3))
SMN = "https://ssl.smn.gob.ar/dpd/zipopendata.php?dato="
GOES = "https://noaa-goes19.s3.amazonaws.com/"
# Modelo numérico del SMN, datos abiertos (CC BY 2.5 Argentina): https://registry.opendata.aws/smn-ar-wrf-dataset/
WRF = "https://smn-ar-wrf.s3.us-west-2.amazonaws.com/"
HORAS_WRF = 60
METAR = "https://aviationweather.gov/api/data/metar?format=json&hours=2&ids="
ALERTAS = "https://ssl.smn.gob.ar/CAP/AR.php"
PREVIOS = "https://previous-runs-api.open-meteo.com/v1/forecast?"
INA = "https://alerta.ina.gob.ar/pub/datos/"
MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()

# nombre en observaciones, nombre en pronóstico, latitud, longitud
SMN_ESTACIONES = [
    ("Aeroparque Buenos Aires", "AEROPARQUE", -34.55, -58.4167),
    ("Buenos Aires", "BUENOS_AIRES", -34.5833, -58.4833),
    ("San Fernando", "SAN_FERNANDO", -34.45, -58.5833),
    ("Campo de Mayo", None, -34.5333, -58.6667),
    ("El Palomar", "EL_PALOMAR_AERO", -34.6, -58.6),
    ("Mariano Moreno", "MARIANO_MORENO_AERO", -34.55, -58.7833),
    ("Merlo", "MERLO_AERO", -34.6833, -58.7333),
    ("Morón", "MORON_AERO", -34.6667, -58.6333),
    ("Ezeiza", "EZEIZA_AERO", -34.8167, -58.5333),
    ("La Plata", "LA_PLATA_AERO", -34.95, -57.8833),
    ("Azul", "AZUL_AERO", -36.8167, -59.8833),
    ("Benito Juárez", "BENITO_JUAREZ_AERO", -37.7, -59.7833),
    ("Bolívar", "BOLIVAR_AERO", -36.1833, -61.0667),
    ("Coronel Suarez", "CORONEL_SUAREZ_AERO", -37.45, -61.8833),
    ("Dolores", "DOLORES_AERO", -36.3167, -57.7167),
    ("Junín", "JUNIN_AERO", -34.55, -60.9167),
    ("Las Flores", "LAS_FLORES_AERO", -36.0333, -59.1333),
    ("Mar del Plata", "MAR_DEL_PLATA_AERO", -37.9167, -57.5667),
    ("Nueve de Julio", "NUEVE_DE_JULIO", -35.4333, -60.8667),
    ("Olavarría", "OLAVARRIA_AERO", -36.8833, -60.2167),
    ("Pehuajó", "PEHUAJO_AERO", -35.8333, -61.85),
    ("Tandil", "TANDIL_AERO", -37.2333, -59.2167),
    ("Trenque Lauquen", "TRENQUE_LAUQUEN", -35.9667, -62.7167),
    ("Villa Gesell", "VILLA_GESELL_AERO", -37.2333, -57.0167),
    ("Santa Fe", "SAUCE_VIEJO_AERO", -31.7, -60.8),
    ("Bariloche", "BARILOCHE_AERO", -41.1333, -71.15),
    ("Catamarca", "CATAMARCA_AERO", -28.5833, -65.75),
    ("Córdoba", "CORDOBA_AERO", -31.2833, -64.2),
    ("Córdoba Observatorio", "CORDOBA_OBSERVATORIO", -31.4167, -64.1833),
    ("Concordia", "CONCORDIA_AERO", -31.3, -58.0),
    ("Corrientes", "CORRIENTES_AERO", -27.4333, -58.75),
    ("Formosa", "FORMOSA_AERO", -26.2, -58.2167),
    ("Gualeguaychú", "GUALEGUAYCHU_AERO", -33.0, -58.6),
    ("Jujuy", "JUJUY_AERO", -24.3833, -65.0833),
    ("Jujuy Universidad Nacional", "JUJUY_U_N", -24.1667, -65.3167),
    ("La Rioja", "LA_RIOJA_AERO", -29.3667, -66.7833),
    ("Mendoza", "MENDOZA_AERO", -32.8333, -68.7833),
    ("Mendoza Observatorio", "MENDOZA_OBSERVATORIO", -32.8833, -68.8667),
    ("Neuquén", "NEUQUEN_AERO", -38.95, -68.1333),
    ("Paraná", "PARANA_AERO", -31.7833, -60.4833),
    ("Paso De Los Libres", "PASO_DE_LOS_LIBRES_AERO", -29.6833, -57.1333),
    ("Posadas", "POSADAS_AERO", -27.3833, -55.9667),
    ("Trelew", "TRELEW_AERO", -43.2, -65.2667),
    ("Resistencia", "RESISTENCIA_AERO", -27.4333, -59.0333),
    ("Río Gallegos", "RIO_GALLEGOS_AERO", -51.6, -69.3),
    ("Salta", "SALTA_AERO", -24.8333, -65.4667),
    ("San Juan", "SAN_JUAN_AERO", -31.5667, -68.4167),
    ("San Luis", "SAN_LUIS_AERO", -33.2667, -66.35),
    ("Santa Rosa", "SANTA_ROSA_AERO", -36.5833, -64.2667),
    ("Santiago del Estero", "SANTIAGO_DEL_ESTERO_AERO", -27.75, -64.2833),
    ("Tucumán", "TUCUMAN_AERO", -26.8333, -65.1),
    ("Ushuaia", "USHUAIA_AERO", -54.8333, -68.3),
    ("Viedma", "VIEDMA_AERO", -40.85, -63.0),
    ("Base Marambio", None, -64.2333, -56.6167),
    ("Mount Pleasant Airport (Islas Malvinas)", None, -51.8228, -58.4472),
    # El resto de las estaciones que informan, con las ubicaciones de la lista oficial (estaciones_smn.txt).
    ("Bahía Blanca", "BAHIA_BLANCA_AERO", -38.7, -62.15),
    ("Pigué", "PIGUE_AERO", -37.6, -62.3833),
    ("Punta Indio B.A.", "PUNTA_INDIO_B.A", -35.35, -57.2833),
    ("Tres Arroyos", "TRES_ARROYOS", -38.35, -60.2833),
    ("Tinogasta", "TINOGASTA", -28.0667, -67.55),
    ("Pcia. Roque Saenz Peña", None, -26.7333, -60.4833),
    ("Comodoro Rivadavia", "COMODORO_RIVADAVIA_AERO", -45.7833, -67.45),
    ("Esquel", "ESQUEL_AERO", -42.9, -71.1333),
    ("Paso De Indios", "PASO_DE_INDIOS", -43.85, -69.0333),
    ("Puerto Madryn", "PUERTO_MADRYN_AERO", -42.75, -65.1),
    ("Esc. Aviación Militar", "ESC.AVIACION_MILITAR_AERO", -31.4333, -64.2667),
    ("Laboulaye", "LABOULAYE_AERO", -34.1167, -63.3667),
    ("Marcos Juárez", "MARCOS_JUAREZ_AERO", -32.6667, -62.15),
    ("Pilar Obs.", "PILAR_OBS", -31.6667, -63.8667),
    ("Río Cuarto", "RIO_CUARTO_AERO", -33.0833, -64.2667),
    ("Villa Dolores", "VILLA_DOLORES_AERO", -31.95, -65.1333),
    ("Villa María Del Río Seco", "VILLA_MARIA_DEL_RIO_SECO", -29.9, -63.7167),
    ("Ituzaingó", "ITUZAINGO", -27.5833, -56.6667),
    ("Mercedes", None, -29.2167, -58.0833),
    ("Monte Caseros", "MONTE_CASEROS_AERO", -30.25, -57.6333),
    ("Las Lomitas", "LAS_LOMITAS", -24.7, -60.5833),
    ("La Quiaca", "LA_QUIACA_OBS", -22.1, -65.6),
    ("General Pico", "GENERAL_PICO_AERO", -35.6833, -63.75),
    ("Victorica", "VICTORICA", -36.2167, -65.4333),
    ("Chamical", "CHAMICAL_AERO", -30.3333, -66.2833),
    ("Chepes", "CHEPES", -31.35, -66.5667),
    ("Chilecito", "CHILECITO_AERO", -29.2167, -67.4333),
    ("Malargue", "MALARGUE_AERO", -35.4667, -69.5833),
    ("San Martín (Mza)", "SAN_MARTIN_(MZA)", -33.0667, -68.45),
    ("San Rafael", "SAN_RAFAEL_AERO", -34.5833, -68.4),
    ("Uspallata", "USPALLATA_AERO", -32.5833, -69.3333),
    ("Bernardo De Irigoyen", "BERNARDO_DE_IRIGOYEN_AERO", -26.2667, -53.6667),
    ("Iguazú", "IGUAZU_AERO", -25.7167, -54.4667),
    ("Oberá", "OBERA_AERO", -27.4833, -55.1167),
    ("Chapelco", "CHAPELCO_AERO", -40.0667, -71.1333),
    ("El Bolsón", "EL_BOLSON_AERO", -41.95, -71.5333),
    ("Maquinchao", "MAQUINCHAO", -41.2333, -68.7),
    ("San Antonio Oeste", "SAN_ANTONIO_OESTE_AERO", -40.75, -65.0167),
    ("Metán", "METAN", -25.5167, -64.9667),
    ("Orán", "ORAN_AERO", -23.15, -64.3167),
    ("Rivadavia", "RIVADAVIA", -24.1833, -62.8833),
    ("Tartagal", "TARTAGAL_AERO", -22.6, -63.7833),
    ("Jachal", "JACHAL", -30.2167, -68.7333),
    ("Santa Rosa del Conlara", "SANTA_ROSA_DE_CONLARA_AERO", -32.3667, -65.1667),
    ("Villa Reynolds", "VILLA_REYNOLDS_AERO", -33.7167, -65.3667),
    ("El Calafate", "EL_CALAFATE_AERO", -50.2833, -72.05),
    ("Gobernador Gregores", "GOBERNADOR_GREGORES_AERO", -48.7667, -70.15),
    ("Perito Moreno", "PERITO_MORENO_AERO", -46.5333, -70.9833),
    ("Puerto Deseado", "PUERTO_DESEADO_AERO", -47.7333, -65.9),
    ("San Julián", "SAN_JULIAN_AERO", -49.3, -67.8),
    ("Santa Cruz", "SANTA_CRUZ_AERO", -50.0167, -68.5667),
    ("Ceres", "CERES_AERO", -29.8667, -61.9333),
    ("Rafaela", "RAFAELA_AERO", -31.2667, -61.5),
    ("Reconquista", "RECONQUISTA_AERO", -29.2, -59.6833),
    ("Rosario", "ROSARIO_AERO", -32.9, -60.7667),
    ("Sunchales", "SUNCHALES_AERO", -30.95, -61.5167),
    ("Venado Tuerto", "VENADO_TUERTO", -33.6667, -61.95),
    ("Termas de Rio Hondo", "TERMAS_DE_RIO_HONDO_AERO", -27.5, -64.9333),
    ("Río Grande B.A.", "RIO_GRANDE_B.A.", -53.7667, -67.75),
    ("Base Belgrano II", None, -77.8667, -34.6167),
    ("Base Esperanza", None, -63.3833, -56.9833),
    ("Base Carlini", None, -62.2333, -58.65),
    ("Base Orcadas", None, -60.7333, -44.7333),
    ("Base San Martín", None, -68.1167, -67.1),
]
# Nombres largos del SMN, como se muestran en la app
NOMBRES = {"Paso De Los Libres": "Paso de los Libres", "Mount Pleasant Airport (Islas Malvinas)": "Mount Pleasant"}
# Escalas del INA: código, nombre, lat, lon, aguas bajas, alerta y evacuación (m, cero de cada escala)
ESCALAS = [
    (52, "San Fernando", -34.4333, -58.55, 0.33, 3.0, 3.5),
    (53, "San Isidro", -34.4572, -58.5072, 0.3, 3.0, 3.5),
    (54, "Olivos", -34.5067, -58.4759, 0.2, 3.0, 3.8),
    (85, "Buenos Aires", -34.5611, -58.3993, 0.21, 3.3, 3.9),
    (86, "La Plata", -34.8242, -57.8735, 0.3, 2.5, 2.8),
]
# Escalas de otros ríos, con una medición por día y, en algunas, pronóstico semanal: igual que arriba, más el nombre del río
ESCALAS_DIARIAS = [
    (14, "Posadas", -27.3667, -55.8833, 9.8, 11.0, 12.0, "Paraná"),
    (19, "Corrientes", -27.4614, -58.8411, 1.83, 6.5, 7.0, "Paraná"),
    (20, "Barranqueras", -27.4833, -58.9333, 1.93, 6.0, 6.5, "Paraná"),
    (22, "Bella Vista", -28.5184, -59.0593, 3.0, 6.0, 6.4, "Paraná"),
    (23, "Goya", -29.1438, -59.273, 2.23, 5.2, 5.7, "Paraná"),
    (24, "Reconquista", -29.2376, -59.5812, 2.18, 5.1, 5.3, "San Javier"),
    (26, "La Paz", -30.7342, -59.6381, 2.38, 5.8, 6.15, "Paraná"),
    (29, "Paraná", -31.7181, -60.5189, 1.61, 4.7, 5.0, "Paraná"),
    (30, "Santa Fe", -31.6515, -60.7002, 2.0, 5.3, 5.7, "Paraná"),
    (31, "Diamante", -32.0716, -60.6432, 2.4, 5.3, 5.5, "Paraná"),
    (33, "San Lorenzo", -32.7336, -60.7257, 1.78, 5.2, 5.7, "Paraná"),
    (34, "Rosario", -32.9433, -60.6308, 1.64, 5.0, 5.25, "Paraná"),
    (35, "Villa Constitución", -33.2354, -60.3091, 1.3, 4.0, 4.5, "Paraná"),
    (36, "San Nicolás", -33.342, -60.1895, 1.35, 4.2, 5.0, "Paraná"),
    (38, "San Pedro", -33.6745, -59.6497, 0.84, 3.4, 3.6, "Paraná"),
    (57, "Formosa", -26.1833, -58.1753, 1.6, 7.8, 8.3, "Paraguay"),
    (68, "Santo Tomé", -28.55, -56.03, 1.32, 11.5, 12.5, "Uruguay"),
    (72, "Paso de los Libres", -29.72, -57.08, 0.9, 7.5, 8.5, "Uruguay"),
    (74, "Monte Caseros", -30.25, -57.63, 0.8, 7.5, 8.5, "Uruguay"),
    (79, "Concordia", -31.4, -58.02, 0.88, 11.0, 12.5, "Uruguay"),
    (80, "Colón", -32.23, -58.12, 0.9, 7.1, 7.9, "Uruguay"),
    (81, "Concepción del Uruguay", -32.48, -58.23, 0.8, 5.3, 6.3, "Uruguay"),
]
# Escalas de otros ríos donde llega la marea: medición por hora o por día y pronóstico por hora, como en el Río de la Plata
ESCALAS_MAREA = [
    (5907, "Zárate", -34.1, -59.01, 0.3, 2.0, 2.2, "Paraná de las Palmas"),
    (42, "Escobar", -34.3, -58.73, 0.2, 3.0, 3.5, "Paraná de las Palmas"),
]
# Donde hay un sensor que mide cada hora con el mismo cero (diferencias de hasta 8 cm en 25 días), sus alturas reemplazan a la medición diaria.
SENSORES = {23: 6569, 26: 6354, 29: 5901, 31: 5900, 34: 5893, 35: 5905}


def bajar(url, cabeceras=None, intentos=3):
    for intento in range(intentos):
        try:
            pedido = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; weather-app)", **(cabeceras or {})})
            with urllib.request.urlopen(pedido, timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            error = e
            if intento + 1 < intentos:
                time.sleep((10 if getattr(e, "code", 0) == 429 else 3) * (intento + 1))
    raise RuntimeError(f"{url[:90]}: {error}")


def texto_smn(dato):
    with zipfile.ZipFile(io.BytesIO(bajar(SMN + dato))) as z:
        crudo = z.read(z.namelist()[0])
    try:
        return crudo.decode("utf-8")
    except UnicodeDecodeError:
        return crudo.decode("latin-1")


def numero(s):
    try:
        return float(s)
    except ValueError:
        return None


def observaciones(texto):
    salida = {}
    for linea in texto.splitlines():
        c = [x.strip() for x in linea.strip().rstrip("/").split(";")]
        if len(c) < 10:
            continue
        try:
            d, m, a = c[1].split("-")
            fecha = f"{int(a)}-{MESES.index(m.lower()) + 1:02d}-{int(d):02d}T{c[2]}"
        except ValueError:
            continue
        salida[c[0]] = {"hora": fecha, "estado": c[3], "temp": numero(c[5]), "humedad": numero(c[7]), "viento": " ".join(c[8].split())}
    return salida


def pronostico(texto):
    salida, estacion = {}, None
    for linea in texto.splitlines():
        s = linea.strip()
        p = s.replace("|", " ").split()
        if len(p) == 6 and p[0].count("/") == 2 and p[1].endswith("Hs."):
            d, m, a = p[0].split("/")
            mes = next((i for i, n in enumerate(MESES, 1) if n.startswith(m.lower()[:3])), None)
            t, mm = numero(p[2]), numero(p[5])
            if estacion and mes and t is not None and -30 < t < 55:
                salida.setdefault(estacion, {}).setdefault(f"{a}-{mes:02d}-{int(d):02d}", []).append((t, mm if mm is not None and 0 <= mm < 300 else 0))
        elif s and " " not in s and s[0].isalpha():
            estacion = s
    # Solo días casi completos: con pocas horas, la mínima y la máxima engañan.
    return {e: [{"d": d, "min": min(x[0] for x in v), "max": max(x[0] for x in v), "mm": round(sum(x[1] for x in v), 1)}
                for d, v in sorted(dias.items()) if len(v) >= 7] for e, dias in salida.items()}


def smn():
    obs, pro = observaciones(texto_smn("tiepre")), pronostico(texto_smn("pron5d"))
    estaciones = [{"nombre": NOMBRES.get(n, n), "lat": la, "lon": lo, "obs": obs.get(n), "dias": pro.get(p, [])}
                  for n, p, la, lo in SMN_ESTACIONES if n in obs or p in pro]
    if not estaciones:
        raise RuntimeError("el SMN no devolvió ninguna de las estaciones")
    return {"estaciones": estaciones}


def ina(ruta, **params):
    cuerpo = json.loads(bajar(f"{INA}{ruta}&{urllib.parse.urlencode({**params, 'format': 'json'})}"))
    if isinstance(cuerpo, dict) and isinstance(cuerpo.get("data"), list):
        return cuerpo["data"]
    if "No se encontraron" in json.dumps(cuerpo, ensure_ascii=False):
        return []
    raise RuntimeError(str(cuerpo)[:150])


def agrupar(filas):
    por_hora = {}
    for f in filas:
        if f.get("timestart") and f.get("valor") is not None:
            por_hora.setdefault(f["timestart"][:16], []).append(float(f["valor"]))
    return sorted(por_hora.items())


def rio():
    from concurrent.futures import ThreadPoolExecutor

    hoy = dt.datetime.now(AR).date()
    dia = lambda n: (hoy + dt.timedelta(days=n)).isoformat()  # noqa: E731
    diarias = {e[0] for e in ESCALAS_DIARIAS}
    vigentes = {}
    for s in ina("seriesProno", varId=2, all="false"):
        cod, emitido = s.get("sitecode"), s.get("forecastdate") or ""
        # En las escalas diarias vale solo el pronóstico semanal: los modelos por hora no están ajustados a esas escalas.
        if cod in diarias and s.get("cal_model") != "tabprono":
            continue
        if emitido[:10] >= dia(-10 if cod in diarias else -2) and emitido > vigentes.get(cod, {}).get("forecastdate", ""):
            vigentes[cod] = s

    def leer(escala):
        cod, nombre, lat, lon, bajas, alerta, evacuacion, *otro = escala
        lento = cod in diarias
        obs = [[t, v[-1]] for t, v in agrupar(ina("datos", timeStart=dia(-10 if otro else -4), timeEnd=dia(1), siteCode=SENSORES.get(cod, cod), varId=2))]
        if otro and len(obs) > 100:
            # Diez días por hora: alcanza con una altura cada 3 horas, más las últimas.
            obs = [x for x in obs[:-3] if int(x[0][11:13]) % 3 == 0] + obs[-3:]
        elif not otro:
            # En el Río de la Plata, el último día. Si no hay nada, la última altura medida.
            obs = [x for x in obs if x[0] >= dia(-1)] or obs[-1:]
        e = {"nombre": nombre, "lat": lat, "lon": lon, "bajas": bajas, "alerta": alerta, "evacuacion": evacuacion, "obs": obs}
        if otro:
            e["rio"] = otro[0]
            if not lento:
                e["marea"] = True
        s = vigentes.get(cod)
        if s:
            puntos = agrupar(ina("datosProno", siteCode=cod, varId=2, calId=s["calid"], corId=s["corid"], timeStart=dia(0), timeEnd=dia(20 if lento else 5)))
            e["emitido"] = s["forecastdate"][:16]
            e["prono"] = [[t, round(statistics.median(v), 2), round(min(v), 2), round(max(v), 2)] for t, v in puntos]
        return e

    def probar(escala):
        try:
            return leer(escala), None
        except Exception as ex:  # noqa: BLE001
            return None, f"{escala[1]}: {ex}"

    with ThreadPoolExecutor(4) as grupo:
        leidas = list(grupo.map(probar, ESCALAS + ESCALAS_DIARIAS + ESCALAS_MAREA))
    escalas, fallas = [e for e, _ in leidas if e], [f for _, f in leidas if f]
    if fallas:
        print("Escalas con error:", "; ".join(fallas))
    if not any(e["obs"] or e.get("prono") for e in escalas):
        raise RuntimeError("el INA no devolvió alturas")
    return {"escalas": escalas}


# Pluviómetros del INA con datos cada hora, a menos de 7 km de alguna localidad: código, nombre, latitud y longitud.
PLUVIOMETROS = [
    (8305, "Universidad de La Matanza", -34.6661, -58.5694),
    (6512, "Ezeiza", -34.7972, -58.5203),
    (2115, "Corrientes, Paraná", -27.4597, -58.8333),
    (8219, "Corrientes, ICA", -27.4719, -58.8222),
    (2153, "El Calafate", -50.32, -72.2611),
    (6701, "Santa Rosa", -36.6214, -64.3219),
    (7292, "Universidad Nacional del Litoral", -31.6403, -60.6681),
    (7256, "Centro Regional Litoral", -31.6158, -60.6747),
    (8276, "Concepción del Uruguay", -32.4975, -58.2322),
    (8296, "San Salvador de Jujuy", -24.2083, -65.2986),
]


def pluvio():
    """Lluvia medida en las últimas horas. Cada valor es la de la hora que termina en ese momento."""
    from concurrent.futures import ThreadPoolExecutor

    ahora = dt.datetime.now(AR)

    def leer(p):
        cod, nombre, lat, lon = p
        try:
            filas = ina("datos", timeStart=(ahora - dt.timedelta(hours=28)).strftime("%Y-%m-%dT%H:%M"), timeEnd=(ahora + dt.timedelta(days=1)).date().isoformat(), siteCode=cod, varId=27)
        except Exception as ex:  # noqa: BLE001
            print(f"Pluviómetro con error: {nombre}: {ex}")
            return None
        horas = {f["timeend"][:16]: f["valor"] for f in filas if f["valor"] is not None and 0 <= f["valor"] < 200 and f["timeend"][14:16] == "00"}
        return {"nombre": nombre, "lat": lat, "lon": lon, "horas": horas} if horas else None

    with ThreadPoolExecutor(4) as grupo:
        estaciones = [e for e in grupo.map(leer, PLUVIOMETROS) if e]
    if not estaciones:
        raise RuntimeError("el INA no devolvió lluvia medida")
    return {"estaciones": estaciones}


def pixel(f, lat, lon):
    """Fila y columna de un punto en la imagen del satélite (proyección geoestacionaria del GOES)."""
    p = f["goes_imager_projection"].attrs
    v = lambda x: float(x[0] if getattr(x, "shape", ()) else x)  # noqa: E731
    a, b, lon0 = v(p["semi_major_axis"]), v(p["semi_minor_axis"]), math.radians(v(p["longitude_of_projection_origin"]))
    h, la, lo = v(p["perspective_point_height"]) + a, math.radians(lat), math.radians(lon) - lon0
    c = math.atan(b * b / a / a * math.tan(la))
    r = b / math.sqrt(1 - (1 - b * b / a / a) * math.cos(c) ** 2)
    x, y, z = h - r * math.cos(c) * math.cos(lo), r * math.cos(c) * math.sin(lo), r * math.sin(c)
    angulos = {"y": math.atan(z / x), "x": math.asin(y / math.sqrt(x * x + y * y + z * z))}
    salida = []
    for eje in "yx":
        e = f[eje]
        inicio, paso = (v(e.attrs["add_offset"]) + v(e.attrs["scale_factor"]) * float(e[0]), v(e.attrs["scale_factor"]) * (float(e[1]) - float(e[0])))
        salida.append(round((angulos[eje] - inicio) / paso))
    return salida


def lugares():
    texto = (DATOS.parent / "localidades.js").read_text(encoding="utf-8")
    return [(i, float(la), float(lo)) for i, la, lo in re.findall(r'\["([\w-]+)", "[^"]+", "[^"]+", (-?[\d.]+), (-?[\d.]+)', texto)]


def ultima_imagen(producto):
    """Último archivo del GOES-19 de ese producto, abierto."""
    import h5py

    for atras in (0, 1):
        t = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=atras)
        claves = re.findall(r"<Key>([^<]+)</Key>", bajar(f"{GOES}?list-type=2&prefix={producto}/{t:%Y/%j/%H}/").decode())
        if claves:
            return h5py.File(io.BytesIO(bajar(GOES + claves[-1])))
    raise RuntimeError(f"no hay imágenes recientes de {producto}")


def altura_sol(t, lat, lon):
    """Altura del sol en grados, con menos de un grado de error."""
    d = (t - dt.datetime(2000, 1, 1, 12, tzinfo=dt.timezone.utc)).total_seconds() / 86400
    g = math.radians(357.529 + 0.98560028 * d)
    ecl = math.radians(280.459 + 0.98564736 * d + 1.915 * math.sin(g) + 0.02 * math.sin(2 * g))
    inc = math.radians(23.439)
    ar, dec = math.atan2(math.cos(inc) * math.sin(ecl), math.cos(ecl)), math.asin(math.sin(inc) * math.sin(ecl))
    ang = math.radians((280.46061837 + 360.98564736629 * d + lon) % 360) - ar
    la = math.radians(lat)
    return math.degrees(math.asin(math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(ang)))


def topes(ids, hora):
    """Presión en el tope de las nubes (hPa) y espesor óptico: la mediana de los puntos con nubes cercanos.

    Con el sol a menos de 20 grados el espesor no es confiable y queda en null: la app informa solo la altura de las nubes."""
    salida = {}
    with ultima_imagen("ABI-L2-CTPF") as presion, ultima_imagen("ABI-L2-CODF") as espesor:
        def mediana(f, dato, lat, lon, n):
            i, j = pixel(f, lat, lon)
            d = f[dato]
            escala = float(d.attrs["scale_factor"][0])
            v = [int(x) * escala for x in d[i - n:i + n + 1, j - n:j + n + 1].ravel() if 0 < x < 65535]
            return round(statistics.median(v), 1) if v else None

        for nombre, lat, lon in ids:
            p = mediana(presion, "PRES", lat, lon, 1)
            if p:
                salida[nombre] = [round(p), mediana(espesor, "COD", lat, lon, 1) if altura_sol(hora, lat, lon) >= 20 else None]
    return salida


def anteriores(hora):
    """Imágenes de las últimas horas, tomadas del archivo publicado antes, para ver cómo cambian las nubes."""
    try:
        previo = json.loads((DATOS / "satelite.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    limite = (dt.datetime.fromisoformat(hora) - dt.timedelta(minutes=260)).strftime("%Y-%m-%dT%H:%M")
    todas = [*previo.get("antes", []), {k: previo.get(k, {}) for k in ("hora", "nubes", "tope")}]
    salida = []
    for x in todas:
        # Una cada 25 minutos alcanza, aunque se publique más seguido.
        if limite <= x["hora"] < hora and (not salida or dt.datetime.fromisoformat(x["hora"]) - dt.datetime.fromisoformat(salida[-1]["hora"]) >= dt.timedelta(minutes=25)):
            salida.append(x)
    return salida


def llegada(antes, ahora, fila, col, minutos=60):
    """Parte cubierta por nubes (0 a 1) en unos 50 km alrededor del punto: ahora y a 1, 2 y 3 horas si las nubes siguen moviéndose igual.

    El movimiento sale de comparar dos imágenes separadas por unos 60 minutos, en unos 330 km alrededor."""
    import numpy as np

    n, r = 9, 16
    alto = lambda x: np.where(x > 0, np.clip((1013 - x) / 800, 0, 1), 0)  # noqa: E731
    a = alto(antes[fila - r:fila + r + 1, col - r:col + r + 1])
    b = alto(ahora[fila - r - n:fila + r + n + 1, col - r - n:col + r + n + 1])
    dy = dx = 0
    if a.std() > 0.05:
        v = np.lib.stride_tricks.sliding_window_view(b, a.shape)
        yy, xx = np.mgrid[-n:n + 1, -n:n + 1]
        # Entre dos movimientos parecidos se elige el más lento.
        d = ((v - a) ** 2).mean((2, 3)) * (1 + 0.001 * (yy ** 2 + xx ** 2)) + 2e-5 * (yy ** 2 + xx ** 2)
        dy, dx = (int(x) - n for x in np.unravel_index(d.argmin(), d.shape))
    salida = []
    for k in range(4):
        i, j = fila - round(dy * k * 60 / minutos), col - round(dx * k * 60 / minutos)
        salida.append(round(float((ahora[i - 2:i + 3, j - 2:j + 3] > 0).mean()), 2))
    return salida


def llegadas(ids):
    """llegada() para cada localidad, con las dos imágenes de la presión en el tope de las nubes."""
    import h5py
    import numpy as np

    inicio = lambda clave: dt.datetime.strptime(re.search(r"_s(\d{11})", clave)[1], "%Y%j%H%M")  # noqa: E731
    t = dt.datetime.now(dt.timezone.utc)
    claves = []
    for atras in (2, 1, 0):
        claves += re.findall(r"<Key>([^<]+)</Key>", bajar(f"{GOES}?list-type=2&prefix=ABI-L2-CTPF/{t - dt.timedelta(hours=atras):%Y/%j/%H}/").decode())
    ultima = claves[-1]
    previa = min(claves[:-1], key=lambda c: abs((inicio(ultima) - inicio(c)).total_seconds() / 60 - 60))
    minutos = (inicio(ultima) - inicio(previa)).total_seconds() / 60
    if not 40 <= minutos <= 80:
        raise RuntimeError("falta la imagen de una hora antes")
    campos = []
    for clave in (previa, ultima):
        with h5py.File(io.BytesIO(bajar(GOES + clave))) as f:
            p = f["PRES"][:]
            campos.append(np.where(p >= 65535, 0, p * float(f["PRES"].attrs["scale_factor"][0])))
            puntos = {nombre: pixel(f, lat, lon) for nombre, lat, lon in ids}
    return {"desde": inicio(ultima).replace(tzinfo=dt.timezone.utc).astimezone(AR).strftime("%Y-%m-%dT%H:%M"), "lugares": {k: llegada(*campos, *v, minutos) for k, v in puntos.items()}}


def satelite():
    """Porcentaje de nubes sobre cada localidad en la última imagen del GOES-19 (cuadro de unos 10 km), y su tope."""
    with ultima_imagen("ABI-L2-ACMF") as f:
        fin = dt.datetime.fromisoformat(f.attrs["time_coverage_end"].decode()[:19]).replace(tzinfo=dt.timezone.utc)
        nubes = {}
        for nombre, lat, lon in lugares():
            # Muy al sur el satélite mira de costado y la máscara no sirve.
            if lat < -60:
                continue
            i, j = pixel(f, lat, lon)
            # 0 y 1: despejado; 2 y 3: con nubes; 255: sin dato.
            v = [int(x) for x in f["ACM"][i - 2:i + 3, j - 2:j + 3].ravel() if x <= 3]
            if len(v) >= 15:
                nubes[nombre] = round(100 * sum(x >= 2 for x in v) / len(v))
    if not nubes:
        raise RuntimeError("la imagen no trae datos sobre las localidades")
    try:
        tope = topes([x for x in lugares() if nubes.get(x[0], 0) > 10], fin)
    except Exception as e:  # noqa: BLE001
        print("Sin tipo de nubes:", e)
        tope = {}
    actual = {"hora": fin.astimezone(AR).strftime("%Y-%m-%dT%H:%M"), "nubes": nubes, "tope": tope}
    try:
        llega = llegadas([x for x in lugares() if x[0] in nubes])
    except Exception as e:  # noqa: BLE001
        print("Sin movimiento de nubes:", e)
        llega = None
    return {**actual, "llega": llega, "antes": anteriores(actual["hora"])}


def rayos():
    """Rayos de la última media hora cerca de las localidades, del sensor GLM del GOES-19: [latitud y longitud por 100, minutos, cantidad]."""
    import h5py
    from concurrent.futures import ThreadPoolExecutor

    ahora, claves = dt.datetime.now(dt.timezone.utc), []
    for atras in (1, 0):
        t = ahora - dt.timedelta(hours=atras)
        claves += re.findall(r"<Key>([^<]+)</Key>", bajar(f"{GOES}?list-type=2&prefix=GLM-L2-LCFA/{t:%Y/%j/%H}/").decode())
    inicio = lambda c: dt.datetime.strptime(re.search(r"_s(\d{13})", c)[1], "%Y%j%H%M%S").replace(tzinfo=dt.timezone.utc)  # noqa: E731
    claves = [c for c in claves if ahora - inicio(c) < dt.timedelta(minutes=50)]
    if not claves:
        raise RuntimeError("no hay archivos recientes de rayos")
    fin = inicio(claves[-1]) + dt.timedelta(seconds=20)
    claves = [c for c in claves if fin - inicio(c) <= dt.timedelta(minutes=30)]
    if len(claves) < 60:
        raise RuntimeError("faltan archivos de rayos")
    with ThreadPoolExecutor(12) as grupo:
        archivos = list(grupo.map(lambda c: bajar(GOES + c), claves))
    puntos, celdas = [(la, lo, math.cos(math.radians(la))) for _, la, lo in lugares()], {}
    for clave, contenido in zip(claves, archivos):
        minutos = int((fin - inicio(clave)).total_seconds() // 60)
        with h5py.File(io.BytesIO(contenido)) as f:
            def valores(dato):
                d = f[dato]
                return [float(x) for x in d[:] * float(d.attrs.get("scale_factor", [1])[0]) + float(d.attrs.get("add_offset", [0])[0])]

            for la, lo, calidad in zip(valores("flash_lat"), valores("flash_lon"), f["flash_quality_flag"][:]):
                if calidad == 0 and -45 < la < 0 and any(math.hypot(la - a, (lo - b) * c) * 111.2 < 210 for a, b, c in puntos):
                    # Se agrupan los rayos cercanos: el sensor ubica cada uno con unos 10 km de margen.
                    lugar = (round(la * 25) * 4, round(lo * 25) * 4, minutos // 5 * 5)
                    celdas[lugar] = celdas.get(lugar, 0) + 1
    return {"hora": fin.astimezone(AR).strftime("%Y-%m-%dT%H:%M"), "rayos": [[*k, n] for k, n in sorted(celdas.items())]}


def dentro(lat, lon, poligono):
    """Si el punto está dentro del polígono, una lista de (lat, lon)."""
    adentro, (la0, lo0) = False, poligono[-1]
    for la, lo in poligono:
        if (lo > lon) != (lo0 > lon) and lat < (la0 - la) * (lon - lo) / (lo0 - lo) + la:
            adentro = not adentro
        la0, lo0 = la, lo
    return adentro


class Remoto(io.RawIOBase):
    """Archivo de internet que se lee por partes, para no bajarlo entero."""

    BLOQUE = 1 << 16

    def __init__(self, url, largo):
        self.url, self.largo, self.lugar, self.bloques = url, largo, 0, {}

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.lugar

    def seek(self, salto, desde=0):
        self.lugar = (0, self.lugar, self.largo)[desde] + salto
        return self.lugar

    def readinto(self, destino):
        n = min(len(destino), self.largo - self.lugar)
        if n <= 0:
            return 0
        b, a, z = self.BLOQUE, self.lugar // self.BLOQUE, (self.lugar + n - 1) // self.BLOQUE
        faltan = [i for i in range(a, z + 1) if i not in self.bloques]
        if faltan:
            x = bajar(self.url, {"Range": f"bytes={faltan[0] * b}-{min(self.largo, (faltan[-1] + 1) * b) - 1}"})
            for i in range(faltan[0], faltan[-1] + 1):
                self.bloques[i] = x[(i - faltan[0]) * b:(i - faltan[0] + 1) * b]
        inicio = self.lugar - a * b
        destino[:n] = b"".join(self.bloques[i] for i in range(a, z + 1))[inicio:inicio + n]
        self.lugar += n
        return n


def celdas_wrf(clave, largo):
    """Celda de la grilla del modelo del SMN que corresponde a cada localidad; las que quedan afuera (Pipa y Marambio) no figuran."""
    import h5py
    import numpy as np

    with h5py.File(Remoto(WRF + clave, largo)) as f:
        la, lo, celdas = f["lat"][:], f["lon"][:], {}
    for lugar, a, b in lugares():
        d = (la - a) ** 2 + ((lo - b) * math.cos(math.radians(a))) ** 2
        i, j = np.unravel_index(d.argmin(), d.shape)
        if d[i, j] < 0.05 ** 2:
            celdas[lugar] = (int(i), int(j))
    return celdas


def lluvia_wrf(clave, largo, celdas):
    """Lluvia de una hora en cada celda y sus alrededores, unos 20 km a cada lado: [milímetros promedio, porcentaje con lluvia]."""
    import h5py
    import numpy as np

    with h5py.File(Remoto(WRF + clave, largo)) as f:
        mm = f["PP"][0]
    filas = []
    for i, j in celdas:
        zona = mm[max(0, i - 5):i + 6, max(0, j - 5):j + 6]
        zona = zona[zona < 1e10]
        filas.append([round(float(zona.mean()), 2), round(100 * float((zona >= 0.2).mean()))] if zona.size and np.isfinite(zona).all() else None)
    return filas


def modelo():
    """Lluvia que pronostica el modelo del SMN (WRF, 4 km de detalle, cuatro corridas por día)."""
    from concurrent.futures import ProcessPoolExecutor

    ahora = dt.datetime.now(dt.timezone.utc)
    for atras in range(0, 25, 6):
        ciclo = (ahora - dt.timedelta(hours=atras)).replace(minute=0, second=0, microsecond=0)
        ciclo = ciclo.replace(hour=ciclo.hour // 6 * 6)
        lista = bajar(f"{WRF}?list-type=2&prefix=DATA/WRF/DET/{ciclo:%Y/%m/%d/%H}/WRFDETAR_01H_").decode()
        archivos = {int(k[-6:-3]): (k, int(n)) for k, n in re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>", lista)}
        if all(h in archivos for h in range(1, HORAS_WRF + 1)):
            break
    else:
        raise RuntimeError("no hay una corrida completa y reciente")
    inicio = ciclo.astimezone(AR).strftime("%Y-%m-%dT%H:%M")
    ids = [i for i, _, _ in lugares()]
    try:
        anterior = json.loads((DATOS / "modelo.json").read_text(encoding="utf-8"))
        if anterior["ciclo"] == inicio and anterior["pedidos"] == len(ids):
            return anterior
    except (OSError, ValueError, KeyError):
        pass
    celdas = celdas_wrf(*archivos[1])
    # El archivo de la hora 1 trae la lluvia de la primera hora de la corrida.
    with ProcessPoolExecutor(12) as grupo:
        horas = list(grupo.map(lluvia_wrf, *zip(*((*archivos[h], list(celdas.values())) for h in range(1, HORAS_WRF + 1)))))
    return {"ciclo": inicio, "pedidos": len(ids), "lluvia": {lugar: [h[k] for h in horas] for k, lugar in enumerate(celdas)}}


def sismos():
    """Últimos sismos del INPRES. La lista trae solo los 30 más nuevos: se suman a los ya guardados, hasta 30 días."""
    texto, ahora = bajar("https://www.inpres.gob.ar/mapa/sismos.xml").decode("utf-8", "replace"), dt.datetime.now(AR)
    nuevos = {}
    for x in re.findall(r"<item>(.*?)</item>", texto, re.S):
        v = {k: html.unescape(d.strip()) for k, d in re.findall(r"<(\w+)>([^<]*)</", x)}
        try:
            # El identificador es la fecha y hora UTC del sismo.
            hora = dt.datetime.strptime(v["idSismo"][:14], "%Y%m%d%H%M%S").replace(tzinfo=dt.timezone.utc).astimezone(AR)
            s = {"id": v["idSismo"], "hora": hora.strftime("%Y-%m-%dT%H:%M"), "lat": float(v["latitud"]), "lon": float(v["longitud"]), "prof": float(v["prof"]), "mg": float(v["mg"])}
        except (KeyError, ValueError):
            continue
        # Rojo: sentido. Negro: revisado. Cualquier otro color (azul): automático, puede estar errado.
        color = v.get("color_link", "").lower().lstrip("#")
        if color in ("f00", "ff0000"):
            s["sentido"] = True
        elif color not in ("000", "000000"):
            s["auto"] = True
        nuevos[s["id"]] = s
    if not nuevos:
        raise RuntimeError("la lista del INPRES vino vacía")
    primero = min(s["hora"] for s in nuevos.values())
    try:
        previo = json.loads((DATOS / "sismos.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        previo = {"desde": primero, "sismos": []}
    # Dentro del período de la lista vale solo lo que dice la lista: así desaparecen los automáticos que el INPRES descartó.
    todos = [s for s in previo["sismos"] if s["hora"] < primero] + list(nuevos.values())
    limite = (ahora - dt.timedelta(days=30)).strftime("%Y-%m-%dT%H:%M")
    # Si entre una lectura y otra pasaron más sismos de los que entran en la lista, el período vuelve a empezar.
    seguido = not previo["sismos"] or max(s["hora"] for s in previo["sismos"]) >= primero
    desde = max(limite, previo["desde"]) if seguido else primero
    return {"desde": desde, "sismos": sorted((s for s in todos if s["hora"] >= desde), key=lambda s: s["hora"], reverse=True)}


def alertas():
    """Alertas y avisos vigentes del SMN (formato CAP), con las localidades que quedan dentro de cada zona."""
    from concurrent.futures import ThreadPoolExecutor

    # El SMN devuelve a veces el listado en RSS y a veces como página: en los dos casos están los mismos enlaces.
    listado = bajar(ALERTAS).decode("utf-8", "replace").strip()
    if "SMN" not in listado[:1500] or not listado.endswith(("</rss>", "</html>")):
        raise RuntimeError("el listado de alertas no llegó completo")
    # Las de temperaturas extremas figuran en forms.smn.gob.ar, pero están también en el servidor principal.
    enlaces = dict.fromkeys("https://ssl.smn.gob.ar" + u for u in re.findall(r"https?://[\w.]+(/feeds/CAP/[\w/.-]+\.xml)", listado))
    # El listado conserva emisiones anteriores de las alertas por zona: vale solo la última.
    emision = lambda u: (m := re.search(r"/CAP_(\d{14})_", u)) and dt.datetime.strptime(m[1], "%Y%m%d%H%M%S")  # noqa: E731
    ultima = max((e for u in enlaces if (e := emision(u))), default=None)
    enlaces = [u for u in enlaces if not (e := emision(u)) or ultima - e < dt.timedelta(minutes=5)]

    def leer(url):
        x = re.sub(r"(</?)cap:", r"\1", bajar(url, intentos=1).decode("utf-8", "replace"))
        if "alert>" not in x:
            raise RuntimeError("una alerta no llegó completa")
        campo = lambda k: html.unescape(m[1].strip()) if (m := re.search(f"<{k}>(.*?)</{k}>", x, re.S)) else ""  # noqa: E731
        # Las horas dicen -03:00, pero son UTC. Las franjas del SMN terminan a las 0, 6, 12 o 18 de acá: con eso se nota si algún día lo corrigen.
        zona = AR if emision(url) and (dt.datetime.fromisoformat(campo("expires")[:19]) + dt.timedelta(minutes=1)).hour % 6 == 0 else dt.timezone.utc
        hora = lambda k: dt.datetime.fromisoformat(campo(k)[:19]).replace(tzinfo=zona).astimezone(AR)  # noqa: E731
        nivel = {"Moderate": 1, "Severe": 2, "Extreme": 3}.get(campo("severity"))
        if not nivel or campo("status") != "Actual" or campo("msgType") == "Cancel" or hora("expires") < dt.datetime.now(AR):
            return None
        zonas = [[tuple(map(float, p.split(","))) for p in z.split()] for z in re.findall(r"<polygon>(.*?)</polygon>", x, re.S)]
        ids = [i for i, la, lo in lugares() if any(len(z) > 2 and dentro(la, lo, z) for z in zonas)]
        if not ids:
            return None
        titulo, texto = campo("headline"), campo("description")
        tipo = next((t for t, patron in (("tormenta", "torment"), ("zonda", "zonda"), ("viento", "viento"), ("nieve", "nev"), ("lluvia", "lluvia"), ("calor", "calor"), ("frio", "fr[ií]o")) if re.search(patron, titulo + " " + campo("event"), re.I)), "otro")
        corto = "avisocortoplazo" in url
        desde = hora("onset") if campo("onset") else hora("sent")
        return {"tipo": tipo, "nivel": nivel, "corto": corto, "titulo": titulo.capitalize(), "desde": desde.isoformat(timespec="minutes"), "hasta": (hora("expires") + dt.timedelta(seconds=30)).isoformat(timespec="minutes"),
                "texto": texto.capitalize() if texto.isupper() else "" if texto.strip("- ") == "" else texto, "consejos": "" if campo("instruction").strip("- ") == "" else campo("instruction"), "ids": ids}

    # Cada archivo se baja una sola vez y de a uno: el SMN rechaza muchos pedidos seguidos. Lo ya leído queda en cap.json, aunque después falle otro.
    archivo, lugares_hoy = DATOS / "cap.json", hashlib.md5(repr(list(lugares())).encode()).hexdigest()[:8]
    try:
        guardado = json.loads(archivo.read_text(encoding="utf-8"))
        leidas = guardado["leidas"] if guardado["lugares"] == lugares_hoy else {}
    except (OSError, ValueError, KeyError):
        leidas = {}
    leidas = {u: leidas[u] for u in enlaces if u in leidas}
    faltan, limite = [u for u in enlaces if u not in leidas], time.monotonic() + 100
    # Primero las de la llanura, donde están casi todas las localidades.
    faltan.sort(key=lambda u: "avisocortoplazo" not in u and "Llanura" not in u)
    with ThreadPoolExecutor(3) as grupo:
        while faltan and time.monotonic() < limite:
            tanda, resto = faltan[:30], faltan[30:]

            def probar(u):
                try:
                    return u, leer(u), True
                except Exception:  # noqa: BLE001
                    return u, None, False

            fallidas = []
            for u, alerta, bien in grupo.map(probar, tanda):
                if bien:
                    leidas[u] = alerta
                else:
                    fallidas.append(u)
            faltan = resto + fallidas
            time.sleep(12 if fallidas else 0.5)
    archivo.write_text(json.dumps({"lugares": lugares_hoy, "leidas": leidas}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    vigente = lambda a: dt.datetime.fromisoformat(a["hasta"]) > dt.datetime.now(AR)  # noqa: E731
    lista = [dict(a) for a in leidas.values() if a and vigente(a)]
    if faltan:
        # Con la lista incompleta se conservan las alertas anteriores que siguen en pie, y la app no afirma que no hay ninguna.
        print("alertas: faltó leer", len(faltan))
        try:
            lista += [a for a in json.loads((DATOS / "alertas.json").read_text(encoding="utf-8"))["alertas"] if vigente(a)]
        except (OSError, ValueError, KeyError):
            pass
    unidas = {}
    for a in lista:
        ids = a.pop("ids")
        unidas.setdefault(json.dumps(a), {**a, "ids": set()})["ids"].update(ids)
    lista = [{**a, "ids": sorted(a["ids"])} for a in unidas.values()]
    return {"alertas": sorted(lista, key=lambda a: (a["desde"], -a["nivel"])), **({"parcial": True} if faltan else {})}


AEROPUERTOS = {"SABE": "Aeroparque", "SAEZ": "Ezeiza", "SADP": "El Palomar", "SADF": "San Fernando", "SADM": "Morón", "SADJ": "Mariano Moreno", "SADL": "La Plata",
               "SAAJ": "Junín", "SAAV": "Santa Fe", "SAZM": "Mar del Plata", "SAZT": "Tandil", "SAZV": "Villa Gesell", "SAZS": "Bariloche",
               "SACO": "Córdoba", "SAME": "Mendoza", "SASA": "Salta", "SANT": "Tucumán", "SANC": "Catamarca", "SARE": "Resistencia",
               "SARC": "Corrientes", "SAAP": "Paraná", "SARF": "Formosa", "SASJ": "Jujuy", "SAZR": "Santa Rosa", "SANL": "La Rioja",
               "SAAC": "Concordia", "SAAG": "Gualeguaychú", "SARL": "Paso de los Libres", "SARP": "Posadas", "SAZN": "Neuquén", "SAVV": "Viedma", "SANU": "San Juan", "SAOU": "San Luis", "SAWG": "Río Gallegos",
               "SANE": "Santiago del Estero", "SAWH": "Ushuaia", "SAVT": "Trelew", "SAWB": "Base Marambio", "EGYP": "Mount Pleasant"}


def leer_metar(crudo):
    """Estado del cielo y milímetros por hora aproximados del grado de lluvia de un informe METAR: el aeropuerto dice si es débil, moderada o fuerte."""
    cuerpo = re.split(r"\s(?:RMK|TEMPO|BECMG|NOSIG)\b", crudo)[0].split()[2:]
    cielo = next((t for k, t in (("OVC", "Cubierto"), ("BKN", "Nublado"), ("SCT", "Parcialmente nublado"), ("FEW", "Algo nublado")) if any(x.startswith(k) for x in cuerpo)), "Sin nubes bajas" if "CAVOK" in cuerpo else "Despejado")
    agua, tormenta = 0, False
    for x in cuerpo:
        m = re.fullmatch(r"([+-]?)(MI|BC|PR|SH|TS|FZ)?((?:DZ|RA|SN|SG|PL|GR|GS)*)", x)
        if not m or not (m[2] or m[3]):
            continue
        tormenta |= m[2] == "TS"
        if "RA" in m[3]:
            agua = max(agua, {"-": 1, "": 3, "+": 8}[m[1]])
        elif "DZ" in m[3]:
            agua = max(agua, 0.3)
        elif "SN" in m[3]:
            return f"{cielo} con nevada", 0
    if agua:
        cielo += " con tormenta y lluvia" if tormenta else " con lluvia" if agua >= 1 else " con llovizna"
    elif tormenta:
        cielo += " con tormenta sin precipitación"
    elif re.search(r"\sRE\w*(?:RA|DZ)\b", crudo):
        cielo += " con lluvia en la hora anterior"
    return cielo, agua


def aeropuertos():
    ultimo = {}
    for x in json.loads(bajar(METAR + ",".join(AEROPUERTOS))):
        if x["icaoId"] in AEROPUERTOS and x["obsTime"] > ultimo.get(x["icaoId"], {"obsTime": 0})["obsTime"]:
            ultimo[x["icaoId"]] = x
    lista = []
    for k, x in ultimo.items():
        estado, agua = leer_metar(x["rawOb"].removeprefix("METAR ").removeprefix("SPECI ").replace(" COR ", " "))
        lista.append({"nombre": AEROPUERTOS[k], "lat": x["lat"], "lon": x["lon"], "hora": dt.datetime.fromtimestamp(x["obsTime"], AR).strftime("%Y-%m-%dT%H:%M"), "temp": x.get("temp"), "estado": estado, "lluvia": agua})
    if not lista:
        raise RuntimeError("no llegó ningún informe")
    return {"aeropuertos": lista}


def camaras():
    """Cámaras activas de Windy cerca de las localidades. La clave va en la variable WINDY_KEY, nunca en el código."""
    archivo, clave = DATOS / "camaras.json", os.environ.get("WINDY_KEY", "").strip()
    try:
        previo = json.loads(archivo.read_text(encoding="utf-8"))
        if dt.datetime.now(AR) - dt.datetime.fromisoformat(previo["actualizado"]) < dt.timedelta(hours=12):
            return previo
    except (OSError, ValueError, KeyError):
        pass
    if not clave:
        raise RuntimeError("falta la clave WINDY_KEY")
    # Pocos pedidos: uno cubre todas las localidades a menos de 40 km de su centro.
    centros, encontradas = [], {}
    for _, lat, lon in lugares():
        if any(math.hypot(lat - a, (lon - b) * math.cos(math.radians(lat))) * 111 < 40 for a, b in centros):
            continue
        centros.append((lat, lon))
        q = urllib.parse.urlencode({"nearby": f"{lat},{lon},70", "limit": 50, "include": "location,player"}, safe=",")
        for c in json.loads(bajar("https://api.windy.com/webcams/api/v3/webcams?" + q, {"x-windy-api-key": clave})).get("webcams", []):
            ver = (c.get("player") or {}).get("day")
            if c.get("status") == "active" and ver:
                encontradas[c["webcamId"]] = {"id": c["webcamId"], "nombre": c["title"], "lat": c["location"]["latitude"], "lon": c["location"]["longitude"], "ver": ver}
        time.sleep(0.3)
    return {"camaras": list(encontradas.values())}


# Estaciones con mediciones horarias: nombre en datohorario, latitud y longitud
HORARIAS = [
    ("BUENOS AIRES OBSERVATORIO", -34.59, -58.48), ("AEROPARQUE AERO", -34.56, -58.42), ("SAN FERNANDO AERO", -34.45, -58.59),
    ("CAMPO DE MAYO AERO", -34.53, -58.67), ("EL PALOMAR AERO", -34.6, -58.6), ("MARIANO MORENO AERO", -34.56, -58.79),
    ("MERLO AERO", -34.68, -58.73), ("MORON AERO", -34.67, -58.64), ("EZEIZA AERO", -34.82, -58.54), ("LA PLATA AERO", -34.97, -57.9),
    ("LAS FLORES", -36.03, -59.1), ("MAR DEL PLATA AERO", -37.93, -57.58), ("SAUCE VIEJO AERO", -31.7, -60.81),
    ("CATAMARCA AERO", -28.58, -65.75), ("CORDOBA AERO", -31.28, -64.2), ("CORDOBA OBSERVATORIO", -31.42, -64.18),
    ("CORRIENTES AERO", -27.43, -58.75), ("FORMOSA AERO", -26.2, -58.22), ("JUJUY AERO", -24.38, -65.08),
    ("JUJUY U N", -24.17, -65.32), ("LA RIOJA AERO", -29.37, -66.78), ("MENDOZA AERO", -32.83, -68.78),
    ("MENDOZA OBSERVATORIO", -32.88, -68.87), ("NEUQUEN AERO", -38.95, -68.13), ("PARANA AERO", -31.78, -60.48),
    ("POSADAS AERO", -27.38, -55.97), ("TRELEW AERO", -43.2, -65.27), ("RESISTENCIA AERO", -27.43, -59.03),
    ("RIO GALLEGOS AERO", -51.6, -69.3), ("SALTA AERO", -24.83, -65.47), ("SAN JUAN AERO", -31.57, -68.42),
    ("SAN LUIS AERO", -33.27, -66.35), ("SANTA ROSA AERO", -36.58, -64.27), ("SANTIAGO DEL ESTERO AERO", -27.75, -64.28),
    ("TUCUMAN AERO", -26.83, -65.1), ("USHUAIA AERO", -54.83, -68.3), ("VIEDMA AERO", -40.85, -63.0),
    ("CONCORDIA AERO", -31.3, -58.0), ("GUALEGUAYCHU AERO", -33.0, -58.6), ("PASO DE LOS LIBRES AERO", -29.68, -57.13),
    ("AZUL AERO", -36.82, -59.88), ("BAHIA BLANCA AERO", -38.7, -62.15), ("DOLORES AERO", -36.32, -57.72),
    ("JUNIN AERO", -34.55, -60.92), ("PUNTA INDIO B.A.", -35.35, -57.28), ("TANDIL AERO", -37.23, -59.22),
    ("VILLA GESELL AERO", -37.23, -57.02), ("PRESIDENCIA ROQUE SAENZ PE", -26.73, -60.48), ("COMODORO RIVADAVIA AERO", -45.78, -67.45),
    ("ESQUEL AERO", -42.9, -71.13), ("PUERTO MADRYN AERO", -42.75, -65.1), ("ESCUELA DE AVIACION MILITA", -31.43, -64.27),
    ("LABOULAYE AERO", -34.12, -63.37), ("PILAR OBSERVATORIO", -31.67, -63.87), ("RIO CUARTO AERO", -33.08, -64.27),
    ("VILLA DOLORES AERO", -31.95, -65.13), ("MONTE CASEROS AERO", -30.25, -57.63), ("LA QUIACA OBSERVATORIO", -22.1, -65.6),
    ("GENERAL PICO AERO", -35.68, -63.75), ("MALARGUE AERO", -35.47, -69.58), ("SAN MARTIN (MZA)", -33.07, -68.45),
    ("SAN RAFAEL AERO", -34.58, -68.4), ("IGUAZU AERO", -25.72, -54.47), ("CHAPELCO AERO", -40.07, -71.13),
    ("BARILOCHE AERO", -41.13, -71.15), ("MAQUINCHAO", -41.23, -68.7), ("ORAN AERO", -23.15, -64.32),
    ("SANTA ROSA DE CONLARA AERO", -32.37, -65.17), ("VILLA REYNOLDS AERO", -33.72, -65.37), ("EL CALAFATE AERO", -50.28, -72.05),
    ("PERITO MORENO AERO", -46.53, -70.98), ("CERES AERO", -29.87, -61.93), ("RECONQUISTA AERO", -29.2, -59.68),
    ("ROSARIO AERO", -32.9, -60.77), ("SUNCHALES AERO", -30.95, -61.52), ("VENADO TUERTO AERO", -33.67, -61.95),
    ("TERMAS DE RIO HONDO AERO", -27.5, -64.93), ("RIO GRANDE B.A.", -53.77, -67.75),
]


# Aeropuerto de cada estación que está en uno, con el nombre que lleva en AEROPUERTOS
AIRE = {"AEROPARQUE AERO": "Aeroparque", "SAN FERNANDO AERO": "San Fernando", "EL PALOMAR AERO": "El Palomar", "MARIANO MORENO AERO": "Mariano Moreno", "MORON AERO": "Morón",
        "EZEIZA AERO": "Ezeiza", "LA PLATA AERO": "La Plata", "CORDOBA AERO": "Córdoba", "MENDOZA AERO": "Mendoza", "JUJUY AERO": "Jujuy", "CORRIENTES AERO": "Corrientes",
        "RESISTENCIA AERO": "Resistencia", "SAUCE VIEJO AERO": "Santa Fe", "PARANA AERO": "Paraná"}


def saltos(medido, nombre, lat, lon):
    """Cuánto más marca la estación que cada aeropuerto a menos de 35 km, por hora del día."""
    salida = {}
    for otra, a, b in HORARIAS:
        if otra == nombre or otra not in AIRE or math.hypot(lat - a, (lon - b) * math.cos(math.radians(lat))) * 111.2 > 35:
            continue
        horas = [[] for _ in range(24)]
        for (n, t), v in medido.items():
            if n == otra and (nombre, t) in medido:
                for x in (-1, 0, 1):
                    horas[(int(t[11:13]) + x) % 24].append(medido[nombre, t] - v)
        # Algunas estaciones no miden de noche: esas horas quedan sin dato.
        if any(len(h) >= 15 for h in horas):
            salida[AIRE[otra]] = [round(sum(h) / (len(h) + 6), 2) if len(h) >= 15 else None for h in horas]
    return salida


def correccion(dias=30):
    """Error medio del pronóstico de temperatura hecho un día antes, y cuánto sopla el viento medido respecto del pronosticado, por estación y hora del día, en los últimos 30 días. Se calcula una vez por día."""
    from concurrent.futures import ThreadPoolExecutor

    ahora = dt.datetime.now(AR)
    try:
        previo = json.loads((DATOS / "correccion.json").read_text(encoding="utf-8"))
        if previo.get("pedidas") == len(HORARIAS) and any("saltos" in e for e in previo["estaciones"]) and any("viento" in e for e in previo["estaciones"]) and ahora - dt.datetime.fromisoformat(previo["actualizado"]) < dt.timedelta(hours=20):
            return previo
    except (OSError, ValueError, KeyError):
        pass
    fechas = [ahora.date() - dt.timedelta(days=k) for k in range(dias, 0, -1)]

    def leer(d):
        try:
            return bajar(f"https://ssl.smn.gob.ar/dpd/descarga_opendata.php?file=observaciones/datohorario{d:%Y%m%d}.txt").decode("latin-1")
        except RuntimeError:
            return ""

    medido, soplo = {}, {}
    with ThreadPoolExecutor(4) as grupo:
        for texto in grupo.map(leer, fechas):
            for linea in texto.splitlines():
                m, t = re.match(r"(\d\d)(\d\d)(\d{4})\s+(\d+)\s", linea), numero(linea[14:20].strip())
                if m and t is not None and -40 < t < 55:
                    medido[linea[45:].strip(), f"{m[3]}-{m[2]}-{m[1]}T{int(m[4]):02d}:00"] = t
                f = numero(linea[40:45].strip()) if m else None
                if f is not None and 0 <= f < 150:
                    soplo[linea[45:].strip(), f"{m[3]}-{m[2]}-{m[1]}T{int(m[4]):02d}:00"] = f
    if len(medido) < 5000:
        raise RuntimeError("faltan mediciones horarias del SMN")
    q = {"latitude": ",".join(str(x[1]) for x in HORARIAS), "longitude": ",".join(str(x[2]) for x in HORARIAS), "timezone": "America/Argentina/Buenos_Aires",
         "start_date": fechas[0], "end_date": fechas[-1], "hourly": "temperature_2m_previous_day1,wind_speed_10m_previous_day1", "models": "ecmwf_ifs,icon_global"}
    salida = []
    for (nombre, lat, lon), r in zip(HORARIAS, json.loads(bajar(PREVIOS + urllib.parse.urlencode(q, safe=",")))):
        h, errores = r["hourly"], {"ecmwf": [[] for _ in range(24)], "mezcla": [[] for _ in range(24)]}
        for t, a, b in zip(h["time"], h["temperature_2m_previous_day1_ecmwf_ifs"], h["temperature_2m_previous_day1_icon_global"]):
            real = medido.get((nombre, t))
            if real is None or a is None:
                continue
            for x in (-1, 0, 1):
                k = (int(t[11:13]) + x) % 24
                errores["ecmwf"][k].append(a - real)
                if b is not None:
                    errores["mezcla"][k].append((a + b) / 2 - real)
        # Viento: suma de lo medido y de lo pronosticado (promedio de los dos modelos) por hora del día, con las horas vecinas.
        vientos = [[0, 0, 0] for _ in range(24)]
        for t, a, b in zip(h["time"], h["wind_speed_10m_previous_day1_ecmwf_ifs"], h["wind_speed_10m_previous_day1_icon_global"]):
            real = soplo.get((nombre, t))
            if real is None or a is None or b is None:
                continue
            for x in (-1, 0, 1):
                s = vientos[(int(t[11:13]) + x) % 24]
                s[0] += real
                s[1] += (a + b) / 2
                s[2] += 1
        viento = [round(min(2, max(0.5, (s[0] + 60) / (s[1] + 60))), 2) if s[2] >= 30 else 1 for s in vientos]
        # Con pocas mediciones se corrige menos.
        media = {s: [round(sum(e) / (len(e) + 6), 2) if len(e) >= 15 else 0 for e in l] for s, l in errores.items()}
        if any(media["mezcla"]):
            salida.append({"nombre": nombre, "lat": lat, "lon": lon, **media, **({"viento": viento} if any(v != 1 for v in viento) else {}), **({"saltos": s} if (s := saltos(medido, nombre, lat, lon)) else {})})
    if not salida:
        raise RuntimeError("no se pudo comparar ninguna estación")
    return {"pedidas": len(HORARIAS), "estaciones": salida}


def main():
    DATOS.mkdir(exist_ok=True)
    mal = 0
    for nombre, f in (("smn", smn), ("aeropuertos", aeropuertos), ("rio", rio), ("pluvio", pluvio), ("satelite", satelite), ("rayos", rayos), ("modelo", modelo), ("sismos", sismos), ("alertas", alertas), ("camaras", camaras), ("correccion", correccion)):
        try:
            datos = {"actualizado": dt.datetime.now(AR).isoformat(timespec="minutes"), **f()}
            (DATOS / f"{nombre}.json").write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(nombre, "actualizado")
        except Exception as e:  # noqa: BLE001
            mal += 1
            print(f"Falló {nombre}; queda el archivo anterior. {e}")
    sys.exit(mal == 11)


if __name__ == "__main__":
    main()
