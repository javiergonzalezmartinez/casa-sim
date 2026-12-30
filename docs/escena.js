/* La casa dibujada: cielo, sol, placas, batería, coche, red y los flujos de
   energía de una hora. Pinta en cobalto, amarillo, ocre y verde, los colores
   de la cerámica de Talavera. `crear` devuelve un objeto con `pintar(e)`. */
(function (raiz) {
  'use strict';

  var ALTO = 400;
  var PANELES_CASA = 26;
  var PANELES_PORCHE = 24;

  function hex(c) { return [1, 3, 5].map(function (i) { return parseInt(c.slice(i, i + 2), 16); }); }
  function mezcla(a, b, t) {
    var x = hex(a), y = hex(b);
    return 'rgb(' + x.map(function (v, i) { return Math.round(v + (y[i] - v) * t); }).join(',') + ')';
  }
  function acota(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function n1(v) { return v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }

  // Rejilla de paneles dentro de un tejado en perspectiva (dos lados inclinados).
  function paneles(filas, columnas, arriba, abajo, clase) {
    var out = '';
    var x = function (fx, fy) {
      var izq = arriba.x0 + (abajo.x0 - arriba.x0) * fy, der = arriba.x1 + (abajo.x1 - arriba.x1) * fy;
      return izq + (der - izq) * fx;
    };
    var y = function (fy) { return arriba.y + (abajo.y - arriba.y) * fy; };
    for (var f = 0; f < filas; f++) {
      for (var c = 0; c < columnas; c++) {
        var a = 0.06 / columnas, y0 = (f + 0.03) / filas, y1 = (f + 0.97) / filas;
        var x0 = c / columnas + a, x1 = (c + 1) / columnas - a;
        out += '<path class="' + clase + '" d="M' + x(x0, y0).toFixed(1) + ',' + y(y0).toFixed(1) + 'L' + x(x1, y0).toFixed(1) + ',' + y(y0).toFixed(1) +
          'L' + x(x1, y1).toFixed(1) + ',' + y(y1).toFixed(1) + 'L' + x(x0, y1).toFixed(1) + ',' + y(y1).toFixed(1) + 'Z"/>';
      }
    }
    return out;
  }

  function arbol(x, y, r) {
    return '<g transform="translate(' + x + ',' + y + ') scale(' + r + ')"><path class="tronco" d="M0,0C-2,-10 3,-16 0,-26"/>' +
      '<path class="copa" d="M0,-52C16,-54 24,-42 20,-32C26,-20 10,-14 0,-18C-12,-12 -26,-20 -20,-32C-24,-44 -14,-54 0,-52Z"/>' +
      '<path class="pincel" d="M-10,-40q6,-6 12,-3M-4,-28q8,-6 15,-2M-15,-29q3,-3 6,-3"/></g>';
  }
  function cipres(x, y, r) {
    return '<g transform="translate(' + x + ',' + y + ') scale(' + r + ')"><path class="copa" d="M0,-74C9,-50 11,-22 6,0L-6,0C-11,-22 -9,-50 0,-74Z"/>' +
      '<path class="pincel" d="M-2,-54q3,8 0,16M2,-34q3,10 0,20"/></g>';
  }
  function nube(x, y, r) {
    return '<path class="nube" transform="translate(' + x + ',' + y + ') scale(' + r + ')" d="M-40,10C-54,10 -54,-8 -38,-8C-36,-24 -12,-28 -4,-14C6,-26 28,-20 27,-6C44,-8 46,10 32,10Z"/>';
  }
  function etiqueta(id, x, y, ancla) {
    return '<g class="etiqueta" id="e-' + id + '" data-x="' + x + '" data-ancla="' + (ancla || 'middle') + '" transform="translate(' + x + ',' + y + ')">' +
      '<rect rx="11" height="22" y="-15.5"/><text text-anchor="' + (ancla || 'middle') + '"></text></g>';
  }

  function cenefa(x0, x1, y) {
    var d = '';
    for (var x = x0 + 8; x < x1; x += 16) d += 'M' + x + ',' + (y - 5) + 'l5,5l-5,5l-5,-5Z';
    return '<path class="rombo" d="' + d + '"/>';
  }
  function flores(puntos) {
    return puntos.map(function (p, i) { return '<circle class="' + (i % 3 ? 'hoja' : 'flor') + '" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (i % 3 ? 4.5 : 3.6) + '"/>'; }).join('');
  }
  function maceta(x, y) {
    return flores([[x - 4, y - 15], [x + 4, y - 16], [x, y - 20]]) + '<path class="tiesto" d="M' + (x - 6) + ',' + (y - 12) + 'h12l-2,12h-8Z"/>';
  }

  function estrellas() {
    var out = '', s = 7;
    for (var i = 0; i < 90; i++) {
      s = (s * 16807) % 2147483647; var x = s / 2147483647 * 1800 - 900;
      s = (s * 16807) % 2147483647; var y = s / 2147483647 * 300 - 90;
      out += '<circle cx="' + x.toFixed(0) + '" cy="' + y.toFixed(0) + '" r="' + (i % 5 ? 1 : 1.7) + '"/>';
    }
    return out;
  }
  function rayos() {
    var out = '';
    for (var i = 0; i < 16; i++) {
      out += i % 2
        ? '<path d="M0,-25Q3,-31 0,-37" transform="rotate(' + i * 22.5 + ')"/>'
        : '<path class="lleno" d="M-3.5,-25L0,-41L3.5,-25Z" transform="rotate(' + i * 22.5 + ')"/>';
    }
    return out;
  }
  function tejas(x0, x1, y0, y1, izq, der) {
    var out = '', filas = 6;
    for (var f = 1; f < filas; f++) {
      var y = y0 + (y1 - y0) * f / filas, k = 1 - f / filas, x = x0 + izq * k + 2, d = 'M' + x + ',' + y;
      for (; x < x1 - der * k - 9; x += 8) d += 'q4,5 8,0';
      out += '<path class="teja" d="' + d + '"/>';
    }
    return out;
  }

  function dibujo() {
    return '<defs>' +
      '<linearGradient id="e-cielo" x1="0" y1="0" x2="0" y2="1"><stop id="e-cielo-a" offset="0"/><stop id="e-cielo-b" offset="0.82"/></linearGradient>' +
      '<clipPath id="e-corte-bat"><rect x="38" y="270" width="16" height="36" rx="2"/></clipPath></defs>' +
      '<rect id="e-fondo" x="-1200" y="-300" width="2400" height="700" fill="url(#e-cielo)"/>' +
      '<g id="e-sol"><g id="e-rayos">' + rayos() + '</g><circle r="20"/><path class="pincel-sol" d="M-9,-8q7,-7 15,-4"/></g>' +
      '<g id="e-nubes">' + nube(-120, 70, 1.15) + nube(70, 48, 1) + nube(-30, 104, 0.8) + nube(330, 80, 1.3) + nube(-380, 60, 1.3) + '</g>' +
      // Tierra
      '<path class="monte lejos" d="M-1200,262C-1000,214 -900,250 -760,232S-520,206 -400,240S-240,214 -150,234S40,206 140,232S330,204 450,236S700,214 820,240S1050,216 1200,250V400H-1200Z"/>' +
      '<path class="monte cerca" d="M-1200,292C-980,262 -820,286 -640,274S-380,262 -230,282S60,268 190,280S430,262 600,284S930,264 1200,288V400H-1200Z"/>' +
      cipres(-232, 312, 0.9) + cipres(-256, 316, 1.15) + arbol(-330, 318, 1.3) + arbol(236, 316, 1.15) + arbol(300, 314, 0.95) + arbol(-420, 312, 0.9) + cipres(390, 314, 1) + arbol(520, 316, 1.3) + arbol(-560, 316, 1.2) +
      '<path class="patio" d="M-1200,314H1200V400H-1200Z"/>' +
      '<path class="junta" d="M-1200,314H1200"/>' +
      // Piscina
      '<path class="borde" d="M-158,341H-14L8,380H-184Z"/><path id="e-agua" d="M-150,346H-20L-3,375H-173Z"/>' +
      '<g class="onda"><path d="M-140,354q8,-4 16,0t16,0t16,0"/><path d="M-76,364q8,-4 16,0t16,0t16,0"/><path d="M-150,368q7,-4 14,0t14,0"/></g>' +
      // Aerotermia
      '<g id="e-bomba"><rect class="aparato" x="-178" y="288" width="32" height="27" rx="3"/><circle class="aparato" cx="-162" cy="301.500" r="10"/>' +
      '<g id="e-ventilador" transform="translate(-162,301.500)"><path class="aspa" d="M0,0C5,-3 6,-8 1,-9ZM0,0C-0.5,6 -5,9 -8,5ZM0,0C-5,-3 -10,1 -7,5Z" /></g></g>' +
      // Casa
      '<path class="muro" d="M-126,212H50V315H-126Z"/><path class="zocalo" d="M-126,301H50V315H-126Z"/>' + cenefa(-126, 50, 308) +
      '<path class="tejado" d="M-140,214L-113,145H37L64,214Z"/>' + tejas(-140, 64, 145, 214, 27, 27) +
      '<path class="chimenea" d="M10,145V126H26V145"/><path class="tejado" d="M7,126H29L25,119H11Z"/>' +
      '<g id="e-paneles-casa">' + paneles(2, 13, { y: 153, x0: -106, x1: 30 }, { y: 207, x0: -127, x1: 51 }, 'panel') + '</g>' +
      // Porche del coche
      '<path class="poste" d="M72,258V315M150,258V315"/><path class="tejado" d="M50,258L56,222H144L160,258Z"/>' + tejas(50, 160, 222, 258, 6, 16) +
      '<g id="e-paneles-porche">' + paneles(3, 8, { y: 225, x0: 62, x1: 140 }, { y: 255, x0: 58, x1: 152 }, 'panel') + '</g>' +
      // Huecos
      '<path class="hueco" d="M-46,315V272C-46,258 -18,258 -18,272V315Z"/><circle class="tirador" cx="-23" cy="294" r="1.600"/>' +
      '<rect class="hueco" x="-108" y="240" width="38" height="34" rx="1"/><rect class="hueco" x="-6" y="240" width="28" height="26" rx="1"/>' +
      '<path class="rama" d="M-52,315C-56,290 -50,268 -54,250C-55,244 -40,250 -30,252S-14,256 -8,250"/>' + flores([[-54, 296], [-51, 281], [-55, 266], [-52, 252], [-42, 251], [-31, 253], [-20, 255], [-10, 251], [-49, 306]]) +
      maceta(-70, 315) + maceta(6, 315) + maceta(28, 315) +
      // Contador e inversor
      '<rect class="aparato" x="-58" y="226" width="14" height="16" rx="2"/>' +
      // Batería y coche
      '<g id="e-bateria"><rect class="aparato" x="36" y="268" width="20" height="40" rx="3"/><g clip-path="url(#e-corte-bat)"><rect id="e-nivel" x="38" y="270" width="16" height="36"/></g></g>' +
      '<g id="e-coche"><path class="carroceria" d="M80,310C78,298 84,296 91,295L98,284C100,281 103,280 107,280H124C128,280 131,282 133,285L138,295C146,296 149,299 148,310Z"/>' +
      '<path class="luna-coche" d="M97,294L102,285H112V294ZM116,285H124C127,285 128,287 132,294H116Z"/><circle class="rueda" cx="95" cy="310" r="6.500"/><circle class="rueda" cx="133" cy="310" r="6.500"/></g>' +
      // Red
      '<g id="e-red"><path class="palo" d="M178,330V128M164,138H192M164,150H192"/><path class="cable" d="M166,138Q112,206 58,208"/>' +
      '<path class="cable" d="M190,138Q320,190 460,134M190,150Q320,202 460,146"/><path class="palo" d="M462,322V122M448,134H476M448,146H476"/><path class="cable" d="M474,134Q640,190 820,134"/></g>' +
      // Noche por encima de todo lo pintado, y luces encima de la noche
      '<rect id="e-sombra" x="-1200" y="-300" width="2400" height="700"/>' +
      '<g id="e-estrellas">' + estrellas() + '</g><g id="e-luna"><path d="M8,-16A17,17 0 1 0 8,16A13,13 0 1 1 8,-16Z"/></g>' +
      '<g id="e-luces"><rect x="-108" y="240" width="38" height="34" rx="1"/><rect x="-6" y="240" width="28" height="26" rx="1"/><path d="M-41,270C-41,263 -23,263 -23,270V280H-41Z"/></g>' +
      '<path class="reja" d="M-89,240V274M-108,257H-70M8,240V266M-6,253H22"/>' +
      '<g id="e-brillo"></g>' +
      // Flujos
      '<g id="e-flujos"><path id="e-f-sol" class="flujo c-sol" d="M-51,204V226"/><path id="e-f-bat" class="flujo c-bat" d="M-44,234H46V268"/>' +
      '<path id="e-f-coche" class="flujo c-coche" d="M-44,238H66V302H80"/><path id="e-f-red" class="flujo" d="M166,138Q112,206 58,208L-44,230"/></g>' +
      etiqueta('t-sol', -50, 134) + etiqueta('t-casa', -89, 291) + etiqueta('t-red', 190, 114, 'end') + etiqueta('t-bat', 42, 328) + etiqueta('t-coche', 122, 332);
  }

  function crear(cont) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    svg.innerHTML = dibujo();
    cont.appendChild(svg);
    var $ = function (id) { return svg.querySelector('#e-' + id); };
    var ancho = 390, alto = 400, ultimo = null;
    var movil = { sol: 0, bat: 0, coche: 0, red: 0 }, giro = 0;

    function medir() {
      var c = cont.getBoundingClientRect();
      if (!c.width) return;
      // La casa cabe siempre: en estrecho se ve más cielo y en ancho, más paisaje.
      ancho = Math.max(398, ALTO * c.width / c.height);
      alto = ancho * c.height / c.width;
      svg.setAttribute('viewBox', (-ancho / 2) + ' ' + (ALTO - alto) + ' ' + ancho + ' ' + alto);
      if (ultimo) pintar(ultimo);
    }

    function rotulo(id, texto, visible) {
      var g = $(id), t = g.querySelector('text'), r = g.querySelector('rect');
      g.style.display = visible ? '' : 'none';
      if (!visible || t.textContent === texto) return;
      t.textContent = texto;
      var w = t.getComputedTextLength() + 18, ancla = g.getAttribute('data-ancla');
      r.setAttribute('width', w);
      r.setAttribute('x', ancla === 'end' ? -w + 9 : -w / 2);
    }

    function flujo(id, kw) {
      var f = $(id), hay = Math.abs(kw) > 0.04;
      f.style.display = hay ? '' : 'none';
      if (hay) f.style.strokeWidth = (3.5 + Math.min(4, Math.abs(kw) * 0.45)).toFixed(1);
    }

    /* e: {altura, avance (0 orto, 1 ocaso), hora, nubes 0-1, paneles, kwp, bateria, soc,
       coche (km), kw: {pv, casa, coche, compra, vertido, bat}} */
    function pintar(e) {
      ultimo = e;
      var dia = acota((e.altura + 5) / 14, 0, 1);
      var calor = Math.max(0, 1 - Math.abs(e.altura - 3) / 11);
      var gris = e.nubes * 0.55 * dia;
      var a = mezcla('#0B1A4F', '#A9C8F5', dia), b = mezcla('#2B4699', '#F3F8FF', dia);
      $('cielo-a').setAttribute('stop-color', a);
      $('cielo-b').setAttribute('stop-color', b);
      if (calor > 0) $('cielo-b').setAttribute('stop-color', mezcla(aHex(b), '#FFC95C', calor * 0.85));
      if (gris > 0) $('cielo-a').setAttribute('stop-color', mezcla(aHex(a), '#B9C3D6', gris));
      $('estrellas').style.opacity = 1 - dia;
      var medio = Math.min(ancho / 2 - 34, 330);
      var x = -medio + 2 * medio * e.avance, y = 262 - Math.sin(Math.max(-12, e.altura) * Math.PI / 180) * (205 + (alto - ALTO) * 0.6);
      $('sol').setAttribute('transform', 'translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ')');
      $('sol').style.display = e.altura > -9 ? '' : 'none';
      $('sol').style.opacity = 1 - e.nubes * 0.5;
      var noche = e.hora < 12 ? e.hora + 24 : e.hora;  // la luna cruza de 20 h a 8 h
      var tl = acota((noche - 19) / 14, 0, 1);
      $('luna').setAttribute('transform', 'translate(' + (-medio + 2 * medio * tl).toFixed(1) + ',' + (140 - Math.sin(tl * Math.PI) * (80 + (alto - ALTO) * 0.6)).toFixed(1) + ') rotate(-24)');
      $('luna').style.opacity = 1 - dia;
      $('nubes').style.opacity = acota((e.nubes - 0.15) * 1.6, 0, 1) * (0.35 + 0.65 * dia);
      $('sombra').style.opacity = 1 - dia;
      $('luces').style.opacity = (1 - dia) * acota(0.35 + e.kw.casa / 3, 0, 1);

      var total = e.paneles, i;
      var casa = svg.querySelectorAll('#e-paneles-casa path'), porche = svg.querySelectorAll('#e-paneles-porche path');
      var viveza = e.kwp > 0 ? acota(e.kw.pv / e.kwp / 0.75, 0, 1) : 0, color = mezcla('#1B2F78', '#5B8DF5', viveza), marco = mezcla('#B9CBF2', '#FFD24A', viveza);
      for (i = 0; i < PANELES_CASA; i++) { casa[i].style.display = i < total ? '' : 'none'; casa[i].style.fill = color; casa[i].style.stroke = marco; }
      for (i = 0; i < PANELES_PORCHE; i++) { porche[i].style.display = i + PANELES_CASA < total ? '' : 'none'; porche[i].style.fill = color; porche[i].style.stroke = marco; }

      $('bateria').style.display = e.bateria > 0 ? '' : 'none';
      var lleno = e.bateria > 0 ? acota(e.soc / (e.bateria * 0.9), 0, 1) : 0;
      $('nivel').setAttribute('y', 306 - 36 * lleno);
      $('coche').style.display = e.coche > 0 ? '' : 'none';

      movil.sol = e.kw.pv; movil.bat = e.kw.bat; movil.coche = e.kw.coche;
      movil.red = e.kw.compra - e.kw.vertido; movil.casa = e.kw.casa;
      flujo('f-sol', movil.sol); flujo('f-bat', movil.bat); flujo('f-coche', movil.coche); flujo('f-red', movil.red);
      $('f-red').setAttribute('class', 'flujo ' + (movil.red > 0 ? 'c-red' : 'c-sol'));

      rotulo('t-sol', e.kwp > 0 ? 'placas ' + (e.kw.pv > 0.04 ? n1(e.kw.pv) : '0') + ' kW' : 'sin placas', true);
      rotulo('t-casa', 'casa ' + n1(e.kw.casa) + ' kW', true);
      rotulo('t-red', movil.red > 0.04 ? 'de la red ' + n1(movil.red) + ' kW' : movil.red < -0.04 ? 'a la red ' + n1(-movil.red) + ' kW' : 'red 0 kW', true);
      rotulo('t-bat', Math.round(lleno * 100) + ' %', e.bateria > 0);
      rotulo('t-coche', e.kw.coche > 0.04 ? 'carga ' + n1(e.kw.coche) + ' kW' : 'aparcado', e.coche > 0);
      svg.setAttribute('aria-label', 'Dibujo de la casa a las ' + Math.floor(e.hora) + ' horas');
    }

    function aHex(rgb) {
      if (rgb[0] === '#') return rgb;
      return '#' + rgb.match(/\d+/g).map(function (v) { return ('0' + (+v).toString(16)).slice(-2); }).join('');
    }

    // Un solo bucle para todo lo que se mueve, parado cuando no se ve.
    var visible = true, antes = 0, quieto = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var recorrido = { sol: 0, bat: 0, coche: 0, red: 0 };
    function paso(t) {
      if (!visible) { antes = 0; return; }
      var dt = antes ? Math.min(0.05, (t - antes) / 1000) : 0;
      antes = t;
      ['sol', 'bat', 'coche', 'red'].forEach(function (k) {
        if (Math.abs(movil[k]) < 0.05) return;
        // El trazo de la red va del poste a la casa: comprar avanza, verter retrocede.
        recorrido[k] -= Math.sign(movil[k]) * (16 + Math.min(8, Math.abs(movil[k])) * 7) * dt;
        $('f-' + k).style.strokeDashoffset = (recorrido[k] % 14).toFixed(2);
      });
      giro = (giro + (60 + Math.min(6, movil.casa || 0) * 110) * dt) % 360;
      $('ventilador').setAttribute('transform', 'translate(-162,301.5) rotate(' + giro.toFixed(1) + ')');
      requestAnimationFrame(paso);
    }
    if (!quieto) {
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (e) {
          var ahora = e[0].isIntersecting;
          if (ahora && !visible) { visible = true; requestAnimationFrame(paso); }
          visible = ahora;
        }).observe(cont);
      }
      requestAnimationFrame(paso);
    }
    medir();
    if ('ResizeObserver' in window) new ResizeObserver(medir).observe(cont);
    // Con la letra ya cargada, los rótulos se miden otra vez.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        Array.prototype.forEach.call(svg.querySelectorAll('.etiqueta text'), function (t) { t.textContent = ''; });
        if (ultimo) pintar(ultimo);
      });
    }
    return { pintar: pintar };
  }

  raiz.EscenaCasa = { crear: crear };
})(window);
