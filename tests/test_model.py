import unittest

from casa_sim import model


class TestModelo(unittest.TestCase):
    def setUp(self):
        self.base = model.simular()

    def test_coherencia_de_los_balances(self):
        r = self.base
        self.assertAlmostEqual(r["autoconsumo_kwh"], r["consumo_kwh"] - r["compra_kwh"], places=1)
        self.assertAlmostEqual(r["autoconsumo_kwh"] + r["vertido_kwh"], r["produccion_kwh"], delta=1.0)
        self.assertGreaterEqual(r["cobertura_pct"], 0)
        self.assertLessEqual(r["cobertura_pct"], 100)

    def test_factura_es_energia_mas_potencia(self):
        r = self.base
        self.assertAlmostEqual(r["coste_total_eur"], r["factura"]["energia_eur"] + r["factura"]["termino_potencia_eur"], places=1)

    def test_mas_placas_no_cuestan_mas(self):
        mas = model.simular(pv_kwp=14)
        self.assertLessEqual(mas["coste_total_eur"], self.base["coste_total_eur"] + 0.01)

    def test_sin_placas_la_factura_sube(self):
        sin = model.simular(pv_kwp=0)
        self.assertGreater(sin["coste_total_eur"], self.base["coste_total_eur"])

    def test_la_carga_flexible_no_cambia_el_consumo(self):
        flex = model.simular(carga_flexible=True)
        self.assertAlmostEqual(flex["consumo_kwh"], self.base["consumo_kwh"], delta=1.0)
        self.assertGreaterEqual(flex["autoconsumo_kwh"], self.base["autoconsumo_kwh"] - 1.0)

    def test_palancas_ordenadas(self):
        palancas = model.palancas()
        ahorros = [p["ahorro_eur"] for p in palancas]
        self.assertEqual(ahorros, sorted(ahorros, reverse=True))

    def test_validacion_tiene_los_cuatro_datos(self):
        filas = model.validacion()
        self.assertEqual(len(filas), 5)
        enero = [f for f in filas if f["dato"] == "Consumo en enero"][0]
        self.assertLess(abs(enero["error_pct"]), 10)

    def test_datos_demo_completos(self):
        datos = model.datos_demo()
        self.assertEqual(len(datos["consumo_w"]), 8760)
        self.assertEqual(len(datos["consumo_flex_w"]), 8760)
        self.assertEqual(len(datos["pv_w_por_kwp"]), 8760)
        self.assertIn("naturgy", datos["tarifas"])
        self.assertIn("kpis_base", datos)


if __name__ == "__main__":
    unittest.main()
