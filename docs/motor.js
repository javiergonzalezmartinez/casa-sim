/* Motor de cálculo del gemelo. Sin DOM: se puede probar con node.
   Es el mismo algoritmo que casa_sim/ (Python); tests/motor.test.js comprueba
   que los dos dan la misma factura base. */
(function (raiz) {
  'use strict';

  var DIAS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  var HORAS = 8760;

  // Hora del año -> mes y día de la semana (1 de enero de 2026 fue jueves).
  var MES = new Uint8Array(HORAS);
  var DOW = new Uint8Array(HORAS);
  (function () {
    var i = 0, dia = 0;
    for (var m = 0; m < 12; m++) {
      for (var k = 0; k < DIAS[m]; k++) {
        var dow = (3 + dia) % 7;
        for (var h = 0; h < 24; h++) { MES[i] = m; DOW[i] = dow; i++; }
        dia++;
      }
    }
  })();

  function precioHora(tarifas, tarifaId, i, precioFijo) {
    var t = tarifas[tarifaId];
    if (t.precios_serie) {
      var v = t.precios_serie[i];
      return (v === null || v === undefined) ? (t.precio_medio || 0.15) : v;
    }
    if (!t.precios_horarios) return precioFijo;
    var h = i % 24, finde = DOW[i] >= 5;
    if (finde || h < 8) return t.precios_horarios.valle;
    if ((h >= 10 && h < 14) || (h >= 18 && h < 22)) return t.precios_horarios.punta;
    return t.precios_horarios.llano;
  }

  function simular(datos, cfg) {
    var consumo = cfg.flexible ? datos.consumo_flex_w : datos.consumo_w;
    var pvUnit = datos.pv_w_por_kwp;
    var t = datos.tarifas[cfg.tarifa];
    var precioFijo = (cfg.precio === null || cfg.precio === undefined) ? t.precio_kwh : cfg.precio;
    var exc = t.excedente_eur_kwh;
    var usable = cfg.bateria * 0.9;
    var eta = Math.sqrt(0.9);
    var pmax = 5000;

    var compra = new Float32Array(HORAS);
    var vertido = new Float32Array(HORAS);
    var socH = new Float32Array(HORAS);
    var soc = 0, ciclada = 0, consumoKwh = 0, prodKwh = 0;

    for (var i = 0; i < HORAS; i++) {
      var dem = consumo[i] * cfg.escala;
      var pv = pvUnit[i] * cfg.pv;
      consumoKwh += dem / 1000;
      prodKwh += pv / 1000;
      var neto = pv - dem;
      if (usable > 0) {
        if (neto > 0) {
          var hueco = (usable - soc) / eta;
          var carga = Math.min(neto, hueco, pmax);
          soc += carga * eta;
          ciclada += carga * eta;
          vertido[i] = neto - carga;
        } else {
          var falta = -neto;
          var descarga = Math.min(falta, soc * eta, pmax);
          soc -= descarga / eta;
          ciclada += descarga;
          compra[i] = falta - descarga;
        }
      } else {
        compra[i] = Math.max(0, -neto);
        vertido[i] = Math.max(0, neto);
      }
      socH[i] = soc;
    }

    var porMes = [];
    var idx = 0, saldo = 0, energia = 0, compraKwh = 0, vertidoKwh = 0;
    for (var m = 0; m < 12; m++) {
      var horas = DIAS[m] * 24;
      var ck = 0, vk = 0, coste = 0, consMes = 0;
      for (var j = idx; j < idx + horas; j++) {
        ck += compra[j] / 1000;
        vk += vertido[j] / 1000;
        consMes += (cfg.flexible ? datos.consumo_flex_w[j] : datos.consumo_w[j]) * cfg.escala / 1000;
        coste += compra[j] / 1000 * precioHora(datos.tarifas, cfg.tarifa, j, precioFijo);
      }
      var valorExc = 0;
      if (t.excedente_horario) {
        for (var k = idx; k < idx + horas; k++) {
          valorExc += vertido[k] / 1000 * precioHora(datos.tarifas, cfg.tarifa, k, precioFijo);
        }
      } else {
        valorExc = vk * exc;
      }
      var netoMes = coste - valorExc;
      var pagado;
      if (t.bateria_virtual) {
        netoMes -= saldo;
        if (netoMes < 0) { saldo = -netoMes; pagado = 0; } else { pagado = netoMes; saldo = 0; }
      } else {
        pagado = Math.max(0, netoMes); saldo = 0;
      }
      energia += pagado;
      compraKwh += ck;
      vertidoKwh += vk;
      porMes.push({
        mes: m, consumo: consMes, autoconsumo: consMes - ck, compra: ck, vertido: vk,
        produccion: consMes - ck + vk, coste: coste, excedente: valorExc,
        pagado: pagado, saldo: saldo
      });
      idx += horas;
    }

    var dias = {};
    [0, 6].forEach(function (mes) {
      var base = 0;
      for (var q = 0; q < mes; q++) base += DIAS[q];
      var inicio = base * 24;
      var diasMes = DIAS[mes];
      var perfil = { consumo: [], pv: [], compra: [], soc: [] };
      for (var h2 = 0; h2 < 24; h2++) {
        var sc = 0, sp = 0, scomp = 0, ssoc = 0;
        for (var d2 = 0; d2 < diasMes; d2++) {
          var ih = inicio + d2 * 24 + h2;
          sc += (cfg.flexible ? datos.consumo_flex_w[ih] : datos.consumo_w[ih]) * cfg.escala;
          sp += datos.pv_w_por_kwp[ih] * cfg.pv;
          scomp += compra[ih];
          ssoc += socH[ih];
        }
        perfil.consumo.push(sc / diasMes / 1000);
        perfil.pv.push(sp / diasMes / 1000);
        perfil.compra.push(scomp / diasMes / 1000);
        perfil.soc.push(ssoc / diasMes);
      }
      dias[mes] = perfil;
    });

    return {
      consumoKwh: consumoKwh,
      prodKwh: prodKwh,
      autoconsumoKwh: consumoKwh - compraKwh,
      compraKwh: compraKwh,
      vertidoKwh: vertidoKwh,
      cobertura: consumoKwh > 0 ? 100 * (consumoKwh - compraKwh) / consumoKwh : 0,
      energia: energia,
      potencia: cfg.termino * 12,
      total: energia + cfg.termino * 12,
      saldo: saldo,
      ciclada: ciclada,
      porMes: porMes,
      dias: dias
    };
  }

  var api = { simular: simular, precioHora: precioHora, DIAS: DIAS, HORAS: HORAS };
  raiz.MotorCasa = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
