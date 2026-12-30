"""Batería física: carga con el excedente, descarga contra la demanda.

Despacho voraz hora a hora. No es un optimizador: carga todo lo que sobra y
descarga todo lo que falta, que es lo que hace un inversor híbrido doméstico
sin gestión inteligente. Suficiente para saber si la batería se paga.
"""

import math

from . import params


def despachar(pv_w, demanda_w, capacidad_kwh=0.0, potencia_kw=None,
              rendimiento=None, profundidad=None):
    """Devuelve (compra_w, vertido_w, soc_kwh, energia_descargada_kwh).

    ``capacidad_kwh`` es la capacidad nominal; se usa sólo la fracción
    ``profundidad``. El rendimiento es de ida y vuelta y se reparte entre
    carga y descarga.

    Cada paso dura una hora, así que W y Wh son el mismo número: por dentro
    todo va en Wh y el estado de carga se devuelve en kWh.
    """
    potencia_kw = params.BATERIA_POTENCIA_KW if potencia_kw is None else potencia_kw
    rendimiento = params.BATERIA_RENDIMIENTO if rendimiento is None else rendimiento
    profundidad = params.BATERIA_PROFUNDIDAD if profundidad is None else profundidad

    usable = capacidad_kwh * 1000.0 * profundidad  # Wh
    potencia_w = potencia_kw * 1000.0
    eta = math.sqrt(rendimiento)
    compra, vertido, socs = [], [], []
    soc = 0.0
    descargada = 0.0

    for i in range(len(pv_w)):
        neto = pv_w[i] - demanda_w[i]
        if usable <= 0.0:
            compra.append(max(0.0, -neto))
            vertido.append(max(0.0, neto))
            socs.append(0.0)
            continue
        if neto > 0.0:
            hueco = (usable - soc) / eta
            carga = min(neto, hueco, potencia_w)
            soc += carga * eta
            vertido.append(neto - carga)
            compra.append(0.0)
        else:
            falta = -neto
            descarga = min(falta, soc * eta, potencia_w)
            soc -= descarga / eta
            descargada += descarga
            compra.append(falta - descarga)
            vertido.append(0.0)
        socs.append(soc / 1000.0)
    return compra, vertido, socs, descargada / 1000.0


def ciclos_equivalentes(energia_descargada_kwh, capacidad_kwh):
    """Ciclos equivalentes de un año: energía descargada entre capacidad nominal."""
    if capacidad_kwh <= 0:
        return 0.0
    return round(energia_descargada_kwh / capacidad_kwh, 1)
