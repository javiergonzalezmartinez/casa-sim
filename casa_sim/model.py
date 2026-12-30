"""El gemelo: junta demanda, producción, batería y tarifa en un año horario."""

from functools import lru_cache

from . import battery, params, profiles, solar, tariffs

CONFIG_POR_DEFECTO = {
    "pv_kwp": params.POTENCIA_PICO_KWP,
    "bateria_kwh": 0.0,
    "tarifa": "naturgy",
    "carga_flexible": False,
    "escala_consumo": 1.0,
    "termino_potencia_eur_mes": params.TERMINO_POTENCIA_EUR_MES,
}


@lru_cache(maxsize=32)
def _demanda(flexible, escala):
    return tuple(profiles.demanda_horaria_w(flexible=flexible, escala=escala)["total"])


@lru_cache(maxsize=16)
def _produccion(kwp):
    return tuple(solar.produccion_horaria_w(kwp=kwp))


def _config(**cambios):
    cfg = dict(CONFIG_POR_DEFECTO)
    cfg.update(cambios)
    return cfg


def simular(**cambios):
    """Simula un año completo y devuelve los indicadores y la factura."""
    cfg = _config(**cambios)
    demanda = _demanda(bool(cfg["carga_flexible"]), float(cfg["escala_consumo"]))
    produccion = _produccion(float(cfg["pv_kwp"]))

    if cfg["bateria_kwh"] > 0:
        compra, vertido, socs, ciclada = battery.despachar(
            produccion, demanda, capacidad_kwh=float(cfg["bateria_kwh"]))
    else:
        compra = [max(0.0, demanda[i] - produccion[i]) for i in range(params.HORAS_ANO)]
        vertido = [max(0.0, produccion[i] - demanda[i]) for i in range(params.HORAS_ANO)]
        socs = [0.0] * params.HORAS_ANO
        ciclada = 0.0

    consumo_kwh = sum(demanda) / 1000.0
    produccion_kwh = sum(produccion) / 1000.0
    compra_kwh = sum(compra) / 1000.0
    vertido_kwh = sum(vertido) / 1000.0
    autoconsumo_kwh = consumo_kwh - compra_kwh

    factura = tariffs.factura_anual(
        compra, vertido, cfg["tarifa"],
        termino_potencia_eur_mes=cfg["termino_potencia_eur_mes"])

    return {
        "config": cfg,
        "consumo_kwh": round(consumo_kwh, 1),
        "produccion_kwh": round(produccion_kwh, 1),
        "autoconsumo_kwh": round(autoconsumo_kwh, 1),
        "vertido_kwh": round(vertido_kwh, 1),
        "compra_kwh": round(compra_kwh, 1),
        "cobertura_pct": round(100.0 * autoconsumo_kwh / consumo_kwh, 1) if consumo_kwh else 0.0,
        "autoconsumo_pct": round(100.0 * autoconsumo_kwh / produccion_kwh, 1) if produccion_kwh else 0.0,
        "pico_kw": round(max(demanda) / 1000.0, 2),
        "bateria_ciclos": battery.ciclos_equivalentes(ciclada, float(cfg["bateria_kwh"])),
        "bateria_ciclada_kwh": round(ciclada, 1),
        "factura": factura,
        "coste_total_eur": factura["total_eur"],
    }


def validacion():
    """Compara el modelo con los cuatro datos reales que tenemos de la casa."""
    base = simular()
    mensual = profiles.consumo_mensual_kwh(list(_demanda(False, 1.0)))
    produccion = solar.produccion_mensual_kwh(list(_produccion(params.POTENCIA_PICO_KWP)))
    # Vertido de julio sin batería.
    demanda = _demanda(False, 1.0)
    prod = _produccion(params.POTENCIA_PICO_KWP)
    vertido_julio = 0.0
    indice = sum(params.DIAS_MES[:6]) * 24
    for h in range(indice, indice + 31 * 24):
        vertido_julio += max(0.0, prod[h] - demanda[h]) / 1000.0

    filas = [
        {"dato": "Consumo en enero", "modelo": round(mensual[0], 0), "real": 1250.0,
         "unidad": "kWh", "fuente": "Facturas Naturgy, invierno"},
        {"dato": "Consumo en julio", "modelo": round(mensual[6], 0), "real": 220.0,
         "unidad": "kWh", "fuente": "Facturas Naturgy, verano"},
        {"dato": "Vertido en julio", "modelo": round(vertido_julio, 0), "real": 1000.0,
         "unidad": "kWh", "fuente": "Portal SolarEdge"},
        {"dato": "Producción anual", "modelo": round(base["produccion_kwh"], 0), "real": None,
         "unidad": "kWh", "fuente": "Pendiente de los datos de SolarEdge"},
        {"dato": "Pico de demanda", "modelo": base["pico_kw"], "real": 5.4,
         "unidad": "kW", "fuente": "Captura del inversor, 12/09/2026"},
    ]
    for fila in filas:
        if fila["real"]:
            fila["error_pct"] = round(100.0 * (fila["modelo"] - fila["real"]) / fila["real"], 1)
        else:
            fila["error_pct"] = None
    return filas


def palancas():
    """Qué se puede hacer y cuánto ahorra al año. Ordenado por ahorro."""
    base = simular()
    resultados = []

    flexible = simular(carga_flexible=True)
    resultados.append({
        "palanca": "Mover el agua caliente y la depuradora a las horas de sol",
        "ahorro_eur": round(base["coste_total_eur"] - flexible["coste_total_eur"], 2),
        "inversion_eur": 0.0,
        "payback_anios": 0.0,
        "nota": "Gratis: sólo cambia el horario del termo y de la bomba.",
    })

    tou = simular(tarifa="tou")
    resultados.append({
        "palanca": "Cambiar a discriminación horaria (2.0TD de ejemplo)",
        "ahorro_eur": round(base["coste_total_eur"] - tou["coste_total_eur"], 2),
        "inversion_eur": 0.0,
        "payback_anios": 0.0,
        "nota": "Un ahorro negativo es un sobrecoste: la calefacción cae en punta.",
    })

    menos = simular(escala_consumo=0.9)
    resultados.append({
        "palanca": "Gastar un 10 % menos (hábitos y aislamiento)",
        "ahorro_eur": round(base["coste_total_eur"] - menos["coste_total_eur"], 2),
        "inversion_eur": 0.0,
        "payback_anios": 0.0,
        "nota": "Sin obra: apagar, bajar consigna, cerrar persianas de noche.",
    })

    for kwh in (5.0, 10.0):
        con = simular(bateria_kwh=kwh)
        inversion = kwh * params.BATERIA_PRECIO_EUR_KWH
        ahorro = base["coste_total_eur"] - con["coste_total_eur"]
        resultados.append({
            "palanca": "Batería física de %d kWh" % int(kwh),
            "ahorro_eur": round(ahorro, 2),
            "inversion_eur": round(inversion, 0),
            "payback_anios": round(inversion / ahorro, 1) if ahorro > 0.5 else None,
            "nota": "Con la batería virtual gratis, cada kWh guardado ahorra poco.",
        })

    ampliado = simular(pv_kwp=params.POTENCIA_PICO_KWP + 2.0)
    inversion = 2.0 * params.AMPLIACION_PV_EUR_KWP
    ahorro = base["coste_total_eur"] - ampliado["coste_total_eur"]
    resultados.append({
        "palanca": "Ampliar 2 kWp de placas",
        "ahorro_eur": round(ahorro, 2),
        "inversion_eur": round(inversion, 0),
        "payback_anios": round(inversion / ahorro, 1) if ahorro > 0.5 else None,
        "nota": "Sólo compensa si el excedente se aprovecha o se paga mejor.",
    })

    resultados.sort(key=lambda r: -r["ahorro_eur"])
    return resultados


def datos_demo():
    """Todo lo que necesita la web: series horarias, tarifas y resultados."""
    base = simular()
    demanda = list(_demanda(False, 1.0))
    demanda_flex = list(_demanda(True, 1.0))
    prod = list(_produccion(params.POTENCIA_PICO_KWP))
    return {
        "meta": {
            "lugar": params.LUGAR,
            "anio": params.ANIO_BASE,
            "generado": "modelo Python, sin dependencias",
            "potencia_pico_kwp": params.POTENCIA_PICO_KWP,
        },
        "consumo_w": [int(round(v)) for v in demanda],
        "consumo_flex_w": [int(round(v)) for v in demanda_flex],
        "pv_w_por_kwp": [round(v / params.POTENCIA_PICO_KWP, 1) for v in prod],
        "tarifas": {
            "naturgy": params.TARIFA_NATURGY,
            "tou": params.TARIFA_TOU,
        },
        "validacion": validacion(),
        "palancas": palancas(),
        "kpis_base": {
            "consumo_kwh": base["consumo_kwh"],
            "produccion_kwh": base["produccion_kwh"],
            "autoconsumo_kwh": base["autoconsumo_kwh"],
            "vertido_kwh": base["vertido_kwh"],
            "compra_kwh": base["compra_kwh"],
            "cobertura_pct": base["cobertura_pct"],
            "coste_energia_eur": base["factura"]["energia_eur"],
            "coste_total_eur": base["coste_total_eur"],
            "saldo_final_eur": base["factura"]["saldo_final_eur"],
        },
        "fuentes": [{"concepto": c, "valor": v, "tipo": t, "fuente": f}
                    for c, v, t, f in params.FUENTES],
    }
