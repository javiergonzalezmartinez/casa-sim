"""Datos reales de la instalación, cuando están descargados.

`herramientas/sincronizar.py` baja los totales diarios a `datos/diario_<año>.json`
y `construir` los reparte por horas en `datos/reales.json`, que es lo que lee el
modelo. También se puede rehacer sin red: `python3 -m casa_sim reconstruir`.
Si `reales.json` no existe, el modelo usa los perfiles sintéticos y la web lo dice.
"""

import datetime as _dt
import json
import os

from . import params, profiles, solar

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


def _relleno(valores, vecinos=5):
    """Rellena los huecos con la media de los días medidos más cercanos.

    Coge hasta cinco por delante y cinco por detrás. Antes se usaba el perfil
    sintético, que se queda un 40 % corto y metía días demasiado baratos.
    """
    con_dato = [i for i, v in enumerate(valores) if v is not None]
    if not con_dato:
        raise ValueError("no hay ningún día medido")
    salida = list(valores)
    for i, v in enumerate(valores):
        if v is None:
            cerca = [j for j in con_dato if j < i][-vecinos:] + [j for j in con_dato if j > i][:vecinos]
            salida[i] = sum(valores[j] for j in cerca) / len(cerca)
    return salida


def _repartir(totales_kwh, forma_w):
    """Reparte cada total diario con la forma horaria del modelo."""
    salida = []
    for dia, total in enumerate(totales_kwh):
        forma = forma_w[dia * 24:dia * 24 + 24]
        k = total * 1000.0 / sum(forma)
        salida.extend(int(round(v * k)) for v in forma)
    return salida


def construir(diario, descargado, anio=None):
    """Monta el contenido de `reales.json` desde los totales diarios.

    ``diario`` es {"consumo_kwh": {fecha: kWh}, "produccion_kwh": {...}} y
    ``descargado`` la fecha y hora ISO de la descarga: ese día está a medias y
    no se cuenta como medido.
    """
    anio = params.ANIO_BASE if anio is None else anio
    fechas = [(_dt.date(anio, 1, 1) + _dt.timedelta(days=d)).isoformat() for d in range(365)]

    def medidos(clave):
        return [diario[clave].get(f) if f < descargado[:10] else None for f in fechas]

    consumo, produccion = medidos("consumo_kwh"), medidos("produccion_kwh")
    filas = [{"fecha": f, "consumo_kwh": c, "produccion_kwh": p,
              "real": c is not None and p is not None}
             for f, c, p in zip(fechas, consumo, produccion)]
    return {
        "meta": {
            "fuente": "SolarEdge v2, sitio 1778147",
            "descargado": descargado,
            "anio": anio,
            "kwp_real": params.POTENCIA_PICO_KWP,
            "dias_reales": sum(1 for f in filas if f["real"]),
            "nota": "Consumo y producción diarios medidos por el contador y el inversor. "
                    "El reparto dentro del día es una forma modelada, no medida. Los días "
                    "sin dato llevan la media de los días medidos más cercanos.",
        },
        "diario": filas,
        "consumo_w": _repartir(_relleno(consumo), profiles.demanda_horaria_w()["total"]),
        "pv_w": _repartir(_relleno(produccion), solar.produccion_horaria_w()),
    }


def guardar(datos, ruta=None):
    ruta = ruta or RUTA_POR_DEFECTO
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False)
    return ruta


def reconstruir(ruta_diario=None, ruta=None):
    """Rehace `reales.json` con los totales ya descargados, sin tocar la red."""
    ruta = ruta or RUTA_POR_DEFECTO
    ruta_diario = ruta_diario or os.path.join(os.path.dirname(ruta), "diario_%d.json" % params.ANIO_BASE)
    with open(ruta_diario, encoding="utf-8") as f:
        diario = json.load(f)
    return guardar(construir(diario, diario["descargado"]), ruta)


def flexibilizar(consumo_w):
    """Contrafactual: calentar el agua a mediodía en vez de tras las duchas.

    Quita de cada hora el agua caliente que estima el modelo (1,7-2,1 kWh/día,
    sin inflarla con el factor del día) y la pone de 12 a 17 h. El total no
    cambia. La depuradora no se mueve: el modelo ya la tiene a mediodía.
    """
    acs = profiles.demanda_horaria_w()["acs"]
    salida = [float(v) for v in consumo_w]
    for base in range(0, len(salida), 24):
        movido = 0.0
        for h in range(base, base + 24):
            quita = min(salida[h], acs[h])
            salida[h] -= quita
            movido += quita
        for h, peso in enumerate(params.PERFIL_ACS_SOL):
            salida[base + h] += movido * peso
    return salida


def resumen_periodos(datos, fecha_mudanza=params.FECHA_MUDANZA):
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
