// Pruebas de lectura.js (entender el texto de un ticket), con tickets inventados: node --test admin/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./_cargador.mjs', import.meta.url);
const { interpretarTicket } = await import('../js/lectura.js');

const LUGARES = ['Super "La Espiga"', 'Supermercado Toto'];
const leer = (texto) => interpretarTicket(texto.trim().split('\n').map((l) => l.trim()), { lugares: LUGARES, hoy: '2026-12-31' });
const resumen = (ticket) => ticket.productos.map((p) => [p.descripcion, p.unidades, p.total]);

test('la cantidad en el renglón de abajo, la marca de IVA y los ceros leídos como letras', () => {
  const ticket = leer(`
    TO-TO S.A.
    RUT 210 000 000 017
    e-Factura 30/12/2026
    HARINA 0000 5KG 209.90[22%]
    1.0C0 UN x 209.90
    (Antes : 250.00)
    MANTECA 200 G 180.00[22%]
    2.000 UN × 90.00
    TOTAL : $ 389.90
    Tarjeta de credito 389.90`);
  assert.equal(ticket.comercio, 'Supermercado Toto');
  assert.equal(ticket.fecha, '2026-12-30');
  assert.equal(ticket.total, 389.9);
  assert.deepEqual(resumen(ticket), [['HARINA 0000 5KG', 1, 209.9], ['MANTECA 200 G', 2, 180]]);
});

test('el nombre arriba y el monto abajo, con la x perdida; los precios sin IVA se llevan a lo que se pagó', () => {
  const ticket = leer(`
    ALMACEN DEL SOL
    Moneda: UYU
    AZUCAR
    1,00 50,00 50,00
    LECHE
    2,00 K 25,00 50,00
    Subtotal t/bás. (22,00 %): 100,00
    IVA t/bás. (22,00 %): 22,00
    TOTAL A PAGAR: 122,00`);
  assert.equal(ticket.comercio, 'ALMACEN DEL SOL');
  assert.deepEqual(resumen(ticket), [['AZUCAR', 1, 61], ['LECHE', 2, 61]]);
});

test('la cantidad arriba del producto, o en el mismo renglón; los descuentos se restan', () => {
  const ticket = leer(`
    LA ESPIGA SRL
    FACTURA CONTADO
    3 x 45,20
    LECHE ENTERA 1L 135,60
    CANELA 100G 2 x 79,00 158,00
    DESCUENTO -8,00
    1234567 HUEVOS 1.210,00
    TOTAL $ 1.495,60`);
  assert.equal(ticket.comercio, 'Super "La Espiga"');
  assert.deepEqual(resumen(ticket), [['LECHE ENTERA 1L', 3, 135.6], ['CANELA 100G', 2, 150], ['HUEVOS', null, 1210]]);
  assert.equal(ticket.total, 1495.6);
});

test('un producto sin precio queda con total null; sin encabezado no hay comercio', () => {
  const ticket = leer(`
    AZUCAR 1KG 47,00
    MANTECA 1KG
    CANELA 79,00
    TOTAL 500,00`);
  assert.equal(ticket.comercio, null);
  assert.deepEqual(resumen(ticket), [['AZUCAR 1KG', null, 47], ['MANTECA 1KG', null, null], ['CANELA', null, 79]]);
});

test('una fecha futura o de hace años es un número mal leído', () => {
  assert.equal(leer('KIOSCO\nFecha 13/07/2028\nPAN 20,00').fecha, null);
  assert.equal(leer('KIOSCO\nFecha 13/05/2021\nPAN 20,00').fecha, null);
  assert.equal(leer('KIOSCO\nFecha 13-07-26\nPAN 20,00').fecha, '2026-07-13');
});

test('el comprobante de la tarjeta trae solo el total', () => {
  const ticket = leer('VENTA DEBITO\nLote: 437\nTOTAL: $ 278.00');
  assert.deepEqual([ticket.total, ticket.productos], [278, []]);
});
