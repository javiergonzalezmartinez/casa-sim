/* Pruebas del lector del CSV del contador. `node tests/contador.test.js`. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const docs = path.join(__dirname, '..', 'docs');
global.window = global;
for (const a of ['datos.js', 'motor.js', 'contador.js']) (0, eval)(fs.readFileSync(path.join(docs, a), 'utf8'));
const { leer, aplicar } = global.ContadorCasa;

// 1. Formato común: horas de 1 a 24, coma decimal, kWh.
let r = leer('\ufeffCUPS;Fecha;Hora;AE_kWh;AS_KWh;AE_AUTOCONS_kWh;REAL/ESTIMADO\r\n' +
  'ES00;01/01/2026;1;0,690;0,000;0,000;R\r\nES00;01/01/2026;24;1.200,5;0;;R\r\nES00;15/07/2026;15;0;2,730;;R\r\n');
assert.strictEqual(r.horas, 3);
assert.ok(r.conVertido);
assert.ok(Math.abs(r.compra[0] - 690) < 1e-6);
assert.ok(Math.abs(r.compra[23] - 1200500) < 1e-3);
assert.ok(Math.abs(r.vertido[195 * 24 + 14] - 2730) < 1e-6);
assert.strictEqual(r.compra[1], null);

// 2. i-DE: fecha y hora juntas, en Wh y por cuartos de hora.
r = leer('CUPS;FECHA-HORA;INV / VER;CONSUMO Wh;GENERACION Wh\n' +
  'ES00;2026/07/15 14:00;1;100;500\nES00;2026/07/15 14:15;1;0;700\nES00;2026/07/15 00:00;1;50;0\n');
assert.strictEqual(r.compra[195 * 24 + 14], 100);
assert.strictEqual(r.vertido[195 * 24 + 14], 1200);
assert.strictEqual(r.compra[195 * 24], 50);

// 3. Sin columna de vertido.
r = leer('CUPS;Fecha;Hora;Consumo_kWh;Metodo_obtencion\nES00;02/01/2026;1;0,143;R\nES00;02/01/2026;24;0,2;R');
assert.ok(!r.conVertido);
assert.ok(Math.abs(r.compra[24] - 143) < 1e-6);

// 4. Errores que se entienden.
assert.throws(() => leer('a,b\n1,2'), /columnas/);
assert.throws(() => leer('CUPS;Fecha;Hora;AE_kWh\nES00;01/01/2025;1;0,1'), /2026/);
assert.throws(() => leer(''), /vacío/);

// 5. Ida y vuelta: un contador que mida lo que dice el modelo da la misma
//    factura, y uno inventado da exactamente lo que marca.
const D = global.DATOS, M = global.MotorCasa;
const HOY = {
  pv: D.meta.kwp, bateria: 0, tarifa: 'naturgy', escala: 1, flexible: false, potencia: 10,
  precio: null, excedente: null, coche: 0, carga: 'noche', impuestos: false,
};
const base = M.simular(D, HOY);
const csv = (compra, vertido) => 'CUPS;Fecha;Hora;AE_kWh;AS_kWh;AE_AUTOCONS_kWh;REAL/ESTIMADO\n' +
  Array.from({ length: 8760 }, (_, i) => {
    const f = new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 24) * 864e5).toISOString().slice(0, 10).split('-').reverse().join('/');
    return `ES00;${f};${i % 24 + 1};${(compra(i) / 1000).toFixed(3).replace('.', ',')};${(vertido(i) / 1000).toFixed(3).replace('.', ',')};;R`;
  }).join('\n');
let lectura = leer(csv((i) => base.serie.compra[i], (i) => base.serie.vertido[i]));
assert.strictEqual(lectura.horas, 8760);
assert.ok(Math.abs(M.simular(aplicar(D, lectura), HOY).total - base.total) < 0.5);

// Un vertido de 1 kWh al día es plausible en cualquier mes; con 4 kWh, los días
// de diciembre vertirían más de lo que producen las placas y el lector los toma
// por un hueco del contador (ver diasSinVertido en contador.js).
lectura = leer(csv((i) => (i % 24 < 8 ? 500 : 0), (i) => (i % 24 === 13 ? 1000 : 0)));
const otra = M.simular(aplicar(D, lectura), HOY);
assert.ok(Math.abs(otra.compraKwh - 365 * 4) < 1, otra.compraKwh);
assert.ok(Math.abs(otra.vertidoKwh - 365 * 1) < 1, otra.vertidoKwh);

// 6. Donde i-DE no sirve manda el medidor del inversor. Un día de julio con el
//    vertido a cero y las placas de sobra es un hueco: si el medidor trae esas
//    horas, entran ellas en vez de la estimación del modelo.
const compraDia = new Array(8760).fill(null), vertidoDia = new Array(8760).fill(null);
for (let h = 195 * 24; h < 195 * 24 + 24; h++) { compraDia[h] = 20; vertidoDia[h] = 0; }
const soloContador = { compra: compraDia, vertido: vertidoDia, horas: 24, conVertido: true };
const compraMedidor = new Array(8760).fill(null), vertidoMedidor = new Array(8760).fill(null);
for (let h = 195 * 24; h < 195 * 24 + 24; h++) { compraMedidor[h] = 500; vertidoMedidor[h] = 3000; }
const medidor = { compra: compraMedidor, vertido: vertidoMedidor, horas: 24, conVertido: true };
const sinMedidor = aplicar(D, soloContador), conMedidor = aplicar(D, soloContador, medidor);
assert.strictEqual(sinMedidor.delMedidor, 0);
assert.strictEqual(conMedidor.delMedidor, 24);
// Aunque i-DE traiga el día entero, si el medidor tiene esas horas manda él:
// el archivo del medidor sólo lleva los días en que i-DE no sirve.
const diaEntero = { compra: compraDia.map((v) => (v === null ? 1000 : v)), vertido: new Array(8760).fill(500), horas: 8760, conVertido: true };
assert.strictEqual(aplicar(D, diaEntero, medidor).delMedidor, 24);
const hora = 195 * 24 + 13;
const placas = D.pv_w_por_kwp[hora] * D.meta.kwp;
assert.ok(Math.abs(conMedidor.consumo_w[hora] - Math.max(0, placas + 500 - 3000)) < 1e-6, conMedidor.consumo_w[hora]);
assert.ok(conMedidor.consumo_w[hora] !== sinMedidor.consumo_w[hora]);

console.log('contador OK');
