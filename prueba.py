# Viento pronosticado un día antes contra las mediciones horarias del SMN (km/h) y las ráfagas de los METAR.
import sys, json, re, math, urllib.parse, urllib.request, csv, io, datetime as dt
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
            m = re.match(r"(\d\d)(\d\d)(\d{4})\s+(\d+)\s", l); f = r.numero(l[40:45].strip()) if m else None
            if f is not None and 0 <= f < 150: med[l[45:].strip(), f"{m[3]}-{m[2]}-{m[1]}T{int(m[4]):02d}:00"] = f
print("mediciones", len(med))
OACI = {"AEROPARQUE AERO": "SABE", "EZEIZA AERO": "SAEZ", "EL PALOMAR AERO": "SADP", "SAN FERNANDO AERO": "SADF", "MAR DEL PLATA AERO": "SAZM", "CORDOBA AERO": "SACO", "MENDOZA AERO": "SAME", "NEUQUEN AERO": "SAZN", "TRELEW AERO": "SAVT", "RIO GALLEGOS AERO": "SAWG", "USHUAIA AERO": "SAWH", "RESISTENCIA AERO": "SARE", "SALTA AERO": "SASA"}
EST = [x for x in r.HORARIAS if x[0] in OACI or x[0] in ("BUENOS AIRES OBSERVATORIO", "LA PLATA AERO", "MORON AERO", "SANTA ROSA AERO", "TUCUMAN AERO")]
MOD = ["ecmwf_ifs", "icon_global", "gfs_global"]
q = {"latitude": ",".join(str(x[1]) for x in EST), "longitude": ",".join(str(x[2]) for x in EST), "timezone": "America/Argentina/Buenos_Aires", "start_date": fechas[0], "end_date": fechas[-1], "hourly": "wind_speed_10m_previous_day1,wind_gusts_10m_previous_day1", "models": ",".join(MOD)}
D = json.loads(r.bajar(r.PREVIOS + urllib.parse.urlencode(q, safe=",")))
def metar(k):
    a, b = fechas[0], fechas[-1] + dt.timedelta(days=1)
    u = f"https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station={k}&data=sknt&data=gust&year1={a.year}&month1={a.month}&day1={a.day}&year2={b.year}&month2={b.month}&day2={b.day}&tz=UTC&format=onlycomma&missing=empty&report_type=3&report_type=4"
    s = {}
    for x in csv.DictReader(io.StringIO(r.bajar(u).decode())):
        t = dt.datetime.fromisoformat(x["valid"]) - dt.timedelta(hours=3) + dt.timedelta(minutes=59)
        t = t.strftime("%Y-%m-%dT%H:00"); w = float(x["sknt"] or 0) * 1.852; g = float(x["gust"]) * 1.852 if x["gust"] else None
        o = s.setdefault(t, [0, 0]); o[0] = max(o[0], w); o[1] = max(o[1], g or 0)
    return s
prom = lambda l: sum(l) / len(l) if l else float("nan")
tot = {}
for (n, la, lo), x in zip(EST, D):
    H = x["hourly"]; T = H["time"]
    V = {m: H.get(f"wind_speed_10m_previous_day1_{m}") or [None] * len(T) for m in MOD}
    filas = [(i, t, med[n, t], [V[m][i] for m in MOD]) for i, t in enumerate(T) if (n, t) in med and all(V[m][i] is not None for m in MOD)]
    if len(filas) < 300: print(n, "pocas", len(filas)); continue
    # corrección: factor por hora del día con los 30 días anteriores
    y = {t: (o, v) for _, t, o, v in filas}; R = {k: [] for k in ("ec", "icon", "gfs", "ec+ic", "tres", "ec*f", "ei*f", "tres*f")}; sesgo = []
    for i, t, o, v in filas:
        if (dt.date.fromisoformat(t[:10]) - fechas[0]).days < 30: continue
        c = {"ec": v[0], "icon": v[1], "gfs": v[2], "ec+ic": (v[0] + v[1]) / 2, "tres": sum(v) / 3}
        a = dt.datetime.fromisoformat(t); P = []
        for d in range(1, 31):
            for z in (-1, 0, 1):
                w = y.get((a - dt.timedelta(days=d) + dt.timedelta(hours=z)).strftime("%Y-%m-%dT%H:00"))
                if w: P.append(w)
        if len(P) < 30: continue
        so = sum(p[0] for p in P)
        for k, fn in (("ec*f", lambda v: v[0]), ("ei*f", lambda v: (v[0] + v[1]) / 2), ("tres*f", lambda v: sum(v) / 3)):
            # se acerca a 1 cuando hay pocos datos
            f = (so + 60) / (sum(fn(p[1]) for p in P) + 60); c[k] = fn(v) * f
        sesgo.append(v[0] - o)
        for k, z in c.items(): R[k].append(abs(z - o))
    print(f"V {n[:24]:24} n={len(sesgo)} medido={prom([f[2] for f in filas]):.1f} sesgo_ec={prom(sesgo):+.1f}", " ".join(f"{k}={prom(z):.2f}" for k, z in R.items()))
    if n in OACI:
        try: M = metar(OACI[n])
        except Exception as e: print("  sin metar", str(e)[:80]); continue
        G = {m: H.get(f"wind_gusts_10m_previous_day1_{m}") or [None] * len(T) for m in MOD}
        dias = {}
        for i, t in enumerate(T):
            if t in M and G["ecmwf_ifs"][i] is not None:
                e = dias.setdefault(t[:10], [0, 0, 0, 0, 0]); e[0] = max(e[0], M[t][1]); e[1] = max(e[1], M[t][0])
                for j, m in enumerate(MOD):
                    if G[m][i] is not None: e[2 + j] = max(e[2 + j], G[m][i])
        L = list(dias.values()); con = [e for e in L if e[0] > 0]
        print(f"  R dias={len(L)} con_rafaga={len(con)} medida={prom([e[0] for e in con]):.0f}", " ".join(f"{m[:4]}: prev={prom([e[2+j] for e in con]):.0f} err={prom([abs(e[2+j]-e[0]) for e in con]):.1f} dias>=60 prev={sum(e[2+j]>=60 for e in L)} acert={sum(e[2+j]>=60 and e[0]>=60 for e in L)}" for j, m in enumerate(MOD)), f"dias>=60 medidos={sum(e[0]>=60 for e in L)}")
