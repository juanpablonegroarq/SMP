import sys, json
sys.path.insert(0, "scripts")
import recolectar as r, pathlib
r.DATOS = pathlib.Path("/tmp/nada")
c = r.correccion()
print("SALIDA", json.dumps(c["estaciones"][0])[:600])
for e in c["estaciones"]: print("F", e["nombre"], e.get("viento"))
