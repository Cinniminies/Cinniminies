// Pruebas del service worker de /admin, con la caché y la red simuladas. Correr con: node --test admin/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const ADMIN = new URL('../', import.meta.url);
const SCOPE = 'https://app.test/admin/';

// Carga sw.js con `red(url)` → texto (o un error) y devuelve sus funciones, las guardadas y los mensajes a la app.
function cargarSW(red) {
  const guardadas = new Map();
  const mensajes = [];
  const urlDe = (pedido) => pedido.url ?? pedido;
  const abrir = (nombre) => {
    if (!guardadas.has(nombre)) guardadas.set(nombre, new Map());
    const guardado = guardadas.get(nombre);
    return { put: async (pedido, r) => { guardado.set(urlDe(pedido), await r.text()); } };
  };
  let reloj = 1000;
  const contexto = vm.createContext({
    URL,
    Date: { now: () => ++reloj },
    fetch: async (pedido) => new Response(await red(urlDe(pedido))),
    caches: {
      open: async (nombre) => abrir(nombre),
      keys: async () => [...guardadas.keys()],
      delete: async (nombre) => guardadas.delete(nombre),
      match: async (pedido, { cacheName }) => {
        const texto = guardadas.get(cacheName)?.get(urlDe(pedido));
        return texto === undefined ? undefined : new Response(texto);
      },
    },
    self: {
      registration: { scope: SCOPE },
      location: { hostname: 'app.test' },
      addEventListener() {},
      clients: { matchAll: async () => [{ postMessage: (m) => mensajes.push(m) }] },
    },
  });
  const codigo = readFileSync(new URL('sw.js', ADMIN), 'utf8');
  const sw = vm.runInContext(`${codigo}; ({ ARCHIVOS, buscarVersion, abrirApp, archivoDeLaApp, versionesCompletas })`, contexto);
  return { ...sw, mensajes };
}

test('ARCHIVOS tiene todos los módulos de js/ y ninguno que no exista', () => {
  const { ARCHIVOS } = cargarSW(() => '');
  const enDisco = readdirSync(new URL('js/', ADMIN), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`);
  assert.deepEqual([...ARCHIVOS].filter((a) => a.startsWith('js/')).sort(), enDisco.sort());
  for (const archivo of ARCHIVOS) readFileSync(new URL(archivo === './' ? 'index.html' : archivo, ADMIN));
});

test('una versión nueva se avisa y recién se usa al volver a abrir', async () => {
  let version = 'v1';
  const sw = cargarSW((url) => `${version} ${url}`);
  const leer = async () => (await (await sw.archivoDeLaApp(`${SCOPE}js/app.js`)).text()).slice(0, 2);
  await sw.buscarVersion();
  assert.deepEqual(sw.mensajes, [], 'la primera vez no hay nada que avisar');

  version = 'v2';
  await sw.buscarVersion();
  assert.deepEqual(sw.mensajes, ['version-nueva']);
  assert.equal(await leer(), 'v1', 'la app abierta sigue con la suya');

  assert.match(await (await sw.abrirApp(SCOPE)).text(), /^v2/);
  assert.equal(await leer(), 'v2');
  assert.equal((await sw.versionesCompletas()).length, 1, 'la anterior se borra');
});

test('sin cambios no se guarda otra versión ni se avisa', async () => {
  const sw = cargarSW((url) => url);
  await sw.buscarVersion();
  await sw.buscarVersion();
  assert.equal((await sw.versionesCompletas()).length, 1);
  assert.deepEqual(sw.mensajes, []);
});

test('si falla un archivo, no queda una versión a medias', async () => {
  let cortada = false;
  const sw = cargarSW((url) => {
    if (cortada && url.endsWith('util.js')) throw new Error('sin señal');
    return `${cortada} ${url}`;
  });
  await sw.buscarVersion();
  cortada = true;
  await sw.buscarVersion();
  assert.equal((await sw.versionesCompletas()).length, 1);
  assert.match(await (await sw.abrirApp(SCOPE)).text(), /^false/);
});
