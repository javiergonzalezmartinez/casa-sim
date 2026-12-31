# casa-sim · gemelo digital de la casa

Una casa con **10,62 kWp de placas, aerotermia y batería virtual**, hora a hora: qué produce, qué gasta, qué paga y qué cambiaría con una batería, un coche eléctrico, más placas u otra tarifa.

**[Abrir el simulador](https://javiergonzalezmartinez.github.io/casa-sim/)** · Python 3.9+, sin dependencias, sin servicios externos.

![La casa dibujada, con el sol, las placas y la factura del año](docs/img/captura.png)

## Qué se puede hacer

- **Ver un día cualquiera de 2026** en la casa dibujada: el sol en su sitio, las nubes de ese día y la energía moviéndose entre placas, casa, batería, coche y red.
- **Probar cambios** y ver la factura al momento: placas, batería, coche eléctrico, potencia, tarifa, gasto, precios e impuestos.
- **Buscar la mejor combinación** a 15 años y ver cuándo se paga lo que se pone.
- **Mirar el año en 365 azulejos**: amarillo lo que dieron las placas, azul lo que gastó la casa.
- **Cargar el CSV del contador** para cambiar las horas estimadas por las de verdad. Se lee en el navegador y no sale de él.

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
5. **La tarifa plana gana a todo lo demás**: con sus curvas, el PVPC de 2026 saldría ~574 €/año más caro. Paga el excedente a precio de mercado, que a mediodía es bajo, y sus horas caras coinciden con la calefacción.

## Cómo se usa

```bash
python3 -m casa_sim resumen     # indicadores del año base
python3 -m casa_sim validar     # el reparto por horas contra las facturas
python3 -m casa_sim palancas    # qué se puede hacer y cuánto ahorra
python3 -m casa_sim precios     # descarga el PVPC y el mercado de 2026 (Red Eléctrica, sin clave)
python3 -m casa_sim reconstruir # rehace datos/reales.json desde los totales diarios
python3 -m casa_sim demo        # regenera docs/datos.js (lo que lee la web)
python3 -m unittest discover -s tests
node tests/motor.test.js        # el navegador calcula lo mismo que Python
node tests/contador.test.js     # el lector del CSV del contador
```

La web no necesita servidor: abre `docs/index.html` en el navegador y funciona.

## Qué es real y qué es estimado

**Real y medido:**

- Consumo y producción **diarios**, medidos por el contador y el inversor de SolarEdge (sitio 1778147, 10,62 kWp, 2 inversores, 26 optimizadores). 341 de los 365 días de 2026 tienen dato completo; los que no lo tienen se marcan en la web.
- **Curva horaria del contador**: el CSV de i-DE (distribuidora), 4.848 horas del 11 de junio al 29 de diciembre de 2026, sin CUPS ni dirección. Donde hay contador, manda el contador para lo que se compra y lo que se vierte.
- **Medidor de red del inversor**: importación y exportación cada 15 minutos, del contador 5059507 de la instalación. Se usa en los días en que i-DE da el vertido imposible o aún no los ha publicado (`docs/datos/medidor_horario_2026.csv`): 24 días y 559 horas. Cuando i-DE está bien, las dos fuentes cuadran con una diferencia mediana de 0,25 kWh al día.
- **Avisos del inversor**: la web lee los avisos abiertos de SolarEdge (`docs/datos/avisos.json`) y los enseña mientras estén abiertos. Hoy hay uno: el optimizador 2.1.3 (serie 15AAEFD5-83) no comunica desde el 27 de noviembre de 2026. Un fallo de comunicación no implica que la placa deje de producir; hay que pedirle al instalador que lo revise.
- **Rendimiento medido**: 12.414 kWh con 10,62 kWp son 1.169 kWh por cada kWp instalado, contando los 351 días con medida del inversor.
- Tarifa Naturgy "Por Uso": 0,138153 €/kWh plano, excedente a 0,06 €/kWh con batería virtual.
- 10 kW de potencia contratada, ~54 €/mes de término de potencia.
- PVPC de 2026 hora a hora, de Red Eléctrica.

**Modelado (y así se dice en la web):**

- El **reparto dentro del día**: los totales diarios son medidos, la forma horaria sale de un modelo físico (grados-día, COP de la aerotermia, posición del sol en Talavera en hora de reloj). Es la siguiente cosa que se afina, con datos horarios de SolarEdge.
- Los días sin dato llevan la media de los días medidos más cercanos, y la web avisa de que ese día es estimación.
- **Qué fuente manda en cada cosa**: el contador de i-DE en lo que se compra y se vierte; el inversor de SolarEdge en lo que se gasta y en lo que producen las placas. i-DE publica con un día de retraso, así que el día de hoy va estimado.
- El contador de i-DE trae días sueltos con el vertido a cero aunque las placas dieran de sobra, y un día con más vertido que producción. El lector los detecta y los trata como hueco; en esos días, y en los que i-DE no ha publicado, esas horas las pone el medidor del inversor, que mide lo mismo al otro lado del cable.
- Lo que paga el PVPC por el excedente: el precio real del mercado diario de Red Eléctrica, hora a hora (serie 600).
- Precio de la batería y de ampliar placas, y lo que gasta el coche (18 kWh cada 100 km).

Para actualizar los datos: `python3 herramientas/sincronizar.py`, `python3 herramientas/solaredge_extra.py` (avisos, medidor y últimas 24 horas) y después `python3 -m casa_sim demo`. Los detalles están en `datos/LEEME.md`.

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
casa_sim/solaredge_v2.py  cliente de la API v2 con OAuth
herramientas/             descarga desde SolarEdge
casa_sim/demo.py          genera docs/datos.js
docs/                     la web (GitHub Pages), sin build ni dependencias
  motor.js                el mismo cálculo que Python, en el navegador
  contador.js             lector del CSV de la distribuidora
  escena.js               la casa dibujada
  graficos.js, app.js     los gráficos y los mandos
  fuentes/                Alegreya Sans, licencia OFL
tests/                    60 pruebas con unittest y dos archivos con node
```

## Licencia

MIT, © 2026 Javier González Martínez.
