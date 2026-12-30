"""Cliente de la API de monitorización de SolarEdge (v2).

Aviso: la v1 (la de `?api_key=...`) se apagó el 3 de noviembre de 2026. La v2
usa `https://monitoringapi.solaredge.com/v2/...` y autentica con cabecera:
`X-API-Key` (acceso de flota) o `Authorization: Bearer` (OAuth 2.0 de sitio).

Los datos que hacen falta aquí (energía horaria de la instalación) están en
`GET /v2/sites/{id}/energy?resolution=HOUR&from=...&to=...`, y la lista de
instalaciones en `GET /v2/sites`.

No se ha probado contra una cuenta real: falta la credencial. El camino
inmediato es el CSV del portal (ver `datos/LEEME.md`); esto queda listo para
cuando haya clave.

Uso:
    export SOLAREDGE_API_KEY=...
    python3 -m casa_sim solaredge --sitios
    python3 -m casa_sim solaredge --site-id 1234567 --anio 2026
"""

import datetime as _dt
import json
import os
import urllib.parse
import urllib.request

BASE = "https://monitoringapi.solaredge.com/v2"


def clave_desde_entorno():
    clave = os.environ.get("SOLAREDGE_API_KEY", "").strip()
    if not clave:
        raise RuntimeError("falta SOLAREDGE_API_KEY en el entorno")
    return clave


def _llamar(ruta, clave=None, token=None, parametros=None):
    parametros = dict(parametros or {})
    url = "%s%s" % (BASE, ruta)
    if parametros:
        url += "?" + urllib.parse.urlencode(parametros)
    peticion = urllib.request.Request(url)
    peticion.add_header("Accept", "application/json")
    if token:
        peticion.add_header("Authorization", "Bearer %s" % token)
    else:
        peticion.add_header("X-API-Key", clave or clave_desde_entorno())
    with urllib.request.urlopen(peticion, timeout=30) as respuesta:
        return json.loads(respuesta.read().decode("utf-8"))


def sitios(clave=None, token=None):
    """Lista de instalaciones visibles con la credencial."""
    datos = _llamar("/sites", clave=clave, token=token)
    return datos.get("sites", {}).get("site", datos.get("sites", []))


def _valores(datos):
    """Saca la lista de valores venga envuelta como venga."""
    for clave in ("energy", "values", "power"):
        bloque = datos.get(clave)
        if isinstance(bloque, dict) and "values" in bloque:
            return bloque["values"]
        if isinstance(bloque, list):
            return bloque
    return []


def energia_horaria(site_id, desde, hasta, clave=None, token=None):
    """Energía por hora en Wh: lista de (datetime, Wh)."""
    datos = _llamar(
        "/sites/%s/energy" % site_id,
        clave=clave, token=token,
        parametros={"resolution": "HOUR", "from": desde, "to": hasta},
    )
    salida = []
    for valor in _valores(datos):
        momento = valor.get("date") or valor.get("timestamp") or valor.get("time")
        if momento is None or valor.get("value") is None:
            continue
        for formato in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S"):
            try:
                salida.append((_dt.datetime.strptime(momento, formato), float(valor["value"])))
                break
            except ValueError:
                continue
    return salida


def perfil_horario(site_id, anio, clave=None, token=None):
    """8760 vatios medios por hora para un año natural."""
    lecturas = energia_horaria(
        site_id,
        "%d-01-01T00:00:00" % anio,
        "%d-12-31T23:59:59" % anio,
        clave=clave, token=token)
    perfil = [0.0] * 8760
    for momento, wh in lecturas:
        indice = int((momento - _dt.datetime(anio, 1, 1)).total_seconds() // 3600)
        if 0 <= indice < 8760:
            perfil[indice] = wh  # Wh en una hora = W medios
    return perfil
