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

    def _centro(self, dia_ano):
        dia = self.perfil[(dia_ano - 1) * 24:dia_ano * 24]
        return sum((h + 0.5) * v for h, v in enumerate(dia)) / sum(dia)

    def test_el_mediodia_solar_no_es_a_las_12(self):
        # En Talavera el sol culmina hacia las 13:30 en enero y 14:25 en julio.
        self.assertAlmostEqual(self._centro(15), 13.5, delta=0.2)
        self.assertAlmostEqual(self._centro(196), 14.4, delta=0.2)

    def test_cambio_de_hora_de_2026(self):
        self.assertFalse(solar.es_horario_de_verano(87))   # 28 de marzo
        self.assertTrue(solar.es_horario_de_verano(88))    # 29 de marzo
        self.assertTrue(solar.es_horario_de_verano(297))   # 24 de octubre
        self.assertFalse(solar.es_horario_de_verano(298))  # 25 de octubre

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
