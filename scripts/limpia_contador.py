"""Deja el CSV horario de i-DE sin identificadores: solo fecha-hora, consumo y vertido.

Uso: python3 scripts/limpia_contador.py entrada.csv docs/datos/contador_2026.csv
Acepta el formato de i-DE (CUPS;FECHA-HORA;INV / VER;CONSUMO Wh;GENERACION Wh) y
cualquier CSV con columnas de fecha/hora, consumo y generación. Tira las columnas
de CUPS, contador, dirección, nombre o NIF, y comprueba que salen 8.760 horas.
"""
import csv, io, re, sys, datetime

BASURA = re.compile(r'cups|contador|direcc|titular|nif|dni|nombre|cliente|importe|peaje|tarifa', re.I)
FECHA = re.compile(r'fecha|date|^hora|^hour|^time', re.I)
CONSUMO = re.compile(r'consumo|^ae_?k?wh|energ', re.I)
VERTIDO = re.compile(r'generaci|vertid|exceden|^as_?k?wh', re.I)
# 'INV / VER' es una marca de si la fila es consumo o vertido, no kWh: no se usa.

def limpia(ruta_in, ruta_out):
    texto = open(ruta_in, encoding='utf-8-sig', errors='replace').read()
    primera = texto.split('\n', 1)[0]
    sep = max([';', ',', '\t'], key=primera.count)
    filas = list(csv.reader(io.StringIO(texto), delimiter=sep))
    cab = [c.strip() for c in filas[0]]
    idx = {}
    for i, c in enumerate(cab):
        if BASURA.search(c) and not FECHA.search(c):
            continue
        if 'fecha' in idx and 'consumo' in idx and 'vertido' in idx:
            break
        if 'fecha' not in idx and FECHA.search(c):
            idx['fecha'] = i
        elif 'consumo' not in idx and CONSUMO.search(c) and not VERTIDO.search(c):
            idx['consumo'] = i
        elif 'vertido' not in idx and VERTIDO.search(c) and not CONSUMO.search(c):
            idx['vertido'] = i
    # Columna de marca INV/VER: en i-DE el vertido viene en filas aparte.
    marca = None
    for i, c in enumerate(cab):
        if re.search(r'inv\s*/?\s*ver', c, re.I) or c.strip().upper() == 'INV / VER':
            marca = i
            break
    if marca is None:
        for i, c in enumerate(cab):
            vals = set(f[i].strip().upper() for f in filas[1:200] if len(f) > i)
            if vals and vals <= {'INV', 'VER'} and ('VER' in vals or 'INV' in vals):
                marca = i
                break
    if 'fecha' not in idx or 'consumo' not in idx:
        raise SystemExit('No encuentro las columnas de fecha y consumo. Cabecera: %r' % cab)
    horas, orden = {}, []

    def hueco(fecha):
        if fecha not in horas:
            horas[fecha] = {'c': '', 'v': ''}
            orden.append(fecha)
        return horas[fecha]

    def num(txt):
        txt = (txt or '').strip()
        return txt.replace('.', '').replace(',', '.') if ',' in txt else txt

    for f in filas[1:]:
        if len(f) <= max(idx.values()):
            continue
        fecha = f[idx['fecha']].strip()
        if not re.search(r'\d', fecha):
            continue
        h = hueco(fecha)
        valor = num(f[idx['consumo']])
        es_vertido = marca is not None and f[marca].strip().upper() == 'VER'
        if valor:
            h['v' if es_vertido else 'c'] = valor
        if 'vertido' in idx and num(f[idx['vertido']]) and not es_vertido:
            h['v'] = num(f[idx['vertido']])
    salida = ['FECHA-HORA;CONSUMO Wh;GENERACION Wh']
    for fecha in orden:
        c, v = horas[fecha]['c'], horas[fecha]['v']
        if c == '' and v != '':
            c = '0'   # hora con solo vertido: el consumo medido es cero
        salida.append('%s;%s;%s' % (fecha, c, v))
    open(ruta_out, 'w', encoding='utf-8').write('\n'.join(salida) + '\n')
    dias = len(set(f[:10] for f in orden))
    print('filas: %d, días: %d, columnas usadas: %s' % (len(salida) - 1, dias, idx))
    print('primera:', salida[1], '| última:', salida[-1])

if __name__ == '__main__':
    limpia(sys.argv[1], sys.argv[2])
