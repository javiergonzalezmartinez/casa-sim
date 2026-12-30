"""El gemelo: junta demanda, producción, batería y tarifa en un año horario."""

from functools import lru_cache

from . import battery, params, precios, profiles, reales, solar, tariffs

CONFIG_POR_DEFECTO = {
    "pv_kwp": params.POTENCIA_PICO_KWP,
    "usar_reales": True,
    "bateria_kwh": 0.0,
    "tarifa": "naturgy",
    "carga_flexible": False,
    "escala_consumo": 1.0,
    "potencia_kw": params.POTENCIA_CONTRATADA_KW,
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


def _media(serie):
    valores = [v for v in serie if v is not None]
    return round(sum(valores) / len(valores), 5)


@lru_cache(maxsize=1)
def tarifa_pvpc():
    """Tarifa PVPC con los precios reales del año, o None si no están bajados.

    El excedente se paga a precio de mercado, no a precio PVPC: si no está
    descargada esa serie, se estima a partir del propio PVPC.
    """
    pvpc = precios.serie_horaria(params.ANIO_BASE)
    if pvpc is None:
        return None
    mercado = precios.serie_mercado(params.ANIO_BASE)
    estimado = mercado is None
    if estimado:
        mercado = precios.estimar_mercado(pvpc, [tariffs.periodo(h) for h in range(params.HORAS_ANO)])
    return {
        "id": "pvpc",
        "nombre": "PVPC 2.0TD (precio real %d)" % params.ANIO_BASE,
        "precio_kwh": None,
        "precios_horarios": None,
        "precio_medio": _media(pvpc),
        "precios_serie": pvpc,
        "excedente_eur_kwh": _media(mercado),
        "excedente_serie": mercado,
        "excedente_estimado": estimado,
        "bateria_virtual": False,
    }


def _con_error(filas):
    for fila in filas:
        fila["error_pct"] = (round(100.0 * (fila["modelo"] - fila["real"]) / fila["real"], 1)
                             if fila["real"] else None)
    return filas


def _config(**cambios):
    desconocidos = set(cambios) - set(CONFIG_POR_DEFECTO)
    if desconocidos:
        raise TypeError("parámetros desconocidos: %s" % ", ".join(sorted(desconocidos)))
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
        compra, vertido, _, descargada = battery.despachar(
            produccion, demanda, capacidad_kwh=float(cfg["bateria_kwh"]))
    else:
        compra = [max(0.0, demanda[i] - produccion[i]) for i in range(params.HORAS_ANO)]
        vertido = [max(0.0, produccion[i] - demanda[i]) for i in range(params.HORAS_ANO)]
        descargada = 0.0

    consumo_kwh = sum(demanda) / 1000.0
    produccion_kwh = sum(produccion) / 1000.0
    compra_kwh = sum(compra) / 1000.0
    vertido_kwh = sum(vertido) / 1000.0
    autoconsumo_kwh = consumo_kwh - compra_kwh

    tarifa = cfg["tarifa"]
    if tarifa == "pvpc":
        tarifa = tarifa_pvpc()
        if tarifa is None:
            raise RuntimeError("faltan los precios del PVPC: ejecuta `python3 -m casa_sim precios`")
    factura = tariffs.factura_anual(
        compra, vertido, tarifa,
        termino_potencia_eur_mes=float(cfg["potencia_kw"]) * params.TERMINO_POTENCIA_EUR_KW_MES)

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
        "bateria_ciclos": battery.ciclos_equivalentes(descargada, float(cfg["bateria_kwh"])),
        "bateria_descargada_kwh": round(descargada, 1),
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
        return _con_error(filas)
    sintetico = simular(usar_reales=False)
    mensual = profiles.consumo_mensual_kwh(_demanda_sintetica(False, 1.0))
    julio = sintetico["factura"]["por_mes"][6]
    filas = [
        {"dato": "Consumo en enero", "modelo": round(mensual[0], 0), "real": 1250.0,
         "unidad": "kWh", "fuente": "Facturas Naturgy, invierno"},
        {"dato": "Consumo en julio", "modelo": round(mensual[6], 0), "real": 220.0,
         "unidad": "kWh", "fuente": "Facturas Naturgy, verano"},
        {"dato": "Vertido en julio", "modelo": round(julio["vertido_kwh"], 0), "real": 1000.0,
         "unidad": "kWh", "fuente": "Portal SolarEdge"},
        {"dato": "Producción anual", "modelo": round(sintetico["produccion_kwh"], 0), "real": None,
         "unidad": "kWh", "fuente": "Pendiente de los datos de SolarEdge"},
        {"dato": "Pico de demanda", "modelo": sintetico["pico_kw"], "real": 5.4,
         "unidad": "kW", "fuente": "Captura del inversor, 12/09/2026"},
    ]
    return _con_error(filas)


def validacion_reparto():
    """Lo único que contrasta el reparto por horas: lo que cruza el contador.

    Los totales diarios son medidos, así que compararlos consigo mismos no dice
    nada. Cuánto se compra y cuánto se vierte sí depende de a qué hora se gasta.
    """
    if not _reales():
        return []
    julio = simular()["factura"]["por_mes"][6]
    return _con_error([
        {"dato": "Compra a la red en julio", "modelo": round(julio["compra_kwh"], 0), "real": 220.0,
         "unidad": "kWh", "fuente": "Facturas de Naturgy, verano (aproximado)"},
        {"dato": "Vertido en julio", "modelo": round(julio["vertido_kwh"], 0), "real": 1000.0,
         "unidad": "kWh", "fuente": "Portal de SolarEdge (aproximado)"},
    ])


def _palanca(base, texto, nota, inversion=0.0, **cambios):
    ahorro = base["coste_total_eur"] - simular(**cambios)["coste_total_eur"]
    if ahorro <= 0.5:
        payback = None  # no ahorra: no hay plazo que valga
    else:
        payback = round(inversion / ahorro, 1)
    return {"palanca": texto, "ahorro_eur": round(ahorro, 2), "inversion_eur": round(inversion, 0),
            "payback_anios": payback, "nota": nota}


def palancas():
    """Qué se puede hacer y cuánto ahorra al año. Ordenado por ahorro."""
    base = simular()
    resultados = [
        _palanca(base, "Bajar la potencia contratada de 10 a 8 kW",
                 "Sólo si el maxímetro de i-de en enero y febrero no pasa de 8 kW. Mirarlo es gratis.",
                 potencia_kw=8.0),
        _palanca(base, "Calentar el agua a mediodía (12-17 h)",
                 "Gratis: sólo cambia el horario del termo.", carga_flexible=True),
        _palanca(base, "Cambiar a discriminación horaria (2.0TD de ejemplo)",
                 "Paga menos por el valle, pero pierde la batería virtual y la calefacción cae en punta.",
                 tarifa="tou"),
        _palanca(base, "Gastar un 10 % menos (hábitos y aislamiento)",
                 "Sin obra: apagar, bajar consigna, cerrar persianas de noche.", escala_consumo=0.9),
        _palanca(base, "Ampliar 2 kWp de placas",
                 "Casi todo lo que añade se vierte, y el vertido vale menos de la mitad que lo que compras.",
                 inversion=2.0 * params.AMPLIACION_PV_EUR_KWP, pv_kwp=params.POTENCIA_PICO_KWP + 2.0),
    ]
    for kwh in (5.0, 10.0):
        resultados.append(_palanca(
            base, "Batería física de %d kWh" % kwh,
            "Cada kWh guardado ahorra unos 7 céntimos: lo que vale comprarlo menos lo que pagan por verterlo. Suelen garantizarse 10 años.",
            inversion=kwh * params.BATERIA_PRECIO_EUR_KWH, bateria_kwh=kwh))
    if tarifa_pvpc() is not None:
        resultados.append(_palanca(
            base, "Pasarse al PVPC (precio real hora a hora)",
            "Paga el excedente a precio de mercado y las horas caras caen con la calefacción. Precios sin impuestos.",
            tarifa="pvpc"))
    resultados.sort(key=lambda r: -r["ahorro_eur"])
    return resultados


# Casos que calculan los dos motores, Python y navegador. Los comprueba
# tests/motor.test.js: si uno se desvía del otro, la prueba falla.
_CASOS_PARIDAD = [
    {},
    {"bateria_kwh": 5.0},
    {"bateria_kwh": 10.0, "pv_kwp": params.POTENCIA_PICO_KWP + 2.0},
    {"tarifa": "tou"},
    {"tarifa": "tou", "bateria_kwh": 10.0, "carga_flexible": True},
    {"carga_flexible": True, "escala_consumo": 0.8},
    {"potencia_kw": 8.0, "pv_kwp": 0.0},
]


def _paridad():
    casos = list(_CASOS_PARIDAD)
    if tarifa_pvpc() is not None:
        casos.append({"tarifa": "pvpc"})
    salida = []
    for caso in casos:
        r = simular(**caso)
        cfg = r["config"]
        salida.append({
            "cfg": {"pv": cfg["pv_kwp"], "bateria": cfg["bateria_kwh"], "tarifa": cfg["tarifa"],
                    "escala": cfg["escala_consumo"], "flexible": cfg["carga_flexible"],
                    "termino": r["factura"]["termino_potencia_eur"] / 12.0, "precio": None},
            "total_eur": r["coste_total_eur"], "compra_kwh": r["compra_kwh"],
            "vertido_kwh": r["vertido_kwh"], "descargada_kwh": r["bateria_descargada_kwh"],
        })
    return salida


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
        "tarifas": {
            t["id"]: t for t in (params.TARIFA_NATURGY, params.TARIFA_TOU, tarifa_pvpc()) if t
        },
        "festivos": sorted(sum(params.DIAS_MES[:m - 1]) + d - 1 for m, d in params.FESTIVOS_VALLE),
        "potencia": {
            "contratada_kw": params.POTENCIA_CONTRATADA_KW,
            "eur_kw_mes": params.TERMINO_POTENCIA_EUR_KW_MES,
        },
        "validacion": validacion(),
        "validacion_reparto": validacion_reparto(),
        "paridad": _paridad(),
        "palancas": palancas(),
        "kpis_base": {
            "consumo_kwh": base["consumo_kwh"],
            "produccion_kwh": base["produccion_kwh"],
            "autoconsumo_kwh": base["autoconsumo_kwh"],
            "vertido_kwh": base["vertido_kwh"],
            "compra_kwh": base["compra_kwh"],
            "cobertura_pct": base["cobertura_pct"],
            "compra_eur": base["factura"]["compra_eur"],
            "descuento_eur": base["factura"]["descuento_eur"],
            "coste_energia_eur": base["factura"]["energia_eur"],
            "coste_total_eur": base["coste_total_eur"],
            "saldo_final_eur": base["factura"]["saldo_final_eur"],
        },
        "fuentes": [{"concepto": c, "valor": v, "tipo": t, "fuente": f}
                    for c, v, t, f in params.FUENTES],
    }
