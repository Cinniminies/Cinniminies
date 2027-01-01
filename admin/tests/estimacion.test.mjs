// Pruebas de estimacion.js (completar un ticket con las compras anteriores): node --test admin/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./_cargador.mjs', import.meta.url);
const { completarProducto, estimarLugar, reconocedor } = await import('../js/estimacion.js');

const INSUMOS = [['har', 'Harina', 'g'], ['man', 'Manteca', 'g'], ['pap', 'Papel manteca', 'cm'], ['azu', 'Azúcar', 'g'],
  ['imp', 'Azúcar impalpable', 'g'], ['hue', 'Huevos', 'un'], ['ore', 'Galletitas Oreo', 'paq'], ['b6', 'Caja Box de 6', 'un'],
  ['b12', 'Caja Box de 12', 'un'], ['lec', 'Leche', 'ml'], ['ddl', 'Dulce de leche', 'g']]
  .map(([id, nombre, unidad_base]) => ({ id, nombre, unidad_base, activo: true }));
const insumo = (id) => INSUMOS.find((i) => i.id === id);
const COMPRAS = [['har', 'Harina Uruguay 0000', 10, 'kg', 400, 'La Espiga'], ['har', 'Harina Uruguay 0000', 5, 'kg', 210, 'La Espiga'],
  ['man', 'Manteca', 1, 'kg', 400, 'Don Pepe'], ['hue', 'Maple de huevos', 30, 'un', 210, 'Verdulería'],
  ['azu', 'Azucar La Espiga', 1, 'kg', 47, 'La Espiga'], ['b6', 'Cajas', 5, 'un', 150, 'Envases Sur'], ['b12', 'Cajas', 3, 'un', 105, 'Envases Sur'],
  ['ore', 'GALL RELLENAS 354G', 3, 'paq', 210, 'La Espiga']]
  .map(([insumo_id, descripcion, cantidad, unidad, total, proveedor]) =>
    ({ insumo_id, descripcion, cantidad_base: cantidad * (unidad === 'kg' ? 1000 : 1), total, proveedor }));

test('reconocedor: abreviado, mal leído, lo más específico y lo ya aprendido', () => {
  const casos = {
    'HAR 0000 5K': 'har', 'HARINA CAÑUELAS 1KG': 'har', 'PAPEL MANTECA 7.5M': 'pap', 'AZUCAR IMPALPABLE 1KG': 'imp',
    'AZUCAR 1KG': 'azu', 'DULCE DE LECHE 1KG': 'ddl', 'MANTFCA 200G': 'man', 'CAJA BOX DE 12': 'b12', 'GALL OREO X3': 'ore',
    'Gall Rellenas 354g': 'ore', 'MAPLE HUEVOS': 'hue',
    'GALLETITAS DE MANTECA': '', 'ALFAJOR DULCE DE LECHE': '', 'SALSA CAJAS': '', 'REFRESCO COLA 2L': '', 1234: '',
  };
  const reconocer = reconocedor({ insumos: INSUMOS, compras: COMPRAS });
  for (const [impreso, id] of Object.entries(casos)) {
    assert.equal(reconocer(impreso), id, impreso);
  }
});

const completar = (id, producto) => completarProducto({ unidades: null, medida: null, total: null, descripcion: '', ...producto },
  insumo(id), COMPRAS);

test('completarProducto: la cantidad que dice el ticket', () => {
  assert.deepEqual(completar('har', { descripcion: 'HARINA 5K', unidades: 2, total: 400 }),
    { cantidad: 10, unidad: 'kg', total: 400, estimados: [] });
  assert.deepEqual(completar('man', { descripcion: 'MANTECA 200 G', unidades: 2, total: 170 }),
    { cantidad: 400, unidad: 'g', total: 170, estimados: [] });
  assert.equal(completar('har', { descripcion: 'HARINA', unidades: 0.5, medida: 'kg', total: 20 }).cantidad, 500);
  assert.equal(completar('lec', { descripcion: 'LECHE 1L', unidades: 3, total: 135 }).cantidad, 3);
  assert.equal(completar('hue', { descripcion: 'HUEVOS DOCENA', unidades: 1, total: 90 }).cantidad, 12);
  assert.equal(completar('ore', { descripcion: 'OREO X3', unidades: 2, total: 400 }).cantidad, 6);
  assert.equal(completar('man', { descripcion: 'MANTECA 200G', total: 240 }).cantidad, 600, 'sin unidades, por el precio de siempre');
});

test('completarProducto: lo que falta sale del historial y queda marcado', () => {
  assert.deepEqual(completar('har', { total: 205 }), { cantidad: 5, unidad: 'kg', total: 205, estimados: ['cantidad'] });
  assert.deepEqual(completar('hue', { unidades: 1, total: 215 }), { cantidad: 30, unidad: 'un', total: 215, estimados: ['cantidad'] },
    '1 UN es un maple, no un huevo');
  assert.deepEqual(completar('har', { descripcion: 'HARINA 1KG' }), { cantidad: 1, unidad: 'kg', total: 40, estimados: ['total'] });
  assert.deepEqual(completar('man', {}), { cantidad: 1, unidad: 'kg', total: 400, estimados: ['cantidad', 'total'] });
  assert.deepEqual(completar('ddl', { total: 90 }), { cantidad: null, unidad: null, total: 90, estimados: [] }, 'nunca se compró');
});

test('estimarLugar: donde se compra la mayoría', () => {
  assert.equal(estimarLugar(['man', 'har', 'azu'], COMPRAS), 'La Espiga');
  assert.equal(estimarLugar(['ddl', ''], COMPRAS), '');
});
