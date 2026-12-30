/* Motor de cálculo del gemelo. Sin DOM: se puede probar con node.
   Es el mismo algoritmo que casa_sim/ (Python). `D.paridad` trae varios casos
   ya calculados en Python y tests/motor.test.js comprueba que salen igual. */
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
  function precioExcedente(t, i) {
    if (!t.excedente_serie || t.excedente_serie[i] === null) return t.excedente_eur_kwh;
    return t.excedente_serie[i];
  }

  function simular(datos, cfg) {
    var consumo = cfg.flexible ? datos.consumo_flex_w : datos.consumo_w;
    var pvUnit = datos.pv_w_por_kwp;
    var t = datos.tarifas[cfg.tarifa];
    var precioFijo = (cfg.precio === null || cfg.precio === undefined) ? t.precio_kwh : cfg.precio;
    // Cada paso es una hora, así que W y Wh son el mismo número: todo en Wh.
    var usable = cfg.bateria * 1000 * PROFUNDIDAD;
    var eta = Math.sqrt(RENDIMIENTO);

    var soc = 0, descargadaWh = 0, saldo = 0, i = 0, picoW = 0;
    var tot = { consumo: 0, produccion: 0, compra: 0, vertido: 0, coste: 0, descuento: 0 };
    var porMes = [], dias = [];

    for (var m = 0; m < 12; m++) {
      var mes = { mes: m, consumo: 0, produccion: 0, compra: 0, vertido: 0, coste: 0, excedente: 0 };
      var perfil = { consumo: [], pv: [], compra: [], soc: [] };
      for (var h = 0; h < 24; h++) {
        perfil.consumo.push(0); perfil.pv.push(0); perfil.compra.push(0); perfil.soc.push(0);
      }
      for (var fin = i + DIAS[m] * 24; i < fin; i++) {
        var dem = consumo[i] * cfg.escala;
        var pv = pvUnit[i] * cfg.pv;
        var neto = pv - dem, compra = 0, vertido = 0;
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
        if (dem > picoW) picoW = dem;
        mes.consumo += dem / 1000;
        mes.produccion += pv / 1000;
        mes.compra += compra / 1000;
        mes.vertido += vertido / 1000;
        mes.coste += compra / 1000 * precioHora(datos, cfg.tarifa, i, precioFijo);
        mes.excedente += vertido / 1000 * precioExcedente(t, i);
        var hd = i % 24, k = 1000 * DIAS[m];
        perfil.consumo[hd] += dem / k;
        perfil.pv[hd] += pv / k;
        perfil.compra[hd] += compra / k;
        perfil.soc[hd] += soc / k;
      }

      // El excedente descuenta hasta lo comprado; el resto va al saldo, que se
      // gasta en los meses siguientes contra toda la factura.
      var compensado = Math.max(0, Math.min(mes.coste, mes.excedente));
      var aPagar = mes.coste - compensado + cfg.termino;
      var usado = Math.min(saldo, aPagar);
      saldo -= usado;
      if (t.bateria_virtual) saldo += mes.excedente - compensado;
      mes.descuento = compensado + usado;
      mes.pagado = aPagar - usado;
      mes.saldo = saldo;
      mes.autoconsumo = mes.consumo - mes.compra;
      Object.keys(tot).forEach(function (c) { tot[c] += mes[c]; });
      porMes.push(mes);
      dias.push(perfil);
    }

    var potencia = cfg.termino * 12;
    return {
      consumoKwh: tot.consumo,
      prodKwh: tot.produccion,
      autoconsumoKwh: tot.consumo - tot.compra,
      compraKwh: tot.compra,
      vertidoKwh: tot.vertido,
      cobertura: tot.consumo > 0 ? 100 * (tot.consumo - tot.compra) / tot.consumo : 0,
      compraEur: tot.coste,
      descuento: tot.descuento,
      potencia: potencia,
      total: tot.coste - tot.descuento + potencia,
      saldo: saldo,
      descargadaKwh: descargadaWh / 1000,
      picoKw: picoW / 1000,
      porMes: porMes,
      dias: dias
    };
  }

  var api = { simular: simular, precioHora: precioHora, DIAS: DIAS, HORAS: HORAS };
  raiz.MotorCasa = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
