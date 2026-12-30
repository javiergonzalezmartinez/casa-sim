/* Comprueba que el motor del navegador da lo mismo que el de Python.
   Se ejecuta con `node tests/motor.test.js`. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const docs = path.join(__dirname, '..', 'docs');
const contexto = { console, module: { exports: {} } };
contexto.window = contexto;
contexto.globalThis = contexto;
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(docs, 'datos.js'), 'utf8'), contexto);
vm.runInContext(fs.readFileSync(path.join(docs, 'motor.js'), 'utf8'), contexto);

const D = contexto.window.DATOS;
const M = contexto.window.MotorCasa;
const cfg = (cambios) => Object.assign(
  { pv: D.meta.potencia_pico_kwp, bateria: 0, tarifa: 'naturgy', escala: 1, flexible: false, termino: 54, precio: null },
  cambios);

const base = M.simular(D, cfg({}));

// 1. La factura base del navegador coincide con la que calculó Python.
assert.ok(Math.abs(base.total - D.kpis_base.coste_total_eur) < 0.5,
  `base ${base.total} != python ${D.kpis_base.coste_total_eur}`);

// 2. Los kWh también.
assert.ok(Math.abs(base.consumoKwh - D.kpis_base.consumo_kwh) < 1,
  `consumo ${base.consumoKwh} != ${D.kpis_base.consumo_kwh}`);

// 3. Más placas no suben la factura.
const masPlacas = M.simular(D, cfg({ pv: D.meta.potencia_pico_kwp + 4 }));
assert.ok(masPlacas.total <= base.total + 0.01);

// 4. La discriminación horaria sale más cara en esta casa.
const tou = M.simular(D, cfg({ tarifa: 'tou' }));
assert.ok(tou.total > base.total);

// 5. La batería no rompe los balances y no inventa energía.
const conBateria = M.simular(D, cfg({ bateria: 10 }));
assert.ok(conBateria.compraKwh <= base.compraKwh + 1);
assert.ok(conBateria.descargadaKwh > 1000, `la batería sólo devuelve ${conBateria.descargadaKwh} kWh`);
assert.ok(conBateria.total >= 0);

// 6. La carga flexible no cambia el consumo, sólo cuándo se usa.
const flex = M.simular(D, cfg({ flexible: true }));
assert.ok(Math.abs(flex.consumoKwh - base.consumoKwh) < 1);

// 7. Sin placas la factura sube.
const sinPlacas = M.simular(D, cfg({ pv: 0 }));
assert.ok(sinPlacas.total > base.total);

// 8. Todos los casos que trae datos.js dan lo mismo en los dos motores.
assert.ok(D.paridad.length >= 7);
for (const caso of D.paridad) {
  const r = M.simular(D, caso.cfg);
  const donde = JSON.stringify(caso.cfg);
  assert.ok(Math.abs(r.total - caso.total_eur) < 0.1, `${donde}: ${r.total} != ${caso.total_eur} EUR`);
  assert.ok(Math.abs(r.compraKwh - caso.compra_kwh) < 0.5, `${donde}: compra ${r.compraKwh} != ${caso.compra_kwh}`);
  assert.ok(Math.abs(r.vertidoKwh - caso.vertido_kwh) < 0.5, `${donde}: vertido ${r.vertidoKwh} != ${caso.vertido_kwh}`);
  assert.ok(Math.abs(r.descargadaKwh - caso.descargada_kwh) < 0.5, `${donde}: batería ${r.descargadaKwh}`);
}

// 9. Una tarifa con serie horaria (PVPC): compra a su precio, vertido al de
//    mercado, y una hora sin precio cae en la media.
const pvpc = {
  id: 'pvpc', precio_kwh: null, precios_horarios: null, bateria_virtual: false,
  precio_medio: 0.15, precios_serie: Array(8760).fill(0.2), excedente_eur_kwh: 0.05,
  excedente_serie: Array(8760).fill(0),
};
pvpc.precios_serie[0] = null;
const D2 = Object.assign({}, D, { tarifas: Object.assign({}, D.tarifas, { pvpc }) });
const conPvpc = M.simular(D2, cfg({ tarifa: 'pvpc' }));
assert.strictEqual(conPvpc.descuento, 0);
assert.ok(Math.abs(conPvpc.compraEur - base.compraKwh * 0.2) < 0.2);
assert.strictEqual(M.precioHora(D2, 'pvpc', 0, null), 0.15);

console.log('motor OK · base ' + base.total.toFixed(2) + ' EUR · python ' +
  D.kpis_base.coste_total_eur.toFixed(2) + ' EUR');
