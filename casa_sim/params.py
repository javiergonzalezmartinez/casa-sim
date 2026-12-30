"""Parámetros y supuestos del gemelo digital de la casa.

Cada bloque lleva su procedencia:

- ``factura``: dato sacado de sus facturas de Naturgy (revisadas el 11/09/2026).
- ``medido``: observación suya (captura del inversor, vertido que ve en el portal).
- ``supuesto``: estimación del modelo. Es editable y está marcada como tal en la web.
"""

# --- Lugar -------------------------------------------------------------------
LATITUD = 39.96
LONGITUD = -4.83
LUGAR = "Talavera de la Reina (Toledo)"

MESES = ["ene", "feb", "mar", "abr", "may", "jun",
         "jul", "ago", "sep", "oct", "nov", "dic"]
DIAS_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
HORAS_ANO = 8760
ANIO_BASE = 2026  # 1 de enero = jueves; no bisiesto

# Festivos nacionales de fecha fija: en la 2.0TD son valle todo el día, igual
# que los fines de semana. Viernes Santo no cuenta porque no tiene fecha fija.
FESTIVOS_VALLE = [(1, 1), (1, 6), (5, 1), (8, 15), (10, 12), (11, 1), (12, 6), (12, 8), (12, 25)]

# La familia se mudó el 1 de julio de 2026: de ahí en adelante el consumo es
# suyo; antes, el histórico es del dueño anterior y sólo sirve de referencia.
FECHA_MUDANZA = "2026-07-01"

# --- Instalación solar -------------------------------------------------------
# 10 kW de placas (confirmado por Javi). Orientación e inclinación no están
# verificadas: se supone sur y 30 grados, lo habitual en vivienda.
POTENCIA_PICO_KWP = 10.62  # dato real de SolarEdge (10,62 kWp)
PANELES = 26  # uno por optimizador
INCLINACION_GRADOS = 30.0
AZIMUT_GRADOS = 0.0  # 0 = sur
ALBEDO = 0.20

# Producción AC por kWp y mes, kWh. Calibrada para que el vertido de julio se
# parezca a los ~1.000 kWh/mes que Javi ve en el portal (ver docs/OVERVIEW.md).
# Sale ~1.140 kWh/kWp/año, por debajo del óptimo teórico de Toledo (~1.600):
# es una de las cosas que hay que contrastar con los datos de SolarEdge.
RENDIMIENTO_MENSUAL_KWH_KWP = [58, 68, 92, 108, 120, 130, 137, 128, 105, 80, 60, 52]

# --- Clima (Toledo, medias mensuales) ---------------------------------------
TEMP_MEDIA_MENSUAL = [6.5, 8.2, 11.3, 13.8, 17.8, 23.2, 26.6, 26.0, 21.8, 16.3, 10.4, 6.9]
AMPLITUD_DIARIA = [5.5, 6.0, 7.5, 8.5, 9.5, 11.0, 12.0, 11.5, 10.0, 8.0, 6.0, 5.2]

# --- Demanda de la casa ------------------------------------------------------
# Tres componentes se calibran con dos datos reales suyos: ~220 kWh en un mes
# de verano y ~1.250 kWh en uno de invierno. Ver docs/OVERVIEW.md.
CONSUMO_BASE_KWH_DIA = 1.5        # nevera, standby, luz, TV (supuesto)
ACS_KWH_DIA = 1.7                 # agua caliente con aerotermia (supuesto)
COCINA_KWH_DIA = 1.3              # cocina y horno, día laborable (supuesto)
COCINA_KWH_DIA_FINDE = 2.1
PERDIDA_TERMICA_KW_K = 0.376      # W/K de la envolvente; ajustada a 1.250 kWh en enero
TEMP_BASE_CALEFACCION = 18.0      # grados de consigna media (supuesto)

DEPURADORA_KW = 0.55              # bomba de piscina (supuesto)
DEPURADORA_HORAS_DIA = 5
DEPURADORA_MESES = (4, 5, 6, 7, 8, 9, 10)

# Perfil horario de la carga base (fracción del total diario, 24 valores).
# Mañana y noche altos, valle de madrugada.
PERFIL_BASE = [0.030, 0.026, 0.024, 0.024, 0.026, 0.032,
               0.042, 0.052, 0.050, 0.042, 0.038, 0.038,
               0.045, 0.048, 0.040, 0.036, 0.036, 0.042,
               0.052, 0.062, 0.064, 0.058, 0.046, 0.037]
# Fin de semana: más presencia en casa, menos pico de mañana.
PERFIL_BASE_FINDE = [0.032, 0.028, 0.026, 0.025, 0.026, 0.030,
                     0.036, 0.042, 0.046, 0.046, 0.044, 0.044,
                     0.048, 0.050, 0.046, 0.042, 0.040, 0.044,
                     0.050, 0.056, 0.058, 0.054, 0.046, 0.038]
# Agua caliente: la aerotermia carga el depósito de una vez por la mañana y
# otra por la noche, después de las duchas.
PERFIL_ACS = [0.00, 0.00, 0.00, 0.00, 0.00, 0.00,
              0.12, 0.38, 0.18, 0.02, 0.00, 0.00,
              0.00, 0.00, 0.00, 0.00, 0.00, 0.00,
              0.02, 0.06, 0.14, 0.08, 0.00, 0.00]
# Agua caliente movida a las horas de sol (12-17 h de reloj).
PERFIL_ACS_SOL = [0.0] * 12 + [0.15, 0.25, 0.25, 0.20, 0.15] + [0.0] * 7
# Cocina: comida y cena.
PERFIL_COCINA = [0.00, 0.00, 0.00, 0.00, 0.00, 0.00,
                 0.02, 0.04, 0.03, 0.00, 0.00, 0.00,
                 0.06, 0.34, 0.22, 0.03, 0.00, 0.00,
                 0.02, 0.04, 0.12, 0.06, 0.02, 0.00]
PERFIL_COCINA_FINDE = [0.00, 0.00, 0.00, 0.00, 0.00, 0.00,
                       0.00, 0.01, 0.06, 0.04, 0.02, 0.00,
                       0.04, 0.30, 0.28, 0.06, 0.00, 0.00,
                       0.00, 0.02, 0.10, 0.05, 0.02, 0.00]

# --- Tarifa ------------------------------------------------------------------
# Naturgy "Por Uso": precio plano 0,138153 EUR/kWh todo el día, excedentes a
# 0,06 EUR/kWh con batería virtual gratuita (el saldo se acumula y se gasta
# después). Sin permanencia, pero el saldo se pierde si se cambia de tarifa.
TARIFA_NATURGY = {
    "id": "naturgy",
    "nombre": 'Naturgy "Por Uso" (la tuya)',
    "precio_kwh": 0.138153,
    "excedente_eur_kwh": 0.060,
    "bateria_virtual": True,
    "precios_horarios": None,
}

# Tarifa con discriminación horaria tipo 2.0TD, como punto de comparación.
# Precios de ejemplo (comparativa de septiembre de 2026), no una oferta viva.
TARIFA_TOU = {
    "id": "tou",
    "nombre": "Discriminación horaria (ejemplo 2.0TD)",
    "precio_kwh": None,
    "excedente_eur_kwh": 0.060,
    "bateria_virtual": False,
    "precios_horarios": {"punta": 0.2498, "llano": 0.1800, "valle": 0.1249},
}

POTENCIA_CONTRATADA_KW = 10.0
TERMINO_POTENCIA_EUR_MES = 54.0  # 10 kW contratados (análisis de septiembre de 2026)
# El término es proporcional a los kW contratados, así que bajar potencia se
# puede simular. Lo que no se sabe es el pico real: falta mirar el maxímetro.
TERMINO_POTENCIA_EUR_KW_MES = TERMINO_POTENCIA_EUR_MES / POTENCIA_CONTRATADA_KW

# Impuestos de la factura: el eléctrico va primero y el IVA encima de todo.
IMPUESTO_ELECTRICO = 0.0511269632
IVA = 0.21
FACTOR_IMPUESTOS = (1.0 + IMPUESTO_ELECTRICO) * (1.0 + IVA)

# --- Coche eléctrico ---------------------------------------------------------
COCHE_KWH_100KM = 18.0  # en el enchufe, con las pérdidas de carga (supuesto)
# Cuándo se enchufa: parte del gasto diario que entra en cada hora del reloj.
COCHE_CARGA = {
    "noche": [0.0] + [1.0 / 6.0] * 6 + [0.0] * 17,        # programado de 1 a 7 h
    "sol": [0.0] * 12 + [0.2] * 5 + [0.0] * 7,            # de 12 a 17 h
    "llegada": [0.0] * 19 + [0.45, 0.35, 0.20] + [0.0] * 2,  # al volver, a las 19 h
}

# --- Batería física ----------------------------------------------------------
BATERIA_PRECIO_EUR_KWH = 420.0   # instalada, IVA incluido (supuesto)
BATERIA_RENDIMIENTO = 0.90       # ida y vuelta
BATERIA_PROFUNDIDAD = 0.90       # fracción usable de la capacidad nominal
BATERIA_POTENCIA_KW = 5.0        # límite de carga/descarga (supuesto)

AMPLIACION_PV_EUR_KWP = 900.0    # supuesto

FUENTES = [
    ("Consumo y producción de cada día", "340 días de 2026", "medido", "Contador e inversor de SolarEdge"),
    ("Placas", "10,62 kWp, 26 paneles", "medido", "SolarEdge"),
    ("Precio de la energía", "0,138153 €/kWh a cualquier hora", "factura", "Naturgy Por Uso"),
    ("Excedente", "0,06 €/kWh con batería virtual", "factura", "Naturgy Por Uso"),
    ("Término de potencia", "54 €/mes por 10 kW", "factura", "Análisis de septiembre de 2026"),
    ("PVPC", "8.759 horas de 2026", "medido", "Red Eléctrica"),
    ("A qué hora se gasta", "forma modelada", "supuesto", "Se quita cargando el CSV del contador"),
    ("Orientación de las placas", "sur, 30 grados", "supuesto", "Sin verificar"),
    ("Excedente en el PVPC", "el PVPC menos su parte fija", "supuesto", "Falta descargar el mercado diario"),
    ("Discriminación horaria", "0,250 / 0,180 / 0,125 €/kWh", "supuesto", "Ejemplo de septiembre de 2026"),
    ("Batería física", "420 €/kWh instalada", "supuesto", "Se cambia en los controles"),
    ("Más placas", "900 €/kWp", "supuesto", "Se cambia en los controles"),
    ("Coche eléctrico", "18 kWh cada 100 km", "supuesto", "Con las pérdidas de carga"),
]
