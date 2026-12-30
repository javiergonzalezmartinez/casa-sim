import unittest

from casa_sim import params, tariffs


class TestTarifas(unittest.TestCase):
    def test_precio_plano_todo_el_dia(self):
        for hora in range(0, 8760, 97):
            self.assertEqual(tariffs.precio_hora_eur_kwh("naturgy", hora), params.TARIFA_NATURGY["precio_kwh"])

    def test_punta_llano_valle(self):
        # 2 de enero de 2026 es viernes: 12 h punta, 9 h llano, 3 h valle.
        self.assertEqual(tariffs.precio_hora_eur_kwh("tou", 24 + 12), params.TARIFA_TOU["precios_horarios"]["punta"])
        self.assertEqual(tariffs.precio_hora_eur_kwh("tou", 24 + 9), params.TARIFA_TOU["precios_horarios"]["llano"])
        self.assertEqual(tariffs.precio_hora_eur_kwh("tou", 24 + 3), params.TARIFA_TOU["precios_horarios"]["valle"])

    def test_festivo_nacional_todo_valle(self):
        # Año Nuevo cae en jueves y aun así es valle.
        self.assertEqual(tariffs.precio_hora_eur_kwh("tou", 12), params.TARIFA_TOU["precios_horarios"]["valle"])

    def test_tarifa_desconocida_avisa(self):
        with self.assertRaises(ValueError):
            tariffs.precio_hora_eur_kwh("pvcp", 0)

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

    def test_el_saldo_paga_tambien_la_potencia(self):
        # Enero vierte de sobra; febrero no compra nada y sólo debe potencia.
        vertido = [1000.0] * (31 * 24) + [0.0] * (8760 - 31 * 24)
        factura = tariffs.factura_anual([0.0] * 8760, vertido, "naturgy", termino_potencia_eur_mes=54)
        self.assertEqual(factura["por_mes"][0]["pagado_eur"], 54.0)  # el mes que vierte no se descuenta
        self.assertAlmostEqual(factura["por_mes"][1]["pagado_eur"], 54.0 - 44.64, places=2)
        self.assertAlmostEqual(factura["total_eur"], 648.0 - 44.64, places=2)

    def test_excedente_a_precio_de_mercado(self):
        # Con serie de excedente se usa esa, no el precio de compra.
        tarifa = {"id": "x", "nombre": "x", "precio_kwh": None, "precios_horarios": None,
                  "precio_medio": 0.15, "precios_serie": [0.20] * 8759 + [None],
                  "excedente_eur_kwh": 0.05, "excedente_serie": [0.0] + [0.03] * 8759,
                  "bateria_virtual": False}
        self.assertEqual(tariffs.valor_excedente_eur_kwh(tarifa, 0), 0.0)  # cero es un precio, no un hueco
        self.assertEqual(tariffs.precio_hora_eur_kwh(tarifa, 8759), 0.15)
        factura = tariffs.factura_anual([1000.0] * 8760, [1000.0] * 8760, tarifa, termino_potencia_eur_mes=0)
        self.assertAlmostEqual(factura["total_eur"], 8760 * (0.20 - 0.03), delta=0.2)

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
