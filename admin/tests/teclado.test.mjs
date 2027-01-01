import test from 'node:test';
import assert from 'node:assert/strict';
import { subidaSobreTeclado } from '../js/teclado.js';

const pagina = (alto, altoLibre = 844) => ({ alto, altoLibre });
const visor = (cambios) => ({ height: 844, offsetTop: 0, scale: 1, ...cambios });

test('subidaSobreTeclado: sube lo que tapa el teclado', () => {
  assert.equal(subidaSobreTeclado(pagina(844), visor({ height: 508 })), 336);
});

test('subidaSobreTeclado: al scrollear descuenta lo corrido, también en el rebote de las puntas', () => {
  assert.equal(subidaSobreTeclado(pagina(844), visor({ height: 508, offsetTop: 100 })), 236);
  assert.equal(subidaSobreTeclado(pagina(844), visor({ height: 508, offsetTop: 360 })), -24);
  assert.equal(subidaSobreTeclado(pagina(844), visor({ height: 508, offsetTop: -30 })), 366);
});

test('subidaSobreTeclado: null si no hay teclado, con zoom o en la compu', () => {
  assert.equal(subidaSobreTeclado(pagina(844), visor()), null);
  assert.equal(subidaSobreTeclado(pagina(780), visor({ height: 780 })), null); // apareció la barra del navegador
  assert.equal(subidaSobreTeclado(pagina(844), visor({ height: 820, offsetTop: 24 })), null); // el corrimiento que deja iOS 26
  assert.equal(subidaSobreTeclado(pagina(844), visor({ height: 422, scale: 2 })), null);
  assert.equal(subidaSobreTeclado(pagina(0, 0), visor()), null);
});

test('subidaSobreTeclado: si el navegador ya achicó la página, está abierto y no hay nada que subir', () => {
  assert.equal(subidaSobreTeclado(pagina(508), visor({ height: 508 })), 0);
});
