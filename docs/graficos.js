/* Gráficos en SVG, dibujados al ancho real de su hueco para que el texto no
   encoja en el móvil. Los colores salen de la hoja de estilos. */
(function (raiz) {
  'use strict';

  function num(v, d) {
    d = d || 0;
    return v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
  }

  function lienzo(cont, alto, titulo, dibujar) {
    var W = Math.max(240, Math.floor(cont.clientWidth));
    cont.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + alto + '" width="' + W + '" height="' + alto + '" role="img" aria-label="' + titulo + '">' + dibujar(W, alto) + '</svg>';
  }

  function ejeRedondo(max, divisiones) {
    var bruto = (max || 1) / divisiones, orden = Math.pow(10, Math.floor(Math.log(bruto) / Math.LN10));
    var paso = [1, 2, 2.5, 5, 10].map(function (k) { return k * orden; }).filter(function (p) { return p >= bruto - 1e-9; })[0];
    return { paso: paso, max: paso * Math.ceil(max / paso - 1e-9) };
  }

  function rejilla(eje, y, x0, x1) {
    var out = '';
    for (var v = 0; v <= eje.max + 1e-9; v += eje.paso) {
      out += '<line class="rejilla" x1="' + x0 + '" x2="' + x1 + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text class="eje" x="' + (x0 - 8) + '" y="' + (y(v) + 5) + '" text-anchor="end">' + num(v, eje.paso % 1 ? 1 : 0) + '</text>';
    }
    return out;
  }

  /* Las 24 horas de un día. Va debajo de un control deslizante a sangre: por
     eso no deja márgenes a los lados y el cursor coincide con el dedo. La
     escala en kW va escrita dentro del gráfico, pegada al borde izquierdo,
     que a esas horas está vacío: así el dibujo sigue a sangre. */
  function dia(cont, d, hora, max) {
    lienzo(cont, 126, 'Producción y consumo del día', function (W, H) {
      var T = 18, B = 24, ph = H - T - B;
      var eje = ejeRedondo(max, 4), tope = eje.max || 1;
      var x = function (h) { return h / 24 * W; }, y = function (v) { return T + ph - Math.min(1, v / tope) * ph; };
      var pts = function (s) { return s.map(function (v, h) { return x(h + 0.5).toFixed(1) + ',' + y(v).toFixed(1); }).join(' '); };
      // Primero las líneas, luego las curvas y al final los números: así el
      // halo de la escala tapa la línea que le pase por detrás.
      var lineas = '', etiquetas = '<text class="eje eje-dia" x="3" y="12">kW</text>';
      for (var v = 0; v <= tope + 1e-9; v += eje.paso) {
        lineas += '<line class="' + (v < 1e-9 ? 'cero' : 'rejilla') + '" x1="0" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
        etiquetas += '<text class="eje eje-dia" x="3" y="' + (y(v) + 4) + '">' + num(v, eje.paso % 1 ? 1 : 0) + '</text>';
      }
      var out = lineas +
        '<polygon class="f-sol velo" points="' + x(0.5) + ',' + (T + ph) + ' ' + pts(d.pv) + ' ' + x(23.5) + ',' + (T + ph) + '"/>' +
        '<polyline class="t-sol" points="' + pts(d.pv) + '"/><polyline class="t-casa" points="' + pts(d.gasto) + '"/>' +
        '<polyline class="t-red" points="' + pts(d.compra) + '"/>' + etiquetas;
      [3, 6, 9, 12, 15, 18, 21].forEach(function (h) {
        if (W < 420 && h % 6) return;
        out += '<text class="eje" x="' + x(h) + '" y="' + (H - 5) + '" text-anchor="middle">' + h + ' h</text>';
      });
      return out + '<line class="cursor" x1="' + x(hora) + '" x2="' + x(hora) + '" y1="0" y2="' + (T + ph) + '"/>' +
        '<circle class="bola f-casa" cx="' + x(hora) + '" cy="' + (T + ph) + '" r="8"/>';
    });
  }

  /* Las últimas 24 horas cada cuarto de hora, con el medidor de red. Cada
     valor viene en Wh del cuarto de hora: se pasa a kW multiplicando por 4. */
  function ultimas24(cont, filas, titulo) {
    lienzo(cont, 150, titulo, function (W, H) {
      var T = 18, B = 22, ph = H - T - B, n = filas.length;
      var kw = function (v) { return (v || 0) * 4 / 1000; };
      var max = 1;
      filas.forEach(function (f) {
        ['placas', 'casa', 'compra', 'vertido'].forEach(function (k) { max = Math.max(max, kw(f[k])); });
      });
      var eje = ejeRedondo(max, 4), tope = eje.max || 1;
      var x = function (i) { return n < 2 ? 0 : i / (n - 1) * W; };
      var y = function (v) { return T + ph - Math.min(1, v / tope) * ph; };
      var lineas = '', etiquetas = '<text class="eje eje-dia" x="3" y="12">kW</text>';
      for (var v = 0; v <= tope + 1e-9; v += eje.paso) {
        lineas += '<line class="' + (v < 1e-9 ? 'cero' : 'rejilla') + '" x1="0" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
        etiquetas += '<text class="eje eje-dia" x="3" y="' + (y(v) + 4) + '">' + num(v, eje.paso % 1 ? 1 : 0) + '</text>';
      }
      // La casa va de fondo; encima, lo que cruza el contador.
      function traza(clave, clase) {
        var d = '', abierto = false;
        filas.forEach(function (f, i) {
          var valor = f[clave];
          if (valor === null || valor === undefined) { abierto = false; return; }
          d += (abierto ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(kw(valor)).toFixed(1);
          abierto = true;
        });
        return d ? '<path class="' + clase + '" d="' + d + '"/>' : '';
      }
      var curvas = traza('casa', 't-casa') + traza('compra', 't-red') + traza('vertido', 't-auto') + traza('placas', 't-sol');
      var horas = [[0, 'start'], [Math.floor(n / 4), 'middle'], [Math.floor(n / 2), 'middle'], [Math.floor(n * 3 / 4), 'middle'], [n - 1, 'end']];
      horas.forEach(function (par) {
        var f = filas[Math.min(n - 1, par[0])];
        if (!f) return;
        var etiqueta = par[0] === n - 1 ? 'ahora' : f.t.slice(11, 16);
        etiquetas += '<text class="eje" x="' + x(Math.min(n - 1, par[0])) + '" y="' + (H - 5) + '" text-anchor="' + par[1] + '">' + etiqueta + '</text>';
      });
      return lineas + curvas + etiquetas;
    });
  }

  /* De dónde sale y adónde va un año. Tres ríos: placas a casa, placas a la
     red y red a casa. El grosor es la energía. */
  function flujo(cont, r) {
    lienzo(cont, 272, 'Placas y red a la izquierda, casa y red a la derecha', function (W, H) {
      var propio = r.prodKwh - r.vertidoKwh, G = 26, T = 26, util = H - T - 6 - G;
      var k = util / Math.max(1, r.prodKwh + r.compraKwh), b = 12, xi = 0, xd = W - b;
      var hPropio = propio * k, hVert = r.vertidoKwh * k, hCompra = r.compraKwh * k;
      // Izquierda: placas arriba, red abajo. Derecha: red arriba, casa abajo.
      var yi = T, yRedI = T + (hPropio + hVert) + G, yRedD = T, yCasa = T + hVert + G;
      function rio(y0, y1, alto, clase) {
        if (alto < 0.5) return '';
        var m = W / 2;
        return '<path class="banda-flujo ' + clase + '" d="M' + (xi + b) + ',' + y0 + 'C' + m + ',' + y0 + ' ' + m + ',' + y1 + ' ' + xd + ',' + y1 +
          'V' + (y1 + alto) + 'C' + m + ',' + (y1 + alto) + ' ' + m + ',' + (y0 + alto) + ' ' + (xi + b) + ',' + (y0 + alto) + 'Z"/>';
      }
      function poste(x, y, alto, clase) { return '<rect class="' + clase + '" x="' + x + '" y="' + y + '" width="' + b + '" height="' + Math.max(1, alto) + '" rx="2"/>'; }
      function rotulo(x, y, ancla, nombre, v) {
        return '<text class="fuerte" x="' + x + '" y="' + y + '" text-anchor="' + ancla + '">' + nombre + ' ' + num(v) + '</text>';
      }
      return rio(yi, yRedD, hVert, 'f-sol') + rio(yi + hVert, yCasa, hPropio, 'f-auto') + rio(yRedI, yCasa + hPropio, hCompra, 'f-red') +
        poste(xi, yi, hPropio + hVert, 'f-sol') + poste(xi, yRedI, hCompra, 'f-red') +
        poste(xd, yRedD, hVert, 'f-sol') + poste(xd, yCasa, hPropio + hCompra, 'f-casa') +
        rotulo(0, 17, 'start', 'Placas', r.prodKwh) + rotulo(W, 17, 'end', 'A la red', r.vertidoKwh) +
        rotulo(0, yRedI - 7, 'start', 'De la red', r.compraKwh) + rotulo(W, yCasa - 7, 'end', 'Casa', r.consumoKwh);
    });
  }

  function meses(cont, porMes, modo, elegido, nombres, corte) {
    lienzo(cont, 268, modo === 'euros' ? 'Factura de cada mes' : 'Energía de cada mes', function (W, H) {
      var L = modo === 'euros' ? 4 : 46, T = 34, B = 26, ph = H - T - B, paso = (W - L) / 12, ancho = Math.min(36, paso * 0.66);
      var max = Math.max.apply(null, porMes.map(function (m) { return modo === 'euros' ? m.factura : Math.max(m.produccion, m.consumo); }));
      var eje = ejeRedondo(max, 4), tope = modo === 'euros' ? max || 1 : eje.max;
      var y = function (v) { return T + ph - v / tope * ph; };
      var xc = L + paso * corte;
      var out = '<rect class="elegido" x="' + (L + paso * elegido) + '" y="' + (T - 8) + '" width="' + paso + '" height="' + (ph + B + 8) + '" rx="4"/>' +
        '<line class="cero" x1="' + xc + '" x2="' + xc + '" y1="0" y2="' + (T + ph) + '" stroke-dasharray="3 4"/>' +
        '<text class="eje" x="' + (xc - 8) + '" y="13" text-anchor="end">dueño anterior</text><text class="eje" x="' + (xc + 8) + '" y="13">vosotros</text>' +
        (modo === 'euros' ? '' : rejilla(eje, y, L, W));
      porMes.forEach(function (m, i) {
        var x = L + paso * i + (paso - ancho) / 2;
        if (modo === 'euros') {
          out += '<rect class="f-casa" x="' + x + '" y="' + y(m.factura) + '" width="' + ancho + '" height="' + (y(0) - y(m.factura)) + '" rx="3"/>' +
            '<text class="' + (i === elegido ? 'fuerte' : 'eje') + '" x="' + (x + ancho / 2) + '" y="' + (y(m.factura) - 6) + '" text-anchor="middle">' + num(m.factura) + '</text>';
        } else {
          var propio = m.produccion - m.vertido, hv = Math.max(0, y(propio) - y(m.produccion) - 2);
          out += '<rect class="f-auto" x="' + x + '" y="' + y(propio) + '" width="' + ancho + '" height="' + (y(0) - y(propio)) + '"/>' +
            '<rect class="f-sol" x="' + x + '" y="' + y(m.produccion) + '" width="' + ancho + '" height="' + hv + '" rx="' + Math.min(3, hv / 2) + '"/>';
        }
        out += '<text class="' + (i === elegido ? 'fuerte' : 'eje') + '" x="' + (x + ancho / 2) + '" y="' + (H - 7) + '" text-anchor="middle">' +
          (paso < 30 ? nombres[i][0].toUpperCase() : nombres[i].slice(0, 3)) + '</text>';
      });
      if (modo !== 'euros') {
        var cx = function (i) { return L + paso * (i + 0.5); };
        out += '<polyline class="t-casa" points="' + porMes.map(function (m, i) { return cx(i) + ',' + y(m.consumo); }).join(' ') + '"/>' +
          porMes.map(function (m, i) { return '<circle class="bola f-casa" cx="' + cx(i) + '" cy="' + y(m.consumo) + '" r="5"/>'; }).join('');
      }
      return out + porMes.map(function (m, i) {
        return '<rect class="toque" data-mes="' + i + '" tabindex="0" role="button" aria-label="' + nombres[i] + '" x="' + (L + paso * i) + '" y="0" width="' + paso + '" height="' + H + '"/>';
      }).join('');
    });
  }

  // Dinero acumulado de una inversión: empieza en lo que cuesta y sube cada año.
  function renta(cont, acumulado, pago) {
    lienzo(cont, 236, 'Dinero acumulado cada año', function (W, H) {
      var L = 66, R = 10, T = 22, B = 26, n = acumulado.length - 1;
      var min = Math.min(0, Math.min.apply(null, acumulado)), max = Math.max(0, Math.max.apply(null, acumulado));
      var eje = ejeRedondo(max - min, 4), abajo = -eje.paso * Math.ceil(-min / eje.paso - 1e-9), arriba = eje.paso * Math.ceil(max / eje.paso - 1e-9);
      var x = function (a) { return L + a / n * (W - L - R); }, y = function (v) { return T + (arriba - v) / (arriba - abajo) * (H - T - B); };
      var out = '';
      for (var v = abajo; v <= arriba + 1e-6; v += eje.paso) {
        out += '<line class="' + (Math.abs(v) < 1e-6 ? 'cero' : 'rejilla') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
          '<text class="eje" x="' + (L - 8) + '" y="' + (y(v) + 5) + '" text-anchor="end">' + num(v).replace('-', '−') + ' €</text>';
      }
      for (var a = 0; a <= n; a += 5) out += '<text class="eje" x="' + x(a) + '" y="' + (H - 6) + '" text-anchor="' + (a === n ? 'end' : 'middle') + '">' + (a === 0 ? 'hoy' : a + ' años') + '</text>';
      out += '<polyline class="t-auto" points="' + acumulado.map(function (v, i) { return x(i) + ',' + y(v); }).join(' ') + '"/>';
      if (pago !== null) {
        out += '<circle class="bola f-auto" cx="' + x(pago) + '" cy="' + y(0) + '" r="7"/><text class="fuerte" x="' + (x(pago) - 12) + '" y="' + (y(0) - 10) + '" text-anchor="end">pagado</text>';
      }
      return out;
    });
  }

  raiz.GraficosCasa = { num: num, dia: dia, flujo: flujo, meses: meses, renta: renta, ultimas24: ultimas24 };
})(window);
