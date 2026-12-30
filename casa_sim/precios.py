"""Precios reales del PVPC, la tarifa regulada 2.0TD.

Red Eléctrica publica el PVPC hora a hora en su API pública REData, **sin
clave ni registro**:

    GET https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real
        ?time_trunc=hour&geo_ids=8741&start_date=...&end_date=...

La respuesta trae dos series, en EUR/MWh y sin impuestos (península = 8741):

- ``1001``, el PVPC: lo que se paga por comprar. Incluye peajes y cargos.
- ``600``, el mercado diario: lo que vale la energía a secas. Es lo que se usa
  aquí como precio del excedente. El excedente **no** se paga a precio PVPC:
  a mediodía el mercado vale una fracción, porque sobra sol en todas partes.

Se guarda en `datos/pvpc_<anio>.json` para no pedirlo cada vez.
"""

import datetime as dt
import json
import os
import urllib.parse
import urllib.request

BASE = "https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real"
GEO_PENINSULA = "8741"
CABECERA = {"Accept": "application/json", "User-Agent": "casa-sim/0.3"}
SERIES = {"1001": "pvpc", "600": "mercado"}


def _ruta(anio):
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(raiz, "datos", "pvpc_%d.json" % anio)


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


def interpretar(datos):
    """De la respuesta de REData a {"pvpc": {hora: EUR/kWh}, "mercado": {...}}.

    El mercado diario va por cuartos de hora desde octubre de 2025: si llegan
    varios valores de la misma hora se promedian.
    """
    salida = {"pvpc": {}, "mercado": {}}
    for bloque in datos.get("included", []):
        nombre = SERIES.get(str(bloque.get("id")))
        if nombre is None:
            continue
        por_hora = {}
        for valor in bloque["attributes"]["values"]:
            por_hora.setdefault(valor["datetime"][:13] + ":00", []).append(float(valor["value"]))
        for hora, valores in por_hora.items():
            salida[nombre][hora] = round(sum(valores) / len(valores) / 1000.0, 5)
    return salida


def descargar_mes(anio, mes, geo=GEO_PENINSULA):
    """Precios de un mes, con las dos series."""
    inicio = dt.date(anio, mes, 1)
    fin = dt.date(anio + (mes == 12), (mes % 12) + 1, 1) - dt.timedelta(days=1)
    return interpretar(_peticion("%sT00:00" % inicio.isoformat(), "%sT23:59" % fin.isoformat(), geo))


def descargar_anio(anio, ruta=None):
    """Descarga los doce meses y escribe el JSON. Devuelve la ruta."""
    ruta = ruta or _ruta(anio)
    todo = {"pvpc": {}, "mercado": {}}
    for mes in range(1, 13):
        try:
            bloque = descargar_mes(anio, mes)
        except Exception as error:  # noqa: BLE001
            print("  mes %02d: %s" % (mes, error))
            continue
        for nombre, serie in bloque.items():
            todo[nombre].update(serie)
        print("  mes %02d: %d horas" % (mes, len(bloque["pvpc"])))
    if not todo["pvpc"] or not todo["mercado"]:
        raise RuntimeError("Red Eléctrica no ha devuelto precios; no se escribe nada")
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(todo, f, indent=0, sort_keys=True)
    return ruta


def series_horarias(anio, ruta=None):
    """{"pvpc": [8.760], "mercado": [8.760]} en EUR/kWh, o None si no hay archivo.

    Las horas sin precio van a None: la que se salta en marzo y los días del
    año que aún no han llegado.
    """
    ruta = ruta or _ruta(anio)
    if not os.path.exists(ruta):
        return None
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    if "pvpc" not in datos or "mercado" not in datos:
        raise ValueError("%s es de una versión anterior, sin precio de excedente: "
                         "repite `python3 -m casa_sim precios`" % os.path.basename(ruta))
    inicio = dt.datetime(anio, 1, 1)
    claves = [(inicio + dt.timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(8760)]
    return {nombre: [datos[nombre].get(c) for c in claves] for nombre in ("pvpc", "mercado")}
