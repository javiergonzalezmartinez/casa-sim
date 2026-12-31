/* Une el motor, la escena y los gráficos con los mandos de la página. */
(function () {
  'use strict';

  var ORIGINAL = window.DATOS, M = window.MotorCasa, G = window.GraficosCasa, num = G.num;
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var SUP = ORIGINAL.supuestos, KWP = ORIGINAL.meta.kwp, PANELES = ORIGINAL.meta.paneles;
  var MUDANZA = +ORIGINAL.meta.mudanza.slice(5, 7) - 1;
  var ANIOS = 20;
  var CLAVE = 'casa-sim-escenario', CLAVE_CSV = 'casa-sim-contador';
  var CARGAS = { noche: 'De noche', sol: 'Con sol', llegada: 'Al llegar' };
  var TARIFAS = { naturgy: 'Naturgy Por Uso, la vuestra', tou: 'Por horas, ejemplo 2.0TD', pvpc: 'PVPC, precio real de 2026' };

  function id(x) { return document.getElementById(x); }
  function eur(v, d) { return num(v, d) + '\u00a0€'; }
  function kwh(v) { return num(v) + '\u00a0kWh'; }
  function kw(v) { return num(v, 1) + '\u00a0kW'; }
  function mayuscula(t) { return t[0].toUpperCase() + t.slice(1); }
  function acota(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function enlaza(lista) { return lista.length < 2 ? lista.join('') : lista.slice(0, -1).join(', ') + ' y ' + lista[lista.length - 1]; }

  // --- Estado --------------------------------------------------------------
  var HOY = { pv: KWP, bateria: 0, tarifa: 'naturgy', escala: 1, flexible: false, potencia: SUP.potencia_kw,
    coche: 0, carga: 'noche', impuestos: false, precio: null, excedente: null };
  var PRECIOS = { bateria: SUP.bateria_eur_kwh, placas: SUP.placas_eur_kwp, subida: 2 };

  function leer(clave) { try { return JSON.parse(localStorage.getItem(clave)); } catch (e) { return null; } }
  function guardar(clave, valor) { try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) { /* sin almacenamiento */ } }

  var guardado = leer(CLAVE) || {};
  var estado = Object.assign({}, HOY, guardado.estado), precios = Object.assign({}, PRECIOS, guardado.precios);
  if (!ORIGINAL.tarifas[estado.tarifa]) estado.tarifa = 'naturgy';
  var D = ORIGINAL, r, base, dia = 195, hora = 14, modoMeses = 'energia', mesElegido = 6;

  function con(cambios) { return Object.assign({}, estado, cambios); }
  function simula(cfg) { return M.simular(D, cfg); }
  function pvDe(paneles) { return paneles === PANELES ? KWP : Math.round(paneles * KWP / PANELES * 1e4) / 1e4; }
  function panelesDe(pv) { return Math.round(pv / KWP * PANELES); }

  function diaYMes(d) {
    var m = 0;
    while (d >= M.DIAS[m]) { d -= M.DIAS[m]; m++; }
    return { dia: d + 1, mes: m };
  }
  function nombreDia(d) { var f = diaYMes(d); return f.dia + ' de ' + MESES[f.mes]; }

  // Nubes de cada día: lo que dieron las placas frente al mejor día cercano.
  var NUBES = (function () {
    var total = [];
    for (var d = 0; d < 365; d++) {
      var s = 0;
      for (var h = 0; h < 24; h++) s += ORIGINAL.pv_w_por_kwp[d * 24 + h];
      total.push(s);
    }
    return total.map(function (v, d) { return 1 - v / Math.max.apply(null, total.slice(Math.max(0, d - 12), d + 13)); });
  })();

  // --- La casa y el día -------------------------------------------------------
  var escena = window.EscenaCasa.crear(id('escena'));

  function serieDia(nombre) { return Array.prototype.slice.call(r.serie[nombre], dia * 24, dia * 24 + 24); }

  function pintarDia() {
    var h = Math.min(23, Math.floor(hora));
    // Los valores son medias de cada hora: se interpola entre sus centros.
    var pos = dia * 24 + hora - 0.5, a = Math.floor(pos), t = pos - a;
    function en(serie) {
      var i = acota(a, 0, 8759), j = acota(a + 1, 0, 8759);
      return (serie[i] * (1 - t) + serie[j] * t) / 1000;
    }
    var s = r.serie, v = { pv: en(s.pv), casa: en(s.casa), coche: en(s.coche), compra: en(s.compra), vertido: en(s.vertido) };
    v.bat = v.pv + v.compra - v.casa - v.coche - v.vertido;  // lo que falta para cuadrar entra o sale de la batería
    var arco = M.ortoYOcaso(D.meta, dia), altura = M.alturaSol(D.meta, dia, hora);
    escena.pintar({
      altura: altura, avance: acota((hora - arco.orto) / (arco.ocaso - arco.orto), -0.08, 1.08), hora: hora, nubes: NUBES[dia],
      paneles: panelesDe(estado.pv), kwp: estado.pv, bateria: estado.bateria, soc: en(s.soc), coche: estado.coche, kw: v
    });
    id('escena').classList.toggle('noche', altura < -1);

    id('dia-nombre').textContent = nombreDia(dia);
    id('hora').value = hora;
    id('hora').setAttribute('aria-valuetext', h + ' horas');
    var gasto = v.casa + v.coche;
    var frase = v.pv < 0.05 ? 'Sin sol, la casa gasta ' + kw(gasto) : 'Las placas dan ' + kw(v.pv) + ' y la casa gasta ' + kw(gasto);
    var resto = v.bat > 0.05 ? ' La batería guarda ' + kw(v.bat) + '.' : v.bat < -0.05 ? ' La batería pone ' + kw(-v.bat) + '.' : '';
    resto += v.compra > 0.05 ? ' Compráis ' + kw(v.compra) + '.' : v.vertido > 0.05 ? ' Sobran ' + kw(v.vertido) + ', que van a la red.' : '';
    id('lectura').innerHTML = '<strong>A las ' + h + ' h.</strong> ' + frase + '.' + resto + (dia >= HOY_DIA ? ' <em class="estimado">Día en curso: aún no ha cerrado.</em>' : D.medidos && !D.medidos[dia] ? ' <em class="estimado">Este día no tiene medida: es una estimación.</em>' : '');

    var pv = serieDia('pv'), casa = serieDia('casa'), coche = serieDia('coche'), compra = serieDia('compra');
    function miles(x) { return x / 1000; }
    var datos = { pv: pv.map(miles), gasto: casa.map(function (x, i) { return (x + coche[i]) / 1000; }), compra: compra.map(miles) };
    var max = Math.max(3, Math.max.apply(null, datos.pv), Math.max.apply(null, datos.gasto)) * 1.08;
    G.dia(id('grafico-dia'), datos, hora, max);
    Array.prototype.forEach.call(id('dias-tipo').children, function (b) { b.setAttribute('aria-pressed', +b.dataset.dia === dia); });
  }

  function irAlDia(d, h) {
    dia = (d + 365) % 365;
    if (h !== undefined) hora = h;
    mesElegido = diaYMes(dia).mes;
    pintarDia(); marcarAzulejo(); pintarMeses(); pintarResumen();
  }

  [['Verano', 195], ['Invierno', 14], ['Día nublado', (function () {
    var peor = 200;
    for (var d = 245; d < 334; d++) if (NUBES[d] > NUBES[peor]) peor = d;
    return peor;
  })()]].forEach(function (x) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = x[0]; b.dataset.dia = x[1];
    b.addEventListener('click', function () { parar(); irAlDia(x[1], 14); });
    id('dias-tipo').appendChild(b);
  });
  (function () {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Ahora';
    b.addEventListener('click', function () {
      var a = new Date();
      parar();
      irAlDia(Math.min(364, Math.round((Date.UTC(2026, a.getMonth(), a.getDate()) - Date.UTC(2026, 0, 1)) / 864e5)), a.getHours() + a.getMinutes() / 60);
    });
    id('dias-tipo').appendChild(b);
  })();
  id('dia-antes').addEventListener('click', function () { irAlDia(dia - 1); });
  id('dia-despues').addEventListener('click', function () { irAlDia(dia + 1); });
  id('hora').addEventListener('input', function () { parar(); hora = parseFloat(this.value); pintarDia(); });

  var reloj = null;
  function parar() {
    if (reloj) cancelAnimationFrame(reloj);
    reloj = null;
    id('reproducir').textContent = 'Ver el día';
  }
  // Pasa el día entero en unos doce segundos.
  function correr(hasta) {
    var antes = performance.now();
    id('reproducir').textContent = 'Parar';
    function paso(t) {
      hora += Math.min(80, t - antes) / 1000 * 2;
      antes = t;
      if (hora >= hasta) { hora = hasta; pintarDia(); parar(); return; }
      pintarDia();
      reloj = requestAnimationFrame(paso);
    }
    reloj = requestAnimationFrame(paso);
  }
  id('reproducir').addEventListener('click', function () {
    if (reloj) { parar(); return; }
    if (hora > 23) hora = 0;
    correr(23.75);
  });

  // --- Factura ------------------------------------------------------------------
  function cambioTexto(delta) {
    return Math.abs(delta) < 1 ? '' : delta < 0 ? eur(-delta) + ' menos que hoy' : eur(delta) + ' más que hoy';
  }

  function pintarTotal() {
    var delta = r.total - base.total;
    id('total-cifra').textContent = id('fija-total').textContent = eur(r.total);
    var etiqueta = document.getElementById('etiqueta-total');
    if (etiqueta) etiqueta.textContent = estado.impuestos ? 'de luz al año, con impuestos' : 'de luz al año, sin impuestos';
    id('total-cambio').textContent = cambioTexto(delta) ? cambioTexto(delta) + '.' : 'Es la casa de hoy: ' + eur(r.total / 12) + ' al mes de media.';
    id('fija-cambio').textContent = cambioTexto(delta) || 'la casa de hoy';
    var energia = Math.max(0, r.compraEur - r.descuento), bruto = Math.max(1, r.compraEur + r.potencia + r.impuestos);
    var descuento = Math.min(r.descuento, r.compraEur + r.potencia);
    id('reparto').innerHTML = [['r-compra', energia], ['r-excedente', descuento], ['r-potencia', r.compraEur + r.potencia - energia - descuento], ['r-impuestos', r.impuestos]]
      .map(function (t) { return t[1] > 0.5 ? '<span class="' + t[0] + '" style="flex:' + (t[1] / bruto) + '"></span>' : ''; }).join('');
    id('partes').innerHTML = [['r-compra', 'Lo que compráis', eur(r.compraEur)], ['r-excedente', 'Lo que descuenta el excedente', '−' + eur(r.descuento)],
      ['r-potencia', 'Potencia contratada', eur(r.potencia)]].concat(estado.impuestos ? [['r-impuestos', 'Impuestos', eur(r.impuestos)]] : [])
      .map(function (t) { return '<li><i class="' + t[0] + '"></i>' + t[1] + '<b>' + t[2] + '</b></li>'; }).join('');
  }

  // --- Mandos ----------------------------------------------------------------------
  function segmentos(cont, opciones, elegida, alElegir) {
    cont.innerHTML = '';
    Object.keys(opciones).forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = opciones[k]; b.dataset.valor = k;
      b.setAttribute('aria-pressed', k === elegida());
      b.addEventListener('click', function () { alElegir(k); });
      cont.appendChild(b);
    });
  }
  function marcarSegmento(cont, valor) {
    Array.prototype.forEach.call(cont.children, function (b) { b.setAttribute('aria-pressed', b.dataset.valor === valor); });
  }

  function mando(nombre, leerlo) { id(nombre).addEventListener('input', function () { leerlo(parseFloat(this.value)); cambiar(); }); }
  mando('pv', function (v) { estado.pv = pvDe(v); });
  mando('bateria', function (v) { estado.bateria = v; });
  mando('coche', function (v) { estado.coche = v; });
  mando('potencia', function (v) { estado.potencia = v; });
  mando('escala', function (v) { estado.escala = v; });
  mando('precio', function (v) { estado.precio = v; });
  mando('excedente', function (v) { estado.excedente = v; });
  mando('precio-bateria', function (v) { precios.bateria = v; });
  mando('precio-placas', function (v) { precios.placas = v; });
  mando('subida', function (v) { precios.subida = v; });
  ['flexible', 'impuestos'].forEach(function (n) { id(n).addEventListener('change', function () { estado[n] = this.checked; cambiar(); }); });
  segmentos(id('carga'), CARGAS, function () { return estado.carga; }, function (k) { estado.carga = k; cambiar(); });

  function pintarMandos() {
    var n = panelesDe(estado.pv), t = D.tarifas.naturgy;
    id('pv').value = n; id('pv-valor').textContent = n + ' paneles, ' + num(estado.pv, 1) + ' kWp';
    id('bateria').value = estado.bateria; id('bateria-valor').textContent = estado.bateria ? estado.bateria + ' kWh' : 'ninguna';
    id('coche').value = estado.coche; id('coche-valor').textContent = estado.coche ? num(estado.coche) + ' km al año' : 'no tenéis';
    id('carga').hidden = !estado.coche; marcarSegmento(id('carga'), estado.carga);
    id('potencia').value = estado.potencia; id('potencia-valor').textContent = num(estado.potencia, estado.potencia % 1 ? 1 : 0) + ' kW, ' + eur(r.potencia / 12) + ' al mes';
    id('potencia-nota').textContent = r.horasPasadas > 0
      ? 'Se quedaría corta ' + num(r.horasPasadas) + (r.horasPasadas === 1 ? ' hora' : ' horas') + ' al año: saltaría la luz.'
      : 'La hora que más compráis son ' + kw(r.picoRedKw) + ' de media, pero los picos cortos suben más. Miradlo en el maxímetro de i-de antes de bajar.';
    id('escala').value = estado.escala; id('escala-valor').textContent = Math.abs(estado.escala - 1) < 0.001 ? 'como en 2026' : num(estado.escala * 100) + ' %';
    id('flexible').checked = estado.flexible; id('impuestos').checked = estado.impuestos;
    var p = estado.precio === null ? t.precio_kwh : estado.precio, e = estado.excedente === null ? t.excedente_eur_kwh : estado.excedente;
    id('precio').value = p; id('precio-valor').textContent = num(p, 3) + ' €/kWh';
    id('excedente').value = e; id('excedente-valor').textContent = num(e, 3) + ' €/kWh';
    id('precio-bateria').value = precios.bateria; id('precio-bateria-valor').textContent = num(precios.bateria) + ' €/kWh';
    id('precio-placas').value = precios.placas; id('precio-placas-valor').textContent = num(precios.placas) + ' €/kWp';
    id('subida').value = precios.subida; id('subida-valor').textContent = num(precios.subida, precios.subida % 1 ? 1 : 0) + ' %';
    id('volver').disabled = false;
  }

  id('volver').addEventListener('click', function () {
    estado = Object.assign({}, HOY, { impuestos: estado.impuestos }); precios = Object.assign({}, PRECIOS);
    id('hallazgo').hidden = true;
    cambiar();
  });

  // --- La mejor combinación ----------------------------------------------------------
  id('buscar').addEventListener('click', function () {
    var plazo = 15;
    var mejor = M.mejorCombinacion(D, con({}), precios, plazo);
    var sinNada = simula(con({ pv: KWP, bateria: 0, flexible: false }));
    var c = mejor.cfg, extra = panelesDe(c.pv) - PANELES, gasto = M.inversion(D, c, precios);
    var cosas = [extra ? extra + ' paneles más, si caben en el tejado' : 'las placas que ya tenéis',
      c.bateria ? 'una batería de ' + c.bateria + ' kWh' : 'sin batería', 'el agua caliente a mediodía'];
    if (c.coche) cosas.push('el coche cargando ' + CARGAS[c.carga].toLowerCase());
    if (c.tarifa !== estado.tarifa) cosas.push('la tarifa ' + TARIFAS[c.tarifa]);
    var cont = id('hallazgo');
    cont.hidden = false;
    cont.innerHTML = '<strong>Lo que menos cuesta en ' + plazo + ' años:</strong> ' + enlaza(cosas) + '. ' +
      (gasto ? 'Inversión de ' + eur(gasto) + '. ' : 'Sin inversión. ') + 'Ahorra ' + eur(sinNada.total * plazo - mejor.coste) + ' en total frente a no tocar nada.' +
      (extra ? ' Cuenta con que os sigan pagando ' + num(c.excedente === null ? D.tarifas[c.tarifa].excedente_eur_kwh : c.excedente, 2) + ' € por cada kWh vertido.' : '') + '<br>';
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'secundario'; b.textContent = 'Ponerla en la casa';
    b.addEventListener('click', function () { estado = c; cambiar(); });
    cont.appendChild(b);
  });

  // --- El año en azulejos ----------------------------------------------------------------
  var LADO = 20, piezas = [];
  (function () {
    var out = '', d = 0;
    [[0, 6, 'De enero a junio, el dueño anterior'], [6, 12, 'De julio a diciembre, vosotros']].forEach(function (s) {
      out += '<h3>' + s[2] + '</h3><div class="semestre">';
      for (var m = s[0]; m < s[1]; m++) {
        var hueco = (3 + d) % 7, filas = Math.ceil((hueco + M.DIAS[m]) / 7);
        out += '<div class="mes"><p>' + mayuscula(MESES[m]) + '</p><svg viewBox="-1 -1 ' + (7 * LADO + 2) + ' ' + (6 * LADO + 2) + '" role="img" aria-label="Días de ' + MESES[m] + '">';
        for (var k = 0; k < M.DIAS[m]; k++, d++) {
          var c = (hueco + k) % 7, f = Math.floor((hueco + k) / 7), a = LADO - 1;
          // El corte en diagonal alterna, como en los azulejos de cartabón.
          var giro = (c + f) % 2;
          out += '<g data-dia="' + d + '" transform="translate(' + c * LADO + ',' + f * LADO + ')"><rect class="az-fondo" width="' + a + '" height="' + a + '"/>' +
            '<path class="az-sol" d="' + (giro ? 'M0,0H' + a + 'V' + a + 'Z' : 'M0,0H' + a + 'L0,' + a + 'Z') + '"/>' +
            '<path class="az-casa" d="' + (giro ? 'M0,0L' + a + ',' + a + 'H0Z' : 'M' + a + ',0V' + a + 'H0Z') + '"/>' +
            (ORIGINAL.medidos[d] ? '' : '<circle class="az-punto" cx="' + a / 2 + '" cy="' + a / 2 + '" r="2.2"/>') + '</g>';
        }
        out += '</svg></div>';
      }
      out += '</div>';
    });
    id('azulejos').innerHTML = out;
    Array.prototype.forEach.call(id('azulejos').querySelectorAll('g[data-dia]'), function (g) { piezas[+g.dataset.dia] = g; });
    id('azulejos').addEventListener('click', function (ev) {
      var g = ev.target.closest('g[data-dia]');
      if (g) { parar(); irAlDia(+g.dataset.dia); }
    });
    id('ir-al-dia').addEventListener('click', function () { id('escena').scrollIntoView({ block: 'start' }); });
  })();

  function sumaDia(serie, d) { var s = 0; for (var h = 0; h < 24; h++) s += serie[d * 24 + h]; return s / 1000; }

  function pintarAzulejos() {
    var pv = [], gasto = [];
    for (var d = 0; d < 365; d++) { pv.push(sumaDia(r.serie.pv, d)); gasto.push(sumaDia(r.serie.casa, d) + sumaDia(r.serie.coche, d)); }
    // Una sola escala para los dos colores: así se ve quién gana cada día.
    var tope = 72;
    piezas.forEach(function (g, d) {
      g.children[1].style.opacity = acota(pv[d] / tope, 0.05, 1).toFixed(2);
      g.children[2].style.opacity = acota(gasto[d] / tope, 0.05, 1).toFixed(2);
    });
    var sobra = r.porMes.filter(function (m) { return m.produccion > m.consumo; }).length;
    id('titulo-anio').textContent = sobra === 0 ? 'Ningún mes os llega con las placas' : sobra === 12 ? 'Todos los meses os sobra sol' : 'Os sobra sol ' + sobra + ' meses al año';
    marcarAzulejo();
  }

  function marcarAzulejo() {
    var antes = id('azulejos').querySelector('.az-elegido');
    if (antes) antes.remove();
    var m = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    m.setAttribute('class', 'az-elegido'); m.setAttribute('x', -0.5); m.setAttribute('y', -0.5); m.setAttribute('width', LADO); m.setAttribute('height', LADO);
    piezas[dia].appendChild(m);
    piezas[dia].parentNode.appendChild(piezas[dia]);  // encima de sus vecinos
    id('lectura-azulejo').innerHTML = '<strong>' + mayuscula(nombreDia(dia)) + ':</strong> las placas dan ' + kwh(sumaDia(r.serie.pv, dia)) + ' y se gastan ' +
      kwh(sumaDia(r.serie.casa, dia) + sumaDia(r.serie.coche, dia)) + '. Se compran ' + kwh(sumaDia(r.serie.compra, dia)) + ' y se vierten ' + kwh(sumaDia(r.serie.vertido, dia)) + '.';
  }

  // --- Flujo del año y meses -----------------------------------------------------------------
  function pintarFlujo() {
    var fuera = r.prodKwh > 0 ? Math.round(r.vertidoKwh / r.prodKwh * 10) : 0;
    id('titulo-flujo').textContent = r.prodKwh < 1 ? 'Sin placas, todo viene de la red' : 'De cada 10 kWh de las placas, ' + fuera + (fuera === 1 ? ' se va' : ' se van') + ' a la red';
    G.flujo(id('grafico-flujo'), r);
  }

  segmentos(id('modo-meses'), { energia: 'Energía', euros: 'Euros' }, function () { return modoMeses; }, function (k) { modoMeses = k; marcarSegmento(id('modo-meses'), k); pintarMeses(); });

  function pintarMeses() {
    var lista = r.porMes.map(function (m) { return Object.assign({ factura: m.pagado * r.factor }, m); }), m = lista[mesElegido];
    G.meses(id('grafico-meses'), lista, modoMeses, mesElegido, MESES, MUDANZA);
    id('lectura-mes').innerHTML = '<strong>' + mayuscula(MESES[mesElegido]) + ', ' + eur(m.factura) + '.</strong> Se gastan ' + kwh(m.consumo) + ', las placas dan ' + kwh(m.produccion) +
      ' y se compran ' + kwh(m.compra) + (m.saldo >= 1 ? '. Quedan ' + eur(m.saldo) + ' en la batería virtual.' : '.');
    id('leyenda-meses').innerHTML = modoMeses === 'euros' ? '<span>Factura de cada mes, con el saldo de la batería virtual ya descontado</span>'
      : '<span><i class="k-auto"></i>placas que usa la casa</span><span><i class="k-sol"></i>placas que van a la red</span><span><i class="k-casa"></i>gasto</span>';
  }
  function elegirMes(ev) {
    var t = ev.target.closest('[data-mes]');
    if (!t || (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    mesElegido = +t.getAttribute('data-mes');
    pintarMeses();
    if (ev.type === 'keydown') id('grafico-meses').querySelector('[data-mes="' + mesElegido + '"]').focus();
  }
  id('grafico-meses').addEventListener('click', elegirMes);
  id('grafico-meses').addEventListener('keydown', elegirMes);

  // --- Resumen por días, semanas y meses -----------------------------------------------------
  var modoResumen = 'semana';
  segmentos(id('modo-resumen'), { dia: 'Día', semana: 'Semana', mes: 'Mes' }, function () { return modoResumen; },
    function (k) { modoResumen = k; marcarSegmento(id('modo-resumen'), k); pintarResumen(); });

  function totalesDia(d) {
    var desde = d * 24, t = { consumo: 0, placas: 0, compra: 0, vertido: 0, coste: 0, cobrado: 0 };
    for (var i = desde; i < desde + 24; i++) {
      t.consumo += (r.serie.casa[i] + r.serie.coche[i]) / 1000;
      t.placas += r.serie.pv[i] / 1000;
      t.compra += r.serie.compra[i] / 1000;
      t.vertido += r.serie.vertido[i] / 1000;
      t.coste += r.serie.compra[i] / 1000 * r.serie.precio[i];
      t.cobrado += r.serie.vertido[i] / 1000 * r.serie.excedente[i];
    }
    t.autoconsumo = Math.max(0, t.placas - t.vertido);
    return t;
  }

  var HOY_DIA = (D.hoy !== undefined && D.hoy !== null) ? D.hoy : 365;

  /* Lo que rinde cada kWp instalado, contando solo los días con medida del
     inversor. No depende de los mandos: es una propiedad de la casa, y sirve
     para ver con los años si las placas pierden por suciedad, sombras o vejez. */
  function pintarRendimiento() {
    var medida = D.produccion_medida_kwh || 0, dias = D.dias_medidos_pv || 0;
    if (!medida || !dias) return;
    var kwhPorKwp = medida / (D.meta.kwp || 1);
    var p = id('rendimiento');
    if (!p) {
      p = document.createElement('p');
      p.id = 'rendimiento';
      p.className = 'nota';
      id('tabla-resumen').parentNode.insertBefore(p, id('tabla-resumen').nextSibling);
    }
    p.innerHTML = 'Rendimiento medido: <strong>' + num(kwhPorKwp, 0) + ' kWh por cada kWp instalado</strong> (' + num(medida, 0) +
      ' kWh con los ' + num(D.meta.kwp, 2) + ' kWp que tenéis, contando los ' + dias + ' días con medida del inversor). ' +
      'Con los años, esta cifra dice si las placas pierden por suciedad, sombras o vejez.';
  }

  function pintarResumen() {
    var desde, hasta, etiqueta;
    if (modoResumen === 'dia') { desde = dia; hasta = dia; etiqueta = 'El ' + nombreDia(dia); }
    else if (modoResumen === 'semana') {
      desde = dia - dia % 7; hasta = Math.min(desde + 6, 364);
      etiqueta = 'Del ' + nombreDia(desde) + ' al ' + nombreDia(hasta);
    } else {
      desde = 0; for (var m = 0; m < mesElegido; m++) desde += M.DIAS[m];
      hasta = desde + M.DIAS[mesElegido] - 1; etiqueta = mayuscula(MESES[mesElegido]);
    }
    // El día en curso no ha cerrado: no entra en las cuentas.
    var cierra = hasta >= HOY_DIA;
    hasta = Math.min(hasta, HOY_DIA - 1);
    if (hasta < desde) {
      id('tabla-resumen').innerHTML = '';
      id('lectura-resumen').innerHTML = '<strong>' + etiqueta + '.</strong> Es el día en curso: todavía no ha cerrado, así que no hay nada que sumar.';
      id('nota-resumen').textContent = 'Los días cerrados llegan hasta el ' + nombreDia(HOY_DIA - 1) + '.';
      return;
    }
    var suma = { consumo: 0, placas: 0, compra: 0, vertido: 0, coste: 0, cobrado: 0, autoconsumo: 0 }, n = 0;
    for (var d = desde; d <= hasta; d++) { var t = totalesDia(d); n++; Object.keys(suma).forEach(function (k) { suma[k] += t[k]; }); }
    var filas = [
      ['Consumo de la casa', suma.consumo, false],
      ['Lo que dan las placas', suma.placas, false],
      ['Compra a la red', suma.compra, false],
      ['Vertido a la red', suma.vertido, false],
      ['Autoconsumo', suma.autoconsumo, false],
      ['Coste de la compra', suma.coste, true],
      ['Lo que os pagan por verter', suma.cobrado, true]
    ];
    id('tabla-resumen').innerHTML = '<table><thead><tr><th scope="col">' + etiqueta + '</th><th scope="col">En total</th><th scope="col">Al día</th></tr></thead><tbody>' +
      filas.map(function (f) {
        return '<tr><th scope="row">' + f[0] + '</th><td>' + (f[2] ? eur(f[1]) : kwh(f[1])) + '</td><td>' + (f[2] ? eur(f[1] / n) : kwh(f[1] / n)) + '</td></tr>';
      }).join('') + '</tbody></table>';
    id('lectura-resumen').innerHTML = '<strong>' + etiqueta + '.</strong> Se gastan ' + kwh(suma.consumo) + ', las placas dan ' + kwh(suma.placas) +
      ' y se compran ' + kwh(suma.compra) + '. La compra cuesta ' + eur(suma.coste) + (suma.cobrado > 0 ? ' y por verter os pagan ' + eur(suma.cobrado) + '.' : '.');
    pintarRendimiento();
    var estimados = 0;
    for (var dd = desde; dd <= hasta; dd++) if (!D.medidos || !D.medidos[dd]) estimados++;
    id('nota-resumen').textContent = (n === 1 ? 'La columna "al día" y el total son lo mismo cuando el periodo es un día.'
      : 'La columna "al día" es el total entre ' + n + ' días. Sin impuestos ni término de potencia: eso va en la cifra grande de arriba.')
      + (estimados === 0 ? ' Todos los días del periodo tienen medida del contador o del inversor.'
        : estimados === n ? ' Ningún día del periodo tiene medida: son estimaciones del modelo.'
        : ' ' + estimados + ' de los ' + n + ' días no tienen medida y van estimados.')
      + (cierra ? ' El día de hoy no está: aún no ha cerrado.' : '');
  }

  // --- Ideas ---------------------------------------------------------------------------------------
  function pintarIdeas() {
    var ideas = [], n = panelesDe(estado.pv);
    function idea(titulo, nota, cambios) {
      var cfg = con(cambios), s = simula(cfg);
      ideas.push({ titulo: titulo, nota: nota, cambios: cambios, ahorro: r.total - s.total, s: s, inversion: M.inversion(D, cfg, precios) - M.inversion(D, estado, precios) });
    }
    if (estado.potencia > 8) idea('Bajar la potencia a 8 kW', 'Sólo si el maxímetro de enero y febrero no pasa de 8.', { potencia: 8 });
    if (!estado.flexible) idea('Calentar el agua a mediodía', 'Se cambia en el horario de la aerotermia.', { flexible: true });
    if (estado.coche > 0 && estado.carga !== 'sol') idea('Cargar el coche con sol', 'De 12 a 17 h, si está en casa.', { carga: 'sol' });
    if (estado.escala > 0.65) idea('Gastar un 10 % menos', 'Bajar la consigna, cerrar persianas de noche, apagar.', { escala: Math.round(estado.escala * 90) / 100 });
    if (n + 5 <= 50) idea('Poner 5 paneles más', 'Casi todo lo que añaden se vierte a la red.', { pv: pvDe(n + 5) });
    if (estado.bateria + 10 <= 20) idea(estado.bateria ? 'Sumar 10 kWh de batería' : 'Poner una batería de 10 kWh', '', { bateria: estado.bateria + 10 });

    ideas.forEach(function (i) {
      i.plazo = i.ahorro > 0.5 ? i.inversion / i.ahorro : Infinity;
      if (i.inversion > 0) {
        i.nota = 'Cuesta ' + eur(i.inversion) + (isFinite(i.plazo) ? ' y se paga en ' + num(i.plazo) + ' años. ' : ' y no se paga. ') +
          (i.cambios.bateria && i.ahorro > 0 ? 'Suele tener 10 de garantía: compensaría a menos de ' + eur(i.ahorro) + ' el kWh instalado.' : i.nota);
      }
    });
    var cont = id('ideas');
    cont.innerHTML = '';
    [['Sin gastar nada', ideas.filter(function (i) { return i.inversion <= 0; })], ['Con inversión', ideas.filter(function (i) { return i.inversion > 0; })]].forEach(function (g) {
      if (!g[1].length) return;
      var h = document.createElement('h3'); h.textContent = g[0]; cont.appendChild(h);
      g[1].sort(function (a, b) { return a.plazo - b.plazo || b.ahorro - a.ahorro; }).forEach(function (i) {
        var div = document.createElement('div');
        div.className = 'idea';
        div.innerHTML = '<strong>' + i.titulo + '</strong><span class="ahorro' + (i.ahorro < -0.5 ? ' peor' : '') + '">' +
          (Math.abs(i.ahorro) < 0.5 ? 'igual' : (i.ahorro > 0 ? '−' : '+') + eur(Math.abs(i.ahorro))) + '</span><p>' + i.nota + '</p>';
        var b = document.createElement('button');
        b.type = 'button'; b.textContent = 'Probar'; b.setAttribute('aria-label', 'Probar: ' + i.titulo);
        b.addEventListener('click', function () { Object.assign(estado, i.cambios); cambiar(); });
        div.appendChild(b); cont.appendChild(div);
      });
    });
  }

  // --- Tarifas -----------------------------------------------------------------------------------------
  function pintarTarifas() {
    var filas = Object.keys(D.tarifas).map(function (t) {
      return { t: t, total: simula(con({ tarifa: t, precio: t === 'naturgy' ? estado.precio : null, excedente: t === 'naturgy' ? estado.excedente : null })).total };
    }).sort(function (a, b) { return a.total - b.total; });
    var max = Math.max.apply(null, filas.map(function (f) { return f.total; }));
    id('titulo-tarifas').textContent = filas[0].t === 'naturgy' ? 'Vuestra tarifa es la más barata' : 'Con esto, sale mejor otra tarifa';
    var cont = id('tarifas');
    cont.innerHTML = '';
    filas.forEach(function (f, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'tarifa'; b.setAttribute('aria-pressed', f.t === estado.tarifa);
      b.innerHTML = '<span>' + TARIFAS[f.t] + '<b>' + eur(f.total) + (i ? ' (+' + num(f.total - filas[0].total) + ')' : '') + '</b></span><i style="width:' + f.total / max * 100 + '%"></i>';
      b.addEventListener('click', function () { estado.tarifa = f.t; cambiar(); });
      cont.appendChild(b);
    });
    id('nota-tarifas').textContent = 'Tocad una para usarla en toda la página. En las otras dos se pierde la batería virtual' +
      (D.tarifas.pvpc && D.tarifas.pvpc.excedente_estimado ? ', y lo que paga el PVPC por verter está estimado.' : '.');
  }

  // --- Rentabilidad de lo que se ha puesto ------------------------------------------------------------------
  function pintarRenta() {
    var gasto = M.inversion(D, estado, precios);
    id('rentabilidad').hidden = gasto <= 0;
    if (gasto <= 0) return;
    var sin = simula(con({ pv: Math.min(estado.pv, KWP), bateria: 0 })), ahorro = sin.total - r.total;
    var acumulado = [-gasto], pago = null;
    for (var a = 1; a <= ANIOS; a++) {
      var este = ahorro * Math.pow(1 + precios.subida / 100, a - 1), previo = acumulado[a - 1];
      acumulado.push(previo + este);
      if (pago === null && previo < 0 && previo + este >= 0) pago = a - 1 + -previo / este;
    }
    var fin = acumulado[ANIOS];
    id('titulo-renta').textContent = pago === null ? 'Lo que habéis puesto no se paga en ' + ANIOS + ' años' : 'Lo que habéis puesto se paga en ' + num(pago) + ' años';
    id('entrada-renta').textContent = 'Cuesta ' + eur(gasto) + ' y ahorra ' + eur(ahorro) + ' el primer año. A los ' + ANIOS + ' años ' +
      (fin >= 0 ? 'os deja ' + eur(fin) : 'aún faltan ' + eur(-fin)) + (estado.bateria ? ', si la batería aguanta tanto: suelen garantizarse 10.' : '.');
    G.renta(id('grafico-renta'), acumulado, pago);
  }

  // --- CSV del contador -----------------------------------------------------------------------------------------
  // El medidor de red del inversor (SolarEdge). Entra donde i-DE no sirve:
  // los días con vertido imposible y los que aún no ha publicado.
  var MEDIDOR = null;

  // Días distintos que aporta el medidor (no horas partidas por 24).
  function diasDelMedidor() {
    if (!MEDIDOR) return 0;
    var dias = {}, n = 0;
    for (var i = 0; i < 8760; i++) {
      if (MEDIDOR.compra[i] === null) continue;
      var d = Math.floor(i / 24);
      if (!dias[d]) { dias[d] = 1; n++; }
    }
    return n;
  }

  function usarLectura(lectura, nuevo) {
    D = window.ContadorCasa.aplicar(ORIGINAL, lectura, MEDIDOR);
    var dias = Math.round(lectura.horas / 24), kCompra = 0, kModelo = 0, antes = M.simular(ORIGINAL, HOY).serie.compra;
    lectura.compra.forEach(function (v, i) { if (v !== null) { kCompra += v / 1000; kModelo += antes[i] / 1000; } });
    id('estado-csv').className = '';
    id('estado-csv').textContent = 'Usando ' + num(dias) + ' días de vuestro contador. En ellos comprasteis ' + kwh(kCompra) + '; el modelo decía ' + kwh(kModelo) + '.' +
      (lectura.conVertido ? '' : ' El archivo no trae lo que vertéis, así que eso sigue estimado.') +
      (D.delMedidor ? ' En ' + num(diasDelMedidor()) + ' días manda el medidor del inversor, porque i-DE los publica mal o no los ha publicado: ' + num(D.delMedidor) + ' horas medidas.' : '');
    id('quitar-csv').hidden = false;
    if (nuevo) guardar(CLAVE_CSV, lectura);
  }
  id('csv').addEventListener('change', function () {
    var archivo = this.files[0], campo = this;
    if (!archivo) return;
    archivo.text().then(function (texto) {
      usarLectura(window.ContadorCasa.leer(texto), true);
      cambiar();
    }).catch(function (e) {
      id('estado-csv').className = 'error';
      id('estado-csv').textContent = e.message;
    }).then(function () { campo.value = ''; });
  });
  id('quitar-csv').addEventListener('click', function () {
    D = ORIGINAL;
    try { localStorage.removeItem(CLAVE_CSV); } catch (e) { /* sin almacenamiento */ }
    this.hidden = true;
    id('estado-csv').textContent = 'Quitado. Vuelve la estimación del modelo.';
    cambiar();
  });

  id('fuentes').innerHTML = ORIGINAL.fuentes.map(function (f) {
    return '<div><span>' + f.concepto + ': ' + f.valor + '</span><em class="' + f.tipo + '">' + f.tipo + '</em><small>' + f.fuente + '</small></div>';
  }).join('');
  id('limites').innerHTML = ORIGINAL.validacion.map(function (v) {
    return v.dato + ': el modelo dice ' + kwh(v.modelo) + ' y vosotros tenéis apuntados unos ' + num(v.real) + '. Es lo que falla al estimar las horas.';
  }).slice(0, 1).concat([
    'El gasto de enero a junio es el del dueño anterior. El primer año entero vuestro se cierra en julio de 2027.',
    'Falta ver en la factura si los 0,138 €/kWh y los 54 € al mes ya llevan impuestos. Si no los llevan, activad el interruptor de la factura.',
    'Trabaja con medias de una hora: no ve los picos de minutos que hacen saltar la luz.',
    'De dónde sale cada cosa: el contador de i-DE manda en lo que compráis y vertéis; el inversor de SolarEdge, en lo que gastáis y en lo que dan las placas. i-DE publica con un día de retraso, así que el día de hoy va estimado y se marca como tal. En los días en que i-DE da un vertido imposible o aún no los ha publicado manda el medidor de red del inversor, que mide lo mismo al otro lado del cable.',
    'La batería guarda todo lo que sobra y suelta todo lo que falta, con 5 kW de máximo. No juega con los precios.'
  ]).map(function (t) { return '<li>' + t + '</li>'; }).join('');

  // --- El aviso del inversor y las últimas 24 horas ---------------------------------------------------------------
  function fechaLarga(iso) {
    var p = (iso || '').split('-');
    return p.length === 3 ? (+p[2]) + ' de ' + MESES[+p[1] - 1] : iso;
  }

  /* Un aviso abierto del inversor (hoy, el optimizador que no comunica). Se
     quita solo: cuando SolarEdge lo cierra, avisos.json llega vacío. Si la
     lista cambia, se repinta: la página ya no se queda con el aviso de cuando
     se abrió. */
  function pintarAvisos(lista) {
    var previo = id('aviso-inversor');
    if (previo) previo.parentNode.removeChild(previo);
    if (!lista.length) return;
    var a = lista[0];
    var p = document.createElement('p');
    p.className = 'nota';
    p.id = 'aviso-inversor';
    p.innerHTML = '<strong>Aviso del inversor.</strong> ' + a.componente + (a.serie ? ' (' + a.serie + ')' : '') + ' ' + a.texto +
      ' desde el ' + fechaLarga(a.desde) + '. La placa suele seguir produciendo aunque no se vea; hay que pedirle al instalador que lo revise.' +
      (lista.length > 1 ? ' Hay ' + lista.length + ' avisos abiertos.' : '');
    id('lectura').parentNode.insertBefore(p, id('lectura').nextSibling);
  }

  /* "07:45 del 31 de diciembre", a partir de la marca ISO del archivo. */
  function marca(iso) {
    var s = String(iso || '');
    if (s.length < 16) return s;
    return s.slice(11, 16) + ' del ' + fechaLarga(s.slice(0, 10));
  }

  /* Aviso dentro de la franja: refresco fallido o dato parado. */
  function estadoHoy(texto) {
    var p = id('hoy-estado');
    if (!texto) { if (p) p.parentNode.removeChild(p); return; }
    if (!p) {
      var sec = id('hoy');
      if (!sec) return;
      p = document.createElement('p');
      p.className = 'nota';
      p.id = 'hoy-estado';
      sec.appendChild(p);
    }
    p.textContent = texto;
  }

  /* Las últimas 24 horas cada cuarto de hora, del medidor de red. Sólo se
     enseña si el archivo es reciente: si no, sería un dato viejo con cara de
     directo. */
  var hoyPintado = false;
  function pintarUltimas24(d) {
    var previa = id('hoy') || id('hoy-parado');
    if (previa) previa.parentNode.removeChild(previa);
    if (!d.valores || d.valores.length < 8 || !d.actualizado) return;
    var cuando = new Date(d.actualizado);
    if (isNaN(cuando.getTime())) return;
    if ((Date.now() - cuando.getTime()) / 3600000 > 6) {
      if (!hoyPintado) return;   // al abrir, sin datos frescos no se enseña nada
      var parado = document.createElement('p');
      parado.className = 'nota';
      parado.id = 'hoy-parado';
      parado.textContent = 'El medidor no publica nada nuevo desde las ' + marca(d.actualizado) +
        '. La franja de las últimas 24 horas vuelve en cuanto lleguen datos.';
      id('resumen').parentNode.insertBefore(parado, id('resumen'));
      return;
    }
    var sec = document.createElement('section');
    sec.className = 'ancho';
    sec.id = 'hoy';
    sec.innerHTML = '<h2>Cómo va hoy, cada cuarto de hora</h2>' +
      '<p class="entrada" id="lectura-hoy"></p>' +
      '<div class="grafico" id="grafico-hoy"></div>' +
      '<div class="leyenda"><span><i class="k-casa"></i>casa</span><span><i class="k-red"></i>compra a la red</span><span><i class="k-auto"></i>vertido a la red</span><span><i class="k-sol"></i>placas</span></div>' +
      '<p class="nota">Del medidor de red del inversor, que apunta lo que entra y sale por el contador cada quince minutos. ' +
        '<strong>Datos hasta</strong> las ' + marca(d.hasta || d.actualizado) + ' &middot; ' +
        '<strong>Actualizado</strong> a las ' + marca(d.actualizado) + '.</p>';
    id('resumen').parentNode.insertBefore(sec, id('resumen'));
    hoyPintado = true;
    var suma = { compra: 0, vertido: 0, consumo: 0, placas: 0 }, max = 1;
    d.valores.forEach(function (f) {
      ['compra', 'vertido', 'consumo', 'placas'].forEach(function (k) {
        if (f[k] === null || f[k] === undefined) return;
        suma[k] += f[k] / 1000;
        max = Math.max(max, f[k] * 4 / 1000);
      });
    });
    id('lectura-hoy').innerHTML = 'En las últimas 24 horas habéis comprado <strong>' + kwh(suma.compra) + '</strong>, vertido <strong>' + kwh(suma.vertido) +
      '</strong>, la casa ha gastado <strong>' + kwh(suma.consumo) + '</strong> y las placas han dado <strong>' + kwh(suma.placas) + '</strong>.';
    G.ultimas24(id('grafico-hoy'), d.valores, 'Lo que entra y sale de casa en las últimas 24 horas');
  }

  // --- Pintarlo todo ---------------------------------------------------------------------------------------------------
  function pintar() {
    r = simula(estado);
    base = simula(Object.assign({}, HOY, { impuestos: estado.impuestos }));
    pintarMandos(); pintarTotal(); pintarDia(); pintarAzulejos(); pintarFlujo(); pintarMeses(); pintarResumen(); pintarIdeas(); pintarTarifas(); pintarRenta();
  }
  var pendiente = false;
  function cambiar() {
    guardar(CLAVE, { estado: estado, precios: precios });
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(function () { pendiente = false; pintar(); });
  }

  var lecturaGuardada = leer(CLAVE_CSV);
  if (lecturaGuardada && lecturaGuardada.compra && lecturaGuardada.compra.length === 8760) usarLectura(lecturaGuardada, false);
  pintar();

  // Los datos del contador que vienen con la página. Si el visitante ha subido
  // el suyo, ese manda; si no, se usan estos en cuanto llegan.
  fetch('datos/medidor_horario_2026.csv').then(function (res) {
    return res.ok ? res.text() : '';
  }).then(function (texto) {
    if (texto) MEDIDOR = window.ContadorCasa.leer(texto);
  }).catch(function () { /* sin medidor: se estima como antes */ }).then(function () {
    return fetch('datos/contador_horario_2026.csv');
  }).then(function (res) {
    if (!res.ok) throw new Error('sin archivo');
    return res.text();
  }).then(function (texto) {
    if (leer(CLAVE_CSV)) return;
    usarLectura(window.ContadorCasa.leer(texto), false);
    id('estado-csv').textContent = 'Cargados los datos reales de vuestro contador. ' + id('estado-csv').textContent;
    cambiar();
  }).catch(function () { /* sin archivo: se queda la estimación del modelo */ });

  // El aviso del inversor y la franja de las últimas 24 horas. La página es
  // estática y estos dos archivos cambian cada hora: se vuelven a pedir al
  // regresar a la pestaña, sin caché, para que una pestaña abierta no se quede
  // con lo de cuando se abrió. Si la petición falla, se dice en la franja en
  // vez de enseñar lo viejo como si fuera de ahora.
  var ultimaCarga = 0, cargandoDatos = false;
  function pedirJSON(archivo) {
    return fetch(archivo, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error(archivo);
      return res.json();
    });
  }
  function refrescarDatos(forzado) {
    if (cargandoDatos) return Promise.resolve();
    if (!forzado && Date.now() - ultimaCarga < 60000) return Promise.resolve();
    cargandoDatos = true;
    var fallo = false;
    return Promise.all([
      pedirJSON('datos/avisos.json').then(function (d) { pintarAvisos(d.avisos || []); }).catch(function () { fallo = true; }),
      pedirJSON('datos/hoy.json').then(function (d) { pintarUltimas24(d); }).catch(function () { fallo = true; })
    ]).then(function () {
      cargandoDatos = false;
      ultimaCarga = Date.now();
      if (fallo && id('hoy')) estadoHoy('No se ha podido comprobar si hay datos nuevos; lo que ves es la última lectura que llegó bien.');
      else if (!fallo) estadoHoy('');
    });
  }
  refrescarDatos(true);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') refrescarDatos(false);
  });

  // En el móvil los mandos quedan lejos de la cifra: va siempre abajo.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { id('fija').classList.toggle('visible', !e[0].isIntersecting); }).observe(id('total'));
  }
  var ancho = window.innerWidth;
  window.addEventListener('resize', function () {
    if (window.innerWidth === ancho) return;  // en el móvil, la barra del navegador cambia sólo el alto
    ancho = window.innerWidth;
    pintarDia(); pintarFlujo(); pintarMeses(); pintarRenta();
  });

  // Al entrar, el sol sube hasta el mediodía.
  if (!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { hora = 6; pintarDia(); correr(14); }
})();
