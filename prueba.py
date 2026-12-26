# Probabilidad de lluvia fuera de la llanura pampeana, contra lo que informaron los aeropuertos (METAR). Ajuste logístico validado por semanas alternadas.
import sys, json, csv, io, re, math, time, urllib.parse, datetime as dt
sys.path.insert(0, "scripts")
import recolectar as r, numpy as np
from concurrent.futures import ThreadPoolExecutor
E = {"NOA": {"SASA": (-24.85, -65.48), "SASJ": (-24.39, -65.1), "SANT": (-26.84, -65.1), "SANC": (-28.59, -65.75), "SANE": (-27.76, -64.31), "SANL": (-29.38, -66.8)},
     "CUYO": {"SAME": (-32.83, -68.79), "SANU": (-31.57, -68.42), "SAOU": (-33.27, -66.36), "SACO": (-31.32, -64.21)},
     "NEA": {"SARE": (-27.45, -59.06), "SARC": (-27.44, -58.76), "SARF": (-26.21, -58.23), "SARP": (-27.39, -55.97), "SARL": (-29.69, -57.15)},
     "PAT": {"SAZN": (-38.95, -68.16), "SAZS": (-41.15, -71.16), "SAVV": (-40.87, -63.0), "SAVT": (-43.21, -65.27), "SAWG": (-51.61, -69.31), "SAWH": (-54.84, -68.3)}}
P = {k: (reg, *v) for reg, d in E.items() for k, v in d.items()}
fin = dt.date.today() - dt.timedelta(days=1); ini = fin - dt.timedelta(days=91)
MOD = ["ecmwf_ifs", "gfs_global", "icon_global", "ukmo_global_deterministic_10km", "gem_global", "meteofrance_arpege_world"]
SUF = ["", "_previous_day1", "_previous_day3", "_previous_day5"]
def metar():
    u = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + "".join(f"station={k}&" for k in P) + f"data=wxcodes&year1={ini.year}&month1={ini.month}&day1={ini.day}&year2={fin.year}&month2={fin.month}&day2={fin.day}&tz=UTC&format=onlycomma&missing=empty&report_type=3&report_type=4"
    M = {}
    for x in csv.DictReader(io.StringIO(r.bajar(u).decode())):
        t = (dt.datetime.fromisoformat(x["valid"]) - dt.timedelta(hours=3) + dt.timedelta(minutes=59)).strftime("%Y-%m-%dT%H:00")
        M.setdefault(x["station"], {}); w = bool(re.search(r"RA|DZ|SN|GR|TS(?!\w)", x["wxcodes"] or "")) and not x["wxcodes"].startswith("VC")
        M[x["station"]][t] = M[x["station"]].get(t, False) or w
    return M
def mod(s):
    k = list(P); q = {"latitude": ",".join(str(P[x][1]) for x in k), "longitude": ",".join(str(P[x][2]) for x in k), "timezone": "America/Argentina/Buenos_Aires", "start_date": ini, "end_date": fin, "hourly": "precipitation" + s, "models": ",".join(MOD)}
    return s, dict(zip(k, json.loads(r.bajar(r.PREVIOS + urllib.parse.urlencode(q, safe=",")))))
def om():
    k = list(P); q = {"latitude": ",".join(str(P[x][1]) for x in k), "longitude": ",".join(str(P[x][2]) for x in k), "timezone": "America/Argentina/Buenos_Aires", "start_date": ini, "end_date": fin, "hourly": "precipitation_probability,weather_code,precipitation"}
    return dict(zip(k, json.loads(r.bajar("https://historical-forecast-api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode(q, safe=",")))))
with ThreadPoolExecutor(6) as g:
    fm = g.submit(metar); fo = g.submit(om); D = dict(g.map(mod, SUF)); M = fm.result()
    try: O = fo.result()
    except Exception as e: O = {}; print("sin om", str(e)[-90:])
print({k: (len(v), sum(v.values())) for k, v in M.items()})
sig = lambda z: 1 / (1 + np.exp(-z))
def fit(X, y):
    w = np.zeros(X.shape[1])
    for _ in range(30):
        p = sig(X @ w); H = (X * (p * (1 - p))[:, None]).T @ X + 1e-2 * np.eye(len(w)); w = w + np.linalg.solve(H, X.T @ (y - p) - 1e-2 * w)
    return w
PAMPA = {1: [[-3.78, 4.59, .26], [-3.39, 4.35, .03], [-3.23, 3.67, .3], [-3.13, 3.59, 0]], 6: [[-3.6, 4.45, .52], [-3.09, 4.36, .07], [-2.77, 3.44, .51], [-2.51, 3.13, .17]], 12: [[-3.54, 4.21, .65], [-3.14, 4.41, .17], [-2.73, 3.34, .64], [-2.34, 2.75, .46]]}
def datos(s, n, reg):
    X, y, wk, op = [], [], [], []
    for k, (g, la, lo) in P.items():
        if g not in reg or k not in M: continue
        H = D[s][k]["hourly"]; T = H["time"]; A = np.array([[np.nan if v is None else v for v in (H.get(f"precipitation{s}_{m}") or [None] * len(T))] for m in MOD]); m = M[k]
        ob = np.array([np.nan if t not in m else float(m[t]) for t in T]); pr = np.array([np.nan if v is None else v for v in O[k]["hourly"]["precipitation_probability"]]) if k in O else np.full(len(T), np.nan)
        for i in range(0, len(T) - n, 1 if n == 1 else 3):
            a = A[:, i:i + n]; ok = ~np.isnan(a).any(axis=1); o = ob[i:i + n]; v = ~np.isnan(o)
            if ok.sum() < 3 or not (v.sum() >= .7 * n or np.nansum(o) > 0): continue
            a = a[ok]; X.append([1, (a >= .1).any(axis=1).mean(), math.log1p(a.sum(axis=1).mean() * (5 if n == 1 else 1))]); y.append(np.nansum(o) > 0); wk.append(i // 168); op.append(np.nanmax(pr[i:i + n]) / 100 if not np.isnan(pr[i:i + n]).all() else np.nan)
    return np.array(X), np.array(y, float), np.array(wk), np.array(op)
br = lambda p, y: float(np.mean((p - y) ** 2))
GR = {g: [g] for g in E}; GR["NORTE"] = ["NOA", "NEA"]; GR["TODO"] = list(E)
for g, reg in GR.items():
    for n in (1, 6, 12):
        W = []
        for j, s in enumerate(SUF):
            X, y, wk, op = datos(s, n, reg)
            if len(y) < 200: print(g, n, s, "pocos", len(y)); continue
            p = np.zeros(len(y))
            for z in (0, 1): p[wk % 2 == z] = sig(X[wk % 2 == z] @ fit(X[wk % 2 != z], y[wk % 2 != z]))
            q = sig(X @ np.array(PAMPA[n][j])); W.append([round(float(v), 2) for v in fit(X, y)]); v = ~np.isnan(op)
            seco = q < .2; seco2 = p < .2
            print(f"{g} {n}h{s or '_0'} n={len(y)} llueve={y.mean():.3f} brier: clima={br(np.full(len(y), y.mean()), y):.4f} om={br(op[v], y[v]) if v.any() else 0:.4f} pampa={br(q, y):.4f} propio={br(p, y):.4f} | media pampa={q.mean():.3f} | p<20: pampa llovio {y[seco].mean():.3f} de {seco.mean():.2f}, propio {y[seco2].mean():.3f} de {seco2.mean():.2f}", "| propio>=50 llovio %.2f de %.3f" % (y[p >= .5].mean() if (p >= .5).any() else 0, (p >= .5).mean()))
        print("PESOS", g, n, W)
