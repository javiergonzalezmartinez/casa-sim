"""Datos reales de la instalación, cuando están descargados.

`datos/reales.json` lo escribe `herramientas/sincronizar.py` a partir de la API
v2 de SolarEdge. Si el archivo no existe, el modelo usa los perfiles
sintéticos de siempre y la web lo dice.
"""

import json
import os

RUTA_POR_DEFECTO = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                                "datos", "reales.json")


def cargar(ruta=None):
    """Devuelve el diccionario de datos reales, o None si no hay archivo."""
    ruta = ruta or RUTA_POR_DEFECTO
    if not os.path.exists(ruta):
        return None
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    if len(datos.get("consumo_w", [])) != 8760 or len(datos.get("pv_w", [])) != 8760:
        return None
    return datos


def dias_reales(datos):
    """Cuántos días del año tienen dato medido."""
    if not datos:
        return 0
    return sum(1 for d in datos.get("diario", []) if d.get("real"))


def flexibilizar(consumo_w, fraccion=0.30):
    """Contrafactual: mover al mediodía parte del consumo de la tarde-noche.

    Se usa para la palanca "ACS y depuradora al mediodía" cuando las series son
    medidas: el total no cambia, cambia la hora a la que se consume.
    """
    salida = list(consumo_w)
    for dia in range(len(salida) // 24):
        base = dia * 24
        tarde = sum(salida[base + 18:base + 24])
        mover = tarde * fraccion
        if mover <= 0:
            continue
        for h in range(18, 24):
            salida[base + h] -= salida[base + h] * fraccion
        ventana = list(range(11, 17))
        reparto = mover / len(ventana)
        for h in ventana:
            salida[base + h] += reparto
    return salida


def resumen_periodos(datos, fecha_mudanza="2026-07-01"):
    """Separa lo que es de la familia de lo que es histórico del dueño anterior."""
    if not datos:
        return None
    nuestro = {"consumo_kwh": 0.0, "produccion_kwh": 0.0, "dias": 0}
    anterior = {"consumo_kwh": 0.0, "produccion_kwh": 0.0, "dias": 0}
    for fila in datos.get("diario", []):
        if not fila.get("real"):
            continue
        destino = nuestro if fila["fecha"] >= fecha_mudanza else anterior
        destino["consumo_kwh"] += fila.get("consumo_kwh") or 0.0
        destino["produccion_kwh"] += fila.get("produccion_kwh") or 0.0
        destino["dias"] += 1
    for bloque in (nuestro, anterior):
        for clave in ("consumo_kwh", "produccion_kwh"):
            bloque[clave] = round(bloque[clave], 0)
    return {"nuestro": nuestro, "anterior": anterior, "desde": fecha_mudanza}


def mensual(datos):
    """Consumo y producción por mes, de los días medidos."""
    if not datos:
        return []
    meses = {}
    for fila in datos.get("diario", []):
        if not fila.get("real"):
            continue
        clave = fila["fecha"][:7]
        bloque = meses.setdefault(clave, {"mes": clave, "consumo": 0.0, "produccion": 0.0, "dias": 0})
        bloque["consumo"] += fila.get("consumo_kwh") or 0.0
        bloque["produccion"] += fila.get("produccion_kwh") or 0.0
        bloque["dias"] += 1
    return [meses[k] for k in sorted(meses)]
