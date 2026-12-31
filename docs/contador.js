/* Lee el CSV horario del contador de la distribuidora y lo mete en el modelo.
   Todo pasa en el navegador: el archivo no sale de aquí. Sin DOM, para poder
   probarlo con node.

   Formatos que entiende, por el nombre de las columnas:
   - CUPS;Fecha;Hora;AE_kWh;AS_KWh;AE_AUTOCONS_kWh;REAL/ESTIMADO
   - CUPS;Fecha;Hora;Consumo_kWh;Metodo_obtencion
   - CUPS;FECHA-HORA;INV / VER;CONSUMO Wh;GENERACION Wh  (i-DE) */
(function (raiz) {
  'use strict';

  var INICIO = Date.UTC(2026, 0, 1);

  function numero(texto) {
    var t = (texto || '').replace(/["\s\u00a0]/g, '');
    if (t === '') return null;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    var v = Number(t);
    return isFinite(v) ? v : null;
  }

  // Devuelve [año, mes, día] de 2026-07-15, 2026/07/15, 15/07/2026 o 15-07-2026.
  function fecha(texto) {
    var m = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(texto);
    if (m) return [+m[1], +m[2], +m[3]];
    m = /(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(texto);
    return m ? [+m[3], +m[2], +m[1]] : null;
  }

  function columna(cabecera, patrones) {
    for (var p = 0; p < patrones.length; p++) {
      for (var i = 0; i < cabecera.length; i++) if (patrones[p].test(cabecera[i])) return i;
    }
    return -1;
  }

  /* Devuelve {compra, vertido, horas, conVertido}: vatios medios de cada hora
     de 2026, con null donde no hay lectura. */
  function leer(texto) {
    var lineas = texto.replace(/^\ufeff/, '').split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (!lineas.length) throw new Error('El archivo está vacío.');
    var sep = [';', '\t', ','].filter(function (s) { return lineas[0].indexOf(s) >= 0; })[0] || ';';
    var cab = lineas[0].split(sep).map(function (c) { return c.replace(/"/g, '').trim().toLowerCase(); });
    var cFecha = columna(cab, [/^fecha/, /^date/, /fecha/]);
    var cHora = columna(cab, [/^hora/, /^hour/, /^time/]);
    var cCompra = columna(cab, [/^ae_?k?wh/, /^consumo/, /consum/]);
    var cVertido = columna(cab, [/^as_?k?wh/, /vertid/, /exceden/, /^generaci/]);
    if (cFecha < 0 || cCompra < 0) {
      throw new Error('No encuentro las columnas de fecha y consumo. Tiene que ser el CSV horario de la distribuidora.');
    }
    var fCompra = /kwh/.test(cab[cCompra]) || !/wh/.test(cab[cCompra]) ? 1000 : 1;
    var fVertido = cVertido >= 0 && !/kwh/.test(cab[cVertido]) && /wh/.test(cab[cVertido]) ? 1 : 1000;

    var filas = [], maxHora = 0, minHora = 99;
    lineas.slice(1).forEach(function (l) {
      var c = l.split(sep), f = fecha(c[cFecha] || ''), compra = numero(c[cCompra]);
      if (!f || compra === null) return;
      var h, conMinutos = /(\d{1,2}):(\d{2})/.exec(cHora >= 0 ? c[cHora] : c[cFecha].replace(/^.*?\d{4}[^ T]*|^\S+/, ''));
      if (conMinutos) h = +conMinutos[1]; else h = cHora >= 0 ? numero(c[cHora]) : null;
      if (h === null) return;
      maxHora = Math.max(maxHora, h); minHora = Math.min(minHora, h);
      filas.push([f, h, compra * fCompra, cVertido >= 0 ? (numero(c[cVertido]) || 0) * fVertido : 0]);
    });
    if (!filas.length) throw new Error('El archivo no tiene lecturas que pueda leer.');
    // Las distribuidoras numeran las horas de 1 a 24: la 1 es de 0 a 1.
    var resta = maxHora >= 24 && minHora >= 1 ? 1 : 0;

    var compra = new Array(8760).fill(null), vertido = new Array(8760).fill(null), horas = 0;
    filas.forEach(function (f) {
      var i = (Date.UTC(f[0][0], f[0][1] - 1, f[0][2]) - INICIO) / 3600000 + f[1] - resta;
      if (i < 0 || i >= 8760) return;
      if (compra[i] === null) { compra[i] = 0; vertido[i] = 0; horas++; }
      compra[i] += f[2]; vertido[i] += f[3];  // suma los cuartos de hora
    });
    if (!horas) throw new Error('El archivo no tiene ninguna hora de 2026.');
    return { compra: compra, vertido: vertido, horas: horas, conVertido: cVertido >= 0 };
  }

  /* Copia de los datos con el consumo que cuadra con el contador. El contador
     sólo ve lo que cruza la red; las placas dan el resto:
     casa = placas − vertido + compra.
     `medidor` es opcional: las horas del medidor del inversor, con la misma
     forma. Entra donde i-DE no sirve (vertido imposible o día sin publicar). */
  function aplicar(datos, lectura, medidor) {
    var kwp = datos.meta.kwp;
    var casa = datos.consumo_w.slice(), flex = datos.consumo_flex_w.slice(), pv = datos.pv_w_por_kwp.slice();
    // Días del archivo en los que el vertido no puede ser el que dice: o todo
    // ceros con las placas de sobra, o más vertido que producción.
    var diasSinVertido = [];
    if (lectura.conVertido) {
      for (var d = 0; d < 365; d++) {
        var vDia = 0, pDia = 0, cDia = 0, gDia = 0, hay = false;
        for (var h = d * 24; h < d * 24 + 24; h++) {
          pDia += pv[h] * kwp;
          gDia += casa[h];
          if (lectura.compra[h] === null) continue;
          hay = true; vDia += lectura.vertido[h] || 0; cDia += lectura.compra[h];
        }
        diasSinVertido[d] = hay && ((vDia === 0 && pDia - gDia > 5000 && cDia < 1000) || vDia > pDia + 1000);
      }
    }
    var delMedidor = 0;
    for (var i = 0; i < 8760; i++) {
      var compra = lectura.compra[i];
      // El contador a veces trae días enteros de vertido a cero con las placas
      // de sobra, o un vertido mayor que la producción: son huecos, no medidas.
      var vertido = lectura.conVertido ? lectura.vertido[i] : null;
      if (vertido !== null && diasSinVertido[Math.floor(i / 24)]) vertido = null;
      // El archivo del medidor sólo trae los días que i-DE publica mal o no ha
      // publicado: donde tiene esa hora, manda el medidor.
      if (medidor && medidor.compra[i] !== null) {
        compra = medidor.compra[i];
        vertido = medidor.vertido[i];
        delMedidor++;
      }
      if (compra === null) continue;
      var placas = pv[i] * kwp;
      // Con vertido medido manda el contador; si no lo hay, se estima con el gasto del modelo.
      var neto = vertido !== null ? compra - vertido
        : placas > casa[i] ? -Math.max(0, placas - casa[i]) : compra;
      var nueva = Math.max(0, placas + neto);
      // Si se vierte más de lo que el modelo cree que dan las placas, manda el contador.
      if (placas + neto < 0) pv[i] = -neto / kwp;
      flex[i] = Math.max(0, nueva + datos.consumo_flex_w[i] - datos.consumo_w[i]);
      casa[i] = nueva;
    }
    return Object.assign({}, datos, { consumo_w: casa, consumo_flex_w: flex, pv_w_por_kwp: pv, delMedidor: delMedidor });
  }

  var api = { leer: leer, aplicar: aplicar };
  raiz.ContadorCasa = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
