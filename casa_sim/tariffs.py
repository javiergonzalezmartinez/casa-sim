"""Tarifas eléctricas: precio por hora, excedentes y batería virtual."""

from . import params, profiles


def _tarifa(tarifa):
    if isinstance(tarifa, dict):
        return tarifa
    conocidas = {"tou": params.TARIFA_TOU, "naturgy": params.TARIFA_NATURGY}
    if tarifa not in conocidas:
        # Antes caía en Naturgy sin avisar y daba una comparación falsa.
        raise ValueError("tarifa desconocida: %r" % (tarifa,))
    return conocidas[tarifa]


def periodo(hora_del_ano):
    """Periodo de la 2.0TD de una hora del año: punta, llano o valle."""
    hora = hora_del_ano % 24
    if hora < 8 or profiles.es_valle_todo_el_dia(hora_del_ano):
        return "valle"
    if 10 <= hora < 14 or 18 <= hora < 22:
        return "punta"
    return "llano"


def precio_hora_eur_kwh(tarifa, hora_del_ano):
    """Precio de la energía comprada en una hora concreta."""
    tarifa = _tarifa(tarifa)
    serie = tarifa.get("precios_serie")
    if serie:
        valor = serie[hora_del_ano % len(serie)]
        return tarifa["precio_medio"] if valor is None else valor
    if tarifa.get("precios_horarios") is None:
        return tarifa["precio_kwh"]
    return tarifa["precios_horarios"][periodo(hora_del_ano)]


def valor_excedente_eur_kwh(tarifa, hora_del_ano):
    """Lo que pagan por un kWh vertido en una hora concreta."""
    tarifa = _tarifa(tarifa)
    serie = tarifa.get("excedente_serie")
    if not serie:
        return tarifa["excedente_eur_kwh"]
    valor = serie[hora_del_ano % len(serie)]
    return tarifa["excedente_eur_kwh"] if valor is None else valor


def factura_anual(compra_w, vertido_w, tarifa, termino_potencia_eur_mes=None):
    """Factura del año, mes a mes.

    Cada mes el excedente descuenta como mucho lo que se ha comprado: es el
    tope legal de la compensación simplificada. Lo que pasa de ahí se pierde,
    salvo con batería virtual, donde queda como saldo en euros. El saldo de los
    meses anteriores se descuenta de toda la factura, término de potencia
    incluido, hasta dejarla a cero (condiciones de la Batería Virtual de
    Naturgy; caduca a los cinco años).
    """
    tarifa = _tarifa(tarifa)
    termino = (params.TERMINO_POTENCIA_EUR_MES
               if termino_potencia_eur_mes is None else termino_potencia_eur_mes)

    por_mes = []
    indice = 0
    saldo = 0.0
    for mes, dias in enumerate(params.DIAS_MES):
        horas = range(indice, indice + dias * 24)
        coste = sum(compra_w[h] / 1000.0 * precio_hora_eur_kwh(tarifa, h) for h in horas)
        excedente = sum(vertido_w[h] / 1000.0 * valor_excedente_eur_kwh(tarifa, h) for h in horas)

        compensado = max(0.0, min(coste, excedente))
        a_pagar = coste - compensado + termino
        usado = min(saldo, a_pagar)
        saldo -= usado
        if tarifa["bateria_virtual"]:
            saldo += excedente - compensado

        por_mes.append({
            "mes": params.MESES[mes],
            "compra_kwh": round(sum(compra_w[h] for h in horas) / 1000.0, 1),
            "vertido_kwh": round(sum(vertido_w[h] for h in horas) / 1000.0, 1),
            "coste_eur": round(coste, 2),
            "excedente_eur": round(excedente, 2),
            "descuento_eur": round(compensado + usado, 2),
            "pagado_eur": round(a_pagar - usado, 2),
            "saldo_final_eur": round(saldo, 2),
        })
        indice += dias * 24

    compra_eur = sum(m["coste_eur"] for m in por_mes)
    descuento_eur = sum(m["descuento_eur"] for m in por_mes)
    potencia_eur = termino * 12
    return {
        "tarifa": tarifa["nombre"],
        "compra_eur": round(compra_eur, 2),
        "descuento_eur": round(descuento_eur, 2),
        "energia_eur": round(compra_eur - descuento_eur, 2),
        "termino_potencia_eur": round(potencia_eur, 2),
        "total_eur": round(compra_eur - descuento_eur + potencia_eur, 2),
        "saldo_final_eur": round(saldo, 2),
        "por_mes": por_mes,
    }
