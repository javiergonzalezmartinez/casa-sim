/* Motor de cálculo del gemelo. Sin DOM: se puede probar con node.
   Es el mismo algoritmo que casa_sim/ (Python). `DATOS.paridad` trae varios
   casos ya calculados en Python y tests/motor.test.js comprueba que coinciden. */
(function (raiz) {
  'use strict';

  var DIAS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  var HORAS = 8760;
  var PROFUNDIDAD = 0.9;   // fracción usable de la batería
  var RENDIMIENTO = 0.9;   // ida y vuelta
  var POTENCIA_W = 5000;   // límite de carga y descarga

  // Precio de compra en la hora i. El 1 de enero de 2026 fue jueves.
  function precioHora(datos, tarifaId, i, precioFijo) {
    var t = datos.tarifas[tarifaId];
    if (t.precios_serie) {
      var v = t.precios_serie[i];
      return v === null ? t.precio_medio : v;
    }
    if (!t.precios_horarios) return precioFijo;
    var h = i % 24, dia = Math.floor(i / 24);
    var valle = (3 + dia) % 7 >= 5 || datos.festivos.indexOf(dia) >= 0;
    if (valle || h < 8) return t.precios_horarios.valle;
    if ((h >= 10 && h < 14) || (h >= 18 && h < 22)) return t.precios_horarios.punta;
    return t.precios_horarios.llano;
  }

  // Lo que pagan por un kWh vertido en la hora i.
  function precioExcedente(t, i, fijo) {
    if (!t.excedente_serie) return fijo;
    var v = t.excedente_serie[i];
    return v === null ? t.excedente_eur_kwh : v;
  }

  function definido(v, otro) { return v === null || v === undefined ? otro : v; }

  /* cfg: pv (kWp), bateria (kWh), tarifa, escala, flexible, potencia (kW),
     coche (km al año), carga, impuestos, precio y excedente (EUR/kWh o null). */
  function simular(datos, cfg) {
    var sup = datos.supuestos;
    var t = datos.tarifas[cfg.tarifa];
    var consumo = cfg.flexible ? datos.consumo_flex_w : datos.consumo_w;
    var precioFijo = definido(cfg.precio, t.precio_kwh);
    var excedenteFijo = definido(cfg.excedente, t.excedente_eur_kwh);
    var termino = cfg.potencia * sup.potencia_eur_kw_mes;
    var kwhCoche = (cfg.coche || 0) / 365 * sup.coche_kwh_100km / 100;
    var pesos = sup.coche_carga[cfg.carga || 'noche'];

    // Cada paso es una hora, así que W y Wh son el mismo número: todo en Wh.
    var usable = cfg.bateria * 1000 * PROFUNDIDAD;
    var eta = Math.sqrt(RENDIMIENTO);
    var serie = {
      casa: new Float32Array(HORAS), coche: new Float32Array(HORAS), pv: new Float32Array(HORAS),
      compra: new Float32Array(HORAS), vertido: new Float32Array(HORAS), soc: new Float32Array(HORAS),
      precio: new Float32Array(HORAS), excedente: new Float32Array(HORAS)
    };
    var soc = 0, descargadaWh = 0, saldo = 0, i = 0, pasadas = 0, picoRed = 0;
    var tot = { consumo: 0, produccion: 0, compra: 0, vertido: 0, coste: 0, excedente: 0, descuento: 0, pagado: 0 };
    var porMes = [];

    for (var m = 0; m < 12; m++) {
      var mes = { mes: m, consumo: 0, produccion: 0, compra: 0, vertido: 0, coste: 0, excedente: 0 };
      for (var fin = i + DIAS[m] * 24; i < fin; i++) {
        var casa = consumo[i] * cfg.escala;
        var coche = kwhCoche * 1000 * pesos[i % 24];
        var pv = datos.pv_w_por_kwp[i] * cfg.pv;
        var neto = pv - casa - coche, compra = 0, vertido = 0;
        if (neto > 0) {
          var carga = usable > 0 ? Math.min(neto, (usable - soc) / eta, POTENCIA_W) : 0;
          soc += carga * eta;
          vertido = neto - carga;
        } else {
          var descarga = usable > 0 ? Math.min(-neto, soc * eta, POTENCIA_W) : 0;
          soc -= descarga / eta;
          descargadaWh += descarga;
          compra = -neto - descarga;
        }
        if (compra > picoRed) picoRed = compra;
        if (compra > cfg.potencia * 1000) pasadas++;
        serie.casa[i] = casa; serie.coche[i] = coche; serie.pv[i] = pv;
        serie.compra[i] = compra; serie.vertido[i] = vertido; serie.soc[i] = soc;
        serie.precio[i] = precioHora(datos, cfg.tarifa, i, precioFijo);
        serie.excedente[i] = precioExcedente(t, i, excedenteFijo);
        mes.consumo += (casa + coche) / 1000;
        mes.produccion += pv / 1000;
        mes.compra += compra / 1000;
        mes.vertido += vertido / 1000;
        mes.coste += compra / 1000 * precioHora(datos, cfg.tarifa, i, precioFijo);
        mes.excedente += vertido / 1000 * precioExcedente(t, i, excedenteFijo);
      }

      // El excedente descuenta hasta lo comprado; el resto va al saldo, que se
      // gasta en los meses siguientes contra toda la factura.
      var compensado = Math.max(0, Math.min(mes.coste, mes.excedente));
      var aPagar = mes.coste - compensado + termino;
      var usado = Math.min(saldo, aPagar);
      saldo -= usado;
      if (t.bateria_virtual) saldo += mes.excedente - compensado;
      mes.descuento = compensado + usado;
      mes.pagado = aPagar - usado;
      mes.saldo = saldo;
      Object.keys(tot).forEach(function (c) { tot[c] += mes[c]; });
      porMes.push(mes);
    }

    var factor = cfg.impuestos ? sup.factor_impuestos : 1;
    return {
      consumoKwh: tot.consumo,
      prodKwh: tot.produccion,
      compraKwh: tot.compra,
      vertidoKwh: tot.vertido,
      cocheKwh: kwhCoche * 365,
      cobertura: tot.consumo > 0 ? 100 * (tot.consumo - tot.compra) / tot.consumo : 0,
      compraEur: tot.coste,
      excedenteEur: tot.excedente,
      descuento: tot.descuento,
      potencia: termino * 12,
      impuestos: tot.pagado * (factor - 1),
      total: tot.pagado * factor,
      factor: factor,
      saldo: saldo,
      descargadaKwh: descargadaWh / 1000,
      picoRedKw: picoRed / 1000,
      horasPasadas: pasadas,
      porMes: porMes,
      serie: serie
    };
  }

  // Lo que cuesta poner lo que no hay hoy en el tejado ni en la pared.
  function inversion(datos, cfg, precios) {
    return Math.max(0, cfg.pv - datos.meta.kwp) * precios.placas + cfg.bateria * precios.bateria;
  }

  /* Prueba todas las combinaciones de placas, batería, tarifa y horarios sobre
     las cargas de `cfg` y se queda con la que menos cuesta en `anios`. */
  function mejorCombinacion(datos, cfg, precios, anios) {
    var mejor = null, panel = datos.meta.kwp / datos.meta.paneles;
    [0, 5, 10, 15].forEach(function (mas) {
      [0, 5, 10, 15].forEach(function (bateria) {
        Object.keys(datos.tarifas).forEach(function (tarifa) {
          (cfg.coche > 0 ? ['noche', 'sol', 'llegada'] : [cfg.carga]).forEach(function (carga) {
            var c = Object.assign({}, cfg, {
              pv: datos.meta.kwp + mas * panel, bateria: bateria, tarifa: tarifa, carga: carga, flexible: true,
              precio: tarifa === cfg.tarifa ? cfg.precio : null
            });
            var coste = simular(datos, c).total * anios + inversion(datos, c, precios);
            if (!mejor || coste < mejor.coste - 0.01) mejor = { cfg: c, coste: coste };
          });
        });
      });
    });
    return mejor;
  }

  // --- Sol: la misma geometría que casa_sim/solar.py ----------------------
  function gradosARad(g) { return g * Math.PI / 180; }

  // Altura del sol en grados a una hora de reloj de Madrid. dia va de 0 a 364.
  function alturaSol(meta, dia, hora) {
    var n = dia + 1, b = 2 * Math.PI * (n - 81) / 364;
    var eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
    var verano = n >= 88 && n <= 297;  // 29 de marzo a 24 de octubre de 2026
    var solar = hora - (verano ? 2 : 1) + meta.longitud / 15 + eot / 60;
    var dec = gradosARad(23.45 * Math.sin(gradosARad(360 * (284 + n) / 365)));
    var lat = gradosARad(meta.latitud), w = gradosARad(15 * (solar - 12));
    return Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(w)) * 180 / Math.PI;
  }

  // Horas de reloj a las que el sol cruza el horizonte.
  function ortoYOcaso(meta, dia) {
    var orto = null, ocaso = null;
    for (var h = 0; h < 24; h += 0.05) {
      var alto = alturaSol(meta, dia, h) > 0;
      if (alto && orto === null) orto = h;
      if (alto) ocaso = h;
    }
    return { orto: orto, ocaso: ocaso };
  }

  var api = {
    simular: simular, precioHora: precioHora, inversion: inversion, mejorCombinacion: mejorCombinacion,
    alturaSol: alturaSol, ortoYOcaso: ortoYOcaso, DIAS: DIAS, HORAS: HORAS
  };
  raiz.MotorCasa = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
