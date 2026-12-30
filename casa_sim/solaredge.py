"""Importador de datos reales de SolarEdge.

El portal de monitorización deja exportar un CSV con una columna de fecha y
otra de potencia (W) o energía (kWh). Este módulo lo convierte en las series
horarias que usa el modelo, para sustituir el perfil sintético cuando Javi
tenga el acceso conectado.

Es tolerante a propósito: busca la columna de tiempo y la de potencia por su
nombre, acepta separador `,` o `;` y fechas ISO o al estilo español.
"""

import csv
import datetime as _dt
import io

FORMATOS_FECHA = (
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d %H:%M",
    "%d/%m/%Y %H:%M",
    "%d/%m/%Y %H:%M:%S",
    "%m/%d/%Y %H:%M",
)


def _parsear_fecha(texto):
    texto = texto.strip()
    for formato in FORMATOS_FECHA:
        try:
            return _dt.datetime.strptime(texto, formato)
        except ValueError:
            continue
    return None


def _numero(texto):
    """Acepta 4.200,5 y 4200.5 y 1,5 indistintamente."""
    limpio = texto.strip().replace(" ", "").replace("\u00a0", "")
    if "," in limpio and "." in limpio:
        limpio = limpio.replace(".", "").replace(",", ".")
    elif "," in limpio:
        limpio = limpio.replace(",", ".")
    return float(limpio)


def _separador(texto):
    primera = texto.splitlines()[0] if texto else ""
    return ";" if primera.count(";") > primera.count(",") else ","


def _columnas(cabecera):
    tiempo = potencia = energia = None
    for i, nombre in enumerate(cabecera):
        limpio = nombre.strip().lower()
        if tiempo is None and ("date" in limpio or "fecha" in limpio or "time" in limpio):
            tiempo = i
        elif potencia is None and "power" in limpio:
            potencia = i
        elif energia is None and ("energy" in limpio or "energía" in limpio or "energia" in limpio):
            energia = i
    return tiempo, potencia, energia


def leer_csv(texto, columna=None):
    """Devuelve una lista de (datetime, vatios).

    ``columna`` fuerza 'power' o 'energy' si el CSV trae las dos.
    """
    separador = _separador(texto)
    filas = list(csv.reader(io.StringIO(texto), delimiter=separador))
    if not filas:
        return []
    # Algunos exports llevan dos líneas de cabecera.
    inicio = 0
    for i, fila in enumerate(filas[:5]):
        if any(_parsear_fecha(c) for c in fila):
            inicio = i
            break
        inicio = i + 1
    cabecera = filas[max(0, inicio - 1)]
    idx_t, idx_p, idx_e = _columnas(cabecera)
    if idx_t is None:
        raise ValueError("no encuentro la columna de fecha en el CSV")
    indice = idx_p if (columna != "energy" and idx_p is not None) else idx_e
    if indice is None:
        raise ValueError("no encuentro la columna de potencia ni de energía en el CSV")

    salida = []
    for fila in filas[inicio:]:
        if len(fila) <= max(idx_t, indice):
            continue
        momento = _parsear_fecha(fila[idx_t])
        if momento is None:
            continue
        crudo = fila[indice].strip()
        if not crudo:
            continue
        try:
            valor = _numero(crudo)
        except ValueError:
            continue
        if indice == idx_e and columna != "power":
            valor *= 1000.0  # kWh -> Wh, y luego a potencia media de la hora
        salida.append((momento, valor))
    return salida


def perfil_horario(lecturas, anio=None):
    """Media de potencia por hora del año (lista de 8760 W, 0 si no hay dato)."""
    if not lecturas:
        return [0.0] * 8760
    anio = anio or lecturas[0][0].year
    acumulado = [0.0] * 8760
    cuentas = [0] * 8760
    for momento, vatios in lecturas:
        if momento.year != anio:
            continue
        inicio = _dt.datetime(anio, 1, 1)
        indice = int((momento - inicio).total_seconds() // 3600)
        if 0 <= indice < 8760:
            acumulado[indice] += vatios
            cuentas[indice] += 1
    return [acumulado[i] / cuentas[i] if cuentas[i] else 0.0 for i in range(8760)]
