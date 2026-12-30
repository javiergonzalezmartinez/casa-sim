"""Precios reales del PVPC, la tarifa regulada 2.0TD.

Red Eléctrica publica el PVPC hora a hora en su API pública REData, **sin
clave ni registro**:

    GET https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real
        ?time_trunc=hour&geo_ids=8741&start_date=...&end_date=...

El valor viene en EUR/MWh y ya incluye energía, peajes y cargos (sin
impuestos). Territorio: península = 8741.

Se guarda en `datos/pvpc_<anio>.json` para no pedirlo cada vez.
"""

import datetime as dt
import json
import os
import urllib.parse
import urllib.request

BASE = "https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real"
GEO_PENINSULA = "8741"
CABECERA = {"Accept": "application/json", "User-Agent": "casa-sim/0.2"}


def _peticion(desde, hasta, geo=GEO_PENINSULA):
    parametros = urllib.parse.urlencode({
        "time_trunc": "hour",
        "geo_ids": geo,
        "start_date": desde,
        "end_date": hasta,
    })
    peticion = urllib.request.Request("%s?%s" % (BASE, parametros), headers=CABECERA)
    with urllib.request.urlopen(peticion, timeout=30) as respuesta:
        return json.loads(respuesta.read().decode("utf-8"))


def descargar_mes(anio, mes, geo=GEO_PENINSULA):
    """Devuelve {datetime: EUR/kWh} de un mes."""
    inicio = dt.date(anio, mes, 1)
    fin = dt.date(anio + (mes == 12), (mes % 12) + 1, 1) - dt.timedelta(days=1)
    datos = _peticion("%sT00:00" % inicio.isoformat(), "%sT23:59" % fin.isoformat(), geo)
    salida = {}
    for bloque in datos.get("included", []):
        if str(bloque.get("id")) != "1001":
            continue
        for valor in bloque["attributes"]["values"]:
            marca = valor["datetime"][:19]
            momento = dt.datetime.strptime(marca, "%Y-%m-%dT%H:%M:%S")
            salida[momento] = round(float(valor["value"]) / 1000.0, 5)  # EUR/MWh -> EUR/kWh
    return salida


def descargar_anio(anio, ruta=None):
    """Descarga los doce meses y escribe el JSON. Devuelve la ruta."""
    ruta = ruta or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                                "datos", "pvpc_%d.json" % anio)
    todo = {}
    for mes in range(1, 13):
        try:
            bloque = descargar_mes(anio, mes)
        except Exception as error:  # noqa: BLE001
            print("  mes %02d: %s" % (mes, error))
            continue
        for momento, precio in bloque.items():
            todo[momento.strftime("%Y-%m-%dT%H:%M")] = precio
        print("  mes %02d: %d horas" % (mes, len(bloque)))
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(todo, f, indent=0, sort_keys=True)
    return ruta


def serie_horaria(anio, ruta=None):
    """8.760 precios en EUR/kWh, con el mismo índice que el resto del modelo."""
    ruta = ruta or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                                "datos", "pvpc_%d.json" % anio)
    if not os.path.exists(ruta):
        return None
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    serie = []
    inicio = dt.datetime(anio, 1, 1)
    for hora in range(8760):
        clave = (inicio + dt.timedelta(hours=hora)).strftime("%Y-%m-%dT%H:%M")
        serie.append(datos.get(clave))
    return serie
