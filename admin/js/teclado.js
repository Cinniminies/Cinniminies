import { debounce, leerMovimiento, sinMovimiento } from './util.js';

// La barra flotante se apoya en el teclado del celular. Hay navegadores que achican la página (interactive-widget en
// index.html) y otros en los que el teclado la tapa: ahí se mide cuánto tapa y la barra sube eso.

const MINIMO_TAPADO = 40; // px: lo que tapa menos que esto es una barra del navegador, no el teclado
const MINIMO_ACHICADO = 120; // px: las barras del navegador, al aparecer, también achican la página, pero menos
const AIRE = 12; // px entre el campo y la barra

const editable = (el) => el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select, [contenteditable]');

// Cuántos px sube la barra para quedar sobre el teclado, o null si no está abierto. `alto`: el de la página que se usa para las
// piezas fijas; `altoLibre`: el que tiene sin teclado; `visor`: lo que queda a la vista (visualViewport), que al scrollear se
// corre adentro de ese alto y en el rebote de las puntas se pasa: se lo sigue igual, para que la barra no se despegue.
export function subidaSobreTeclado({ alto, altoLibre }, { height, offsetTop, scale }) {
  const tapado = alto - height;
  const abierto = tapado >= MINIMO_TAPADO || altoLibre - alto >= MINIMO_ACHICADO;
  if (scale > 1.01 || !abierto) return null; // con zoom, lo que falta a la vista no es el teclado
  return Math.round(tapado - offsetTop);
}

// iOS 26 (app instalada y Safari): al cerrar el teclado la barra de abajo a veces queda flotando a mitad
// de pantalla hasta que se scrollea. Pasa sobre todo en páginas largas que se scrollearon con el teclado
// abierto (Conteo): ahí el navegador ya informa las medidas bien, así que no se puede detectar y se cura
// siempre. Ocultar y mostrar la página en el mismo cuadro (no se llega a ver) lo obliga a volver a medir,
// y mover el scroll un píxel y volver es lo mismo que la destraba al scrollear a mano.
function curarVisor() {
  if (editable(document.activeElement)) return; // pasó a otro campo: el teclado sigue abierto
  const y = window.scrollY;
  document.body.style.display = 'none';
  void document.body.offsetHeight;
  document.body.style.display = '';
  window.scrollTo(0, y > 0 ? y - 1 : y + 1);
  requestAnimationFrame(() => window.scrollTo(0, y));
}

// Mantiene la barra sobre el teclado mientras se escribe. `barra`: la flotante; `pantalla`: una pieza fija que ocupa toda la
// página (sin alto en la compu, donde no hay nada que subir).
export function cuidarTeclado(barra, pantalla) {
  const visor = window.visualViewport;
  if (!visor) return;
  const { body } = document;
  const encabezado = document.querySelector('.barra');
  const llegada = leerMovimiento().duraciones.lenta + 50; // ms: cuando la barra ya subió o bajó
  let libre = { ancho: 0, alto: 0 }; // la página sin teclado: la más alta que se vio con este ancho
  let pedido = null;
  let animaHasta = 0;

  function medirPagina() {
    const { offsetWidth: ancho, offsetHeight: alto } = pantalla;
    if (ancho !== libre.ancho || alto > libre.alto) libre = { ancho, alto };
    return { alto, altoLibre: libre.alto };
  }

  function acomodar() {
    pedido = null;
    const pagina = medirPagina();
    const subida = editable(document.activeElement) ? subidaSobreTeclado(pagina, visor) : null;
    // Al abrirse o cerrarse el teclado la barra lo acompaña; al scrollear lo sigue sin demora, para que no se la vea flotar.
    body.classList.toggle('teclado-quieto', performance.now() > animaHasta);
    body.classList.toggle('con-teclado', subida !== null);
    if (subida !== null) body.style.setProperty('--teclado', `${subida}px`);
  }
  const pedirAcomodar = () => { pedido ??= requestAnimationFrame(acomodar); };
  const seguirScroll = () => { if (body.classList.contains('con-teclado')) pedirAcomodar(); };

  // El navegador deja el campo justo arriba del teclado, donde ahora está la barra: se corre lo que haga falta para verlo.
  const destaparCampo = debounce(() => {
    const campo = document.activeElement;
    if (!editable(campo) || !pantalla.offsetHeight) return;
    const { top, bottom } = campo.getBoundingClientRect();
    const tapado = bottom + AIRE - barra.getBoundingClientRect().top;
    // Un texto más alto que el lugar que queda se ve desde su comienzo.
    const hastaElBorde = top - AIRE - encabezado.getBoundingClientRect().bottom;
    const corrimiento = Math.min(tapado, hastaElBorde);
    if (corrimiento > 0) window.scrollBy({ top: corrimiento, behavior: sinMovimiento() ? 'instant' : 'smooth' });
  }, llegada);

  const acompanar = () => {
    animaHasta = performance.now() + llegada;
    pedirAcomodar();
    destaparCampo();
  };

  visor.addEventListener('resize', acompanar);
  visor.addEventListener('scroll', seguirScroll);
  window.addEventListener('scroll', seguirScroll, { passive: true });
  document.addEventListener('focusin', (e) => { if (editable(e.target)) acompanar(); });
  document.addEventListener('focusout', (e) => {
    if (!editable(e.target)) return;
    acompanar();
    // Se cura cuando la barra ya bajó (ocultar la página le cortaría el movimiento) y, por las dudas, al segundo: el teclado
    // tarda distinto en cerrarse.
    setTimeout(curarVisor, llegada);
    setTimeout(curarVisor, 1000);
  });
}
