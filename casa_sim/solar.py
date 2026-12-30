"""Producción solar horaria a partir de la geometría del sol.

No usa datos de satélite: calcula la posición del sol para la latitud de la
casa, la irradiancia de cielo claro sobre el plano de las placas y después
escala cada mes para que el total coincida con el rendimiento calibrado en
``params.RENDIMIENTO_MENSUAL_KWH_KWP``. Así la forma horaria y el reparto
estacional son físicos, y el nivel lo fija lo que se ve en el portal.
"""

import datetime as _dt
import math
import random

from . import params

GSC = 1367.0  # constante solar, W/m2


def _dia_del_ano(hora_del_ano):
    """Devuelve (mes, dia del mes, hora) para un índice 0..8759."""
    resto = hora_del_ano
    for i, dias in enumerate(params.DIAS_MES):
        if resto < dias * 24:
            return i, int(resto // 24) + 1, int(resto % 24)
        resto -= dias * 24
    return 11, 31, 23


def _declinacion(dia_ano):
    """Declinación solar en grados (Cooper)."""
    return 23.45 * math.sin(math.radians(360.0 * (284 + dia_ano) / 365.0))


def _ecuacion_del_tiempo_min(dia_ano):
    """Minutos que el sol va adelantado o atrasado respecto al reloj medio."""
    b = 2.0 * math.pi * (dia_ano - 81) / 364.0
    return 9.87 * math.sin(2 * b) - 7.53 * math.cos(b) - 1.5 * math.sin(b)


def _ultimo_domingo(anio, mes):
    dia = _dt.date(anio, mes, 31)
    return dia - _dt.timedelta(days=(dia.weekday() + 1) % 7)


def es_horario_de_verano(dia_ano, anio=None):
    """True entre el último domingo de marzo y el último de octubre."""
    anio = params.ANIO_BASE if anio is None else anio
    fecha = _dt.date(anio, 1, 1) + _dt.timedelta(days=dia_ano - 1)
    return _ultimo_domingo(anio, 3) <= fecha < _ultimo_domingo(anio, 10)


def hora_solar(dia_ano, hora_reloj):
    """Pasa de la hora del reloj de casa a la hora solar.

    España va con la hora de Berlín y Talavera está 4,83° al oeste de
    Greenwich: el sol pasa por lo más alto hacia las 13:20 en invierno y las
    14:20 en verano, no a las 12:00. El consumo va en hora de reloj, así que
    la producción tiene que ir en la misma.
    """
    utc = hora_reloj - (2.0 if es_horario_de_verano(dia_ano) else 1.0)
    return utc + params.LONGITUD / 15.0 + _ecuacion_del_tiempo_min(dia_ano) / 60.0


def _excentricidad(dia_ano):
    b = 2.0 * math.pi * (dia_ano - 1) / 365.0
    return (1.000110 + 0.034221 * math.cos(b) + 0.001280 * math.sin(b)
            + 0.000719 * math.cos(2 * b) + 0.000077 * math.sin(2 * b))


def irradiancia_poa(declinacion, hora_solar, inclinacion, azimut):
    """Irradiancia de cielo claro sobre el plano inclinado, W/m2.

    Devuelve (poa, ghi). Modelo sencillo: Haurwitz para la global horizontal
    y Erbs para la fracción difusa. Es suficiente para un gemelo digital
    doméstico y no depende de librerías externas.
    """
    lat = math.radians(params.LATITUD)
    dec = math.radians(declinacion)
    omega = math.radians(15.0 * (hora_solar - 12.0))

    cos_cenital = (math.sin(lat) * math.sin(dec)
                   + math.cos(lat) * math.cos(dec) * math.cos(omega))
    if cos_cenital <= 0.02:
        return 0.0, 0.0

    # Altura y acimut del sol.
    altura = math.asin(min(1.0, cos_cenital))
    cos_altura = math.cos(altura)
    if cos_altura < 1e-6:
        return 0.0, 0.0
    sin_acimut = math.cos(dec) * math.sin(omega) / cos_altura
    sin_acimut = max(-1.0, min(1.0, sin_acimut))
    acimut_sol = math.asin(sin_acimut)
    # En verano el sol sale y se pone al norte de la línea este-oeste: ahí el
    # arcoseno da el ángulo reflejado y hay que devolverlo a su cuadrante.
    if math.sin(altura) * math.sin(lat) < math.sin(dec):
        acimut_sol = math.pi - acimut_sol

    # Irradiancia global horizontal de cielo claro.
    ghi = 1098.0 * cos_cenital * math.exp(-0.059 / cos_cenital)

    # Fracción difusa (Erbs).
    ghi_extraterrestre = GSC * _excentricidad(1) * cos_cenital
    kt = ghi / ghi_extraterrestre if ghi_extraterrestre > 0 else 0.0
    if kt <= 0.22:
        kd = 1.0 - 0.09 * kt
    elif kt <= 0.80:
        kd = (0.9511 - 0.1604 * kt + 4.388 * kt ** 2
              - 16.638 * kt ** 3 + 12.336 * kt ** 4)
    else:
        kd = 0.165
    difusa = kd * ghi
    directa_normal = (ghi - difusa) / cos_cenital

    # Incidencia sobre el plano.
    beta = math.radians(inclinacion)
    gamma = math.radians(azimut)
    cos_incidencia = (math.cos(altura) * math.cos(acimut_sol - gamma) * math.sin(beta)
                      + math.sin(altura) * math.cos(beta))
    cos_incidencia = max(0.0, cos_incidencia)

    poa = (directa_normal * cos_incidencia
           + difusa * (1.0 + math.cos(beta)) / 2.0
           + ghi * params.ALBEDO * (1.0 - math.cos(beta)) / 2.0)
    return max(0.0, poa), ghi


def _factores_nube(semilla=20260101):
    """Factor diario de nubosidad, con media 1 en cada mes.

    Determinista (semilla fija) para que el año simulado sea reproducible.
    """
    azar = random.Random(semilla)
    factores = []
    for mes, dias in enumerate(params.DIAS_MES):
        mes_factores = []
        for _ in range(dias):
            f = 1.0 + 0.34 * azar.gauss(0.0, 1.0)
            mes_factores.append(max(0.12, min(1.30, f)))
        media = sum(mes_factores) / len(mes_factores)
        factores.extend([f / media for f in mes_factores])
    return factores


def produccion_horaria_w(kwp=None, inclinacion=None, azimut=None):
    """Potencia AC hora a hora (W) para todo el año.

    Devuelve una lista de 8760 valores en vatios.
    """
    kwp = params.POTENCIA_PICO_KWP if kwp is None else kwp
    inclinacion = params.INCLINACION_GRADOS if inclinacion is None else inclinacion
    azimut = params.AZIMUT_GRADOS if azimut is None else azimut

    nubes = _factores_nube()
    poa = []
    dia_ano = 0
    for h in range(params.HORAS_ANO):
        mes, dia, hora = _dia_del_ano(h)
        dia_ano = sum(params.DIAS_MES[:mes]) + dia
        dec = _declinacion(dia_ano)
        # Cuatro puntos por hora para que el orto y el ocaso no den saltos.
        p = sum(irradiancia_poa(dec, hora_solar(dia_ano, hora + q), inclinacion, azimut)[0]
                for q in (0.125, 0.375, 0.625, 0.875)) / 4.0
        poa.append(p * nubes[sum(params.DIAS_MES[:mes]) + dia - 1])

    # Escalado mensual: kWh/kWp del mes = suma(POA)/1000 * k_mes
    produccion = []
    indice = 0
    for mes, dias in enumerate(params.DIAS_MES):
        bloque = poa[indice:indice + dias * 24]
        objetivo = params.RENDIMIENTO_MENSUAL_KWH_KWP[mes]
        bruto = sum(bloque) / 1000.0  # kWh/m2 equivalentes del mes
        k = (objetivo / bruto) if bruto > 0 else 0.0
        for p in bloque:
            w = p * k * kwp  # W AC por kWp instalado
            produccion.append(min(w, kwp * 1000.0))  # recorte del inversor
        indice += dias * 24
    return produccion


def produccion_mensual_kwh(produccion_w):
    """Agrupa la producción horaria en kWh por mes."""
    salida = []
    indice = 0
    for dias in params.DIAS_MES:
        salida.append(round(sum(produccion_w[indice:indice + dias * 24]) / 1000.0, 1))
        indice += dias * 24
    return salida
