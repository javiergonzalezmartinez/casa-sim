"""Perfil de consumo horario de la casa.

La casa tiene tres cargas que mandan: la aerotermia (calefacción en invierno),
el agua caliente (todo el año) y la depuradora de la piscina (primavera a
otoño). Encima va la carga base doméstica.

El modelo es físico en la forma (grados-día para la calefacción, COP variable,
horarios de ducha y de bomba) y se calibra con dos datos reales: ~220 kWh en
un mes de verano y ~1.250 kWh en uno de invierno.
"""

import math

from . import params

# Días del año (0-364) que son festivo nacional.
_DIAS_FESTIVOS = frozenset(sum(params.DIAS_MES[:mes - 1]) + dia - 1
                           for mes, dia in params.FESTIVOS_VALLE)

# Horario de la calefacción: arranque de mañana, tarde-noche fuerte, noche baja.
PESOS_CALEFACCION = [0.45, 0.45, 0.45, 0.45, 0.45, 0.55,
                     0.85, 1.00, 0.95, 0.75, 0.60, 0.55,
                     0.55, 0.55, 0.55, 0.60, 0.75, 0.95,
                     1.20, 1.30, 1.30, 1.20, 0.95, 0.65]


def dia_de_la_semana(hora_del_ano):
    """0 = lunes ... 6 = domingo. El 1 de enero de 2026 fue jueves."""
    dia = hora_del_ano // 24
    return (3 + dia) % 7


def es_valle_todo_el_dia(hora_del_ano):
    """Fines de semana y festivos nacionales de fecha fija."""
    return dia_de_la_semana(hora_del_ano) >= 5 or hora_del_ano // 24 in _DIAS_FESTIVOS


def _mes_del_dia(dia):
    acumulado = 0
    for mes, dias in enumerate(params.DIAS_MES):
        if dia < acumulado + dias:
            return mes
        acumulado += dias
    return 11


def temperaturas_horarias():
    """Temperatura exterior hora a hora (grados)."""
    temps = []
    for mes, dias in enumerate(params.DIAS_MES):
        media = params.TEMP_MEDIA_MENSUAL[mes]
        amplitud = params.AMPLITUD_DIARIA[mes]
        for dia in range(dias):
            # Variación día a día suave, determinista.
            desvio = 1.8 * math.sin(2.0 * math.pi * (dia * 1.7 + mes * 3.1) / 29.0)
            for hora in range(24):
                ciclo = amplitud * math.cos(2.0 * math.pi * (hora - 15.0) / 24.0)
                temps.append(media + desvio + ciclo)
    return temps


def _reparto(dia, pesos, perfil_semana, perfil_finde):
    finde = dia_de_la_semana(dia * 24) >= 5
    perfil = perfil_finde if finde else perfil_semana
    total = sum(perfil)
    return [pesos[h] * perfil[h] / total for h in range(24)]


def demanda_horaria_w(flexible=False, escala=1.0):
    """Demanda eléctrica hora a hora (W) de toda la casa.

    ``flexible=True`` mueve el agua caliente y la depuradora a las horas de
    sol, que es la palanca gratis del informe.
    """
    temps = temperaturas_horarias()
    base_w = [0.0] * params.HORAS_ANO
    cocina_w = [0.0] * params.HORAS_ANO
    acs_w = [0.0] * params.HORAS_ANO
    calef_w = [0.0] * params.HORAS_ANO
    piscina_w = [0.0] * params.HORAS_ANO

    indice = 0
    for mes, dias in enumerate(params.DIAS_MES):
        for dia in range(dias):
            dia_ano = indice // 24
            temps_dia = temps[indice:indice + 24]
            temp_media = sum(temps_dia) / 24.0

            # Carga base del día, algo mayor el fin de semana.
            finde = dia_de_la_semana(dia_ano * 24) >= 5
            perfil = params.PERFIL_BASE_FINDE if finde else params.PERFIL_BASE
            escala_base = 1.08 if finde else 1.0
            for h in range(24):
                base_w[indice + h] = params.CONSUMO_BASE_KWH_DIA * escala_base * perfil[h] * 1000.0

            # Cocina: horno y vitro a la hora de comer y de cenar.
            cocina_dia = params.COCINA_KWH_DIA_FINDE if finde else params.COCINA_KWH_DIA
            perfil_cocina = params.PERFIL_COCINA_FINDE if finde else params.PERFIL_COCINA
            for h in range(24):
                cocina_w[indice + h] = cocina_dia * 1000.0 * perfil_cocina[h]

            # Agua caliente: más fría el agua en invierno, más consumo.
            acs_dia = params.ACS_KWH_DIA * (1.0 + 0.16 * max(0.0, (18.0 - temp_media) / 10.0))
            if flexible:
                pesos_acs = params.PERFIL_ACS_SOL
            else:
                pesos_acs = params.PERFIL_ACS
            total_pesos = sum(pesos_acs)
            for h in range(24):
                acs_w[indice + h] = acs_dia * 1000.0 * pesos_acs[h] / total_pesos

            # Calefacción por grados-día, con COP según temperatura exterior.
            grados_dia = max(0.0, params.TEMP_BASE_CALEFACCION - temp_media)
            calor_kwh = grados_dia * params.PERDIDA_TERMICA_KW_K * 24.0
            if calor_kwh > 0:
                cop_medio = sum(_cop(t) for t in temps_dia) / 24.0
                electrico_kwh = calor_kwh / cop_medio
                suma = sum(PESOS_CALEFACCION)
                for h in range(24):
                    calef_w[indice + h] = electrico_kwh * 1000.0 * PESOS_CALEFACCION[h] / suma

            # Depuradora: sólo en temporada, a mediodía.
            if (mes + 1) in params.DEPURADORA_MESES:
                inicio = 12 if flexible else 11
                for h in range(inicio, inicio + params.DEPURADORA_HORAS_DIA):
                    if h < 24:
                        piscina_w[indice + h] = params.DEPURADORA_KW * 1000.0

            indice += 24

    total = [round((base_w[i] + cocina_w[i] + acs_w[i] + calef_w[i] + piscina_w[i]) * escala, 1)
             for i in range(params.HORAS_ANO)]
    return {
        "base": base_w,
        "cocina": cocina_w,
        "acs": acs_w,
        "calefaccion": calef_w,
        "piscina": piscina_w,
        "total": total,
    }


def _cop(temp_exterior):
    """COP de la aerotermia en calefacción según temperatura exterior.

    Ajuste lineal sobre el punto de diseño habitual de una bomba aire-agua:
    ~3,0 a 7 grados, ~2,3 a 0 grados, ~3,7 a 14 grados.
    """
    return max(1.9, min(4.5, 3.0 + 0.10 * (temp_exterior - 7.0)))


def consumo_mensual_kwh(demanda_w):
    salida = []
    indice = 0
    for dias in params.DIAS_MES:
        salida.append(round(sum(demanda_w[indice:indice + dias * 24]) / 1000.0, 1))
        indice += dias * 24
    return salida


def pico_kw(demanda_w):
    return round(max(demanda_w) / 1000.0, 2)
