import unittest

from casa_sim import battery


class TestBateria(unittest.TestCase):
    def test_sin_bateria_pasa_todo(self):
        pv = [2000.0] * 4 + [0.0] * 4
        dem = [500.0] * 8
        compra, vertido, socs, ciclada = battery.despachar(pv, dem, capacidad_kwh=0)
        self.assertEqual(sum(compra), 4 * 500.0)
        self.assertEqual(sum(vertido), 4 * 1500.0)
        self.assertEqual(ciclada, 0.0)

    def test_no_pasa_de_capacidad(self):
        pv = [5000.0] * 6
        dem = [0.0] * 6
        _, _, socs, _ = battery.despachar(pv, dem, capacidad_kwh=5.0)
        usable = 5.0 * 0.9
        for soc in socs:
            self.assertLessEqual(soc, usable + 1e-9)

    def test_conserva_la_energia(self):
        pv = [4000.0, 4000.0, 0.0, 0.0]
        dem = [0.0, 0.0, 2000.0, 2000.0]
        compra, vertido, socs, ciclada = battery.despachar(pv, dem, capacidad_kwh=10.0)
        entrada = sum(pv) - sum(vertido)
        salida = sum(dem) - sum(compra)
        # Lo que entra menos lo que sale son las pérdidas: nunca negativo.
        self.assertGreaterEqual(entrada - salida, -1e-6)
        self.assertLess(entrada - salida, entrada * 0.15)

    def test_la_bateria_reduce_la_compra(self):
        pv = [3000.0] * 6 + [0.0] * 6
        dem = [500.0] * 12
        sin, _, _, _ = battery.despachar(pv, dem, capacidad_kwh=0)
        con, _, _, _ = battery.despachar(pv, dem, capacidad_kwh=10.0)
        self.assertLess(sum(con), sum(sin))

    def test_ciclos_equivalentes(self):
        self.assertEqual(battery.ciclos_equivalentes(20.0, 10.0), 2.0)
        self.assertEqual(battery.ciclos_equivalentes(20.0, 0.0), 0.0)


if __name__ == "__main__":
    unittest.main()
