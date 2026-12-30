(function () {
  'use strict';

  var D = window.DATOS;
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
    'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var MES_MUDANZA = parseInt(D.meta.mudanza.slice(5, 7), 10) - 1;
  var CLAVE_REAL = 'casa-sim-consumo-real';
  var REPO = 'https://github.com/javiergonzalezmartinez/casa-sim';
  var KWP = D.meta.potencia_pico_kwp;

  function id(x) { return document.getElementById(x); }
  function num(v, d) {
    d = d || 0;
    // Sin "always", el español no pone el punto en 1.147 y sí en 11.780.
    return v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
  }
  function eur(v, d) { return num(v, d) + '\u00a0€'; }
  function kwh(v) { return num(v) + '\u00a0kWh'; }
  function mayuscula(t) { return t[0].toUpperCase() + t.slice(1); }
  function conSigno(v, texto) { return (v < 0 ? '−' : '+') + texto(Math.abs(v)); }

  // --- Estado -------------------------------------------------------------
  var HOY = { pv: KWP, bateria: 0, tarifa: 'naturgy', escala: 1, flexible: false,
    potencia: D.potencia.contratada_kw, precio: null };

  function copia(cambios) { return Object.assign({}, HOY, cambios); }
  function simular(e) {
    return window.MotorCasa.simular(D, Object.assign({ termino: e.potencia * D.potencia.eur_kw_mes }, e));
  }

  var estado = copia();
  var base = simular(HOY);
  var ultimo = base;
  var mesActivo = 0;
  var horaActiva = 13;

  // --- Controles ----------------------------------------------------------
  Object.keys(D.tarifas).forEach(function (t) {
    var o = document.createElement('option');
    o.value = t; o.textContent = D.tarifas[t].nombre;
    id('tarifa').appendChild(o);
  });

  // Cada botón parte de la casa de hoy, no de lo que hubiera puesto antes.
  var PRESETS = [
    ['Tu casa hoy', {}],
    ['Batería de 10 kWh', { bateria: 10 }],
    ['+2 kWp de placas', { pv: KWP + 2 }],
    ['8 kW de potencia', { potencia: 8 }],
    ['Agua a mediodía', { flexible: true }],
    ['Discriminación horaria', { tarifa: 'tou' }],
    ['Placas, batería y agua', { pv: KWP + 2, bateria: 10, flexible: true }]
  ].map(function (p) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = p[0];
    b.addEventListener('click', function () { estado = copia(p[1]); pintar(); });
    id('presets').appendChild(b);
    return { boton: b, firma: JSON.stringify(copia(p[1])) };
  });

  ['pv', 'bateria', 'potencia', 'precio', 'escala'].forEach(function (c) {
    id(c).addEventListener('input', function () { estado[c] = parseFloat(this.value); pintar(); });
  });
  id('tarifa').addEventListener('change', function () { estado.tarifa = this.value; estado.precio = null; pintar(); });
  id('flexible').addEventListener('change', function () { estado.flexible = this.checked; pintar(); });

  function pintarControles(r) {
    ['pv', 'bateria', 'potencia', 'escala', 'tarifa'].forEach(function (c) { id(c).value = estado[c]; });
    id('flexible').checked = estado.flexible;
    id('pv-out').textContent = num(estado.pv, 1) + ' kWp';
    id('bateria-out').textContent = num(estado.bateria) + ' kWh';
    id('escala-out').textContent = num(estado.escala * 100) + ' %';
    id('potencia-out').textContent = num(estado.potencia, estado.potencia % 1 ? 1 : 0) + ' kW · ' +
      eur(estado.potencia * D.potencia.eur_kw_mes) + '/mes';
    id('pista-potencia').textContent = 'La hora más cargada del modelo pide ' + num(r.picoKw, 1) +
      ' kW de media, y los picos cortos son mayores. Antes de bajar, mira el maxímetro de invierno en i-de.';

    var t = D.tarifas[estado.tarifa];
    var fijo = !t.precios_horarios && !t.precios_serie;
    id('precio').disabled = !fijo;
    if (fijo) {
      var v = estado.precio === null ? t.precio_kwh : estado.precio;
      id('precio').value = v;
      id('precio-out').textContent = num(v, 3) + ' €/kWh';
      id('pista-precio').textContent = 'Tu tarifa actual: ' + num(t.precio_kwh, 6) + ' €/kWh a cualquier hora.';
    } else if (t.precios_horarios) {
      var p = t.precios_horarios;
      id('precio-out').textContent = 'por horas';
      id('pista-precio').textContent = 'Valle ' + num(p.valle, 3) + ', llano ' + num(p.llano, 3) + ' y punta ' + num(p.punta, 3) + ' €/kWh.';
    } else {
      id('precio-out').textContent = 'por horas';
      id('pista-precio').textContent = 'Precio real de cada hora; de media, ' + num(t.precio_medio, 3) + ' €/kWh sin impuestos.';
    }

    var firma = JSON.stringify(estado);
    PRESETS.forEach(function (p) {
      p.boton.classList.toggle('activo', p.firma === firma);
      p.boton.setAttribute('aria-pressed', p.firma === firma);
    });
    id('nota-modelo').textContent = estado.bateria > 0
      ? 'La batería hace ' + num(r.descargadaKwh / estado.bateria) + ' ciclos al año y devuelve ' + kwh(r.descargadaKwh) + '.'
      : 'Sin batería física. La virtual de Naturgy ya guarda el excedente en euros.';
  }

  // --- Gráficos: se dibujan al ancho real, para que el texto no encoja ----
  function lienzo(cont, alto, titulo, dibujar) {
    var W = Math.max(260, cont.clientWidth);
    cont.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + alto + '" width="' + W + '" height="' + alto +
      '" role="img" aria-label="' + titulo + '">' + dibujar(W, alto) + '</svg>';
  }

  // Pasos redondos para el eje: 0, 500, 1.000... en vez de 502, 1.003.
  function escalaEje(max, divisiones) {
    var bruto = max / divisiones;
    var orden = Math.pow(10, Math.floor(Math.log(bruto) / Math.LN10));
    var paso = [1, 2, 2.5, 5, 10].map(function (k) { return k * orden; })
      .filter(function (p) { return p >= bruto - 1e-9; })[0];
    return { paso: paso, max: paso * Math.ceil(max / paso - 1e-9) };
  }

  function rejilla(eje, y, L, W, R, decimales) {
    var out = '';
    for (var v = 0; v <= eje.max + 1e-9; v += eje.paso) {
      out += '<line class="rejilla" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text class="eje" x="' + (L - 7) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + num(v, decimales) + '</text>';
    }
    return out;
  }

  function graficoMeses(r) {
    lienzo(id('grafico-meses'), 262, 'Producción y consumo de cada mes en kWh', function (W, H) {
      var L = 44, R = 4, T = 34, B = 24, ph = H - T - B, paso = (W - L - R) / 12;
      var max = 0;
      r.porMes.forEach(function (m) { max = Math.max(max, m.produccion, m.consumo); });
      var eje = escalaEje(max || 1, 4);
      var y = function (v) { return T + ph - v / eje.max * ph; };
      var ancho = Math.min(34, paso * 0.62);
      var xm = L + paso * MES_MUDANZA;
      var out = '<text class="eje" x="' + (L - 7) + '" y="12" text-anchor="end">kWh</text>' +
        '<text class="eje" x="' + (xm - 8) + '" y="12" text-anchor="end">dueño anterior</text>' +
        '<text class="eje fuerte" x="' + (xm + 8) + '" y="12">vosotros</text>' +
        '<line class="corte" x1="' + xm + '" x2="' + xm + '" y1="2" y2="' + (T + ph) + '"/>' +
        '<rect class="seleccion" x="' + (L + paso * mesActivo) + '" y="' + (T - 8) + '" width="' + paso + '" height="' + (ph + B + 8) + '" rx="6"/>' +
        rejilla(eje, y, L, W, R, 0);
      r.porMes.forEach(function (m, i) {
        var x = L + paso * i + (paso - ancho) / 2;
        var hueco = m.autoconsumo > 0 && m.vertido > 0 ? 2 : 0;
        var arriba = Math.max(0, y(m.autoconsumo) - y(m.produccion) - hueco);
        out += '<rect class="b-auto" x="' + x + '" y="' + y(m.autoconsumo) + '" width="' + ancho + '" height="' + (y(0) - y(m.autoconsumo)) + '"/>' +
          '<rect class="b-vertido" x="' + x + '" y="' + y(m.produccion) + '" width="' + ancho + '" height="' + arriba + '" rx="' + Math.min(3, arriba / 2) + '"/>' +
          '<text class="eje' + (i === mesActivo ? ' fuerte' : '') + '" x="' + (x + ancho / 2) + '" y="' + (H - 7) + '" text-anchor="middle">' +
          (paso < 26 ? MESES[i][0].toUpperCase() : MESES[i]) + '</text>';
      });
      var centro = function (i) { return L + paso * (i + 0.5); };
      out += '<polyline class="l-consumo" points="' + r.porMes.map(function (m, i) { return centro(i) + ',' + y(m.consumo); }).join(' ') + '"/>';
      r.porMes.forEach(function (m, i) {
        out += '<circle class="p-consumo" cx="' + centro(i) + '" cy="' + y(m.consumo) + '" r="4"/>';
      });
      // Zonas de toque: toda la columna, no sólo la barra.
      r.porMes.forEach(function (m, i) {
        out += '<rect class="toque" data-mes="' + i + '" tabindex="0" role="button" aria-label="' + MESES_LARGOS[i] +
          '" x="' + (L + paso * i) + '" y="0" width="' + paso + '" height="' + H + '"/>';
      });
      return out;
    });
  }

  function elegirMes(ev) {
    var t = ev.target.closest ? ev.target.closest('[data-mes]') : null;
    if (!t || (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    mesActivo = parseInt(t.getAttribute('data-mes'), 10);
    pintarMeses(ultimo);
    pintarDia(ultimo);
    if (ev.type === 'keydown') id('grafico-meses').querySelector('[data-mes="' + mesActivo + '"]').focus();
  }
  id('grafico-meses').addEventListener('click', elegirMes);
  id('grafico-meses').addEventListener('keydown', elegirMes);

  function pintarMeses(r) {
    graficoMeses(r);
    var m = r.porMes[mesActivo];
    id('detalle-mes').innerHTML = '<strong>' + mayuscula(MESES_LARGOS[mesActivo]) + ': ' + eur(m.pagado) + '.</strong> ' +
      'Gastáis ' + kwh(m.consumo) + ' y las placas dan ' + kwh(m.produccion) + '. Compráis ' + kwh(m.compra) + ' (' + eur(m.coste) +
      ') y vertéis ' + kwh(m.vertido) + ' (' + eur(m.excedente) + ')' +
      (m.saldo >= 1 ? '. Quedan ' + eur(m.saldo) + ' en la batería virtual.' : '.');
    id('tabla-meses').innerHTML = '<table><thead><tr><th>Mes</th><th class="num">Gasto</th><th class="num">Placas</th>' +
      '<th class="num">Compra</th><th class="num">Vertido</th><th class="num">Saldo</th><th class="num">Factura</th></tr></thead><tbody>' +
      r.porMes.map(function (f, i) {
        return '<tr><td>' + MESES[i] + '</td><td class="num">' + num(f.consumo) + '</td><td class="num">' + num(f.produccion) +
          '</td><td class="num">' + num(f.compra) + '</td><td class="num">' + num(f.vertido) + '</td><td class="num">' + eur(f.saldo) +
          '</td><td class="num"><strong>' + eur(f.pagado) + '</strong></td></tr>';
      }).join('') + '</tbody></table>';
  }

  function graficoDia(r) {
    var p = r.dias[mesActivo];
    var conBateria = estado.bateria > 0;
    lienzo(id('grafico-dia'), conBateria ? 318 : 236, 'Día tipo de ' + MESES_LARGOS[mesActivo] + ' en kW', function (W, H) {
      var L = 44, R = 12, T = 24, ph = 184, yBase = T + ph;
      // La escala sale de todos los meses: así se comparan al cambiar.
      var max = 0;
      r.dias.forEach(function (d) { max = Math.max(max, Math.max.apply(null, d.consumo), Math.max.apply(null, d.pv)); });
      var eje = escalaEje(max || 1, 4);
      var x = function (h) { return L + h / 23 * (W - L - R); };
      var y = function (v) { return yBase - v / eje.max * ph; };
      var puntos = function (serie, fy) { return serie.map(function (v, h) { return x(h) + ',' + fy(v); }).join(' '); };
      var out = '<text class="eje" x="' + (L - 7) + '" y="12" text-anchor="end">kW</text>' +
        rejilla(eje, y, L, W, R, eje.paso % 1 ? 1 : 0) +
        '<polygon class="a-sol" points="' + x(0) + ',' + yBase + ' ' + puntos(p.pv, y) + ' ' + x(23) + ',' + yBase + '"/>' +
        '<polyline class="l-sol" points="' + puntos(p.pv, y) + '"/>' +
        '<polyline class="l-consumo" points="' + puntos(p.consumo, y) + '"/>' +
        '<polyline class="l-compra" points="' + puntos(p.compra, y) + '"/>';
      [0, 6, 12, 18, 23].forEach(function (h) {
        out += '<text class="eje" x="' + x(h) + '" y="' + (yBase + 18) + '" text-anchor="middle">' + h + ' h</text>';
      });
      if (conBateria) {
        // La batería va en su propia franja: kWh y kW no comparten eje.
        var util = estado.bateria * 0.9, t2 = yBase + 46, h2 = 58;
        var y2 = function (v) { return t2 + h2 - v / util * h2; };
        out += '<text class="eje" x="' + L + '" y="' + (t2 - 8) + '">Carga de la batería (kWh)</text>' +
          rejilla({ paso: util, max: util }, y2, L, W, R, 0) +
          '<polygon class="a-soc" points="' + x(0) + ',' + (t2 + h2) + ' ' + puntos(p.soc, y2) + ' ' + x(23) + ',' + (t2 + h2) + '"/>' +
          '<polyline class="l-soc" points="' + puntos(p.soc, y2) + '"/>';
      }
      out += '<line class="cursor" x1="' + x(horaActiva) + '" x2="' + x(horaActiva) + '" y1="' + T + '" y2="' + (conBateria ? yBase + 104 : yBase) + '"/>' +
        '<circle class="p-sol" cx="' + x(horaActiva) + '" cy="' + y(p.pv[horaActiva]) + '" r="4"/>' +
        '<circle class="p-consumo" cx="' + x(horaActiva) + '" cy="' + y(p.consumo[horaActiva]) + '" r="4"/>';
      return out;
    });
  }

  function moverHora(ev) {
    var cont = id('grafico-dia');
    var c = cont.getBoundingClientRect();
    var h = Math.round((ev.clientX - c.left - 44) / (c.width - 56) * 23);
    h = Math.max(0, Math.min(23, h));
    if (h !== horaActiva) { horaActiva = h; pintarDia(ultimo); }
  }
  id('grafico-dia').addEventListener('pointermove', moverHora);
  id('grafico-dia').addEventListener('pointerdown', moverHora);

  function pintarDia(r) {
    id('titulo-dia').textContent = 'Día tipo de ' + MESES_LARGOS[mesActivo];
    graficoDia(r);
    var p = r.dias[mesActivo], h = horaActiva;
    id('lectura-dia').innerHTML = '<span>A las ' + h + ' h</span>' +
      '<span>placas <strong>' + num(p.pv[h], 1) + ' kW</strong></span>' +
      '<span>casa <strong>' + num(p.consumo[h], 1) + ' kW</strong></span>' +
      '<span>red <strong>' + num(p.compra[h], 1) + ' kW</strong></span>' +
      (estado.bateria > 0 ? '<span>batería <strong>' + num(p.soc[h], 1) + ' kWh</strong></span>' : '');
  }

  // --- Resultados ---------------------------------------------------------
  function tarjetaKpi(etiqueta, valor, detalle) {
    return '<div class="kpi"><div class="etiqueta">' + etiqueta + '</div><div class="valor">' + valor + '</div><div class="detalle">' + detalle + '</div></div>';
  }

  function pintarKpis(r) {
    var excedente = r.porMes.reduce(function (s, m) { return s + m.excedente; }, 0);
    id('kpis').innerHTML =
      tarjetaKpi('Consumo de la casa', kwh(r.consumoKwh), D.meta.fuente === 'real'
        ? D.meta.dias_reales + ' días medidos de 2026; el resto, estimado' : 'al año, sintético') +
      tarjetaKpi('Producción', kwh(r.prodKwh), num(estado.pv, 1) + ' kWp de placas') +
      tarjetaKpi('Autoconsumo', num(r.cobertura) + ' %', kwh(r.autoconsumoKwh) + ' de lo que gastáis sale de las placas') +
      tarjetaKpi('Vertido a la red', kwh(r.vertidoKwh), 'vale ' + eur(excedente) + ' en la factura' +
        (r.saldo >= 1 ? '; ' + eur(r.saldo) + ' pasan al año siguiente' : ''));
  }

  function pintarDelta(el, delta) {
    var nada = Math.abs(delta) < 1;
    el.className = 'delta ' + (nada ? 'igual' : delta < 0 ? 'baja' : 'sube');
    el.textContent = nada ? 'tu casa hoy' : conSigno(delta, eur) + ' al año';
  }

  function pintarFactura(r) {
    id('total-cifra').textContent = id('fija-total').textContent = eur(r.total);
    pintarDelta(id('total-delta'), r.total - base.total);
    pintarDelta(id('fija-delta'), r.total - base.total);
    var bruto = Math.max(1, r.compraEur + r.potencia);
    var energia = Math.max(0, r.compraEur - r.descuento);
    var tramos = [['c-auto', energia], ['c-vertido rayado', r.descuento], ['c-potencia', bruto - energia - r.descuento]];
    id('composicion').innerHTML = tramos.map(function (t) {
      return '<span class="' + t[0] + '" style="width:' + (Math.max(0, t[1]) / bruto * 100) + '%"></span>';
    }).join('');
    id('leyenda-composicion').innerHTML =
      '<span><i class="c-auto"></i>Compra a la red: ' + eur(r.compraEur) + '</span>' +
      '<span><i class="c-vertido rayado"></i>Os descuenta el excedente: −' + eur(r.descuento) + '</span>' +
      '<span><i class="c-potencia"></i>Término de potencia: ' + eur(r.potencia) + '</span>';
  }

  function pintar() {
    var r = ultimo = simular(estado);
    pintarControles(r);
    pintarKpis(r);
    pintarFactura(r);
    pintarComparador();
    pintarMeses(r);
    pintarDia(r);
  }

  function pintarComparador() {
    var filas = Object.keys(D.tarifas).map(function (t) {
      // El precio a mano sólo vale para la tarifa plana que lo tiene puesto.
      var cfg = Object.assign({}, estado, { tarifa: t, precio: t === estado.tarifa ? estado.precio : null });
      return { t: t, total: simular(cfg).total };
    }).sort(function (a, b) { return a.total - b.total; });
    id('comparador').innerHTML = '<table><thead><tr><th>Tarifa</th><th class="num">Al año</th><th class="num">Diferencia</th></tr></thead><tbody>' +
      filas.map(function (f) {
        var deMas = f.total - filas[0].total;
        return '<tr' + (f.t === estado.tarifa ? ' class="elegida"' : '') + '><td>' + D.tarifas[f.t].nombre + '</td>' +
          '<td class="num">' + eur(f.total) + '</td><td class="num">' + (deMas < 1 ? 'la más barata' : '+' + eur(deMas)) + '</td></tr>';
      }).join('') + '</tbody></table>';
    var p = D.tarifas.pvpc;
    id('nota-comparador').textContent = (p ? 'PVPC con los precios de Red Eléctrica de cada hora de 2026. ' + (p.excedente_estimado
      ? 'Lo que paga por el excedente está estimado a partir de esos precios, tirando a favor del PVPC. ' : '') : '') +
      'Sólo energía y potencia, sin impuestos.';
  }

  // --- Lo que no cambia con los controles ---------------------------------
  function pintarPeriodos() {
    var p = D.periodos, cont = id('tarjeta-periodos');
    if (!p) { cont.hidden = true; return; }
    cont.innerHTML =
      '<h2>Qué es vuestro y qué es del dueño anterior</h2>' +
      '<p class="sub">La casa es vuestra desde el <strong>1 de julio de 2026</strong>. La factura de abajo es del año completo, así que el gasto de enero a junio es el del dueño anterior. En julio de 2027 ya habrá un año entero vuestro.</p>' +
      '<div class="kpis">' +
      tarjetaKpi('Vuestro, desde julio', kwh(p.nuestro.consumo_kwh),
        p.nuestro.dias + ' días medidos, ' + num(p.nuestro.consumo_kwh / p.nuestro.dias, 1) + ' kWh al día') +
      tarjetaKpi('Dueño anterior', kwh(p.anterior.consumo_kwh),
        p.anterior.dias + ' días medidos, ' + num(p.anterior.consumo_kwh / p.anterior.dias, 1) + ' kWh al día') +
      '</div>';
  }

  function pintarPalancas() {
    var max = Math.max.apply(null, D.palancas.map(function (p) { return Math.abs(p.ahorro_eur); }));
    // Primero lo que no cuesta nada, luego lo que se paga antes y al final lo que sale peor.
    var orden = D.palancas.slice().sort(function (a, b) {
      var ga = a.payback_anios === null ? Infinity : a.payback_anios;
      var gb = b.payback_anios === null ? Infinity : b.payback_anios;
      return ga === gb ? b.ahorro_eur - a.ahorro_eur : ga - gb;
    });
    id('palancas').innerHTML = orden.map(function (p) {
      var ahorra = p.ahorro_eur > 0.5;
      var plazo = !ahorra ? 'No compensa' : !p.inversion_eur ? 'Sin inversión'
        : 'Cuesta ' + eur(p.inversion_eur) + ' y se paga en ' + num(p.payback_anios) + ' años';
      return '<div class="palanca' + (ahorra ? '' : ' negativa') + '">' +
        '<div class="texto"><strong>' + p.palanca + '</strong><p>' + p.nota + '</p></div>' +
        '<div class="ahorro"><strong>' + (ahorra ? eur(p.ahorro_eur) + ' menos' : eur(-p.ahorro_eur) + ' más') + '</strong><p>' + plazo + '</p></div>' +
        '<div class="barra"><span style="width:' + Math.abs(p.ahorro_eur) / max * 100 + '%"></span></div></div>';
    }).join('');
  }

  function claseError(e) { return Math.abs(e) <= 10 ? 'bien' : Math.abs(e) <= 25 ? '' : 'mal'; }
  function celdaError(e) {
    return e === null || e === undefined || !isFinite(e) ? '—'
      : '<span class="' + claseError(e) + '">' + conSigno(e, function (v) { return num(v); }) + ' %</span>';
  }

  function tablaValidacion(filas) {
    return '<table><thead><tr><th>Dato</th><th class="num">Modelo</th><th class="num">Real</th><th class="num">Error</th></tr></thead><tbody>' +
      filas.map(function (f) {
        return '<tr><td>' + f.dato + ' (' + f.unidad + ')<small>' + f.fuente + '</small></td><td class="num">' + num(f.modelo, f.unidad === 'kW' ? 1 : 0) +
          '</td><td class="num">' + (f.real === null ? 'pendiente' : num(f.real, f.unidad === 'kW' ? 1 : 0)) +
          '</td><td class="num">' + celdaError(f.error_pct) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function pintarValidacion() {
    id('validacion-reparto').innerHTML = D.validacion_reparto.length
      ? tablaValidacion(D.validacion_reparto) +
        '<p class="sub">Si el modelo compra de más, lo más probable es que la casa gaste a mediodía más de lo que supone. Se arregla con datos horarios de SolarEdge. Mientras tanto, cada 100 kWh de error al año son unos 8 €.</p>'
      : '';
    id('validacion').innerHTML = tablaValidacion(D.validacion);
  }

  function pintarFuentes() {
    id('fuentes').innerHTML = '<table><thead><tr><th>Concepto</th><th>Valor</th><th>Tipo</th></tr></thead><tbody>' +
      D.fuentes.map(function (f) {
        return '<tr><td>' + f.concepto + '<small>' + f.fuente + '</small></td><td>' + f.valor +
          '</td><td><span class="etiqueta-tipo ' + f.tipo + '">' + f.tipo + '</span></td></tr>';
      }).join('') + '</tbody></table>';
  }

  function pintarMetodo() {
    id('metodo').innerHTML = [
      'Consumo y producción: el total de cada día es el que midieron el contador y el inversor. Los días sin dato llevan la media de los días medidos más cercanos.',
      'Reparto por horas: es modelado. El consumo sigue la calefacción por grados-día, dos cargas de agua caliente, la depuradora de abril a octubre y la carga base. La producción sigue la posición del sol en Talavera, en hora de reloj: el sol culmina hacia las 13:20 en invierno y las 14:20 en verano.',
      'Batería física: guarda todo lo que sobra y suelta todo lo que falta, hora a hora, con 5 kW de máximo.',
      'Factura: el excedente descuenta cada mes hasta lo que hayáis comprado. Lo que pasa de ahí queda como saldo en la batería virtual y descuenta los meses siguientes, término de potencia incluido.',
      'Todo se calcula en tu navegador, sin servidor ni librerías.'
    ].map(function (p) { return '<li>' + p + '</li>'; }).join('');
  }

  // --- Contraste con el contador ------------------------------------------
  function leerReal() {
    try { return JSON.parse(localStorage.getItem(CLAVE_REAL) || '{}'); } catch (e) { return {}; }
  }

  function pintarContraste() {
    var real = leerReal();
    id('contraste').innerHTML = '<table class="contraste"><thead><tr><th>Mes</th><th class="num">Modelo</th><th class="num">Tu contador</th><th class="num">Error</th></tr></thead><tbody>' +
      base.porMes.map(function (m, i) {
        return '<tr><td><label for="real-' + i + '">' + MESES[i] + '</label></td><td class="num">' + num(m.compra) + '</td>' +
          '<td class="num"><input type="number" inputmode="decimal" min="0" id="real-' + i + '" placeholder="kWh"></td>' +
          '<td class="num" id="error-' + i + '">—</td></tr>';
      }).join('') + '</tbody></table>';
    base.porMes.forEach(function (m, i) {
      var campo = id('real-' + i);
      if (typeof real[i] === 'number') campo.value = real[i];
      campo.addEventListener('input', function () {
        var v = parseFloat(campo.value);
        if (isNaN(v)) delete real[i]; else real[i] = v;
        try { localStorage.setItem(CLAVE_REAL, JSON.stringify(real)); } catch (e) { /* sin almacenamiento */ }
        resumir();
      });
    });

    // Sólo cambia los errores: si rehiciera la tabla, el campo perdería el foco.
    function resumir() {
      var sumaReal = 0, sumaModelo = 0, n = 0;
      base.porMes.forEach(function (m, i) {
        var hay = typeof real[i] === 'number';
        id('error-' + i).innerHTML = celdaError(hay && real[i] > 0 ? 100 * (m.compra - real[i]) / real[i] : null);
        if (hay) { sumaReal += real[i]; sumaModelo += m.compra; n++; }
      });
      id('contraste-resumen').textContent = n === 0
        ? 'Todavía no hay datos. Con dos o tres meses ya se ve si el modelo os representa.'
        : 'Con ' + n + (n === 1 ? ' mes apuntado' : ' meses apuntados') + ', el modelo compra ' + kwh(sumaModelo) + ' y tu contador dice ' + kwh(sumaReal) + '.';
    }
    resumir();
  }

  // --- Arranque -----------------------------------------------------------
  id('subtitulo').textContent = D.meta.lugar + ' · ' + num(KWP, 2) + ' kWp de placas · aerotermia · tarifa Naturgy "Por Uso" · año ' + D.meta.anio;
  id('aviso-datos').innerHTML = (D.meta.fuente === 'real'
    ? 'Consumo y producción de cada día <strong>medidos</strong> por SolarEdge. El reparto por horas es modelado. '
    : 'Perfiles <strong>sintéticos</strong> calibrados con las facturas. No son lecturas del contador. ') +
    '<a href="' + REPO + '/blob/main/docs/OVERVIEW.md">Cómo funciona el modelo</a>';
  pintarPeriodos();
  pintar();
  pintarPalancas();
  pintarValidacion();
  pintarFuentes();
  pintarMetodo();
  pintarContraste();

  // En el móvil los controles tapan el resultado: el total va siempre abajo.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) {
      id('barra-fija').classList.toggle('visible', !e[0].isIntersecting);
    }).observe(id('tarjeta-factura'));
  }

  var anchoPrevio = window.innerWidth;
  window.addEventListener('resize', function () {
    if (window.innerWidth === anchoPrevio) return;  // en el móvil, la barra del navegador cambia sólo el alto
    anchoPrevio = window.innerWidth;
    graficoMeses(ultimo);
    graficoDia(ultimo);
  });
})();
