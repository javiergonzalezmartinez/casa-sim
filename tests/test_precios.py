import json
import os
import tempfile
import unittest

from casa_sim import model, precios, tariffs


class TestPrecios(unittest.TestCase):
    def test_serie_del_ano(self):
        serie = precios.serie_horaria(2026)
        if serie is None:
            self.skipTest("sin datos de PVPC descargados")
        self.assertEqual(len(serie), 8760)
        con_dato = [v for v in serie if v]
        self.assertGreater(len(con_dato), 8000)
        # El PVPC puede bajar de cero en horas de mucha producción, pero no se
        # dispara: entre -10 y 60 céntimos el kWh.
        self.assertGreater(min(con_dato), -0.10)
        self.assertLess(max(con_dato), 0.60)

    def test_tarifa_pvpc_en_el_modelo(self):
        tarifa = model.tarifa_pvpc()
        if tarifa is None:
            self.skipTest("sin datos de PVPC descargados")
        self.assertEqual(tarifa["id"], "pvpc")
        self.assertEqual(len(tarifa["precios_serie"]), 8760)
        self.assertTrue(tarifa["excedente_horario"])
        r = model.simular(tarifa="pvpc")
        self.assertGreater(r["coste_total_eur"], 0)

    def test_serie_propia_cobra_lo_que_toca(self):
        # Con una serie plana, el PVPC tiene que dar lo mismo que una tarifa plana.
        serie = [0.2] * 8760
        tarifa = {"id": "prueba", "nombre": "plana", "precio_kwh": None,
                  "precio_medio": 0.2, "precios_serie": serie,
                  "excedente_eur_kwh": 0.06, "bateria_virtual": False}
        compra = [1000.0] * 8760
        vertido = [0.0] * 8760
        factura = tariffs.factura_anual(compra, vertido, tarifa, termino_potencia_eur_mes=0)
        self.assertAlmostEqual(factura["energia_eur"], 8760 * 0.2, places=2)

    def test_el_fichero_queda_guardado(self):
        ruta = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                            "datos", "pvpc_2026.json")
        if not os.path.exists(ruta):
            self.skipTest("sin datos de PVPC descargados")
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        self.assertGreater(len(datos), 8000)


if __name__ == "__main__":
    unittest.main()
