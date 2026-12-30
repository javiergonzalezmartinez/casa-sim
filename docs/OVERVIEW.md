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

## 5. Validación

| Dato | Modelo | Real | Error |
|---|---|---|---|
| Consumo en enero | 1.239 kWh | 1.250 kWh | −0,9 % |
| Consumo en julio | 232 kWh | 220 kWh | +5,5 % |
| Vertido en julio | 1.183 kWh | ~1.000 kWh | +18,3 % |
| Pico de demanda | 3,7 kW | 5,4 kW | −31 % |

El pico sale bajo porque el modelo promedia cada hora y la captura del inversor es un instante con depuradora, agua caliente y cocina a la vez. Se corrige con datos a 15 minutos.

## 6. Limitaciones

- El consumo es sintético. La tabla de contraste de la web existe para corregirlo con los meses reales.
- No modela el arranque de la aerotermia ni el consumo de standby del inversor.
- No hay precios de mercado ni vertido a precio horario: el excedente va a 0,06 €/kWh fijos.
- No incluye coche eléctrico. Si llega, es una carga nueva de 2.500-3.500 kWh/año y cambia el resultado de la batería.
- El saldo de la batería virtual se modela como euros que se arrastran sin caducidad; en la factura real conviene comprobar topes y condiciones.

## 7. Lo siguiente

1. Sustituir el perfil sintético por la producción real de SolarEdge (CSV o API, ver `datos/LEEME.md`).
2. Cargar la curva horaria de la distribuidora para validar la demanda.
3. Añadir el coche eléctrico como carga configurable.
4. Comparar el término de potencia con la potencia realmente demandada, cuando haya un invierno de datos.
