(function () {
  'use strict';

  var D = window.DATOS;
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var DIAS = window.MotorCasa.DIAS;
  var HORAS = window.MotorCasa.HORAS;
  var CLAVE_REAL = 'casa-sim-consumo-real';

  function num(v, d) {
    if (d === undefined) d = 0;
    return v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function eur(v, d) {
    if (d === undefined) d = 0;
    return num(v, d) + ' €';
  }
  function kwh(v) { return num(v, 0) + ' kWh'; }

  function simular(cfg) { return window.MotorCasa.simular(D, cfg); }

  // --- Estado -------------------------------------------------------------
  var estado = {
    pv: D.meta.potencia_pico_kwp,
    bateria: 0,
    tarifa: 'naturgy',
    escala: 1,
    flexible: false,
    termino: 54,
    precio: null
  };
  var base = simular({ pv: D.meta.potencia_pico_kwp, bateria: 0, tarifa: 'naturgy', escala: 1, flexible: false, termino: 54, precio: null });
  var mesDia = 0;

  // --- Controles ----------------------------------------------------------
  var panel = {
    pv: document.getElementById('pv'),
    bateria: document.getElementById('bateria'),
    tarifa: document.getElementById('tarifa'),
    precio: document.getElementById('precio'),
    escala: document.getElementById('escala'),
    flexible: document.getElementById('flexible'),
    termino: document.getElementById('termino')
  };

  Object.keys(D.tarifas).forEach(function (id) {
    var o = document.createElement('option');
    o.value = id; o.textContent = D.tarifas[id].nombre;
    panel.tarifa.appendChild(o);
  });

  var PRESETS = [
    { texto: 'Tu casa hoy', cfg: { pv: D.meta.potencia_pico_kwp, bateria: 0, tarifa: 'naturgy', escala: 1, flexible: false } },
    { texto: 'Batería de 10 kWh', cfg: { bateria: 10 } },
    { texto: '2 kWp más de placas', cfg: { pv: D.meta.potencia_pico_kwp + 2 } },
    { texto: 'Discriminación horaria', cfg: { tarifa: 'tou' } },
    { texto: 'ACS y depuradora al mediodía', cfg: { flexible: true } },
    { texto: 'Todo a la vez', cfg: { pv: D.meta.potencia_pico_kwp + 2, bateria: 10, flexible: true } }
  ];
  var contPresets = document.getElementById('presets');
  PRESETS.forEach(function (p) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = p.texto;
    b.addEventListener('click', function () {
      if (p.texto === 'Tu casa hoy') {
        estado = { pv: D.meta.potencia_pico_kwp, bateria: 0, tarifa: 'naturgy', escala: 1, flexible: false, termino: 54, precio: null };
      } else {
        Object.keys(p.cfg).forEach(function (k) { estado[k] = p.cfg[k]; });
      }
      sincronizarControles();
      pintar();
    });
    contPresets.appendChild(b);
  });

  function sincronizarControles() {
    panel.pv.value = estado.pv;
    panel.bateria.value = estado.bateria;
    panel.tarifa.value = estado.tarifa;
    panel.escala.value = estado.escala;
    panel.flexible.checked = estado.flexible;
    panel.termino.value = estado.termino;
    var t = D.tarifas[estado.tarifa];
    if (t.precios_serie) {
      panel.precio.disabled = true;
      document.getElementById('precio-out').textContent = 'por horas';
      document.getElementById('pista-precio').textContent = 'PVPC real de 2026: media ' + num(t.precio_medio, 4) + ' €/kWh, con cada hora a su precio.';
    } else if (t.precios_horarios) {
      panel.precio.disabled = true;
      panel.precio.value = 0.18;
      document.getElementById('precio-out').textContent = 'por horas';
      document.getElementById('pista-precio').textContent = 'Esta tarifa tiene tres precios: ' +
        num(t.precios_horarios.valle, 4) + ' / ' + num(t.precios_horarios.llano, 4) + ' / ' + num(t.precios_horarios.punta, 4) + ' €/kWh.';
    } else {
      panel.precio.disabled = false;
      var v = estado.precio === null ? t.precio_kwh : estado.precio;
      panel.precio.value = v;
      document.getElementById('precio-out').textContent = num(v, 4);
      document.getElementById('pista-precio').textContent = 'Precio plano de tu tarifa actual.';
    }
    document.getElementById('pv-out').textContent = num(estado.pv, 1) + ' kWp';
    document.getElementById('bateria-out').textContent = num(estado.bateria, 0) + ' kWh';
    document.getElementById('escala-out').textContent = num(estado.escala * 100, 0) + ' %';
    document.getElementById('termino-out').textContent = num(estado.termino, 0) + ' €/mes';
  }

  panel.pv.addEventListener('input', function () { estado.pv = parseFloat(this.value); sincronizarControles(); pintar(); });
  panel.bateria.addEventListener('input', function () { estado.bateria = parseFloat(this.value); sincronizarControles(); pintar(); });
  panel.tarifa.addEventListener('change', function () { estado.tarifa = this.value; estado.precio = null; sincronizarControles(); pintar(); });
  panel.precio.addEventListener('input', function () { estado.precio = parseFloat(this.value); sincronizarControles(); pintar(); });
  panel.escala.addEventListener('input', function () { estado.escala = parseFloat(this.value); sincronizarControles(); pintar(); });
  panel.flexible.addEventListener('change', function () { estado.flexible = this.checked; pintar(); });
  panel.termino.addEventListener('input', function () { estado.termino = parseFloat(this.value); sincronizarControles(); pintar(); });

  document.getElementById('conmutador-dia').addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    mesDia = parseInt(b.dataset.mes, 10);
    Array.prototype.forEach.call(this.querySelectorAll('button'), function (x) {
      x.classList.toggle('activo', x === b);
    });
    pintarDia(ultimo);
  });

  // --- Gráficos -----------------------------------------------------------
  function svg(ancho, alto, contenido) {
    return '<svg viewBox="0 0 ' + ancho + ' ' + alto + '" width="100%" height="auto" role="img">' + contenido + '</svg>';
  }

  function graficoMeses(r) {
    var W = 720, H = 250, L = 48, R = 12, T = 14, B = 26;
    var pw = W - L - R, ph = H - T - B;
    var max = 0;
    r.porMes.forEach(function (m) { max = Math.max(max, m.produccion, m.consumo); });
    max = max * 1.1 || 1;
    var y = function (v) { return T + ph - (v / max) * ph; };
    var paso = pw / 12, anchoBarra = paso * 0.5;
    var out = '';
    for (var g = 0; g <= 4; g++) {
      var val = max * g / 4;
      out += '<line class="rejilla" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(val) + '" y2="' + y(val) + '"/>';
      out += '<text class="eje" x="' + (L - 8) + '" y="' + (y(val) + 4) + '" text-anchor="end">' + num(val, 0) + '</text>';
    }
    r.porMes.forEach(function (m, i) {
      var x = L + paso * i + (paso - anchoBarra) / 2;
      var hAuto = (m.autoconsumo / max) * ph;
      var hVert = (m.vertido / max) * ph;
      out += '<rect x="' + x + '" y="' + (y(m.autoconsumo) ) + '" width="' + anchoBarra + '" height="' + Math.max(0, hAuto) + '" fill="#0f766e" opacity="0.85" rx="2"/>';
      out += '<rect x="' + x + '" y="' + (y(m.autoconsumo + m.vertido)) + '" width="' + anchoBarra + '" height="' + Math.max(0, hVert) + '" fill="#fbbf24" opacity="0.85" rx="2"/>';
      out += '<text class="eje" x="' + (x + anchoBarra / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + MESES[i] + '</text>';
    });
    var puntos = r.porMes.map(function (m, i) {
      return (L + paso * i + paso / 2) + ',' + y(m.consumo);
    }).join(' ');
    out += '<polyline points="' + puntos + '" fill="none" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>';
    r.porMes.forEach(function (m, i) {
      out += '<circle cx="' + (L + paso * i + paso / 2) + '" cy="' + y(m.consumo) + '" r="2.6" fill="#0f172a"/>';
    });
    out += '<text class="eje" x="' + L + '" y="' + (T - 2) + '">kWh al mes</text>';
    return svg(W, H, out);
  }

  function graficoDia(perfil, bateria) {
    var W = 720, H = 260, L = 48, R = 46, T = 16, B = 26;
    var pw = W - L - R, ph = H - T - B;
    var max = 0;
    perfil.consumo.forEach(function (v, i) { max = Math.max(max, v, perfil.pv[i]); });
    max = Math.max(1, max * 1.15);
    var maxSoc = Math.max(1, bateria * 0.9, Math.max.apply(null, perfil.soc) * 1.1);
    var x = function (h) { return L + (h / 23) * pw; };
    var y = function (v) { return T + ph - (v / max) * ph; };
    var ySoc = function (v) { return T + ph - (v / maxSoc) * ph; };
    var out = '';
    for (var g = 0; g <= 4; g++) {
      var val = max * g / 4;
      out += '<line class="rejilla" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(val) + '" y2="' + y(val) + '"/>';
      out += '<text class="eje" x="' + (L - 8) + '" y="' + (y(val) + 4) + '" text-anchor="end">' + num(val, 1) + '</text>';
    }
    [0, 6, 12, 18, 23].forEach(function (h) {
      out += '<text class="eje" x="' + x(h) + '" y="' + (H - 8) + '" text-anchor="middle">' + h + ' h</text>';
    });
    function linea(valores, color, ancho, dash) {
      var pts = valores.map(function (v, i) { return x(i) + ',' + y(v); }).join(' ');
      return '<polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="' + ancho + '"' + (dash ? ' stroke-dasharray="5 4"' : '') + ' stroke-linejoin="round"/>';
    }
    if (bateria > 0) {
      var area = perfil.soc.map(function (v, i) { return x(i) + ',' + ySoc(v); }).join(' ');
      out += '<polygon points="' + L + ',' + (T + ph) + ' ' + area + ' ' + x(23) + ',' + (T + ph) + '" fill="#0f766e" opacity="0.10"/>';
      out += '<polyline points="' + area + '" fill="none" stroke="#0f766e" stroke-width="1.6" stroke-dasharray="5 4" opacity="0.8"/>';
      out += '<text class="eje" x="' + (W - R + 6) + '" y="' + (T + 10) + '" fill="#0f766e">' + num(maxSoc, 1) + ' kWh</text>';
    }
    out += linea(perfil.pv, '#f59e0b', 2.4);
    out += linea(perfil.consumo, '#0f172a', 2.4);
    out += linea(perfil.compra, '#b91c1c', 1.6, true);
    out += '<text class="eje" x="' + L + '" y="' + (T - 2) + '">kW</text>';
    return svg(W, H, out);
  }

  // --- Pintado ------------------------------------------------------------
  var ultimo = null;

  function pintar() {
    var r = simular(estado);
    ultimo = r;
    pintarKpis(r);
    pintarFactura(r);
    pintarComparador();
    document.getElementById('grafico-meses').innerHTML = graficoMeses(r) +
      '<div class="leyenda" style="margin-top:10px">' +
      '<span><i style="background:#0f766e"></i>Autoconsumo</span>' +
      '<span><i style="background:#fbbf24"></i>Vertido a la red</span>' +
      '<span><i style="background:#0f172a"></i>Consumo de la casa</span>' +
      '</div>';
    pintarDia(r);
    document.getElementById('nota-modelo').textContent =
      'Modelo con 8.760 horas. ' + (estado.bateria > 0
        ? 'La batería da ' + num(r.ciclada / estado.bateria, 0) + ' ciclos equivalentes al año.'
        : 'Sin batería física. La virtual de Naturgy ya acumula el excedente en euros.');
  }

  function pintarPeriodos() {
    var cont = document.getElementById('tarjeta-periodos');
    var p = D.periodos;
    if (!p) { cont.style.display = 'none'; return; }
    cont.innerHTML =
      '<h2>Qué es vuestro y qué es del dueño anterior</h2>' +
      '<p class="sub">La casa es vuestra desde el <strong>1 de julio de 2026</strong>. De ahí en adelante los datos son vuestros; lo anterior es el histórico de la instalación y sirve sólo de referencia.</p>' +
      '<div class="kpis" style="margin:0">' +
      tarjetaKpi('Desde el 1 de julio (vuestro)', kwh(p.nuestro.consumo_kwh),
        p.nuestro.dias + ' días medidos · ' + kwh(p.nuestro.produccion_kwh) + ' producidos') +
      tarjetaKpi('Antes del 1 de julio (dueño anterior)', kwh(p.anterior.consumo_kwh),
        p.anterior.dias + ' días medidos · sólo referencia histórica') +
      '</div>' +
      '<p class="sub" style="margin:12px 0 0">Las cuentas de arriba son del año 2026 completo, así que mezclan vuestros meses con los del anterior dueño. Los meses de después de la mudanza son los que valen para decidir.</p>';
  }

  function pintarKpis(r) {
    var cont = document.getElementById('kpis');
    cont.innerHTML =
      tarjetaKpi('Consumo de la casa', kwh(r.consumoKwh), D.meta.fuente === 'real'
        ? 'año 2026 medido por el contador (' + D.meta.dias_reales + ' días con dato)'
        : 'al año, sintético calibrado') +
      tarjetaKpi('Producción de las placas', kwh(r.prodKwh), num(estado.pv, 1) + ' kWp en ' + D.meta.lugar) +
      tarjetaKpi('Autoconsumo', num(r.cobertura, 0) + ' %', kwh(r.autoconsumoKwh) + ' de lo que gastas; el resto de las placas, a la red') +
      tarjetaKpi('Vertido a la red', kwh(r.vertidoKwh), eur(r.vertidoKwh * 0.06) + ' de excedente a 0,06 €/kWh' +
        (r.saldo > 0 ? ' · ' + eur(r.saldo) + ' sin usar' : ''));
  }

  function tarjetaKpi(etiqueta, valor, detalle) {
    return '<div class="kpi"><div class="etiqueta">' + etiqueta + '</div><div class="valor">' + valor + '</div><div class="detalle">' + detalle + '</div></div>';
  }

  function pintarFactura(r) {
    document.getElementById('total-cifra').textContent = eur(r.total);
    var delta = r.total - base.total;
    var el = document.getElementById('total-delta');
    if (Math.abs(delta) < 1) {
      el.className = 'delta igual';
      el.textContent = 'tu situación de partida';
    } else if (delta < 0) {
      el.className = 'delta baja';
      el.textContent = '−' + eur(-delta) + ' al año';
    } else {
      el.className = 'delta sube';
      el.textContent = '+' + eur(delta) + ' al año';
    }
    var total = Math.max(1, r.total);
    var pctEnergia = Math.max(0, r.energia) / total * 100;
    var pctPotencia = Math.max(0, r.potencia) / total * 100;
    document.getElementById('composicion').innerHTML =
      '<span style="width:' + pctEnergia + '%;background:#0f766e"></span>' +
      '<span style="width:' + pctPotencia + '%;background:#cbd5e1"></span>';
    document.getElementById('leyenda-composicion').innerHTML =
      '<span><i style="background:#0f766e"></i>Energía: ' + eur(r.energia) + ' (' + num(pctEnergia, 0) + ' %)</span>' +
      '<span><i style="background:#cbd5e1"></i>Término de potencia: ' + eur(r.potencia) + ' (' + num(pctPotencia, 0) + ' %)</span>' +
      '<span><i style="background:#fbbf24"></i>Vertido a la red: ' + kwh(r.vertidoKwh) + '</span>';
  }

  function pintarDia(r) {
    var perfil = r.dias[mesDia];
    var cont = document.getElementById('grafico-dia');
    cont.innerHTML = graficoDia(perfil, estado.bateria) +
      '<div class="leyenda" style="margin-top:10px">' +
      '<span><i style="background:#f59e0b"></i>Producción</span>' +
      '<span><i style="background:#0f172a"></i>Consumo</span>' +
      '<span><i style="background:#b91c1c"></i>Compra de la red</span>' +
      (estado.bateria > 0 ? '<span><i style="background:#0f766e"></i>Carga de la batería</span>' : '') +
      '</div>';
  }

  function pintarComparador() {
    var filas = Object.keys(D.tarifas).map(function (id) {
      var cfg = {};
      Object.keys(estado).forEach(function (k) { cfg[k] = estado[k]; });
      cfg.tarifa = id;
      cfg.precio = null;
      var r = simular(cfg);
      return { id: id, nombre: D.tarifas[id].nombre, total: r.total, energia: r.energia, actual: id === estado.tarifa };
    });
    filas.sort(function (a, b) { return a.total - b.total; });
    var mejor = filas[0].total;
    var html = filas.map(function (f) {
      var diff = f.total - mejor;
      return '<tr' + (f.actual ? ' style="background:#f8fafc;font-weight:600"' : '') + '>' +
        '<td>' + f.nombre + (f.actual ? ' <span class="etiqueta-tipo factura">la tuya</span>' : '') + '</td>' +
        '<td class="num">' + eur(f.total) + '</td>' +
        '<td class="num">' + (diff < 1 ? 'la más barata' : '+' + eur(diff)) + '</td></tr>';
    }).join('');
    document.getElementById('comparador').innerHTML =
      '<table><thead><tr><th>Tarifa</th><th class="num">Al año</th><th class="num">Diferencia</th></tr></thead><tbody>' + html + '</tbody></table>' +
      '<p class="sub" style="margin:12px 0 0">PVPC con los precios reales hora a hora de 2026 (Red Eléctrica). La comparación es sólo de energía y potencia: no incluye impuestos ni otros cargos de la factura.</p>';
  }

  function pintarPalancas() {
    var cont = document.getElementById('palancas');
    var max = Math.max.apply(null, D.palancas.map(function (p) { return Math.max(0, p.ahorro_eur); }));
    var filas = D.palancas.map(function (p) {
      var ancho = p.ahorro_eur < 0 ? 100 : (max > 0 ? p.ahorro_eur / max * 100 : 0);
      var clase = p.ahorro_eur < 0 ? ' negativa' : '';
      var pago = p.payback_anios === null || p.payback_anios === undefined ? '—'
        : (p.ahorro_eur < 0 ? 'no' : (p.payback_anios === 0 ? 'gratis' : num(p.payback_anios, 0) + ' años'));
      var ahorro = (p.ahorro_eur >= 0 ? '+' : '−') + eur(Math.abs(p.ahorro_eur), 0);
      return '<tr><td>' + p.palanca + '<div style="font-size:12px;color:#64748b">' + p.nota + '</div></td>' +
        '<td class="num">' + ahorro + '</td>' +
        '<td class="num">' + (p.inversion_eur ? eur(p.inversion_eur) : '—') + '</td>' +
        '<td class="num">' + pago + '</td>' +
        '<td style="width:120px"><div class="barra-palanca' + clase + '"><span style="width:' + ancho + '%"></span></div></td></tr>';
    }).join('');
    cont.innerHTML = '<table><thead><tr><th>Palanca</th><th class="num">Ahorro al año</th><th class="num">Inversión</th><th class="num">Se paga en</th><th></th></tr></thead><tbody>' + filas + '</tbody></table>';
  }

  function pintarValidacion() {
    var filas = D.validacion.map(function (f) {
      var real = f.real === null || f.real === undefined ? 'pendiente' : num(f.real, 0) + ' ' + f.unidad;
      var error = '—';
      if (f.error_pct !== null && f.error_pct !== undefined) {
        var clase = Math.abs(f.error_pct) <= 10 ? 'bien' : (Math.abs(f.error_pct) <= 25 ? '' : 'mal');
        error = '<span class="' + clase + '">' + (f.error_pct > 0 ? '+' : '') + num(f.error_pct, 1) + ' %</span>';
      }
      return '<tr><td>' + f.dato + '<div style="font-size:12px;color:#64748b">' + f.fuente + '</div></td>' +
        '<td class="num">' + num(f.modelo, f.unidad === 'kW' ? 2 : 0) + ' ' + f.unidad + '</td>' +
        '<td class="num">' + real + '</td><td class="num">' + error + '</td></tr>';
    }).join('');
    document.getElementById('validacion').innerHTML =
      '<table><thead><tr><th>Dato</th><th class="num">Modelo</th><th class="num">Real</th><th class="num">Error</th></tr></thead><tbody>' + filas + '</tbody></table>' +
      '<p class="sub" style="margin:12px 0 0">El pico de demanda sale bajo porque el modelo promedia cada hora: la captura de 5,4 kW es un instante con depuradora, agua caliente y cocina a la vez. Se corrige con los datos de SolarEdge a 15 minutos.</p>';
  }

  function pintarFuentes() {
    var filas = D.fuentes.map(function (f) {
      return '<tr><td>' + f.concepto + '</td><td>' + f.valor + '</td>' +
        '<td><span class="etiqueta-tipo ' + f.tipo + '">' + f.tipo + '</span></td>' +
        '<td style="color:#64748b">' + f.fuente + '</td></tr>';
    }).join('');
    document.getElementById('fuentes').innerHTML =
      '<table><thead><tr><th>Concepto</th><th>Valor</th><th>Tipo</th><th>De dónde sale</th></tr></thead><tbody>' + filas + '</tbody></table>';
  }

  function pintarMetodo() {
    var puntos = [
      'Demanda: calefacción por grados-día con COP variable, agua caliente dos veces al día, depuradora de abril a octubre y carga base doméstica. Calibrada a 1.250 kWh en enero y 220 en julio.',
      'Producción: posición del sol para la latitud de Talavera, irradiancia de cielo claro sobre el plano a 30°, nubosidad diaria con semilla fija y recorte del inversor.',
      'Batería: despacho voraz hora a hora, 90 % de profundidad y 90 % de ida y vuelta, 5 kW de potencia máxima.',
      'Tarifa: precio por hora, excedente a 0,06 €/kWh y batería virtual con saldo que se arrastra mes a mes. Si cambias de tarifa, el saldo se pierde.',
      'Todo se recalcula en el navegador: no hay servidor, no hay librerías y no sale ningún dato de aquí.'
    ];
    document.getElementById('metodo').innerHTML = puntos.map(function (p) { return '<li>' + p + '</li>'; }).join('');
  }

  // --- Contraste con el contador -----------------------------------------
  function leerReal() {
    try { return JSON.parse(localStorage.getItem(CLAVE_REAL) || '{}'); } catch (e) { return {}; }
  }

  function pintarContraste() {
    var real = leerReal();
    var cont = document.getElementById('contraste-entradas');
    cont.innerHTML = MESES.map(function (m, i) {
      return '<div><label for="real-' + i + '">' + m + '</label>' +
        '<input type="number" min="0" step="1" id="real-' + i + '" data-mes="' + i + '" value="' +
        (real[i] === undefined ? '' : real[i]) + '" placeholder="kWh"></div>';
    }).join('');
    cont.querySelectorAll('input').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var datos = leerReal();
        var v = this.value.trim();
        if (v === '') { delete datos[this.dataset.mes]; } else { datos[this.dataset.mes] = parseFloat(v); }
        localStorage.setItem(CLAVE_REAL, JSON.stringify(datos));
        pintarContraste();
      });
    });

    var r = simular(estado);
    var filas = '', sumaReal = 0, sumaModelo = 0, n = 0;
    MESES.forEach(function (m, i) {
      var valor = real[i];
      var modelo = r.porMes[i].consumo;
      if (valor === undefined || isNaN(valor)) {
        filas += '<tr><td>' + m + '</td><td class="num">' + num(modelo, 0) + '</td><td class="num">—</td><td class="num">—</td></tr>';
        return;
      }
      sumaReal += valor; sumaModelo += modelo; n++;
      var err = 100 * (modelo - valor) / valor;
      var clase = Math.abs(err) <= 10 ? 'bien' : (Math.abs(err) <= 25 ? '' : 'mal');
      filas += '<tr><td>' + m + '</td><td class="num">' + num(modelo, 0) + '</td><td class="num">' + num(valor, 0) + '</td>' +
        '<td class="num"><span class="' + clase + '">' + (err > 0 ? '+' : '') + num(err, 1) + ' %</span></td></tr>';
    });
    var resumen = '';
    if (n > 0) {
      var errorMedio = 100 * (sumaModelo - sumaReal) / sumaReal;
      resumen = '<p class="sub" style="margin:12px 0 0">Con ' + n + ' meses apuntados: modelo ' + num(sumaModelo, 0) +
        ' kWh contra ' + num(sumaReal, 0) + ' kWh reales (' + (errorMedio > 0 ? '+' : '') + num(errorMedio, 1) + ' %).' +
        (Math.abs(errorMedio) > 10 ? ' Si el error es grande y constante, corrige el consumo con el control de la izquierda.' : ' El modelo va fino.') + '</p>';
    } else {
      resumen = '<p class="sub" style="margin:12px 0 0">Todavía no hay datos. Con dos o tres meses ya se ve si el modelo te representa.</p>';
    }
    document.getElementById('contraste-tabla').innerHTML =
      '<table><thead><tr><th>Mes</th><th class="num">Modelo</th><th class="num">Tu contador</th><th class="num">Error</th></tr></thead><tbody>' + filas + '</tbody></table>' + resumen;
  }

  // --- Arranque -----------------------------------------------------------
  document.getElementById('subtitulo').textContent =
    D.meta.lugar + ' · ' + num(D.meta.potencia_pico_kwp, 1) + ' kWp de placas · aerotermia · tarifa Naturgy "Por Uso" · año ' + D.meta.anio;

  if (D.meta.fuente === 'real') {
    document.getElementById('aviso-datos').innerHTML =
      'Consumo y producción <strong>medidos</strong> por SolarEdge (' + D.meta.dias_reales +
      ' días de 2026). El reparto dentro del día es modelado. <a href="OVERVIEW.md">Cómo funciona el modelo</a>';
  }
  sincronizarControles();
  pintarPeriodos();
  pintar();
  pintarPalancas();
  pintarComparador();
  pintarValidacion();
  pintarFuentes();
  pintarMetodo();
  pintarContraste();
})();
