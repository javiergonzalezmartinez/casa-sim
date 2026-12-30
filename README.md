# casa-sim · gemelo digital de la casa

Simulación hora a hora de una casa con **10 kWp de placas, aerotermia y batería virtual**: cuánto autoconsume, cuánto vierte a la red y qué pasaría si añadiera una batería, más placas o cambiara de tarifa.

Simulación hora a hora de una casa con **10 kWp de placas, aerotermia y batería virtual**: cuánto autoconsume, cuánto vierte a la red y qué pasaría si añadiera una batería, más placas o cambiara de tarifa.

**[Abrir la demo](https://javiergonzalezmartinez.github.io/casa-sim/)** · Python 3.9+, sin dependencias, sin servicios externos.

![Captura de la demo](docs/img/captura.png)

## Qué contesta

- ¿Cuánto de lo que producen las placas gasto de verdad y cuánto regalo a la red?
- ¿Se paga una batería física teniendo la batería virtual de Naturgy?
- ¿Compensa pasarme a discriminación horaria?
- ¿Qué palanca mueve más la factura: placas, batería, tarifa o hábitos?
- ¿El modelo se parece a mis facturas? (tabla de contraste, mes a mes)

Los números que salen hoy, con los datos que hay:

| | |
|---|---|
| Consumo de la casa | ~6.950 kWh/año |
| Producción de las placas | ~11.400 kWh/año |
| Autoconsumo | ~42 % del consumo |
| Factura de energía | ~194 €/año |
| Término de potencia | 648 €/año |
| **Total** | **~842 €/año** |
| Saldo virtual sin usar al acabar el año | ~147 € |

Tres cosas que salen de ahí y no son obvias:

1. **La batería física no se paga.** Con la batería virtual gratis, cada kWh que guardas ahorra 0,078 € y cuesta 420 €/kWh: no amortiza en la vida útil. Lo que sí mueve la aguja es el término de potencia, que es el 77 % de la factura.
2. **Cambiarse a discriminación horaria cuesta dinero** en esta casa: la calefacción cae justo en punta (10-14 h y 18-22 h).
3. **Sobra excedente**: a final de año quedan ~147 € de saldo virtual sin usar. Producir más no arregla nada; usarlo sí.

## Cómo se usa

```bash
python3 -m casa_sim resumen     # indicadores del año base
python3 -m casa_sim validar     # el modelo contra los cuatro datos reales
python3 -m casa_sim palancas    # qué se puede hacer y cuánto ahorra
python3 -m casa_sim demo        # regenera docs/datos.js (lo que lee la web)
python3 -m unittest discover -s tests
```

La web no necesita servidor: abre `docs/index.html` en el navegador y funciona.

## Qué es real y qué es sintético

Es lo primero que dice la web y conviene repetirlo aquí.

**Real**, de sus facturas y de su instalación:

- Tarifa Naturgy "Por Uso": 0,138153 €/kWh plano, excedente a 0,06 €/kWh con batería virtual.
- 10 kW de potencia contratada, ~54 €/mes de término de potencia.
- Consumo de ~220 kWh en un mes de verano y ~1.250 kWh en uno de invierno.
- 10 kWp de placas y ~1.000 kWh/mes de vertido en verano (portal de SolarEdge).

**Sintético**, calibrado con lo anterior:

- La forma horaria del consumo y de la producción. Sale de un modelo físico (grados-día, COP de la aerotermia, geometría solar para la latitud de Talavera) ajustado a esos cuatro datos, no de lecturas del contador.
- Orientación e inclinación de las placas (sur, 30°), precio de la batería y de ampliar placas.

**Ya localizado, pendiente de conectar.** La instalación está en SolarEdge como sitio **1778147**: 10,62 kWp, 2 inversores, 26 optimizadores y contador de producción **y** consumo, con histórico desde 2020. La API v1 se apagó el 3 de noviembre de 2026 y la v2 pide una aplicación OAuth, así que mientras llega la credencial el modelo trabaja con 10 kWp y perfiles sintéticos. Cuando lleguen los datos reales se sustituyen sin tocar el modelo: ver `datos/LEEME.md`. El importador de CSV ya funciona con exports de SolarEdge o de la distribuidora.

## Estructura

```
casa_sim/params.py        todos los supuestos, cada uno con su procedencia
casa_sim/solar.py         geometría solar y producción horaria
casa_sim/profiles.py      demanda horaria de la casa
casa_sim/battery.py       despacho de la batería
casa_sim/tariffs.py       precios por hora, excedentes y batería virtual
casa_sim/model.py         el año completo, la validación y las palancas
casa_sim/solaredge.py     importador de CSV (SolarEdge o distribuidora)
casa_sim/solaredge_api.py cliente de la API de monitorización
casa_sim/demo.py          genera docs/datos.js
docs/                     la web (GitHub Pages), sin build ni dependencias
tests/                    35 pruebas con unittest
```

## Licencia

MIT, © 2026 Javier González Martínez.
