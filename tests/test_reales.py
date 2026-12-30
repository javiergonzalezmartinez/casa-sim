import datetime as dt
import json
import os
import unittest

from casa_sim import profiles, reales

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _diario(consumo=30.0, produccion=40.0):
    fechas = [(dt.date(2026, 1, 1) + dt.timedelta(days=d)).isoformat() for d in range(365)]
    return {"consumo_kwh": {f: consumo for f in fechas}, "produccion_kwh": {f: produccion for f in fechas}}


class TestReales(unittest.TestCase):
    def test_conserva_los_totales_medidos(self):
        datos = reales.construir(_diario(), "2027-01-01T00:00:00")
        self.assertEqual(datos["meta"]["dias_reales"], 365)
        for dia in (0, 100, 200, 364):
            tramo = slice(dia * 24, dia * 24 + 24)
            self.assertAlmostEqual(sum(datos["consumo_w"][tramo]) / 1000.0, 30.0, delta=0.05)
            self.assertAlmostEqual(sum(datos["pv_w"][tramo]) / 1000.0, 40.0, delta=0.05)

    def test_los_huecos_usan_los_dias_vecinos(self):
        diario = _diario()
        del diario["consumo_kwh"]["2026-06-10"]
        datos = reales.construir(diario, "2027-01-01T00:00:00")
        dia = 160
        self.assertEqual(datos["diario"][dia]["fecha"], "2026-06-10")
        self.assertFalse(datos["diario"][dia]["real"])
        self.assertAlmostEqual(sum(datos["consumo_w"][dia * 24:dia * 24 + 24]) / 1000.0, 30.0, delta=0.05)

    def test_el_dia_de_la_descarga_no_cuenta(self):
        datos = reales.construir(_diario(), "2026-12-30T21:51:54")
        self.assertTrue(datos["diario"][362]["real"])
        self.assertFalse(datos["diario"][363]["real"])

    def test_reales_json_esta_al_dia(self):
        # Si alguien toca el reparto y no ejecuta `reconstruir`, salta aquí.
        with open(os.path.join(RAIZ, "datos", "diario_2026.json"), encoding="utf-8") as f:
            diario = json.load(f)
        nuevo, guardado = reales.construir(diario, diario["descargado"]), reales.cargar()
        self.assertEqual(nuevo["diario"], guardado["diario"])
        for clave in ("consumo_w", "pv_w"):
            # 1 W de margen: el redondeo puede variar entre versiones de Python.
            self.assertLessEqual(max(abs(a - b) for a, b in zip(nuevo[clave], guardado[clave])), 1)

    def test_flexibilizar_solo_mueve_el_agua_caliente(self):
        consumo = reales.construir(_diario(), "2027-01-01T00:00:00")["consumo_w"]
        flexible = reales.flexibilizar(consumo)
        self.assertAlmostEqual(sum(flexible), sum(consumo), delta=1.0)
        movido = sum(max(0.0, a - b) for a, b in zip(consumo, flexible))
        self.assertLessEqual(movido, sum(profiles.demanda_horaria_w()["acs"]) + 1.0)
        self.assertTrue(all(v >= 0 for v in flexible))


if __name__ == "__main__":
    unittest.main()
