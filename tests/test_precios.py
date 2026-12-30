import json
import os
import tempfile
import unittest
from unittest import mock

from casa_sim import model, precios, tariffs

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
    def test_serie_del_ano(self):
        serie = precios.serie_horaria(2026)
        if serie is None:
            self.skipTest("sin datos de PVPC descargados")
        self.assertEqual(len(serie), 8760)
        con_dato = [v for v in serie if v is not None]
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
        self.assertEqual(len(tarifa["excedente_serie"]), 8760)
        r = model.simular(tarifa="pvpc")
        self.assertGreater(r["coste_total_eur"], 0)

    def test_el_excedente_no_se_paga_a_precio_de_compra(self):
        tarifa = model.tarifa_pvpc()
        if tarifa is None:
            self.skipTest("sin datos de PVPC descargados")
        mediodias = [d * 24 + 13 for d in range(181, 212)]  # julio
        compra = sum(tarifa["precios_serie"][h] for h in mediodias)
        venta = sum(tarifa["excedente_serie"][h] for h in mediodias)
        self.assertLess(venta, compra * 0.6)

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

    def test_estimar_mercado_quita_la_parte_fija(self):
        # Mercado conocido más 0,09 en punta y 0,02 en llano: tiene que volver.
        periodos = [tariffs.periodo(h) for h in range(8760)]
        fijo = {"punta": 0.09, "llano": 0.02, "valle": 0.0}
        mercado = [0.0 if h % 24 in (12, 13, 14, 15) else 0.10 for h in range(8760)]
        pvpc = [m + fijo[p] for m, p in zip(mercado, periodos)]
        estimado = precios.estimar_mercado(pvpc, periodos)
        self.assertLess(max(abs(a - b) for a, b in zip(estimado, mercado)), 1e-4)

    def test_separa_compra_y_mercado(self):
        series = precios.interpretar(RESPUESTA)
        self.assertEqual(series["pvpc"], {"2026-07-01T14:00": 0.15, "2026-07-01T21:00": 0.2105})
        self.assertEqual(series["mercado"], {"2026-07-01T14:00": 0.002})  # media de los cuatro cuartos

    def test_descarga_y_lectura(self):
        with tempfile.TemporaryDirectory() as carpeta:
            with mock.patch.object(precios, "_peticion", return_value=RESPUESTA), mock.patch("builtins.print"):
                rutas = precios.descargar_anio(2026, carpeta)
            self.assertEqual([os.path.basename(r) for r in rutas], ["pvpc_2026.json", "mercado_2026.json"])
            with open(rutas[0], encoding="utf-8") as f:
                self.assertEqual(json.load(f)["2026-07-01T14:00"], 0.15)
            pvpc, mercado = precios.serie_horaria(2026, carpeta), precios.serie_mercado(2026, carpeta)
        self.assertEqual(len(pvpc), 8760)
        self.assertEqual(pvpc[181 * 24 + 14], 0.15)
        self.assertEqual(mercado[181 * 24 + 14], 0.002)
        self.assertIsNone(pvpc[0])

    def test_sin_respuesta_no_escribe_un_archivo_vacio(self):
        with tempfile.TemporaryDirectory() as carpeta:
            with mock.patch.object(precios, "_peticion", side_effect=OSError("sin red")), \
                    mock.patch("builtins.print"):
                with self.assertRaises(RuntimeError):
                    precios.descargar_anio(2026, carpeta)
            self.assertEqual(os.listdir(carpeta), [])


if __name__ == "__main__":
    unittest.main()
