import unittest

from casa_sim import params, tariffs


class TestTarifas(unittest.TestCase):
    def test_precio_plano_todo_el_dia(self):
        for hora in range(0, 8760, 97):
            self.assertEqual(tariffs.precio_hora_eur_kwh("naturgy", hora), params.TARIFA_NATURGY["precio_kwh"])

    def test_punta_llano_valle(self):
        # 1 de enero de 2026 es jueves: 12 h punta, 9 h llano, 3 h valle.
        self.assertEqual(tariffs.precio_hora_eur_kwh("tou", 12), params.TARIFA_TOU["precios_horarios"]["punta"])
        self.assertEqual(tariffs.precio_hora_eur_kwh("tou", 9), params.TARIFA_TOU["precios_horarios"]["llano"])
        self.assertEqual(tariffs.precio_hora_eur_kwh("tou", 3), params.TARIFA_TOU["precios_horarios"]["valle"])

    def test_finde_todo_valle(self):
        sabado = 3 * 24  # 3 de enero de 2026, sábado
        for hora in range(24):
            self.assertEqual(tariffs.precio_hora_eur_kwh("tou", sabado + hora),
                             params.TARIFA_TOU["precios_horarios"]["valle"])

    def test_bateria_virtual_arrastra_saldo(self):
        # Un año sin compra y con vertido: todo el valor queda como saldo.
        compra = [0.0] * 8760
        vertido = [1000.0] * 8760
        factura = tariffs.factura_anual(compra, vertido, "naturgy", termino_potencia_eur_mes=0)
        self.assertEqual(factura["energia_eur"], 0.0)
        self.assertGreater(factura["saldo_final_eur"], 0.0)

    def test_sin_bateria_virtual_el_excedente_se_pierde(self):
        compra = [0.0] * 8760
        vertido = [1000.0] * 8760
        factura = tariffs.factura_anual(compra, vertido, "tou", termino_potencia_eur_mes=0)
        self.assertEqual(factura["energia_eur"], 0.0)
        self.assertEqual(factura["saldo_final_eur"], 0.0)

    def test_la_factura_nunca_es_negativa(self):
        compra = [0.0] * 8760
        vertido = [0.0] * 8760
        factura = tariffs.factura_anual(compra, vertido, "naturgy", termino_potencia_eur_mes=54)
        self.assertEqual(factura["total_eur"], 648.0)


if __name__ == "__main__":
    unittest.main()
