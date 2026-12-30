# Meter datos reales

El modelo arranca con perfiles sintéticos calibrados. Aquí se explica cómo sustituirlos por lo que de verdad pasó en la casa.

## Producción (SolarEdge)

**Opción A, CSV del portal.** En monitoring.solaredge.com: *Dashboard → Charts → Export → CSV*, con resolución horaria y el año entero. Después:

```bash
python3 -m casa_sim importar datos/mi_export.csv
```

El importador busca solo la columna de fecha y la de potencia (o energía) y acepta separador `,` o `;`, fechas ISO o `dd/mm/aaaa` y decimales con coma o con punto. Vale también para la curva de la distribuidora.

**Opción B, API v2.** La v1 se apagó el 3 de noviembre de 2026, así que lo que hay en internet ya no vale. La v2 pide una aplicación creada en el *developer console* de SolarEdge y autentica con OAuth 2.0 o con una cabecera `X-API-Key`. El cliente está escrito (`casa_sim/solaredge_api.py`) pero **sin probar**: falta la credencial.

```bash
export SOLAREDGE_API_KEY=...
python3 -m casa_sim solaredge --sitios
python3 -m casa_sim solaredge --site-id 1234567 --anio 2026
```

Dos cosas que conviene saber antes de pedirle nada al instalador: el portal de monitorización **no funciona en móvil**, sólo en ordenador; y con la v2 un propietario puede darse de alta en el *developer console* y autorizar su propia instalación sin pasar por la cuenta del instalador.

## Consumo (distribuidora)

El portal de la distribuidora (i-de) deja descargar la curva de consumo horaria del contrato por CUPS. Se exporta a CSV y se lee con el mismo importador. Es el dato que convierte el contraste mes a mes de la web en una validación de verdad.

## Dónde se cambia

- `casa_sim/params.py`: todos los supuestos, cada uno marcado como `factura`, `medido` o `supuesto`.
- `casa_sim/profiles.py`: la forma del consumo (si algún día hay curva real, se sustituye `demanda_horaria_w`).
- `docs/datos.js`: se regenera con `python3 -m casa_sim demo`. No se edita a mano.
