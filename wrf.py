# Modelo del SMN (WRF, 4 km) en los aeropuertos: guarda lluvia prevista, lluvia informada y los otros modelos.
import os, sys, json, io, csv, re, time, math, urllib.request, urllib.parse, datetime as dt
sys.path.insert(0, "scripts")
import recolectar as r, numpy as np
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
P = {"SASA": (-24.85, -65.48), "SASJ": (-24.39, -65.1), "SANT": (-26.84, -65.1), "SANC": (-28.59, -65.75), "SANE": (-27.76, -64.31), "SANL": (-29.38, -66.8),
     "SAME": (-32.83, -68.79), "SANU": (-31.57, -68.42), "SAOU": (-33.27, -66.36), "SACO": (-31.32, -64.21),
     "SARE": (-27.45, -59.06), "SARC": (-27.44, -58.76), "SARF": (-26.21, -58.23), "SARP": (-27.39, -55.97), "SARL": (-29.69, -57.15),
     "SAZN": (-38.95, -68.16), "SAZS": (-41.15, -71.16), "SAVV": (-40.87, -63.0), "SAVT": (-43.21, -65.27), "SAWG": (-51.61, -69.31), "SAWH": (-54.84, -68.3),
     "SABE": (-34.56, -58.42), "SAEZ": (-34.82, -58.54), "SADF": (-34.45, -58.59), "SADP": (-34.61, -58.61), "SAZM": (-37.93, -57.57), "SAAR": (-32.9, -60.78), "SAAV": (-31.71, -60.81), "SAAP": (-31.79, -60.48), "SAZB": (-38.72, -62.17), "SAZR": (-36.59, -64.28)}
B = "https://smn-ar-wrf.s3.us-west-2.amazonaws.com/DATA/WRF/DET/"
fin = dt.date.today() - dt.timedelta(days=1); ini = fin - dt.timedelta(days=91)
class Rango(io.RawIOBase):
    def __init__(s, u, n, bl=1 << 16): s.u, s.n, s.p, s.bl, s.c = u, n, 0, bl, {}
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.p
    def seek(s, o, w=0): s.p = {0: 0, 1: s.p, 2: s.n}[w] + o; return s.p
    def get(s, a, b):
        for i in range(4):
            try: return urllib.request.urlopen(urllib.request.Request(s.u, headers={"Range": f"bytes={a}-{b - 1}"}), timeout=30).read()
            except Exception:
                if i == 3: raise
                time.sleep(1 + i)
    def readinto(s, buf):
        n = min(len(buf), s.n - s.p)
        if n <= 0: return 0
        a, b = s.p // s.bl, (s.p + n - 1) // s.bl; f = [i for i in range(a, b + 1) if i not in s.c]
        if f:
            x = s.get(f[0] * s.bl, min(s.n, (f[-1] + 1) * s.bl))
            for i in range(f[0], f[-1] + 1): s.c[i] = x[(i - f[0]) * s.bl:(i - f[0] + 1) * s.bl]
        d = b"".join(s.c[i] for i in range(a, b + 1)); o = s.p - a * s.bl; buf[:n] = d[o:o + n]; s.p += n; return n
def url(c, h): return f"{B}{c:%Y/%m/%d/%H}/WRFDETAR_01H_{c:%Y%m%d_%H}_{h:03d}.nc"
def abrir(c, h):
    import h5py
    n = int(urllib.request.urlopen(urllib.request.Request(url(c, h), method="HEAD"), timeout=30).headers["Content-Length"])
    return h5py.File(Rango(url(c, h), n), "r")
def uno(a):
    c, h, idx = a
    try:
        with abrir(c, h) as f: p = f["PP"][0]
    except Exception as e: return c, h, None
    p = np.where(p > 1e10, np.nan, p); o = []
    for i, j in idx:
        f = lambda k: p[max(0, i - k):i + k + 1, max(0, j - k):j + k + 1]
        a, b, d = f(1), f(5), f(10); o.append([round(float(x), 3) for x in (p[i, j], a.max(), a.mean(), (b >= .2).mean(), b.mean(), b.max(), (d >= .2).mean(), d.mean(), d.max())])
    return c, h, o
def metar():
    u = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + "".join(f"station={k}&" for k in P) + f"data=wxcodes&data=p01m&year1={ini.year}&month1={ini.month}&day1={ini.day}&year2={fin.year}&month2={fin.month}&day2={fin.day}&tz=UTC&format=onlycomma&missing=empty&report_type=3&report_type=4"
    M = {}
    for x in csv.DictReader(io.StringIO(r.bajar(u).decode())):
        t = (dt.datetime.fromisoformat(x["valid"]) + dt.timedelta(minutes=59)).strftime("%Y-%m-%dT%H:00"); w = x["wxcodes"] or ""
        l = bool(re.search(r"RA|DZ|SN|GR|TS(?!\w)", w)) and not w.startswith("VC"); g = 0 if not l else 3 if "TS" in w else 1
        M.setdefault(x["station"], {}); M[x["station"]][t] = max(M[x["station"]].get(t, 0), g)
    return M
MOD = ["ecmwf_ifs", "gfs_global", "icon_global", "ukmo_global_deterministic_10km", "gem_global", "meteofrance_arpege_world"]
def mod(s):
    k = list(P); q = {"latitude": ",".join(str(P[x][0]) for x in k), "longitude": ",".join(str(P[x][1]) for x in k), "timezone": "GMT", "start_date": ini, "end_date": fin, "hourly": "precipitation" + s, "models": ",".join(MOD)}
    D = dict(zip(k, json.loads(r.bajar(r.PREVIOS + urllib.parse.urlencode(q, safe=",")))))
    return s, {x: {m: D[x]["hourly"].get(f"precipitation{s}_{m}") for m in MOD} | {"t0": D[x]["hourly"]["time"][0]} for x in k}
if __name__ == "__main__":
    t0 = time.time(); h = abrir(dt.datetime(fin.year, fin.month, fin.day), 12); la, lo = h["lat"][:], h["lon"][:]; idx = []; h.close()
    for a, b in P.values():
        d = (la - a) ** 2 + ((lo - b) * math.cos(math.radians(a))) ** 2; idx.append(tuple(int(z) for z in np.unravel_index(d.argmin(), d.shape)))
    print(dict(zip(P, idx)))
    T = [(dt.datetime(ini.year, ini.month, ini.day, c) + dt.timedelta(days=d), l, idx) for d in range(91) for c in (0, 12) for l in [*range(4, 16), *range(28, 40)]]
    W = {}; mal = 0
    with ProcessPoolExecutor(40) as g:
        for c, l, o in g.map(uno, T, chunksize=4):
            if o is None: mal += 1
            else: W[f"{c:%Y-%m-%dT%H}+{l}"] = o
    print("archivos", len(W), "faltan", mal, round(time.time() - t0))
    with ThreadPoolExecutor(3) as g: fm = g.submit(metar); D = dict(g.map(mod, ["", "_previous_day1"])); M = fm.result()
    import gzip
    with gzip.open("wrf.json.gz", "wt") as z: z.write(json.dumps({"P": P, "W": W, "M": M, "D": D}))
    print({k: (len(v), sum(x > 0 for x in v.values())) for k, v in M.items()}, round(time.time() - t0)); sys.stdout.flush(); os._exit(0)
