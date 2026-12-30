# Cómo funciona el modelo

Todo se calcula para un año de 8.760 horas. No hay datos de satélite ni servicios externos: la física está escrita a mano y el nivel lo fijan los cuatro datos reales de la casa.

## 1. Demanda

La casa tiene cuatro cargas:

| Carga | Cómo se modela | Orden de magnitud |
|---|---|---|
| Calefacción (aerotermia) | Grados-día con base 18 °C sobre la temperatura media diaria, dividido por el COP del momento | 4.580 kWh/año |
| Agua caliente (aerotermia) | 1,7 kWh/día eléctricos, dos cargas diarias tras las duchas, más consumo si el agua entra fría | 660 kWh/año |
| Depuradora | 0,55 kW × 5 h/día, de abril a octubre | 590 kWh/año |
| Casa (nevera, luz, cocina, standby) | Perfil horario distinto entre semana y fin de semana | 1.110 kWh/año |

El COP de la aerotermia no es constante: `COP = 3,0 + 0,10 · (T − 7)`, entre 1,9 y 4,5. Con 7 °C da 3,0 y con 0 °C da 2,3, que es lo que hace una bomba aire-agua real.

Los dos parámetros que se ajustan a las facturas son el consumo base diario y la pérdida térmica de la casa (0,376 kW/K). Con ellos, enero sale a ~1.240 kWh y julio a ~232 kWh.

## 2. Producción

1. Posición del sol para la latitud de Talavera (39,96° N) con la declinación de Cooper.
2. Irradiancia de cielo claro: Haurwitz para la global horizontal, Erbs para la fracción difusa, incidencia sobre el plano a 30° y azimut sur.
3. Factor de nubosidad diario con semilla fija (reproducible), con media 1 en cada mes.
4. Escalado mensual para que el total coincida con el rendimiento calibrado.

El rendimiento calibrado es de **~1.140 kWh/kWp al año**, que sale de que en julio se viertan ~1.000 kWh con 10 kWp. Está por debajo del óptimo teórico de Toledo (~1.600 kWh/kWp): puede ser orientación, sombras o el optimizador que lleva sin comunicar desde el 27 de noviembre. **Es una pregunta abierta, no una conclusión.**

## 3. Batería

Despacho voraz hora a hora: carga todo el excedente hasta llenar y descarga todo el déficit hasta vaciar. 90 % de profundidad de descarga, 90 % de rendimiento de ida y vuelta repartido entre carga y descarga, 5 kW de potencia máxima. No es un optimizador; es lo que hace un inversor híbrido sin gestión.

## 4. Tarifa y batería virtual

- Precio por hora: plano en Naturgy "Por Uso"; punta/llano/valle en la tarifa con discriminación horaria (laborables: punta 10-14 y 18-22 h, valle 0-8 h, resto llano; fines de semana todo valle).
- El excedente se paga a 0,06 €/kWh.
- Con batería virtual, el valor del excedente se resta de la factura del mes y lo que sobra queda como saldo para los meses siguientes. Sin ella, lo que sobra se pierde.
- El término de potencia se cuenta aparte (54 €/mes) porque no depende de nada de lo anterior.

## 5. Datos reales (desde diciembre de 2026)

El modelo ya no adivina: `datos/reales.json` trae el consumo y la producción **diarios** medidos por el contador y el inversor de SolarEdge (sitio 1778147). Se descargan con `herramientas/sincronizar.py` y la API v2, que necesita OAuth y rota el `refresh_token` en cada llamada.

- 341 de los 365 días de 2026 tienen medida. Los 24 restantes usan el perfil sintético y se pueden contar en la web.
- Dentro de cada día, el reparto horario se hace con la forma del modelo (grados-día, COP, geometría solar) escalada al total medido. **Los totales son reales; la forma de la hora es modelada**, y así se dice.
- La familia se mudó el **1 de julio de 2026**. De ahí en adelante el consumo es suyo (5.445 kWh en 183 días medidos); antes, el histórico es del dueño anterior y sólo sirve de referencia.

## 6. Validación

El modelo sintético del principio, contra lo que mide el contador:

| Dato | Modelo sintético | Medido | Error |
|---|---|---|---|
| Consumo en enero | 1.239 kWh | 1.783 kWh | −30,5 % |
| Consumo en julio | 232 kWh | 1.081 kWh | −78,5 % |
| Consumo en diciembre | 1.209 kWh | 1.329 kWh | −9,0 % |
| Consumo del año | 6.948 kWh | 11.566 kWh | −39,9 % |
| Producción del año | 12.086 kWh | 12.071 kWh | +0,1 % |

La producción acertaba; el consumo se quedaba corto por todos lados, y sobre todo en verano: los ~220 kWh de julio que teníamos anotados eran la energía **facturada** de la red, no lo que gasta la casa. Por eso el proyecto pasa a usar el dato medido.

El pico sale bajo porque el modelo promedia cada hora y la captura del inversor es un instante con depuradora, agua caliente y cocina a la vez. Se corrige con datos a 15 minutos.

## 7. Limitaciones

- El consumo es sintético. La tabla de contraste de la web existe para corregirlo con los meses reales.
- No modela el arranque de la aerotermia ni el consumo de standby del inversor.
- No hay precios de mercado ni vertido a precio horario: el excedente va a 0,06 €/kWh fijos.
- No incluye coche eléctrico. Si llega, es una carga nueva de 2.500-3.500 kWh/año y cambia el resultado de la batería.
- El saldo de la batería virtual se modela como euros que se arrastran sin caducidad; en la factura real conviene comprobar topes y condiciones.

## 8. Comparador de tarifas

Además de la tarifa plana de Naturgy, el modelo calcula qué pasaría con:

- **PVPC 2.0TD** con los precios reales de 2026 hora a hora, descargados de la API pública de Red Eléctrica (`apidatos.ree.es`, sin clave ni registro, 8.759 horas). El excedente se paga a precio de mercado hora a hora, como en la compensación simplificada, no a 0,06 fijos.
- **Discriminación horaria de ejemplo** (2.0TD con precios fijos de septiembre de 2026), como referencia.

Resultado con sus curvas: Naturgy 1.072 €/año, PVPC 1.356 € y 2.0TD 1.421 €. La comparación es de energía y término de potencia; no incluye impuestos ni el alquiler del contador, que son parecidos en las tres.

## 9. Lo siguiente

1. Bajar días horarios de muestra (primavera, verano, otoño, invierno) y afinar la forma del día, que ahora es modelada.
2. Completar los 24 días sin dato y traer el histórico desde 2020 como referencia.
3. Comparar también con ofertas indexadas del mercado libre, si aparece una serie pública fiable.
3. Añadir el coche eléctrico como carga configurable.
4. Comparar el término de potencia con la potencia realmente demandada, cuando haya un invierno de datos.
