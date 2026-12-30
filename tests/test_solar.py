import unittest

from casa_sim import params, solar


class TestSolar(unittest.TestCase):
    def setUp(self):
        self.perfil = solar.produccion_horaria_w()

    def test_longitud(self):
        self.assertEqual(len(self.perfil), 8760)

    def test_sin_negativos(self):
        self.assertTrue(all(v >= 0 for v in self.perfil))

    def test_sin_noche(self):
        # A las 3 de la mañana no produce nada en ningún mes.
        for dia in range(365):
            self.assertEqual(self.perfil[dia * 24 + 3], 0.0)

    def test_mensual_cuadra_con_el_objetivo(self):
        mensual = solar.produccion_mensual_kwh(self.perfil)
        for mes, objetivo in enumerate(params.RENDIMIENTO_MENSUAL_KWH_KWP):
            esperado = objetivo * params.POTENCIA_PICO_KWP
            self.assertAlmostEqual(mensual[mes], esperado, delta=1.0)

    def test_mas_produccion_en_julio_que_en_diciembre(self):
        mensual = solar.produccion_mensual_kwh(self.perfil)
        self.assertGreater(mensual[6], mensual[11] * 2)

    def test_escala_con_la_potencia(self):
        simple = solar.produccion_horaria_w(kwp=10.0)
        doble = solar.produccion_horaria_w(kwp=20.0)
        self.assertAlmostEqual(sum(doble) / sum(simple), 2.0, places=2)


if __name__ == "__main__":
    unittest.main()
