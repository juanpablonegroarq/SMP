# Cuando el SMN se atrasa N horas, ¿conviene llevar la última diferencia o usar la del aeropuerto?
import sys, json, re, math, urllib.parse, datetime as dt
sys.path.insert(0, "scripts")
import recolectar as r
from concurrent.futures import ThreadPoolExecutor
fin = dt.datetime.now(r.AR).date() - dt.timedelta(days=1); fechas = [fin - dt.timedelta(days=k) for k in range(60, 0, -1)]
def leer(d):
    try: return r.bajar(f"https://ssl.smn.gob.ar/dpd/descarga_opendata.php?file=observaciones/datohorario{d:%Y%m%d}.txt").decode("latin-1")
    except RuntimeError: return ""
med = {}
with ThreadPoolExecutor(4) as g:
    for tx in g.map(leer, fechas):
        for l in tx.splitlines():
            m, t = re.match(r"(\d\d)(\d\d)(\d{4})\s+(\d+)\s", l), r.numero(l[14:20].strip())
            if m and t is not None and -40 < t < 55: med[l[45:].strip(), f"{m[3]}-{m[2]}-{m[1]}T{int(m[4]):02d}:00"] = t
S = {n: (a, b) for n, a, b in r.HORARIAS}
OBJ = {"BUENOS AIRES OBSERVATORIO": ["AEROPARQUE AERO", "EL PALOMAR AERO", "EZEIZA AERO", "SAN FERNANDO AERO"], "CORDOBA OBSERVATORIO": ["CORDOBA AERO"], "MENDOZA OBSERVATORIO": ["MENDOZA AERO"], "MORON AERO": ["EL PALOMAR AERO"]}
nom = sorted({x for k, v in OBJ.items() for x in [k, *v]})
q = {"latitude": ",".join(str(S[n][0]) for n in nom), "longitude": ",".join(str(S[n][1]) for n in nom), "timezone": "America/Argentina/Buenos_Aires", "start_date": fechas[0], "end_date": fechas[-1], "hourly": "temperature_2m_previous_day1", "models": "ecmwf_ifs,icon_global"}
P = {}
for n, x in zip(nom, json.loads(r.bajar(r.PREVIOS + urllib.parse.urlencode(q, safe=",")))):
    h = x["hourly"]
    for t, a, b in zip(h["time"], h["temperature_2m_previous_day1_ecmwf_ifs"], h["temperature_2m_previous_day1_icon_global"]):
        if a is not None and b is not None: P[n, t] = (a + b) / 2
print("mediciones", len(med), "pronósticos", len(P))
horas = sorted({t for _, t in P}); dia = {t: (dt.date.fromisoformat(t[:10]) - fechas[0]).days for t in horas}
hh = lambda t, k: (dt.datetime.fromisoformat(t) + dt.timedelta(hours=k)).strftime("%Y-%m-%dT%H:00")
def media(f, t, n=30):  # promedio por hora del día de los n días anteriores, con las horas vecinas
    H, l = int(t[11:13]), []
    for d in range(1, n + 1):
        for x in (-1, 0, 1):
            v = f(hh(t, -24 * d + x))
            if v is not None: l.append(v)
    return sum(l) / (len(l) + 6) if len(l) >= 15 else None
from functools import lru_cache
@lru_cache(None)
def sesgo(n, t): return media(lambda u: P[n, u] - med[n, u] if (n, u) in P and (n, u) in med else None, t)
@lru_cache(None)
def salto(n, a, t): return media(lambda u: med[n, u] - med[a, u] if (n, u) in med and (a, u) in med else None, t)
def prev(n, t):
    s = sesgo(n, t); return None if s is None or (n, t) not in P else P[n, t] - s
apaga = lambda h: math.exp(-max(0, h - 2) / 3)
km = lambda a, b: math.hypot(S[a][0] - S[b][0], (S[a][1] - S[b][1]) * math.cos(math.radians(S[a][0]))) * 111.2
GR = {"BUENOS AIRES OBSERVATORIO": [["AEROPARQUE AERO"], ["AEROPARQUE AERO", "SAN FERNANDO AERO"], ["AEROPARQUE AERO", "EL PALOMAR AERO"], ["AEROPARQUE AERO", "EL PALOMAR AERO", "SAN FERNANDO AERO", "EZEIZA AERO"]], "CORDOBA OBSERVATORIO": [["CORDOBA AERO"]], "MENDOZA OBSERVATORIO": [["MENDOZA AERO"]], "MORON AERO": [["EL PALOMAR AERO"], ["EL PALOMAR AERO", "EZEIZA AERO"]]}
for n, grupos in GR.items():
    for g in grupos:
        for N in (0, 1, 2, 3, 4, 6, 9):
            E = {}
            for t in horas:
                if dia[t] < 30: continue
                p = prev(n, t); sa = [salto(n, a, t) for a in g]
                if p is None or None in sa or (n, t) not in med or any((a, t) not in med for a in g): continue
                air = sum(round(med[a, t]) + s for a, s in zip(g, sa)) / len(g)
                hoy = p
                if N:
                    u = hh(t, -N); pu = prev(n, u)
                    if pu is None or (n, u) not in med: continue
                    hoy = p + max(-6, min(6, med[n, u] - pu)) * apaga(N)
                    # salto medido en la última hora en que hubo las dos mediciones
                    su = [salto(n, a, u) for a in g]
                    if None in su or any((a, u) not in med for a in g): continue
                    vivo = sum(round(med[a, t]) + s + .5 * (med[n, u] - round(med[a, u]) - x) for a, s, x in zip(g, sa, su)) / len(g)
                else: vivo = air
                v = {"hoy": hoy, "aire": air, "aire vivo": vivo}
                for w in (.4, .5, .6, .7, .8): v[f"w{w}"] = hoy + w * (air - hoy); v[f"v{w}"] = hoy + w * (vivo - hoy)
                for k, x in v.items(): E.setdefault(k, []).append(abs(x - med[n, t]))
            c = len(E.get("hoy", []))
            if c: print(f"{n[:12]} <- {'+'.join(a[:9] for a in g)} atraso {N} n={c}", " ".join(f"{k}={sum(e)/c:.2f}" for k, e in E.items()))
