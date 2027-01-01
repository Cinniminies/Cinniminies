// Service worker: guarda la app en el celular para que abra sin esperar a la red y muestra los avisos push de pedidos
// nuevos (fase 2 · 2.1). Los datos no se guardan: sin conexión la app abre, pero no carga nada de la base.
//
// Cada versión se baja entera a su propia caché y recién se estrena la próxima vez que se abre la app: si se fueran
// cambiando archivos sueltos, una pantalla nueva podría pedirle a un módulo viejo algo que no tiene.

// Todo lo que forma la app. Al sumar o borrar un archivo se actualiza acá (lo controla tests/sw.test.mjs).
const ARCHIVOS = [
  './', 'app.css', 'icons/logo.svg', '../achicar-imagen.js',
  ...['app', 'catalogo', 'cifras', 'componentes', 'compra', 'config', 'db', 'desvios', 'estimacion', 'fotos', 'gestos',
    'graficos', 'historial', 'iconos', 'lectura', 'navegacion', 'push', 'recomendacion', 'redes', 'secciones', 'teclado', 'tema',
    'textos', 'ticket', 'tiempos', 'util', 'version'].map((n) => `js/${n}.js`),
  ...['catalogo', 'cierre', 'clientes', 'comprar', 'compras', 'cuenta', 'dispositivos', 'formatos', 'gastos', 'insumos', 'panel',
    'pedidos', 'plan', 'precios', 'promos', 'recomendaciones', 'redes', 'sabores', 'stock', 'tandas', 'venta', 'ventas',
    'visitas', 'web'].map((n) => `js/vistas/${n}.js`),
];
const PREFIJO = 'admin-version-';
const URLS = ARCHIVOS.map((archivo) => new URL(archivo, self.registration.scope).href);
const [INDICE] = URLS;

// supabase-js y las fuentes: sus direcciones llevan la versión, así que lo guardado no vence.
const EXTERNOS = 'admin-externos';
const SITIOS_EXTERNOS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

// En el servidor local se ven los cambios al recargar. Para probar la caché: http://app.localhost:8777/admin/
const guardaLaApp = !['localhost', '127.0.0.1'].includes(self.location.hostname);

const nombresDeVersiones = async () => (await caches.keys()).filter((nombre) => nombre.startsWith(PREFIJO)).sort();

// Las versiones bajadas enteras, de la más vieja a la más nueva (el índice se guarda al final de todo).
async function versionesCompletas() {
  const nombres = await nombresDeVersiones();
  const indices = await Promise.all(nombres.map((nombre) => caches.match(INDICE, { cacheName: nombre })));
  return nombres.filter((_, i) => indices[i]);
}

// Baja un archivo entero. Se lee apenas llega: con el cuerpo a medio leer, cada uno retiene una conexión y los últimos
// de la lista no llegan a salir nunca.
async function bajarArchivo(url) {
  const respuesta = await fetch(url, { cache: 'no-cache' });
  if (!respuesta.ok || respuesta.redirected) throw new Error(`No se pudo bajar ${url}`);
  return { url, respuesta, texto: await respuesta.clone().text() };
}

async function estaIgual({ url, texto }, version) {
  const guardado = await caches.match(url, { cacheName: version });
  return !!guardado && await guardado.text() === texto;
}

// Baja la app y, si cambió algo, la guarda como versión nueva. Devuelve si hay una para estrenar.
async function bajarVersion() {
  const bajados = await Promise.all(URLS.map(bajarArchivo));
  const ultima = (await versionesCompletas()).at(-1);
  if (ultima && (await Promise.all(bajados.map((archivo) => estaIgual(archivo, ultima)))).every(Boolean)) return false;
  const cache = await caches.open(PREFIJO + Date.now());
  const guardar = ({ url, respuesta }) => cache.put(url, respuesta);
  const [indice, ...resto] = bajados;
  await Promise.all(resto.map(guardar));
  await guardar(indice);
  return !!ultima;
}

// De a una por vez. Si falla (sin señal), se sigue con la guardada y se vuelve a intentar la próxima.
let buscando = null;
function buscarVersion() {
  if (!guardaLaApp) return Promise.resolve();
  buscando ??= (async () => {
    try {
      if (!await bajarVersion()) return;
      for (const ventana of await self.clients.matchAll({ type: 'window' })) ventana.postMessage('version-nueva');
    } catch { /* sigue la versión guardada */ } finally {
      buscando = null;
    }
  })();
  return buscando;
}

// La versión de la app abierta: sigue con la que abrió aunque ya haya otra bajada. Se recuerda para no buscarla en cada
// archivo; si el navegador reinició el service worker, es la más vieja que queda.
let enUso = null;

// Al abrir la app se estrena la última versión completa y se borran las anteriores.
async function abrirApp(pedido) {
  const ultima = (await versionesCompletas()).at(-1);
  if (!ultima) return fetch(pedido);
  enUso = ultima;
  const anteriores = (await nombresDeVersiones()).filter((nombre) => nombre < ultima);
  await Promise.all(anteriores.map((nombre) => caches.delete(nombre)));
  return caches.match(INDICE, { cacheName: ultima });
}

async function archivoDeLaApp(pedido) {
  enUso ??= (await versionesCompletas())[0];
  return (enUso && await caches.match(pedido, { cacheName: enUso, ignoreSearch: true })) || fetch(pedido);
}

async function archivoExterno(pedido) {
  const cache = await caches.open(EXTERNOS);
  const guardado = await cache.match(pedido, { ignoreVary: true });
  if (guardado) return guardado;
  const respuesta = await fetch(pedido);
  if (respuesta.ok) await cache.put(pedido, respuesta.clone());
  return respuesta;
}

const esperar = (ms) => new Promise((listo) => { setTimeout(listo, ms); });

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(buscarVersion());
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => { if (e.data === 'buscar-version') e.waitUntil(buscarVersion()); });

// Lo que no es de la app (Supabase, fotos, api/) sigue derecho a la red.
self.addEventListener('fetch', (e) => {
  if (!guardaLaApp || e.request.method !== 'GET') return;
  const { origin, pathname, hostname } = new URL(e.request.url);
  const url = origin + pathname;
  if (e.request.mode === 'navigate') {
    if (url !== INDICE) return;
    e.respondWith(abrirApp(e.request));
    // Después de que la pantalla haya pedido sus datos, para no competir con ella por la señal.
    e.waitUntil(esperar(3000).then(buscarVersion));
  } else if (URLS.includes(url)) {
    e.respondWith(archivoDeLaApp(e.request));
  } else if (SITIOS_EXTERNOS.includes(hostname)) {
    e.respondWith(archivoExterno(e.request));
  }
});

// El aviso lo arma api/_lib/push.js: { titulo, cuerpo, url, tag }.
self.addEventListener('push', (e) => {
  let aviso = {};
  try { aviso = e.data ? e.data.json() : {}; } catch { aviso = { cuerpo: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(aviso.titulo || 'Cinniminies', {
    body: aviso.cuerpo || 'Hay novedades en Pedidos web',
    icon: 'icons/icono-192.png',
    tag: aviso.tag,
    data: { url: aviso.url || '/admin/#/pedidos' },
  }));
});

// Al tocar el aviso: si la app ya está abierta, la trae al frente en Pedidos web; si no, la abre.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/admin/#/pedidos', self.location.origin).href;
  e.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = abiertas.find((c) => c.url.startsWith(self.registration.scope));
    if (app) {
      await app.focus();
      return app.navigate(url).catch(() => {});
    }
    return self.clients.openWindow(url);
  })());
});
