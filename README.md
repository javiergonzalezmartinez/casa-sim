# casa-sim · gemelo digital de la casa

Simulación hora a hora de una casa con **10 kWp de placas, aerotermia y batería virtual**: cuánto autoconsume, cuánto vierte a la red y qué pasaría si añadiera una batería, más placas o cambiara de tarifa.

**[Abrir la demo](https://javiergonzalezmartinez.github.io/casa-sim/)** · Python 3.9+, sin dependencias, sin servicios externos.

![Captura de la demo](docs/img/captura.png)

## Qué contesta

- ¿Cuánto de lo que producen las placas gasto de verdad y cuánto regalo a la red?
- ¿Se paga una batería física teniendo la batería virtual de Naturgy?
- ¿Compensa pasarme a discriminación horaria?
- ¿Qué palanca mueve más la factura: placas, batería, tarifa o hábitos?
- ¿Me conviene el PVPC o una tarifa con discriminación horaria? (comparador con los precios reales de Red Eléctrica)
- ¿El modelo se parece a mis facturas? (tabla de contraste, mes a mes)

Los números que salen hoy, con datos reales del contador y del inversor (año 2026):

| | |
|---|---|
| Consumo de la casa | 11.780 kWh/año |
| Producción de las placas | 12.982 kWh/año |
| Autoconsumo | 46 % del consumo (5.429 kWh) |
| Vertido a la red | 7.553 kWh/año |
| Factura de energía | ~424 €/año |
| Término de potencia | 648 €/año |
| **Total** | **~1.072 €/año** |

La casa es suya desde el **1 de julio de 2026**: de ahí en adelante los datos son de la familia (5.445 kWh consumidos y 6.439 producidos en 183 días medidos); lo anterior es el histórico de la instalación, que se queda como referencia.

Cuatro cosas que salen de ahí y no son obvias:

1. **La batería física no se paga.** Con la batería virtual gratis, cada kWh que guardas ahorra 0,078 € y cuesta 420 €/kWh: no amortiza en su vida útil.
2. **El término de potencia es más de la mitad de la factura** (648 € de 1.072 €) y no cambia con placas ni batería.
3. **Cambiarse a discriminación horaria cuesta dinero** en esta casa: la calefacción cae justo en punta (10-14 h y 18-22 h). Son ~349 €/año más.
4. **Gastar menos sí se nota**: un 10 % menos de consumo son ~90 €/año, y mover el agua caliente y la depuradora al mediodía, ~48 €/año.
5. **Su tarifa plana gana a todo lo demás**: con sus curvas reales, el PVPC de 2026 saldría ~284 €/año más caro y una 2.0TD de ejemplo, ~349 € más. La razón es que paga el excedente a 0,06 €/kWh fijos y las horas caras del PVPC coinciden con la calefacción.

## Cómo se usa

```bash
python3 -m casa_sim resumen     # indicadores del año base
python3 -m casa_sim validar     # el modelo sintético contra lo medido
python3 -m casa_sim palancas    # qué se puede hacer y cuánto ahorra
python3 -m casa_sim precios     # descarga el PVPC real del año (Red Eléctrica, sin clave)
python3 -m casa_sim demo        # regenera docs/datos.js (lo que lee la web)
python3 -m unittest discover -s tests
```

La web no necesita servidor: abre `docs/index.html` en el navegador y funciona.

## Qué es real y qué es sintético

Es lo primero que dice la web y conviene repetirlo aquí.

**Real y medido:**

- Consumo y producción **diarios**, medidos por el contador y el inversor de SolarEdge (sitio 1778147, 10,62 kWp, 2 inversores, 26 optimizadores). 341 de los 365 días de 2026 tienen dato.
- Tarifa Naturgy "Por Uso": 0,138153 €/kWh plano, excedente a 0,06 €/kWh con batería virtual.
- 10 kW de potencia contratada, ~54 €/mes de término de potencia.

**Modelado (y así se dice en la web):**

- El **reparto dentro del día**: los totales diarios son medidos, la forma horaria sale de un modelo físico (grados-día, COP de la aerotermia, geometría solar para la latitud de Talavera). Es la siguiente cosa que se afina, con días horarios de muestra.
- Los días sin dato (24 de 365) usan el perfil sintético.
- Precio de la batería y de ampliar placas.

El modelo sintético del principio sigue disponible (`simular(usar_reales=False)`) y la web lo enseña contra lo medido: se quedaba un 40 % corto de consumo.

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
