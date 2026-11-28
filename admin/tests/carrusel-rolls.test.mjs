// Pruebas del carrusel de rolls en 3D de la web pública (carrusel-rolls.js y rolls-3d.js).
// Correr con: node --test admin/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import '../../carrusel-rolls.js';
import '../../rolls-3d.js';

const { medidas, ubicar, seguir, girarAlPasar, girarConLaFila } = globalThis.carruselRolls;
const { leerGlb } = globalThis.rolls3d;

test('la separación y el tamaño cambian entre compu, tablet y teléfono', () => {
  const compu = medidas(1440, 900);
  assert.equal(compu.tipo, 'compu');
  assert.ok(Math.abs(compu.separacion - 360 * 0.92) < 1e-9);
  assert.equal(medidas(800, 900).tipo, 'tablet');
  const telefono = medidas(390, 844);
  assert.equal(telefono.tipo, 'telefono');
  assert.equal(telefono.desenfoqueMax, 0);
  // El lado nunca pasa el 72 % del alto de la pantalla.
  assert.ok(medidas(1440, 200).lado <= 200 * 0.72 + 1e-9);
});

test('la vuelta es infinita: correr el carrusel una vuelta entera deja todo igual', () => {
  const m = medidas(1440, 900);
  const vuelta = m.separacion * 8;
  for (let i = 0; i < 8; i++) {
    const a = ubicar(i, 123, 8, m, 1440), b = ubicar(i, 123 + vuelta, 8, m, 1440), c = ubicar(i, 123 - 3 * vuelta, 8, m, 1440);
    assert.ok(Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.x - c.x) < 1e-6, `roll ${i}`);
  }
});

test('el primer roll arranca en el centro, grande y sin desenfoque', () => {
  const m = medidas(1440, 900);
  const centro = ubicar(0, 0, 8, m, 1440);
  assert.ok(Math.abs(centro.x - 720) < 1e-6);
  assert.ok(Math.abs(centro.escala - 1.35) < 1e-9);
  assert.ok(centro.desenfoque < 1e-9);
  const costado = ubicar(1, 0, 8, m, 1440);
  assert.ok(costado.escala < centro.escala && costado.desenfoque > 0 && costado.brillo < centro.brillo);
});

test('siempre hay rolls cubriendo la pantalla de punta a punta', () => {
  for (const [ancho, alto] of [[1440, 900], [800, 1000], [390, 844]]) {
    const m = medidas(ancho, alto);
    for (let corrimiento = 0; corrimiento < m.separacion * 8; corrimiento += 37) {
      const xs = Array.from({ length: 8 }, (_, i) => ubicar(i, corrimiento, 8, m, ancho).x);
      assert.ok(Math.min(...xs) < 0 && Math.max(...xs) > ancho, `${ancho}px, corrido ${corrimiento}`);
    }
  }
});

test('seguir se acerca sin pasarse, y más rápido arrastrando', () => {
  const suelto = seguir(0, 100, 1 / 60, false), arrastrando = seguir(0, 100, 1 / 60, true);
  assert.ok(suelto > 0 && suelto < arrastrando && arrastrando < 100);
});

test('el giro al pasar el mouse arranca y termina quieto', () => {
  assert.equal(girarAlPasar(0), 0);
  assert.equal(girarAlPasar(0.5), 0.5);
  assert.equal(girarAlPasar(1), 1);
  assert.ok(girarAlPasar(0.05) < 0.001 && girarAlPasar(0.95) > 0.999);
});

test('en el celular cada roll da media vuelta por cada lugar que corre la fila, para el lado del dedo', () => {
  const m = medidas(390, 844);
  assert.equal(girarConLaFila(0, m), 0);
  assert.ok(Math.abs(girarConLaFila(m.separacion, m) - Math.PI) < 1e-9);
  assert.ok(girarConLaFila(-m.separacion, m) < 0);
});

test('cada .glb de rolls-3d/ trae un roll entero, apoyado en el piso, de 2 de ancho y con su textura', () => {
  const carpeta = new URL('../../rolls-3d/', import.meta.url);
  const modelos = readdirSync(carpeta).filter(nombre => nombre.endsWith('.glb'));
  assert.ok(modelos.length >= 4, 'están los cuatro sabores');
  for (const sabor of modelos) {
    const archivo = readFileSync(new URL(sabor, carpeta));
    const malla = leerGlb(archivo.buffer.slice(archivo.byteOffset, archivo.byteOffset + archivo.byteLength));
    const vertices = malla.posiciones.length / 3;
    assert.equal(malla.normales.length, malla.posiciones.length, sabor);
    assert.equal(malla.uvs.length, vertices * 2, sabor);
    assert.ok(malla.indices.length % 3 === 0 && malla.indices.every(i => i < vertices), `${sabor}: índices`);
    assert.ok(malla.posiciones.every(Number.isFinite), `${sabor}: números finitos`);
    const eje = (k) => malla.posiciones.filter((_, i) => i % 3 === k);
    assert.ok(Math.abs(Math.min(...eje(1))) < 0.01, `${sabor}: apoya en y = 0`);
    // El 95 % de los puntos queda a 1 del eje o menos; algún pico puede pasarse un poco.
    const zs = eje(2);
    const radios = eje(0).map((x, i) => Math.hypot(x, zs[i])).sort((a, b) => a - b);
    assert.ok(Math.abs(radios[Math.floor(radios.length * 0.95)] - 1) < 0.02, `${sabor}: radio`);
    assert.ok(radios.at(-1) < 1.4, `${sabor}: sin picos sueltos`);
    assert.equal(malla.imagen.tipo, 'image/jpeg');
    assert.deepEqual([...malla.imagen.bytes.slice(0, 2)], [0xff, 0xd8], `${sabor}: la textura es un JPG`);
  }
});

test('leerGlb rechaza lo que no es un .glb', () => {
  assert.throws(() => leerGlb(new TextEncoder().encode('no soy un modelo 3D, soy un texto').buffer), /No es un archivo .glb/);
});
