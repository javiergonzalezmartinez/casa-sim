"""Tarifas eléctricas: precio por hora, excedentes y batería virtual."""

from . import params, profiles


def _tarifa(tarifa):
    if isinstance(tarifa, dict):
        return tarifa
    if tarifa == "tou":
        return params.TARIFA_TOU
    return params.TARIFA_NATURGY


def precio_hora_eur_kwh(tarifa, hora_del_ano):
    """Precio de la energía comprada en una hora concreta."""
    tarifa = _tarifa(tarifa)
    serie = tarifa.get("precios_serie")
    if serie:
        valor = serie[hora_del_ano % len(serie)]
        return valor if valor else tarifa.get("precio_medio", 0.15)
    if tarifa.get("precios_horarios") is None:
        return tarifa["precio_kwh"]
    precios = tarifa["precios_horarios"]
    hora = hora_del_ano % 24
    finde = profiles.dia_de_la_semana(hora_del_ano) >= 5
    if finde or hora < 8:
        return precios["valle"]
    if 10 <= hora < 14 or 18 <= hora < 22:
        return precios["punta"]
    return precios["llano"]


def factura_anual(compra_w, vertido_w, tarifa, termino_potencia_eur_mes=None):
    """Factura de energía del año, mes a mes.

    Con batería virtual, el excedente que no se puede descontar ese mes queda
    como saldo para los siguientes. Sin ella, lo que sobra se pierde.
    """
    tarifa = _tarifa(tarifa)
    termino = (params.TERMINO_POTENCIA_EUR_MES
               if termino_potencia_eur_mes is None else termino_potencia_eur_mes)
    precio_exc = tarifa["excedente_eur_kwh"]

    por_mes = []
    indice = 0
    saldo = 0.0
    for mes, dias in enumerate(params.DIAS_MES):
        horas = dias * 24
        compra_kwh = sum(compra_w[indice:indice + horas]) / 1000.0
        vertido_kwh = sum(vertido_w[indice:indice + horas]) / 1000.0
        coste = 0.0
        for h in range(indice, indice + horas):
            coste += compra_w[h] / 1000.0 * precio_hora_eur_kwh(tarifa, h)
        if tarifa.get("excedente_horario"):
            valor_exc = 0.0
            for h in range(indice, indice + horas):
                valor_exc += vertido_w[h] / 1000.0 * precio_hora_eur_kwh(tarifa, h)
        else:
            valor_exc = vertido_kwh * precio_exc
        neto_mes = coste - valor_exc

        if tarifa["bateria_virtual"]:
            neto_mes -= saldo
            if neto_mes < 0:
                saldo = -neto_mes
                pagado = 0.0
            else:
                pagado = neto_mes
                saldo = 0.0
        else:
            pagado = max(0.0, neto_mes)
            saldo = 0.0

        por_mes.append({
            "mes": params.MESES[mes],
            "compra_kwh": round(compra_kwh, 1),
            "vertido_kwh": round(vertido_kwh, 1),
            "coste_eur": round(coste, 2),
            "excedente_eur": round(valor_exc, 2),
            "pagado_eur": round(pagado, 2),
            "saldo_final_eur": round(saldo, 2),
        })
        indice += horas

    energia_eur = sum(m["pagado_eur"] for m in por_mes)
    return {
        "tarifa": tarifa["nombre"],
        "energia_eur": round(energia_eur, 2),
        "termino_potencia_eur": round(termino * 12, 2),
        "total_eur": round(energia_eur + termino * 12, 2),
        "saldo_final_eur": round(saldo, 2),
        "por_mes": por_mes,
    }
