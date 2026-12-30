"""Explora la API v2 y enseña la forma de cada respuesta. Sin secretos en pantalla."""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from casa_sim.solaredge_v2 import Credenciales  # noqa: E402

CLIENTE_ID = os.environ.get("SOLAREDGE_CLIENT_ID", "183b9a3d-13b0-4ba9-b36e-2f4c76b7b8d1")
SECRETO = os.environ.get("SOLAREDGE_SECRET_PATH", "/home/sandbox/.vault/solaredge-api-casa-sim-cbd810/password")
TOKENS = os.environ.get("SOLAREDGE_TOKENS_PATH", "/workspace/solaredge/tokens.json")
SITIO = "1778147"


def forma(objeto, nivel=0, techo=3):
    if nivel > techo:
        return "..."
    if isinstance(objeto, dict):
        return {k: forma(v, nivel + 1, techo) for k, v in list(objeto.items())[:12]}
    if isinstance(objeto, list):
        return [forma(objeto[0], nivel + 1, techo)] if objeto else []
    return type(objeto).__name__


def main():
    cred = Credenciales(CLIENTE_ID, SECRETO, TOKENS)
    pruebas = [
        ("/sites/%s" % SITIO, None),
        ("/sites/%s/overview" % SITIO, None),
        ("/sites/%s/energy" % SITIO, {"from": "2026-12-01T00:00:00Z",
                                      "to": "2026-12-31T23:59:59Z", "resolution": "DAY"}),
        ("/sites/%s/meters/telemetry" % SITIO, {"from": "2026-12-29T00:00:00Z",
                                                "to": "2026-12-30T23:59:59Z", "resolution": "DAY"}),
        ("/sites/%s/devices" % SITIO, None),
    ]
    for ruta, parametros in pruebas:
        try:
            datos = cred.get(ruta, parametros)
            print("\n== %s %s" % (ruta, parametros or ""))
            print(json.dumps(forma(datos), indent=1)[:1200])
        except Exception as error:  # noqa: BLE001
            print("\n== %s -> ERROR %s" % (ruta, error))


if __name__ == "__main__":
    main()
