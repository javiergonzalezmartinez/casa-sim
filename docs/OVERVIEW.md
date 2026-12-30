# Cómo funciona el modelo

Todo se calcula para un año de 8.760 horas. No hay datos de satélite ni servicios externos: la física está escrita a mano y el nivel lo fijan los totales diarios medidos. Las secciones 1 y 2 describen el modelo físico, del que hoy sólo se usa la forma de cada día.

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
2. Paso de hora de reloj a hora solar: longitud, ecuación del tiempo y horario de verano. En Talavera el sol culmina hacia las 13:20 en invierno y las 14:20 en verano. El consumo va en hora de reloj, así que la producción también.
3. Irradiancia de cielo claro: Haurwitz para la global horizontal, Erbs para la fracción difusa, incidencia sobre el plano a 30° y orientación sur.
4. Factor de nubosidad diario con semilla fija (reproducible), con media 1 en cada mes.
5. Escalado mensual para que el total coincida con el rendimiento calibrado.

El rendimiento calibrado es de **~1.140 kWh/kWp al año**, que sale de que en julio se viertan ~1.000 kWh con 10 kWp. Está por debajo del óptimo teórico de Toledo (~1.600 kWh/kWp): puede ser orientación, sombras o el optimizador que lleva sin comunicar desde el 27 de noviembre. **Es una pregunta abierta, no una conclusión.**

## 3. Batería

Despacho voraz hora a hora: carga todo el excedente hasta llenar y descarga todo el déficit hasta vaciar. 90 % de profundidad de descarga, 90 % de rendimiento de ida y vuelta repartido entre carga y descarga, 5 kW de potencia máxima. No es un optimizador; es lo que hace un inversor híbrido sin gestión. Los ciclos son la energía descargada entre la capacidad nominal.

## 4. Tarifa y batería virtual

- Precio por hora: plano en Naturgy "Por Uso"; punta/llano/valle en la tarifa con discriminación horaria (laborables: punta 10-14 y 18-22 h, valle 0-8 h, resto llano; fines de semana y festivos nacionales de fecha fija, todo valle); precio real de cada hora en el PVPC.
- El excedente se paga a 0,06 €/kWh. En el PVPC se paga a precio de mercado, que a mediodía es mucho menor que el de compra.
- Cada mes el excedente descuenta como mucho lo que se ha comprado: es el tope legal.
- Con batería virtual, lo que pasa del tope queda como saldo y descuenta las facturas siguientes enteras, término de potencia incluido ([condiciones de Naturgy](https://www.naturgy.es/files/Condiciones_BV.pdf)). Sin ella, se pierde.
- El término de potencia son 5,4 €/mes por kW contratado: 54 €/mes con 10 kW.

## 5. Coche eléctrico, impuestos y rentabilidad

- **Coche:** 18 kWh cada 100 km en el enchufe, el mismo gasto todos los días. Carga de 1 a 7 h, de 12 a 17 h o desde las 19 h.
- **Impuestos:** el eléctrico (5,11 %) y encima el IVA (21 %), sobre lo que se paga cada mes. Van apagados hasta saber si los precios de la factura ya los llevan.
- **Rentabilidad:** lo que cuesta lo añadido contra lo que baja la factura, con las mismas cargas y una subida anual de la luz que se elige. No cuenta que la batería se degrade ni que haya que cambiarla.
- **Mejor combinación:** prueba 0, 5, 10 y 15 paneles más, 0 a 15 kWh de batería, las tres tarifas y las tres formas de cargar el coche, y se queda con lo que menos cuesta en 15 años.

## 6. Datos reales (desde diciembre de 2026)

`datos/diario_2026.json` trae el consumo y la producción **diarios** medidos por el contador y el inversor de SolarEdge (sitio 1778147). Los baja `herramientas/sincronizar.py` con la API v2, que necesita OAuth y rota el `refresh_token` en cada llamada. `casa_sim/reales.py` los reparte por horas en `datos/reales.json`.

- 340 de los 365 días de 2026 tienen medida completa. El día de la descarga no cuenta, porque está a medias.
- Los 25 restantes, casi todos del corte del 29 de mayo al 20 de junio, llevan la media de los cinco días medidos anteriores y los cinco posteriores.
- Dentro de cada día, el reparto horario se hace con la forma del modelo escalada al total medido. **Los totales son reales; la forma de la hora es modelada.**
- La familia se mudó el **1 de julio de 2026**. De ahí en adelante el consumo es suyo (5.421 kWh en 182 días medidos); antes, el histórico es del dueño anterior.
- Del 11 al 21 de junio la producción medida es la mitad de la normal (~34 kWh al día en vez de ~62). Puede que uno de los dos inversores estuviera parado o sin comunicar.

## 7. Validación

Los totales de cada día son medidos, así que compararlos no dice nada. Lo que hay que comprobar es a qué hora se gasta.

Para eso sirven los kWh que factura Naturgy, porque comprar o no comprar depende de la hora:

| Julio | Modelo | Anotado | Error |
|---|---|---|---|
| Compra a la red | 330 kWh | ~220 kWh | +50 % |
| Vertido | 1.073 kWh | ~1.000 kWh | +7 % |

El modelo compra de más porque multiplica todas las cargas por igual para llegar al total medido, incluida el agua caliente de las siete de la mañana. Lo que falta en verano es más probable que sea refrigeración, por la tarde. Se ha probado cuánto importa:

| Forma del día | Factura anual | Ahorro de la batería de 10 kWh |
|---|---|---|
| Todo lo que falta es climatización | 1.093 € | 131 € |
| La actual | 1.147 € | 170 € |
| Consumo plano las 24 h | 1.198 € | 171 € |

La factura se mueve un 5 % y ninguna conclusión cambia: con cualquiera de las tres, la batería tarda más de 24 años en pagarse y la discriminación horaria sale más cara.

## 8. Limitaciones

- El reparto dentro del día es modelado, salvo que se cargue el CSV del contador en la web.
- Son medias de una hora: no se ven los picos de minutos.
- No se sabe si los 0,138 €/kWh y los 54 €/mes llevan impuestos. Si no los llevan, la factura real es cerca de un 27 % mayor.
- La potencia contratada se trata como proporcional (5,4 €/kW al mes). El modelo no sabe si 8 kW bastan: eso lo dice el maxímetro.
- El precio del excedente en el PVPC es una estimación mientras no esté `datos/mercado_2026.json`.
- No modela el arranque de la aerotermia ni el consumo de standby del inversor.
- El saldo de la batería virtual caduca a los cinco años y se pierde al cambiar de comercializadora. El modelo no llega a acumular tanto.

## 9. Comparador de tarifas

Además de la tarifa plana de Naturgy, el modelo calcula qué pasaría con:

- **PVPC 2.0TD** con los precios reales de 2026 hora a hora, de la API pública de Red Eléctrica (`apidatos.ree.es`, sin clave ni registro, 8.759 horas).
- **Discriminación horaria de ejemplo** (2.0TD con precios fijos de septiembre de 2026), como referencia.

Resultado con sus curvas: Naturgy 1.147 €/año, 2.0TD 1.416 € y PVPC 1.536 €. Es energía y término de potencia, sin impuestos ni alquiler del contador.

**Cuánto paga el PVPC por el excedente.** No paga el precio PVPC, que lleva dentro los peajes y cargos, sino el del mercado. Esa serie todavía no está descargada, así que se estima quitando al PVPC la parte fija de cada periodo: el percentil 1 del año, que da 0,093 €/kWh en punta, 0,026 en llano y 0 en valle. Sale un excedente medio de 0,058 €/kWh, algo alto, a favor del PVPC. Incluso pagándolo a precio PVPC completo, que no ocurre, Naturgy seguiría siendo 259 €/año más barata.

## 10. Lo siguiente

1. Bajar la curva horaria de SolarEdge y quitar la forma modelada.
2. Mirar en la factura si los precios llevan impuestos, y en i-de el maxímetro de enero y febrero.
3. Repetir `python3 -m casa_sim precios` para tener el mercado diario y quitar la estimación del excedente.
4. Comparar también con ofertas indexadas del mercado libre, si aparece una serie pública fiable.
