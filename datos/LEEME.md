# Los datos y cómo se actualizan

| Archivo | Qué es | Quién lo escribe |
|---|---|---|
| `diario_2026.json` | Totales diarios medidos por SolarEdge | `herramientas/sincronizar.py` |
| `reales.json` | Esos totales repartidos por horas. Es lo que lee el modelo | `sincronizar.py` o `python3 -m casa_sim reconstruir` |
| `pvpc_2026.json` | PVPC hora a hora, en €/kWh | `python3 -m casa_sim precios` |
| `mercado_2026.json` | Mercado diario hora a hora: lo que vale el excedente en el PVPC. **Falta** | la misma orden |

Después de cambiar cualquiera de ellos hay que regenerar la web con `python3 -m casa_sim demo`.

## SolarEdge por API v2

La v1 se apagó el 3 de noviembre de 2026, así que lo que hay en internet ya no vale. La v2 pide una aplicación del *developer console* de SolarEdge y autentica con OAuth 2.0. El secreto y los tokens van **fuera del repositorio**; sus rutas se pasan por variables de entorno:

```bash
export SOLAREDGE_SECRET_PATH=...   # archivo con el secreto del cliente
export SOLAREDGE_TOKENS_PATH=...   # JSON con el refresh_token; se reescribe en cada uso
export SOLAREDGE_CRUDO_PATH=...    # carpeta para guardar las respuestas
python3 herramientas/sincronizar.py --desde 2026-01 --hasta 2026-12
```

Los meses ya cerrados se leen de la copia guardada. El mes en curso se pide siempre, y el día de la descarga no cuenta como medido porque está a medias.

`--hora 2026-07-15` baja además la curva horaria de un día a `horario_muestra.json`. El modelo todavía no la usa: es lo que falta para quitar la forma modelada.

## Precios del PVPC

```bash
python3 -m casa_sim precios
```

Sale de la API pública de Red Eléctrica, sin clave, y escribe las dos series. Sin la del mercado, el modelo estima el precio del excedente. Red Eléctrica bloquea algunos servidores en la nube: si da error, prueba desde el ordenador de casa.

## El CSV del contador

No va en el repositorio: se carga en la web, en «Metedle los datos de vuestro contador», y se queda en ese navegador. `docs/contador.js` entiende los tres formatos habituales de las distribuidoras, por el nombre de las columnas:

- `CUPS;Fecha;Hora;AE_kWh;AS_KWh;AE_AUTOCONS_kWh;REAL/ESTIMADO`
- `CUPS;Fecha;Hora;Consumo_kWh;Metodo_obtencion`, que no trae el vertido
- `CUPS;FECHA-HORA;INV / VER;CONSUMO Wh;GENERACION Wh`, el de i-DE, por horas o por cuartos

Con placas, ese contador sólo ve lo que cruza la red. El gasto de la casa sale de sumarle lo que dieron las placas y restarle lo vertido.

## Dónde se cambia

- `casa_sim/params.py`: todos los supuestos, cada uno marcado como `factura`, `medido` o `supuesto`.
- `casa_sim/profiles.py`: la forma del consumo dentro del día.
- `docs/datos.js`: se regenera con `python3 -m casa_sim demo`. No se edita a mano.
