import unittest

from casa_sim import solaredge

CSV = """Date/Time,Power (W),Energy (Wh)
2026-01-01 00:00:00,0,0
2026-01-01 01:00:00,0,0
2026-01-01 12:00:00,4200.5,4200
2026-01-01 13:00:00,3100,3100
"""

CSV_ES = """Fecha;Energía (kWh)
01/07/2026 12:00;1,5
01/07/2026 13:00;1,2
"""


class TestImportador(unittest.TestCase):
    def test_lee_potencia(self):
        lecturas = solaredge.leer_csv(CSV)
        self.assertEqual(len(lecturas), 4)
        self.assertAlmostEqual(lecturas[2][1], 4200.5)

    def test_perfil_horario(self):
        perfil = solaredge.perfil_horario(solaredge.leer_csv(CSV), anio=2026)
        self.assertEqual(len(perfil), 8760)
        self.assertAlmostEqual(perfil[12], 4200.5)
        self.assertEqual(perfil[0], 0.0)

    def test_formato_espanol(self):
        lecturas = solaredge.leer_csv(CSV_ES)
        self.assertEqual(len(lecturas), 2)
        self.assertAlmostEqual(lecturas[0][1], 1500.0)  # kWh -> Wh

    def test_csv_sin_columnas_falla(self):
        with self.assertRaises(ValueError):
            solaredge.leer_csv("a,b\n1,2\n")


if __name__ == "__main__":
    unittest.main()
