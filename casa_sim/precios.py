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

Se guardan en `datos/pvpc_<anio>.json` y `datos/mercado_<anio>.json` para no
pedirlas cada vez. Si falta la segunda, el precio del excedente se estima.
"""

import datetime as dt
import json
import os
import urllib.parse
import urllib.request

BASE = "https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real"
GEO_PENINSULA = "8741"   # serie 1001, PVPC
GEO_MERCADO = "3"        # serie 600, mercado diario
CABECERA = {"Accept": "application/json", "User-Agent": "casa-sim/0.3"}
SERIES = {"1001": "pvpc", "600": "mercado"}
CARPETA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "datos")


def _ruta(nombre, anio, carpeta=None):
    return os.path.join(carpeta or CARPETA, "%s_%d.json" % (nombre, anio))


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


def descargar_mes(anio, mes, geo=GEO_PENINSULA, geo_mercado=GEO_MERCADO):
    """Precios de un mes, con las dos series.

    Cada serie vive en un geo distinto: el PVPC (1001) en el 8741 y el mercado
    diario (600) en el 3. Pidiendo sólo el 8741 la serie 600 no llega nunca.
    """
    inicio = dt.date(anio, mes, 1)
    fin = dt.date(anio + (mes == 12), (mes % 12) + 1, 1) - dt.timedelta(days=1)
    desde, hasta = "%sT00:00" % inicio.isoformat(), "%sT23:59" % fin.isoformat()
    salida = interpretar(_peticion(desde, hasta, geo))
    if geo_mercado and geo_mercado != geo:
        for clave, valor in interpretar(_peticion(desde, hasta, geo_mercado))["mercado"].items():
            salida["mercado"].setdefault(clave, valor)
    return salida


def descargar_anio(anio, carpeta=None):
    """Descarga los doce meses y escribe un JSON por serie. Devuelve las rutas."""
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
    if not todo["pvpc"]:
        raise RuntimeError("Red Eléctrica no ha devuelto precios; no se escribe nada")
    rutas = []
    for nombre, serie in todo.items():
        if serie:
            rutas.append(_ruta(nombre, anio, carpeta))
            with open(rutas[-1], "w", encoding="utf-8") as f:
                json.dump(serie, f, indent=0, sort_keys=True)
    return rutas


def _serie(nombre, anio, carpeta):
    ruta = _ruta(nombre, anio, carpeta)
    if not os.path.exists(ruta):
        return None
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    inicio = dt.datetime(anio, 1, 1)
    return [datos.get((inicio + dt.timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M")) for h in range(8760)]


def serie_horaria(anio, carpeta=None):
    """8.760 precios del PVPC en EUR/kWh, o None si no están descargados.

    Las horas sin precio van a None, como la que se salta en marzo.
    """
    return _serie("pvpc", anio, carpeta)


def serie_mercado(anio, carpeta=None):
    """8.760 precios del mercado diario en EUR/kWh, o None si no están."""
    return _serie("mercado", anio, carpeta)


def estimar_mercado(pvpc, periodos):
    """Aproxima el precio de mercado quitando al PVPC la parte fija del periodo.

    El PVPC es el mercado más unos peajes y cargos que dependen del periodo.
    Con sol de sobra el mercado se va a cero y el PVPC se queda en esa parte
    fija: se toma el percentil 1 de cada periodo, que en 2026 da 0,093 en
    punta, 0,026 en llano y 0 en valle. Se queda algo alto, a favor del PVPC,
    porque deja dentro otros costes pequeños.
    """
    fijo = {}
    for nombre in set(periodos):
        valores = sorted(v for v, p in zip(pvpc, periodos) if p == nombre and v is not None)
        fijo[nombre] = valores[len(valores) // 100]
    return [None if v is None else round(max(0.0, v - fijo[p]), 5) for v, p in zip(pvpc, periodos)]
