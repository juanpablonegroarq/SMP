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
q = {"latitude": ",".join(str(x[1]) for x in EST), "longitude": ",".join(str(x[2]) for x in EST), "timezone": "America/Argentina/Buenos_Aires", "start_date": fechas[0], "end_date": fechas[-1], "hourly": "wind_speed_10m_previous_day1,wind_gusts_10m_previous_day1", "models": ",".join(["best_match"]+MOD)}
D = json.loads(r.bajar(r.PREVIOS + urllib.parse.urlencode(q, safe=",")))
def metares():
    a, b = fechas[0], fechas[-1] + dt.timedelta(days=1); M = {}
    u = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + "".join(f"station={k}&" for k in OACI.values()) + f"data=sknt&data=gust&year1={a.year}&month1={a.month}&day1={a.day}&year2={b.year}&month2={b.month}&day2={b.day}&tz=UTC&format=onlycomma&missing=empty&report_type=3&report_type=4"
    for x in csv.DictReader(io.StringIO(r.bajar(u).decode())):
        t = dt.datetime.fromisoformat(x["valid"]) - dt.timedelta(hours=3) + dt.timedelta(minutes=59)
        t = t.strftime("%Y-%m-%dT%H:00"); w = float(x["sknt"] or 0) * 1.852; g = float(x["gust"]) * 1.852 if x["gust"] else 0
        o = M.setdefault(x["station"], {}).setdefault(t, [0, 0]); o[0] = max(o[0], w); o[1] = max(o[1], g)
    return M
MM = ["best_match"] + MOD
prom = lambda l: sum(l) / len(l) if l else float("nan")
for x in D[:1]: print("claves", {k: sum(v is not None for v in z) for k, z in x["hourly"].items() if k != "time"})
try: X = metares()
except Exception as e: X = {}; print("sin metar", str(e)[-80:])
MET = {n: X.get(k, {}) for n, k in OACI.items()}
print({n: (len(m), sum(v[1] > 0 for v in m.values())) for n, m in MET.items()})
for (n, la, lo), x in zip(EST, D):
    H = x["hourly"]; T = H["time"]
    # viento con best_match, lo que usa la app hoy
    b = H.get("wind_speed_10m_previous_day1_best_match") or [None] * len(T)
    e = [abs(b[i] - med[n, t]) for i, t in enumerate(T) if b[i] is not None and (n, t) in med and (dt.date.fromisoformat(t[:10]) - fechas[0]).days >= 30]
    print(f"V {n[:24]:24} best={prom(e):.2f} n={len(e)}")
    if n not in OACI: continue
    M = MET[n]; dias = {}
    for i, t in enumerate(T):
        if t not in M: continue
        d = dias.setdefault(t[:10], {"o": 0, "w": 0, **{m: None for m in MM}}); d["o"] = max(d["o"], M[t][1]); d["w"] = max(d["w"], M[t][0])
        for m in MM:
            v = (H.get("wind_gusts_10m_previous_day1_" + m) or [None] * len(T))[i]
            if v is not None: d[m] = max(d[m] or 0, v)
    L = list(dias.values()); C = [d for d in L if d["o"] > 0]
    print(f"  R dias={len(L)} con={len(C)} medida={prom([d['o'] for d in C]):.0f} >=60:{sum(d['o'] >= 60 for d in L)}", " ".join(f"{m[:5]}: prev={prom([d[m] for d in C if d[m]]):.0f} err={prom([abs(d[m] - d['o']) for d in C if d[m]]):.1f} >=60={sum((d[m] or 0) >= 60 for d in L)}/{sum((d[m] or 0) >= 60 and d['o'] >= 60 for d in L)}" for m in MM))
