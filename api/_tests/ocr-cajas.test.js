// Pruebas de ocr-cajas.js (de la salida de los modelos a renglones de texto): node --test api/_tests/*.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cajasDeTexto, descifrar, renglones } = require('../_lib/ocr-cajas.js');

test('cajasDeTexto: encuentra cada texto, agrandado, y descarta manchas', () => {
  const [ancho, alto] = [100, 60];
  const mapa = new Float32Array(ancho * alto);
  const pintar = (x0, x1, y0, y1, valor) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) mapa[y * ancho + x] = valor;
  };
  pintar(10, 50, 10, 16, 0.9);
  pintar(10, 50, 40, 46, 0.4); // poco seguro
  pintar(80, 81, 10, 11, 0.9); // una mota
  const [caja, ...otras] = cajasDeTexto(mapa, ancho, alto);
  assert.equal(otras.length, 0);
  assert.deepEqual([caja.x, caja.y, caja.angulo].map(Math.round), [30, 13, 0]);
  assert.ok(caja.ancho > 40 && caja.alto > 6);
});

test('descifrar: junta repetidas, respeta las dobles y pone espacios', () => {
  const letras = ['a', 'l'];
  const pasos = [1, 1, 2, 0, 2, 3, 1]; // a a l _ l (espacio) a
  const datos = pasos.flatMap((clase) => [0, 1, 2, 3].map((c) => (c === clase ? 0.9 : 0)));
  const { texto, confianza } = descifrar(datos, pasos.length, 4, letras);
  assert.equal(texto, 'all a');
  assert.ok(Math.abs(confianza - 0.9) < 1e-6);
});

test('renglones: en un papel inclinado, cada monto va con su producto', () => {
  const angulo = 0.1;
  const caja = (x, renglon, texto) => ({ x, y: renglon * 30 + x * Math.tan(angulo), ancho: 100, alto: 24, angulo, texto });
  assert.deepEqual(renglones([caja(400, 1, '45,00'), caja(60, 2, 'TOTAL'), caja(60, 1, 'LECHE'), caja(400, 2, '45,00')]),
    ['LECHE 45,00', 'TOTAL 45,00']);
});
