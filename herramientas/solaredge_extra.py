"""Lo que la web saca de SolarEdge además de la producción y el consumo diarios.

    python3 herramientas/solaredge_extra.py            # las tres cosas
    python3 herramientas/solaredge_extra.py --solo hoy # solo la franja de 24 h

Escribe tres archivos en docs/datos/:
- avisos.json: los avisos abiertos del inversor (hoy, el optimizador que no
  comunica). La página los enseña mientras estén abiertos y los quita sola.
- medidor_horario_2026.csv: las horas del medidor de red para los días en que
  el contador de i-DE no sirve (vertido imposible o día sin publicar).
- hoy.json: las últimas 24 horas cada cuarto de hora, con lo que se compra, lo
  que se vierte, lo que gasta la casa y lo que dan las placas.

Manda i-DE, que es el contador que factura. El medidor del inversor mide lo
mismo al otro lado del cable y cuadra con i-DE cuando i-DE está bien: la
diferencia mediana es de 0,25 kWh al día.
"""

import argparse
import datetime as dt
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from casa_sim.solaredge_v2 import Credenciales  # noqa: E402

SITIO = "1778147"
CONTADOR = "5059507"
PRIMER_DIA_IDE = "2026-06-11"
TOLERANCIA_KWH = 3.0
CLIENTE_ID = "183b9a3d-13b0-4ba9-b36e-2f4c76b7b8d1"
SECRETO = "/home/sandbox/.vault/solaredge-api-casa-sim-cbd810/password"
TOKENS = "/workspace/solaredge/tokens.json"
CRUDO = "/workspace/solaredge/raw"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATOS = os.path.join(RAIZ, "docs", "datos")
CONTADOR_CSV = os.path.join(DATOS, "contador_horario_2026.csv")

TEXTOS = {"PANEL_COMMUNICATION_FAULT": "no comunica"}


def credenciales():
    return Credenciales(CLIENTE_ID, SECRETO, TOKENS)


def cache(nombre, funcion):
    ruta = os.path.join(CRUDO, nombre + ".json")
    if os.path.exists(ruta):
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    datos = funcion()
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f)
    return datos


# --- avisos ------------------------------------------------------------------

def avisos(cred):
    crudos = cred.get("/sites/%s/alerts" % SITIO, {"status": "open"}) or []
    salida = []
    for a in crudos:
        if a.get("status") != "OPEN":
            continue
        pieza = a.get("component") or {}
        salida.append({
            "tipo": a.get("type", ""),
            "texto": TEXTOS.get(a.get("type", ""), "tiene un aviso abierto"),
            "componente": pieza.get("name") or "",
            "serie": pieza.get("serialNumber") or "",
            "desde": (a.get("firstTrigger") or "")[:10],
            "ultimo": (a.get("lastTrigger") or "")[:10],
            "impacto": a.get("impact"),
        })
    ruta = os.path.join(DATOS, "avisos.json")
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump({"descargado": dt.date.today().isoformat(), "avisos": salida}, f, indent=1, ensure_ascii=False)
    print("avisos: %d abierto(s) -> %s" % (len(salida), ruta), flush=True)


# --- medidor -----------------------------------------------------------------

def leer_contador():
    dias = {}
    with open(CONTADOR_CSV, encoding="utf-8") as f:
        for linea in f:
            c = linea.strip().split(";")
            if len(c) != 3:
                continue
            try:
                fecha = dt.datetime.strptime(c[0][:10], "%d/%m/%Y").date().isoformat()
            except ValueError:
                continue
            d = dias.setdefault(fecha, {"horas": 0, "compra": 0.0, "vertido": 0.0})
            d["horas"] += 1
            d["compra"] += float(c[1] or 0)
            d["vertido"] += float(c[2] or 0)
    return dias


def medidor_dia(cred):
    def pedir():
        compra, vertido = {}, {}
        for mes in range(6, 13):
            ini = dt.date(2026, mes, 1)
            fin = dt.date(2026 + (mes == 12), (mes % 12) + 1, 1) - dt.timedelta(days=1)
            datos = cred.get("/sites/%s/meters/telemetry" % SITIO, {
                "from": ini.isoformat() + "T00:00:00Z", "to": fin.isoformat() + "T23:59:59Z",
                "resolution": "DAY"})
            red = datos.get("meters", {}).get(CONTADOR, {})
            for x in red.get("importEnergy", {}).get("values", []):
                if x.get("value") is not None:
                    compra[x["timestamp"][:10]] = x["value"] / 1000.0
            for x in red.get("exportEnergy", {}).get("values", []):
                if x.get("value") is not None:
                    vertido[x["timestamp"][:10]] = x["value"] / 1000.0
        return {"compra": compra, "vertido": vertido}
    return cache("medidor_dia_2026", pedir)


def medidor_hora(cred, fecha):
    def pedir():
        dia = dt.date.fromisoformat(fecha)
        return cred.get("/sites/%s/meters/telemetry" % SITIO, {
            "from": dia.isoformat() + "T00:00:00Z", "to": dia.isoformat() + "T23:59:59Z",
            "resolution": "HOUR"})
    return cache("medidor_hora_%s" % fecha, pedir)


def medidor(cred):
    ide = leer_contador()
    dia_medidor = medidor_dia(cred)
    hoy = dt.date.today().isoformat()
    dias = []
    for fecha in sorted(dia_medidor["compra"]):
        if fecha < PRIMER_DIA_IDE or fecha >= hoy:
            continue
        if fecha not in ide:
            dias.append(fecha)
            continue
        dc = dia_medidor["compra"][fecha] - ide[fecha]["compra"] / 1000.0
        dv = dia_medidor["vertido"].get(fecha, 0.0) - ide[fecha]["vertido"] / 1000.0
        if abs(dc) > TOLERANCIA_KWH or abs(dv) > TOLERANCIA_KWH:
            dias.append(fecha)
    filas = []
    for fecha in dias:
        red = medidor_hora(cred, fecha).get("meters", {}).get(CONTADOR, {})
        compra = {v["timestamp"][:19]: v["value"] for v in red.get("importEnergy", {}).get("values", [])
                  if v.get("value") is not None}
        vertido = {v["timestamp"][:19]: v["value"] for v in red.get("exportEnergy", {}).get("values", [])
                   if v.get("value") is not None}
        for marca in sorted(compra):
            filas.append((dt.datetime.fromisoformat(marca), compra[marca], vertido.get(marca, 0.0)))
    filas.sort()
    ruta = os.path.join(DATOS, "medidor_horario_2026.csv")
    with open(ruta, "w", encoding="utf-8") as f:
        f.write("FECHA-HORA;CONSUMO Wh;GENERACION Wh\n")
        for dia, compra, vertido in filas:
            f.write("%s;%d;%d\n" % (dia.strftime("%d/%m/%Y %H:%M"), round(compra), round(vertido)))
    print("medidor: %d días, %d horas -> %s" % (len(dias), len(filas), ruta), flush=True)


# --- últimas 24 horas --------------------------------------------------------

def hoy(cred):
    ahora = dt.datetime.now().astimezone().replace(second=0, microsecond=0)
    ahora -= dt.timedelta(minutes=ahora.minute % 15)
    desde = ahora - dt.timedelta(hours=24)
    serie = {"compra": {}, "vertido": {}, "consumo": {}, "placas": {}}
    tramos = [(desde, desde + dt.timedelta(hours=12)), (desde + dt.timedelta(hours=12), ahora)]
    for ini, fin in tramos:
        params = {"from": ini.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                  "to": fin.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                  "resolution": "QUARTER_HOUR"}
        medido = cred.get("/sites/%s/meters/telemetry" % SITIO, params).get("meters", {})
        red = medido.get(CONTADOR, {})
        for campo, bloque in (("compra", "importEnergy"), ("vertido", "exportEnergy")):
            for x in red.get(bloque, {}).get("values", []):
                if x.get("value") is not None:
                    serie[campo][x["timestamp"][:19]] = x["value"]
        for x in medido.get("CONSUMPTION", {}).get("consumptionEnergy", {}).get("values", []):
            if x.get("value") is not None:
                serie["consumo"][x["timestamp"][:19]] = x["value"]
        for x in cred.get("/sites/%s/energy" % SITIO, params).get("values", []):
            if x.get("value") is not None:
                serie["placas"][x["timestamp"][:19]] = x["value"]
    marcas = sorted(set(serie["compra"]) | set(serie["placas"]))
    salida = {"actualizado": ahora.isoformat(timespec="minutes"), "cada_minutos": 15,
              "desde": marcas[0] if marcas else None, "hasta": marcas[-1] if marcas else None, "valores": []}
    for marca in marcas:
        salida["valores"].append({
            "t": marca,
            "compra": serie["compra"].get(marca),
            "vertido": serie["vertido"].get(marca),
            "consumo": serie["consumo"].get(marca),
            "placas": serie["placas"].get(marca),
        })
    ruta = os.path.join(DATOS, "hoy.json")
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(salida, f, indent=0)
    print("hoy: %d cuartos de hora (%s -> %s) -> %s" % (len(salida["valores"]), salida["desde"], salida["hasta"], ruta), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--solo", choices=["avisos", "medidor", "hoy"])
    args = parser.parse_args()
    cred = credenciales()
    if args.solo in (None, "avisos"):
        avisos(cred)
    if args.solo in (None, "medidor"):
        medidor(cred)
    if args.solo in (None, "hoy"):
        hoy(cred)


if __name__ == "__main__":
    main()
