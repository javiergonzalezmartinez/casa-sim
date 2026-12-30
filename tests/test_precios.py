import json
import os
import tempfile
import unittest
from unittest import mock

from casa_sim import precios

RESPUESTA = {"included": [
    {"id": "1001", "attributes": {"values": [
        {"value": 150.0, "datetime": "2026-07-01T14:00:00.000+02:00"},
        {"value": 210.5, "datetime": "2026-07-01T21:00:00.000+02:00"}]}},
    {"id": "600", "attributes": {"values": [
        {"value": 0.0, "datetime": "2026-07-01T14:00:00.000+02:00"},
        {"value": 4.0, "datetime": "2026-07-01T14:15:00.000+02:00"},
        {"value": 4.0, "datetime": "2026-07-01T14:30:00.000+02:00"},
        {"value": 0.0, "datetime": "2026-07-01T14:45:00.000+02:00"}]}},
    {"id": "9999", "attributes": {"values": [{"value": 1.0, "datetime": "2026-07-01T14:00:00.000+02:00"}]}},
]}


class TestPrecios(unittest.TestCase):
    def test_separa_compra_y_mercado(self):
        series = precios.interpretar(RESPUESTA)
        self.assertEqual(series["pvpc"], {"2026-07-01T14:00": 0.15, "2026-07-01T21:00": 0.2105})
        self.assertEqual(series["mercado"], {"2026-07-01T14:00": 0.002})  # media de los cuatro cuartos

    def test_series_de_8760(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "pvpc.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(precios.interpretar(RESPUESTA), f)
            series = precios.series_horarias(2026, ruta)
        self.assertEqual(len(series["pvpc"]), 8760)
        self.assertEqual(series["pvpc"][181 * 24 + 14], 0.15)
        self.assertIsNone(series["pvpc"][0])

    def test_sin_respuesta_no_escribe_un_archivo_vacio(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "pvpc.json")
            with mock.patch.object(precios, "_peticion", side_effect=OSError("sin red")), \
                    mock.patch("builtins.print"):
                with self.assertRaises(RuntimeError):
                    precios.descargar_anio(2026, ruta)
            self.assertFalse(os.path.exists(ruta))

    def test_formato_antiguo_pide_repetir(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "pvpc.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({"2026-01-01T00:00": 0.1}, f)
            with self.assertRaises(ValueError):
                precios.series_horarias(2026, ruta)


if __name__ == "__main__":
    unittest.main()
