import unittest

from casa_sim import profiles


class TestPerfiles(unittest.TestCase):
    def setUp(self):
        self.demanda = profiles.demanda_horaria_w()

    def test_longitud(self):
        self.assertEqual(len(self.demanda["total"]), 8760)

    def test_todo_positivo(self):
        self.assertTrue(all(v > 0 for v in self.demanda["total"]))

    def test_invierno_y_verano(self):
        mensual = profiles.consumo_mensual_kwh(self.demanda["total"])
        self.assertAlmostEqual(mensual[0], 1250, delta=70)   # enero
        self.assertAlmostEqual(mensual[6], 220, delta=20)    # julio
        self.assertGreater(mensual[0], mensual[6] * 4)

    def test_calefaccion_solo_en_invierno(self):
        calef = self.demanda["calefaccion"]
        julio = sum(calef[sum([31, 28, 31, 30, 31, 30]) * 24:(sum([31, 28, 31, 30, 31, 30]) + 31) * 24])
        self.assertEqual(julio, 0.0)

    def test_depuradora_solo_en_temporada(self):
        piscina = self.demanda["piscina"]
        enero = sum(piscina[0:31 * 24])
        julio = sum(piscina[(31 + 28 + 31 + 30 + 31 + 30) * 24:(31 + 28 + 31 + 30 + 31 + 30 + 31) * 24])
        self.assertEqual(enero, 0.0)
        self.assertGreater(julio, 0.0)

    def test_flexible_mueve_pero_no_cambia_el_total(self):
        flexible = profiles.demanda_horaria_w(flexible=True)
        total = sum(self.demanda["total"])
        total_flex = sum(flexible["total"])
        self.assertAlmostEqual(total, total_flex, delta=total * 0.01)
        # A mediodía hay más consumo con la carga flexible.
        indice = (31 + 28 + 31 + 30 + 31) * 24 + 13  # 13 h del 1 de junio
        self.assertGreater(flexible["total"][indice], self.demanda["total"][indice])


if __name__ == "__main__":
    unittest.main()
