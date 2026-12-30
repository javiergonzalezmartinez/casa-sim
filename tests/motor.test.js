/* Comprueba que el motor del navegador da lo mismo que el de Python.
   Se ejecuta con `node tests/motor.test.js`. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const docs = path.join(__dirname, '..', 'docs');
global.window = global;
for (const archivo of ['datos.js', 'motor.js']) (0, eval)(fs.readFileSync(path.join(docs, archivo), 'utf8'));

const D = global.DATOS;
const M = global.MotorCasa;
const HOY = {
  pv: D.meta.kwp, bateria: 0, tarifa: 'naturgy', escala: 1, flexible: false, potencia: 10,
  precio: null, excedente: null, coche: 0, carga: 'noche', impuestos: false,
};
const cfg = (cambios) => Object.assign({}, HOY, cambios);
const base = M.simular(D, HOY);

// 1. Todos los casos que trae datos.js dan lo mismo en los dos motores.
assert.ok(D.paridad.length >= 9);
for (const caso of D.paridad) {
  const r = M.simular(D, caso.cfg);
  const donde = JSON.stringify(caso.cfg);
  assert.ok(Math.abs(r.total - caso.total_eur) < 0.1, `${donde}: ${r.total} != ${caso.total_eur} EUR`);
  assert.ok(Math.abs(r.compraKwh - caso.compra_kwh) < 0.5, `${donde}: compra ${r.compraKwh} != ${caso.compra_kwh}`);
  assert.ok(Math.abs(r.vertidoKwh - caso.vertido_kwh) < 0.5, `${donde}: vertido ${r.vertidoKwh} != ${caso.vertido_kwh}`);
  assert.ok(Math.abs(r.descargadaKwh - caso.descargada_kwh) < 0.5, `${donde}: batería ${r.descargadaKwh}`);
}

// 2. En cada hora, lo que entra es igual a lo que sale (sin batería).
for (let i = 0; i < 8760; i += 37) {
  const s = base.serie;
  assert.ok(Math.abs(s.pv[i] + s.compra[i] - s.casa[i] - s.coche[i] - s.vertido[i]) < 0.1);
}

// 3. Más placas no suben la factura; sin placas, sube.
assert.ok(M.simular(D, cfg({ pv: D.meta.kwp + 4 })).total <= base.total + 0.01);
assert.ok(M.simular(D, cfg({ pv: 0 })).total > base.total);

// 4. La carga flexible no cambia el consumo, sólo cuándo se usa.
assert.ok(Math.abs(M.simular(D, cfg({ flexible: true })).consumoKwh - base.consumoKwh) < 1);

// 5. Una tarifa con serie horaria: compra a su precio, vertido al de mercado,
//    y una hora sin precio cae en la media.
const plana = {
  id: 'x', precio_kwh: null, precios_horarios: null, bateria_virtual: false, precio_medio: 0.15,
  precios_serie: Array(8760).fill(0.2), excedente_eur_kwh: 0.05, excedente_serie: Array(8760).fill(0),
};
plana.precios_serie[0] = null;
const D2 = Object.assign({}, D, { tarifas: Object.assign({}, D.tarifas, { x: plana }) });
const conPlana = M.simular(D2, cfg({ tarifa: 'x' }));
assert.strictEqual(conPlana.descuento, 0);
assert.ok(Math.abs(conPlana.compraEur - base.compraKwh * 0.2) < 0.2);
assert.strictEqual(M.precioHora(D2, 'x', 0, null), 0.15);

// 6. La mejor combinación no puede costar más que quedarse como hoy.
const precios = { bateria: D.supuestos.bateria_eur_kwh, placas: D.supuestos.placas_eur_kwp };
const mejor = M.mejorCombinacion(D, HOY, precios, 15);
assert.ok(mejor.coste <= base.total * 15);
assert.strictEqual(mejor.cfg.bateria, 0);
// Con baterías regaladas, las pone.
assert.ok(M.mejorCombinacion(D, HOY, { bateria: 0, placas: 1e6 }, 15).cfg.bateria >= 10);

// 7. El sol culmina hacia las 13:20 en enero y las 14:25 en julio.
const culmina = (dia) => { const o = M.ortoYOcaso(D.meta, dia); return (o.orto + o.ocaso) / 2; };
assert.ok(Math.abs(culmina(14) - 13.5) < 0.15, culmina(14));
assert.ok(Math.abs(culmina(195) - 14.4) < 0.15, culmina(195));

console.log(`motor OK · hoy ${base.total.toFixed(2)} EUR`);
