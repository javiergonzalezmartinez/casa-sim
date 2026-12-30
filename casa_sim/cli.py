"""Línea de órdenes: resumen, validación, palancas y generación de la web."""

import argparse
import sys

from . import demo, model, precios, reales


def _resumen():
    r = model.simular()
    print("Consumo:      %8.0f kWh" % r["consumo_kwh"])
    print("Producción:   %8.0f kWh" % r["produccion_kwh"])
    print("Autoconsumo:  %8.0f kWh (%.0f %% del consumo)" % (r["autoconsumo_kwh"], r["cobertura_pct"]))
    print("Vertido:      %8.0f kWh" % r["vertido_kwh"])
    print("Compra:       %8.0f kWh" % r["compra_kwh"])
    print("Compras:      %8.2f EUR" % r["factura"]["compra_eur"])
    print("Excedente:    %8.2f EUR" % -r["factura"]["descuento_eur"])
    print("Potencia:     %8.2f EUR" % r["factura"]["termino_potencia_eur"])
    print("TOTAL:        %8.2f EUR" % r["coste_total_eur"])
    print("Saldo virtual sin usar: %.2f EUR" % r["factura"]["saldo_final_eur"])


def _validacion():
    print("%-24s %10s %10s %8s" % ("dato", "modelo", "real", "error"))
    for f in model.validacion():
        error = "" if f["error_pct"] is None else "%+.1f %%" % f["error_pct"]
        real = "" if f["real"] is None else "%.0f" % f["real"]
        print("%-24s %10.1f %10s %8s" % (f["dato"], f["modelo"], real, error))


def _palancas():
    for p in model.palancas():
        if p["payback_anios"] is None:
            payback = "no compensa"
        elif not p["inversion_eur"]:
            payback = "gratis"
        else:
            payback = "%.0f años" % p["payback_anios"]
        print("%-58s %8.2f EUR  %s" % (p["palanca"], p["ahorro_eur"], payback))


def main(argv=None):
    parser = argparse.ArgumentParser(prog="casa_sim", description="Gemelo digital de la casa")
    sub = parser.add_subparsers(dest="orden")
    sub.add_parser("resumen", help="indicadores del año base")
    sub.add_parser("validar", help="el reparto por horas contra las facturas")
    sub.add_parser("palancas", help="qué se puede hacer y cuánto ahorra")
    sub.add_parser("reconstruir", help="rehace datos/reales.json desde los totales diarios")
    p_demo = sub.add_parser("demo", help="genera docs/datos.js")
    p_demo.add_argument("--docs", default="docs")
    p_pr = sub.add_parser("precios", help="descarga el PVPC real de Red Electrica")
    p_pr.add_argument("--anio", type=int, default=2026)

    args = parser.parse_args(argv)
    if args.orden == "validar":
        _validacion()
    elif args.orden == "palancas":
        _palancas()
    elif args.orden == "demo":
        print("escrito", demo.construir(args.docs))
    elif args.orden == "reconstruir":
        print("escrito", reales.reconstruir())
    elif args.orden == "precios":
        try:
            rutas = precios.descargar_anio(args.anio)
        except RuntimeError as error:
            print(error)
            return 1
        for ruta in rutas:
            print("escrito", ruta)
        valores = [v for v in precios.serie_horaria(args.anio) if v is not None]
        print("PVPC: %d horas · media %.4f EUR/kWh" % (len(valores), sum(valores) / len(valores)))
    else:
        _resumen()
    return 0


if __name__ == "__main__":
    sys.exit(main())
