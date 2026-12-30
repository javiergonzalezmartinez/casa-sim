"""Descarga producción y consumo reales de SolarEdge v2 y escribe datos/reales.json.

Uso:
    python3 herramientas/sincronizar.py --desde 2026-01 --hasta 2026-12
    python3 herramientas/sincronizar.py --hora 2026-07-15 --hora 2026-12-29

Guarda la respuesta cruda de cada mes cerrado para no repetir llamadas; el mes en
curso se pide siempre. Las rutas se cambian con SOLAREDGE_CLIENT_ID,
SOLAREDGE_SECRET_PATH, SOLAREDGE_TOKENS_PATH y SOLAREDGE_CRUDO_PATH.
"""

import argparse
import datetime as dt
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from casa_sim import reales  # noqa: E402
from casa_sim.solaredge_v2 import Credenciales  # noqa: E402

SITIO = "1778147"
CLIENTE_ID = os.environ.get("SOLAREDGE_CLIENT_ID", "183b9a3d-13b0-4ba9-b36e-2f4c76b7b8d1")
SECRETO = os.environ.get("SOLAREDGE_SECRET_PATH", "/home/sandbox/.vault/solaredge-api-casa-sim-cbd810/password")
TOKENS = os.environ.get("SOLAREDGE_TOKENS_PATH", "/workspace/solaredge/tokens.json")
CRUDO = os.environ.get("SOLAREDGE_CRUDO_PATH", "/workspace/solaredge/raw")


def _cache(nombre, funcion, hasta):
    """Lee la copia guardada si el periodo ya había terminado al descargarla."""
    ruta = os.path.join(CRUDO, nombre + ".json")
    if os.path.exists(ruta) and dt.date.fromtimestamp(os.path.getmtime(ruta)) > hasta:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    datos = funcion()
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f)
    return datos


def credenciales():
    return Credenciales(CLIENTE_ID, SECRETO, TOKENS)


def mes_rango(mes):
    anio, m = [int(x) for x in mes.split("-")]
    inicio = dt.date(anio, m, 1)
    fin = dt.date(anio + (m == 12), (m % 12) + 1, 1) - dt.timedelta(days=1)
    return inicio, fin


def dia_energia(cred, mes):
    inicio, fin = mes_rango(mes)
    datos = _cache("energia_%s" % mes, lambda: cred.get("/sites/%s/energy" % SITIO, {
        "from": "%sT00:00:00Z" % inicio.isoformat(),
        "to": "%sT23:59:59Z" % fin.isoformat(),
        "resolution": "DAY"}), fin)
    salida = {}
    for valor in datos.get("values", []):
        if valor.get("value") is None:
            continue
        fecha = valor["timestamp"][:10]
        salida[fecha] = float(valor["value"]) / 1000.0  # Wh -> kWh
    return salida


def dia_consumo(cred, mes):
    inicio, fin = mes_rango(mes)
    datos = _cache("consumo_%s" % mes, lambda: cred.get("/sites/%s/meters/telemetry" % SITIO, {
        "from": "%sT00:00:00Z" % inicio.isoformat(),
        "to": "%sT23:59:59Z" % fin.isoformat(),
        "resolution": "DAY"}), fin)
    salida = {}
    bloque = datos.get("meters", {}).get("CONSUMPTION", {}).get("consumptionEnergy", {})
    for valor in bloque.get("values", []):
        if valor.get("value") is None:
            continue
        salida[valor["timestamp"][:10]] = float(valor["value"]) / 1000.0
    return salida


def dia_horario(cred, fecha):
    dia = dt.date.fromisoformat(fecha)
    datos = _cache("hora_%s" % fecha, lambda: cred.get("/sites/%s/energy" % SITIO, {
        "from": "%sT00:00:00Z" % fecha, "to": "%sT23:59:59Z" % fecha,
        "resolution": "HOUR"}), dia)
    produccion = []
    for valor in datos.get("values", []):
        produccion.append(round(float(valor["value"] or 0.0), 1))  # Wh en una hora = W
    datos_c = _cache("horac_%s" % fecha, lambda: cred.get("/sites/%s/meters/telemetry" % SITIO, {
        "from": "%sT00:00:00Z" % fecha, "to": "%sT23:59:59Z" % fecha,
        "resolution": "HOUR"}), dia)
    consumo = []
    bloque = datos_c.get("meters", {}).get("CONSUMPTION", {}).get("consumptionEnergy", {})
    for valor in bloque.get("values", []):
        consumo.append(round(float(valor["value"] or 0.0), 1))
    return {"fecha": fecha, "produccion_w": produccion[:24], "consumo_w": consumo[:24]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--desde", default="2026-01")
    parser.add_argument("--hasta", default="2026-12")
    parser.add_argument("--hora", action="append", default=[])
    args = parser.parse_args()

    os.makedirs(CRUDO, exist_ok=True)
    cred = credenciales()
    descargado = dt.datetime.now().isoformat(timespec="seconds")
    anio, mes = [int(x) for x in args.desde.split("-")]
    fin_anio, fin_mes = [int(x) for x in args.hasta.split("-")]
    produccion, consumo = {}, {}
    while (anio, mes) <= (fin_anio, fin_mes):
        clave = "%04d-%02d" % (anio, mes)
        print("mes", clave, flush=True)
        produccion.update(dia_energia(cred, clave))
        consumo.update(dia_consumo(cred, clave))
        mes += 1
        if mes > 12:
            anio, mes = anio + 1, 1

    ruta = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                        "datos", "diario_%s.json" % args.hasta[:4])
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump({"descargado": descargado, "produccion_kwh": produccion, "consumo_kwh": consumo}, f, indent=1)
    print("escrito", ruta, "días producción", len(produccion), "consumo", len(consumo))
    print("escrito", reales.reconstruir(ruta))
    print("falta regenerar la web: python3 -m casa_sim demo")

    if args.hora:
        muestras = [dia_horario(cred, fecha) for fecha in args.hora]
        ruta_m = os.path.join(os.path.dirname(ruta), "horario_muestra.json")
        with open(ruta_m, "w", encoding="utf-8") as f:
            json.dump(muestras, f, indent=1)
        print("escrito", ruta_m, len(muestras), "días")


if __name__ == "__main__":
    main()
