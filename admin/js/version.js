// Versión de la app guardada en el celular (sw.js): registra el service worker, le pide que busque una nueva al
// volver a la app y avisa cuando ya la bajó.
import { toast } from './util.js';
import { textoPanel } from './textos.js';

// En el iPhone la app puede quedar días abierta en segundo plano, sin volver a cargar.
const ENTRE_BUSQUEDAS = 10 * 60 * 1000;
let ultimaBusqueda = Date.now();

function buscarAlVolver() {
  if (document.hidden || Date.now() - ultimaBusqueda < ENTRE_BUSQUEDAS) return;
  ultimaBusqueda = Date.now();
  navigator.serviceWorker.controller?.postMessage('buscar-version');
}

export function cuidarVersion() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data !== 'version-nueva') return;
    // No se recarga sola: podría haber una venta a medio cargar.
    toast(textoPanel('panel.version_nueva', 'Hay una versión nueva de la app'),
      { accion: { texto: 'Actualizar', fn: () => location.reload() }, ms: 15000 });
  });
  document.addEventListener('visibilitychange', buscarAlVolver);
}
