import test from 'node:test';
import assert from 'node:assert/strict';
import { topeMasCercano, vecinoAlDeslizar } from '../js/gestos.js';
import { SECCIONES, EN_LA_BARRA, MAS_USADAS, lugarEnProduccion } from '../js/secciones.js';

test('topeMasCercano: queda en el más cercano y un tirón rápido lo lleva más lejos', () => {
  const topes = [0, 200, 600];
  assert.equal(topeMasCercano(60, 0, topes), 0);
  assert.equal(topeMasCercano(130, 0, topes), 1);
  assert.equal(topeMasCercano(60, 0.8, topes), 1, 'tirón corto para arriba: abre');
  assert.equal(topeMasCercano(190, -1, topes), 0, 'tirón corto para abajo: cierra');
  assert.equal(topeMasCercano(450, 0, topes), 2);
});

test('vecinoAlDeslizar: izquierda trae la siguiente, derecha la anterior, y en las puntas no pasa nada', () => {
  const deslizar = (lugar, corrido, velocidad = 0) => vecinoAlDeslizar(lugar, { corrido, velocidad, ancho: 390, cantidad: 5 });
  assert.equal(deslizar(1, -160), 2);
  assert.equal(deslizar(1, 160), 0);
  assert.equal(deslizar(1, -60), null, 'corto y lento');
  assert.equal(deslizar(1, -60, -0.6), 2, 'corto y rápido');
  assert.equal(deslizar(1, -60, 1), null, 'se arrepintió');
  assert.equal(deslizar(0, 200), null);
  assert.equal(deslizar(4, -200), null);
});

test('secciones: todo lo destacado existe, sin repetirse', () => {
  const rutas = SECCIONES.map(([ruta]) => ruta);
  const destacadas = [...EN_LA_BARRA, ...MAS_USADAS];
  assert.equal(new Set(rutas).size, rutas.length);
  assert.equal(new Set(destacadas).size, destacadas.length);
  for (const ruta of destacadas) assert.ok(rutas.includes(ruta), ruta);
  assert.equal(lugarEnProduccion('#/stock'), 2);
  assert.equal(lugarEnProduccion('#/stock/conteo'), -1);
});
