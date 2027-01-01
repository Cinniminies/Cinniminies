// Pruebas de compra.js (cuentas de la carga de compras): node --test admin/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./_cargador.mjs', import.meta.url);
const { controlarSuma, compraDeRenglon, precioDeCompra } = await import('../js/compra.js');

test('controlarSuma: acepta el redondeo, avisa si no da y no opina si no se leyó el total', () => {
  const renglones = [{ total: 200.4 }, { total: '7' }];
  assert.equal(controlarSuma(renglones, 207).coincide, true);
  assert.equal(controlarSuma(renglones, 217).coincide, false);
  assert.equal(controlarSuma(renglones, null).coincide, null);
});

const DATOS = { fecha: '2026-12-30', proveedor: 'La Espiga' };
const HARINA = { descripcion: 'Harina', insumo: 'har', cantidad: '2', unidad: 'kg', total: '200' };

test('compraDeRenglon: un insumo va con cantidad y unidad; "Otro", sin ellas', () => {
  assert.deepEqual(compraDeRenglon(HARINA, DATOS),
    { ...DATOS, descripcion: 'Harina', total: 200, insumo_id: 'har', cantidad: 2, unidad: 'kg' });
  assert.deepEqual(compraDeRenglon({ ...HARINA, insumo: '__otro', cantidad: null }, DATOS),
    { ...DATOS, descripcion: 'Harina', total: 200, categoria: 'otro' });
});

test('compraDeRenglon: no deja pasar un renglón incompleto', () => {
  for (const falta of [{ insumo: '' }, { cantidad: null }, { total: 0 }, { descripcion: ' ' }]) {
    assert.throws(() => compraDeRenglon({ ...HARINA, ...falta }, DATOS), /Completá/);
  }
});

test('precioDeCompra: lleva la compra a kg y la compara con el costo de ahora', () => {
  const harina = { unidad_base: 'g' };
  assert.equal(precioDeCompra(harina, HARINA, 0.05), '= 2.000 g · $100 por kg (antes $50)');
  assert.equal(precioDeCompra(harina, { ...HARINA, cantidad: '' }, 0.05), '');
  assert.equal(precioDeCompra(undefined, HARINA), '');
});
