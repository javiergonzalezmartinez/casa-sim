# casa-sim · gemelo digital de la casa

Simulación hora a hora de una casa con **10,62 kWp de placas, aerotermia y batería virtual**: cuánto autoconsume, cuánto vierte a la red y qué pasaría si añadiera una batería, más placas o cambiara de tarifa.

**[Abrir la demo](https://javiergonzalezmartinez.github.io/casa-sim/)** · Python 3.9+, sin dependencias, sin servicios externos.

![Captura de la demo](docs/img/captura.png)

## Qué contesta

- ¿Cuánto de lo que producen las placas gasto de verdad y cuánto regalo a la red?
- ¿Se paga una batería física teniendo la batería virtual de Naturgy?
- ¿Compensa pasarme a discriminación horaria?
- ¿Qué palanca mueve más la factura: placas, batería, tarifa o hábitos?
- ¿Me conviene el PVPC? (comparador con los precios reales de Red Eléctrica, hora a hora)
- ¿El modelo se parece a mis facturas? (tabla de contraste, mes a mes)

Los números que salen hoy, con los totales diarios del contador y del inversor (año 2026):

| | |
|---|---|
| Consumo de la casa | 12.284 kWh/año |
| Producción de las placas | 12.988 kWh/año |
| Autoconsumo | 44 % del consumo (5.358 kWh) |
| Vertido a la red | 7.630 kWh/año |
| Compra a la red | 957 €/año |
| Descuento por el excedente | −458 €/año |
| Término de potencia | 648 €/año |
| **Total** | **~1.150 €/año** |

El total se mueve entre 1.090 y 1.200 € según a qué horas se gaste dentro del día, que es lo que aún no está medido. Y va **sin impuestos añadidos**: falta mirar en la factura si 0,138 €/kWh y 54 €/mes ya llevan IVA e impuesto eléctrico.

La casa es suya desde el **1 de julio de 2026**: de ahí en adelante los datos son de la familia (5.421 kWh consumidos en 182 días medidos); lo anterior es el histórico de la instalación, que se queda como referencia.

Cinco cosas que salen de ahí y no son obvias:

1. **La batería física no se paga.** Una de 10 kWh ahorra unos 170 €/año y cuesta 4.200 €: 25 años, cuando suelen garantizarse 10. Con la batería virtual gratis, cada kWh guardado ahorra sólo 7 céntimos.
2. **El término de potencia es más de la mitad de la factura** (648 € de 1.147 €). No cambia con placas ni batería, pero sí bajando potencia: de 10 a 8 kW son 130 €/año, si el maxímetro de invierno lo permite.
3. **Cambiarse a discriminación horaria cuesta dinero** en esta casa: ~270 €/año más, porque se pierde la batería virtual y la calefacción cae en punta (10-14 h y 18-22 h).
4. **Gastar menos sí se nota**: un 10 % menos de consumo son ~134 €/año, y calentar el agua a mediodía, ~40 €/año.
5. **La tarifa plana gana a todo lo demás**: con sus curvas, el PVPC de 2026 saldría ~390 €/año más caro. Paga el excedente a precio de mercado, que a mediodía es bajo, y sus horas caras coinciden con la calefacción.

## Cómo se usa

```bash
python3 -m casa_sim resumen     # indicadores del año base
python3 -m casa_sim validar     # el modelo sintético contra lo medido
python3 -m casa_sim palancas    # qué se puede hacer y cuánto ahorra
python3 -m casa_sim precios     # descarga el PVPC y el mercado de 2026 (Red Eléctrica, sin clave)
python3 -m casa_sim reconstruir # rehace datos/reales.json desde los totales diarios
python3 -m casa_sim demo        # regenera docs/datos.js (lo que lee la web)
python3 -m unittest discover -s tests
node tests/motor.test.js        # el navegador calcula lo mismo que Python
```

La web no necesita servidor: abre `docs/index.html` en el navegador y funciona.

## Qué es real y qué es sintético

Es lo primero que dice la web y conviene repetirlo aquí.

**Real y medido:**

- Consumo y producción **diarios**, medidos por el contador y el inversor de SolarEdge (sitio 1778147, 10,62 kWp, 2 inversores, 26 optimizadores). 340 de los 365 días de 2026 tienen dato completo.
- Tarifa Naturgy "Por Uso": 0,138153 €/kWh plano, excedente a 0,06 €/kWh con batería virtual.
- 10 kW de potencia contratada, ~54 €/mes de término de potencia.
- PVPC de 2026 hora a hora, de Red Eléctrica.

**Modelado (y así se dice en la web):**

- El **reparto dentro del día**: los totales diarios son medidos, la forma horaria sale de un modelo físico (grados-día, COP de la aerotermia, posición del sol en Talavera en hora de reloj). Es la siguiente cosa que se afina, con datos horarios de SolarEdge.
- Los días sin dato (25 de 365) llevan la media de los días medidos más cercanos.
- Lo que paga el PVPC por el excedente, estimado a partir del propio PVPC hasta que se descargue el mercado diario.
- Precio de la batería y de ampliar placas.

El modelo sintético del principio sigue disponible (`simular(usar_reales=False)`) y la web lo enseña contra lo medido: se quedaba un 40 % corto de consumo.

Para actualizar los datos: `python3 herramientas/sincronizar.py` y después `python3 -m casa_sim demo`. Los detalles están en `datos/LEEME.md`.

## Estructura

```
casa_sim/params.py        todos los supuestos, cada uno con su procedencia
casa_sim/solar.py         geometría solar y producción horaria
casa_sim/profiles.py      demanda horaria de la casa
casa_sim/battery.py       despacho de la batería
casa_sim/tariffs.py       precios por hora, excedentes y batería virtual
casa_sim/model.py         el año completo, la validación y las palancas
casa_sim/reales.py        reparte por horas los totales diarios medidos
casa_sim/precios.py       PVPC y mercado diario de Red Eléctrica
casa_sim/solaredge.py     importador de CSV (SolarEdge o distribuidora)
casa_sim/solaredge_v2.py  cliente de la API v2 con OAuth
herramientas/             descarga desde SolarEdge
casa_sim/demo.py          genera docs/datos.js
docs/                     la web (GitHub Pages), sin build ni dependencias
tests/                    63 pruebas con unittest y una de paridad con node
```

## Licencia

MIT, © 2026 Javier González Martínez.
