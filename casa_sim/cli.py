"""Línea de órdenes: resumen, validación, palancas y generación de la web."""

import argparse
import sys

from . import demo, model, precios, reales, solaredge, solaredge_api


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
    sub.add_parser("validar", help="modelo contra los datos reales")
    sub.add_parser("palancas", help="qué se puede hacer y cuánto ahorra")
    sub.add_parser("reconstruir", help="rehace datos/reales.json desde los totales diarios")
    p_demo = sub.add_parser("demo", help="genera docs/datos.js")
    p_demo.add_argument("--docs", default="docs")
    p_imp = sub.add_parser("importar", help="lee un CSV de SolarEdge y resume")
    p_imp.add_argument("csv")
    p_pr = sub.add_parser("precios", help="descarga el PVPC real de Red Electrica")
    p_pr.add_argument("--anio", type=int, default=2026)
    p_se = sub.add_parser("solaredge", help="descarga la producción real (API v2)")
    p_se.add_argument("--sitios", action="store_true", help="lista las instalaciones")
    p_se.add_argument("--site-id")
    p_se.add_argument("--anio", type=int)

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
            ruta = precios.descargar_anio(args.anio)
        except RuntimeError as error:
            print(error)
            return 1
        print("escrito", ruta)
        for nombre, serie in precios.series_horarias(args.anio).items():
            valores = [v for v in serie if v is not None]
            print("  %-8s %d horas · media %.4f EUR/kWh" %
                  (nombre, len(valores), sum(valores) / max(1, len(valores))))
    elif args.orden == "solaredge":
        if args.sitios:
            for sitio in solaredge_api.sitios():
                print(sitio.get("id"), sitio.get("name"), sitio.get("peakPower"))
        elif args.site_id and args.anio:
            perfil = solaredge_api.perfil_horario(args.site_id, args.anio)
            print("%.0f kWh en %d" % (sum(perfil) / 1000.0, args.anio))
        else:
            print("usa --sitios o --site-id con --anio")
    elif args.orden == "importar":
        with open(args.csv, encoding="utf-8") as f:
            lecturas = solaredge.leer_csv(f.read())
        perfil = solaredge.perfil_horario(lecturas)
        print("%d lecturas, %.0f kWh en el año" % (len(lecturas), sum(perfil) / 1000.0))
    else:
        _resumen()
    return 0


if __name__ == "__main__":
    sys.exit(main())
