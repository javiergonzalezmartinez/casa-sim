"""El gemelo: junta demanda, producción, batería y tarifa en un año horario."""

from functools import lru_cache

from . import battery, params, profiles, reales, solar, tariffs

CONFIG_POR_DEFECTO = {
    "pv_kwp": params.POTENCIA_PICO_KWP,
    "usar_reales": True,
    "bateria_kwh": 0.0,
    "tarifa": "naturgy",
    "carga_flexible": False,
    "escala_consumo": 1.0,
    "termino_potencia_eur_mes": params.TERMINO_POTENCIA_EUR_MES,
}


@lru_cache(maxsize=32)
def _demanda_sintetica(flexible, escala):
    return tuple(profiles.demanda_horaria_w(flexible=flexible, escala=escala)["total"])


@lru_cache(maxsize=16)
def _produccion_sintetica(kwp):
    return tuple(solar.produccion_horaria_w(kwp=kwp))


@lru_cache(maxsize=2)
def _reales():
    return reales.cargar()


def _series(cfg):
    """Series horarias de partida: las medidas si existen, si no las sintéticas.

    Devuelve (consumo, producción, kWp de referencia de esas series).
    """
    datos = _reales() if cfg.get("usar_reales", True) else None
    if datos:
        consumo = tuple(datos["consumo_w"])
        if cfg.get("carga_flexible"):
            consumo = tuple(reales.flexibilizar(list(consumo)))
        return consumo, tuple(datos["pv_w"]), float(datos["meta"].get("kwp_real", params.POTENCIA_PICO_KWP))
    return (_demanda_sintetica(bool(cfg.get("carga_flexible")), 1.0),
            _produccion_sintetica(float(cfg["pv_kwp"])), params.POTENCIA_PICO_KWP)


def _config(**cambios):
    cfg = dict(CONFIG_POR_DEFECTO)
    cfg.update(cambios)
    return cfg


def simular(**cambios):
    """Simula un año completo y devuelve los indicadores y la factura."""
    cfg = _config(**cambios)
    consumo_base, produccion_base, kwp_ref = _series(cfg)
    escala = float(cfg["escala_consumo"])
    demanda = [v * escala for v in consumo_base]
    factor_pv = float(cfg["pv_kwp"]) / kwp_ref if kwp_ref else 1.0
    produccion = [v * factor_pv for v in produccion_base]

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

from functools import lru_cache

from . import battery, params, precios, profiles, reales, solar, tariffs

CONFIG_POR_DEFECTO = {
    "pv_kwp": params.POTENCIA_PICO_KWP,
    "usar_reales": True,
    "bateria_kwh": 0.0,
    "tarifa": "naturgy",
    "carga_flexible": False,
    "escala_consumo": 1.0,
    "termino_potencia_eur_mes": params.TERMINO_POTENCIA_EUR_MES,
}


@lru_cache(maxsize=32)
def _demanda_sintetica(flexible, escala):
    return tuple(profiles.demanda_horaria_w(flexible=flexible, escala=escala)["total"])


@lru_cache(maxsize=16)
def _produccion_sintetica(kwp):
    return tuple(solar.produccion_horaria_w(kwp=kwp))


@lru_cache(maxsize=2)
def _reales():
    return reales.cargar()


def _series(cfg):
    """Series horarias de partida: las medidas si existen, si no las sintéticas.

    Devuelve (consumo, producción, kWp de referencia de esas series).
    """
    datos = _reales() if cfg.get("usar_reales", True) else None
    if datos:
        consumo = tuple(datos["consumo_w"])
        if cfg.get("carga_flexible"):
            consumo = tuple(reales.flexibilizar(list(consumo)))
        return consumo, tuple(datos["pv_w"]), float(datos["meta"].get("kwp_real", params.POTENCIA_PICO_KWP))
    return (_demanda_sintetica(bool(cfg.get("carga_flexible")), 1.0),
            _produccion_sintetica(float(cfg["pv_kwp"])), params.POTENCIA_PICO_KWP)


@lru_cache(maxsize=2)
def tarifa_pvpc(anio=None):
    """Tarifa PVPC con la serie real de precios del año, si está descargada."""
    anio = anio or params.ANIO_BASE
    serie = precios.serie_horaria(anio)
    if not serie:
        return None
    valores = [v for v in serie if v]
    return {
        "id": "pvpc",
        "nombre": "PVPC 2.0TD (precio real %d)" % anio,
        "precio_kwh": None,
        "precio_medio": round(sum(valores) / len(valores), 5) if valores else 0.15,
        "precios_serie": serie,
        "excedente_eur_kwh": 0.0,
        "excedente_horario": True,
        "bateria_virtual": False,
    }

from functools import lru_cache

from . import battery, params, precios, profiles, reales, solar, tariffs

CONFIG_POR_DEFECTO = {
    "pv_kwp": params.POTENCIA_PICO_KWP,
    "usar_reales": True,
    "bateria_kwh": 0.0,
    "tarifa": "naturgy",
    "carga_flexible": False,
    "escala_consumo": 1.0,
    "termino_potencia_eur_mes": params.TERMINO_POTENCIA_EUR_MES,
}


@lru_cache(maxsize=32)
def _demanda_sintetica(flexible, escala):
    return tuple(profiles.demanda_horaria_w(flexible=flexible, escala=escala)["total"])


@lru_cache(maxsize=16)
def _produccion_sintetica(kwp):
    return tuple(solar.produccion_horaria_w(kwp=kwp))


@lru_cache(maxsize=2)
def _reales():
    return reales.cargar()


def _series(cfg):
    """Series horarias de partida: las medidas si existen, si no las sintéticas.

    Devuelve (consumo, producción, kWp de referencia de esas series).
    """
    datos = _reales() if cfg.get("usar_reales", True) else None
    if datos:
        consumo = tuple(datos["consumo_w"])
        if cfg.get("carga_flexible"):
            consumo = tuple(reales.flexibilizar(list(consumo)))
        return consumo, tuple(datos["pv_w"]), float(datos["meta"].get("kwp_real", params.POTENCIA_PICO_KWP))
    return (_demanda_sintetica(bool(cfg.get("carga_flexible")), 1.0),
            _produccion_sintetica(float(cfg["pv_kwp"])), params.POTENCIA_PICO_KWP)


@lru_cache(maxsize=2)
def tarifa_pvpc(anio=None):
    """Tarifa PVPC con la serie real de precios del año, si está descargada."""
    anio = anio or params.ANIO_BASE
    serie = precios.serie_horaria(anio)
    if not serie:
        return None
    valores = [v for v in serie if v]
    return {
        "id": "pvpc",
        "nombre": "PVPC 2.0TD (precio real %d)" % anio,
        "precio_kwh": None,
        "precio_medio": round(sum(valores) / len(valores), 5) if valores else 0.15,
        "precios_serie": serie,
        "excedente_eur_kwh": 0.0,
        "excedente_horario": True,
        "bateria_virtual": False,
    }


def _config(**cambios):
    cfg = dict(CONFIG_POR_DEFECTO)
    cfg.update(cambios)
    return cfg


def simular(**cambios):
    """Simula un año completo y devuelve los indicadores y la factura."""
    cfg = _config(**cambios)
    consumo_base, produccion_base, kwp_ref = _series(cfg)
    escala = float(cfg["escala_consumo"])
    demanda = [v * escala for v in consumo_base]
    factor_pv = float(cfg["pv_kwp"]) / kwp_ref if kwp_ref else 1.0
    produccion = [v * factor_pv for v in produccion_base]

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

    tarifa = tarifa_pvpc() if cfg["tarifa"] == "pvpc" else cfg["tarifa"]
    if cfg["tarifa"] == "pvpc" and tarifa is None:
        tarifa = "naturgy"
    factura = tariffs.factura_anual(
        compra, vertido, tarifa,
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
    """El modelo sintético contra lo que mide el contador y el inversor."""
    datos = _reales()
    if datos:
        sintetico = simular(usar_reales=False)
        sintetico_mes = profiles.consumo_mensual_kwh(list(_demanda_sintetica(False, 1.0)))
        meses = {m["mes"]: m for m in reales.mensual(datos)}
        filas = []
        for indice, clave, etiqueta in ((0, "2026-01", "Consumo en enero"),
                                        (6, "2026-07", "Consumo en julio"),
                                        (11, "2026-12", "Consumo en diciembre")):
            medido = meses.get(clave)
            if not medido:
                continue
            filas.append({"dato": etiqueta, "modelo": round(sintetico_mes[indice], 0),
                          "real": round(medido["consumo"], 0), "unidad": "kWh",
                          "fuente": "Contador SolarEdge, %s" % clave,
                          "error_pct": None})
        medido_anual = sum(m["consumo"] for m in meses.values())
        filas.append({"dato": "Consumo del año", "modelo": sintetico["consumo_kwh"],
                      "real": round(medido_anual, 0), "unidad": "kWh",
                      "fuente": "Contador SolarEdge", "error_pct": None})
        medido_pv = sum(m["produccion"] for m in meses.values())
        filas.append({"dato": "Producción del año", "modelo": sintetico["produccion_kwh"],
                      "real": round(medido_pv, 0), "unidad": "kWh",
                      "fuente": "Inversor SolarEdge", "error_pct": None})
        for fila in filas:
            if fila["real"]:
                fila["error_pct"] = round(100.0 * (fila["modelo"] - fila["real"]) / fila["real"], 1)
        return filas
    base = simular(usar_reales=False)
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

    if tarifa_pvpc() is not None:
        pvpc = simular(tarifa="pvpc")
        resultados.append({
            "palanca": "Pasarse al PVPC (precio real hora a hora de 2026)",
            "ahorro_eur": round(base["coste_total_eur"] - pvpc["coste_total_eur"], 2),
            "inversion_eur": 0.0,
            "payback_anios": 0.0,
            "nota": "El PVPC paga el excedente a precio de mercado, no a 0,06 fijos.",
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
    datos_reales = _reales()
    if datos_reales:
        demanda = list(datos_reales["consumo_w"])
        demanda_flex = reales.flexibilizar(list(demanda))
        prod = list(datos_reales["pv_w"])
        kwp_ref = float(datos_reales["meta"].get("kwp_real", params.POTENCIA_PICO_KWP))
        fuente = "real"
    else:
        demanda = list(_demanda_sintetica(False, 1.0))
        demanda_flex = list(_demanda_sintetica(True, 1.0))
        prod = list(_produccion_sintetica(params.POTENCIA_PICO_KWP))
        kwp_ref = params.POTENCIA_PICO_KWP
        fuente = "sintetico"
    return {
        "meta": {
            "lugar": params.LUGAR,
            "anio": params.ANIO_BASE,
            "generado": "modelo Python, sin dependencias",
            "potencia_pico_kwp": kwp_ref,
            "fuente": fuente,
            "dias_reales": reales.dias_reales(datos_reales),
            "mudanza": params.FECHA_MUDANZA,
        },
        "periodos": reales.resumen_periodos(datos_reales),
        "mensual_real": reales.mensual(datos_reales),
        "consumo_w": [int(round(v)) for v in demanda],
        "consumo_flex_w": [int(round(v)) for v in demanda_flex],
        "pv_w_por_kwp": [round(v / kwp_ref, 1) for v in prod],
        "tarifas": dict(
            {"naturgy": params.TARIFA_NATURGY, "tou": params.TARIFA_TOU},
            **({"pvpc": tarifa_pvpc()} if tarifa_pvpc() else {})
        ),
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
