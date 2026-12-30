import unittest
from unittest import mock

from casa_sim import model, params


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

    def test_los_datos_reales_se_usan_cuando_existen(self):
        from casa_sim import reales
        datos = reales.cargar()
        if not datos:
            self.skipTest("sin datos reales descargados")
        r = model.simular()
        self.assertAlmostEqual(r["consumo_kwh"], sum(datos["consumo_w"]) / 1000.0, delta=1.0)
        periodos = reales.resumen_periodos(datos)
        self.assertGreater(periodos["nuestro"]["consumo_kwh"], 0)
        self.assertGreater(periodos["anterior"]["consumo_kwh"], 0)
        self.assertEqual(periodos["desde"], "2026-07-01")

    def test_el_sintetico_sigue_disponible(self):
        r = model.simular(usar_reales=False)
        self.assertLess(r["consumo_kwh"], 8000)

    def test_la_bateria_fisica_ahorra_lo_que_le_toca(self):
        r = model.simular(bateria_kwh=10.0)
        ahorro = self.base["coste_total_eur"] - r["coste_total_eur"]
        kwh = self.base["compra_kwh"] - r["compra_kwh"]
        # Cada kWh vale 0,138 de compra menos 0,06 de vertido con pérdidas.
        self.assertGreater(kwh, 1500)
        self.assertAlmostEqual(ahorro / kwh, 0.138153 - 0.06 / 0.9, delta=0.003)
        self.assertLess(r["bateria_ciclos"], 365)

    def test_bajar_potencia_es_proporcional(self):
        r = model.simular(potencia_kw=8.0)
        self.assertAlmostEqual(self.base["coste_total_eur"] - r["coste_total_eur"], 2 * 5.4 * 12, places=1)

    def test_parametro_mal_escrito_falla(self):
        with self.assertRaises(TypeError):
            model.simular(bateria=10)

    def test_validacion(self):
        filas = model.validacion()
        self.assertEqual([f["dato"] for f in filas], ["Compra a la red en julio", "Vertido en julio"])
        with mock.patch.object(model, "_reales", return_value=None):
            self.assertEqual(model.validacion(), [])

    def test_el_coche_suma_lo_que_gasta(self):
        r = model.simular(coche_km=10000.0)
        self.assertAlmostEqual(r["consumo_kwh"] - self.base["consumo_kwh"], 1800.0, delta=1.0)
        sol = model.simular(coche_km=10000.0, coche_carga="sol")
        self.assertLess(sol["coste_total_eur"], r["coste_total_eur"])
        for pesos in params.COCHE_CARGA.values():
            self.assertEqual(len(pesos), 24)
            self.assertAlmostEqual(sum(pesos), 1.0)

    def test_impuestos(self):
        r = model.simular(impuestos=True)
        self.assertAlmostEqual(r["coste_total_eur"] / self.base["coste_total_eur"], 1.2719, places=3)

    def test_pvpc_sin_precios_avisa_en_vez_de_caer_en_naturgy(self):
        with mock.patch.object(model, "tarifa_pvpc", return_value=None):
            with self.assertRaises(RuntimeError):
                model.simular(tarifa="pvpc")

    def test_datos_demo_completos(self):
        datos = model.datos_demo()
        self.assertEqual(len(datos["consumo_w"]), 8760)
        self.assertEqual(len(datos["consumo_flex_w"]), 8760)
        self.assertEqual(len(datos["pv_w_por_kwp"]), 8760)
        self.assertIn("naturgy", datos["tarifas"])
        self.assertGreater(len(datos["paridad"]), 8)
        self.assertEqual(len(datos["medidos"]), 365)


if __name__ == "__main__":
    unittest.main()
