import { h, vaciar, animar } from './util.js';
import { icono } from './iconos.js';
import { textoPanel } from './textos.js';
import { SECCIONES, EN_LA_BARRA, MAS_USADAS, PRODUCCION, lugarEnProduccion } from './secciones.js';
import { arrastrar, topeMasCercano, vecinoAlDeslizar } from './gestos.js';

// Navegación. En el celular, una barra flotante con Inicio, + Venta y Más: "Más" abre un panel con las secciones más usadas
// y, si se sigue subiendo, todas las demás. En pantallas grandes la misma barra es el menú lateral con todo a la vista.

const LATERAL = window.matchMedia('(min-width: 900px)');
const esLateral = () => LATERAL.matches;

const vista = document.getElementById('vista');
const tabs = document.getElementById('tabs');

// Posiciones del panel: cerrado, con las más usadas o con todas.
const CERRADO = 0;
const USADAS = 1;
const TODAS = 2;
const AIRE = 32; // px entre el panel, la barra de arriba y la de abajo
let posicion = CERRADO;
let topes = [0, 0, 0]; // alto del panel en cada posición

const enlace = ([ruta, texto, ico], clase, { conIcono = true } = {}) => h('a',
  { href: `#/${ruta}`, 'data-ruta': ruta, class: clase },
  conIcono ? h('span', { class: 'ico' }, icono(ico)) : null, h('span', { class: 'tab-texto' }, texto));

// Las secciones con el título de su grupo adelante de la primera de cada uno.
function agrupadas(secciones, { claseTitulo, dibujar }) {
  return secciones.flatMap((seccion, i) => {
    const grupo = seccion[3];
    const empieza = grupo && grupo !== secciones[i - 1]?.[3];
    return [empieza ? h('p', { class: claseTitulo }, grupo) : null, dibujar(seccion)];
  });
}

const claseEnBarra = (ruta) => (ruta === 'venta' ? 'tab-principal' : EN_LA_BARRA.includes(ruta) ? null : 'solo-lateral');
const mas = h('button',
  { class: 'tab-mas solo-celular', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'panel-secciones' },
  h('span', { class: 'ico' }, icono('menu')), h('span', { class: 'tab-texto' }, 'Más'));
vaciar(tabs, agrupadas(SECCIONES, {
  claseTitulo: 'tabs-grupo solo-lateral', dibujar: (seccion) => enlace(seccion, claseEnBarra(seccion[0])),
}), mas);

const usadas = h('div', { class: 'panel-usadas' },
  MAS_USADAS.map((ruta) => enlace(SECCIONES.find(([r]) => r === ruta), 'panel-usada')));
const verTodas = h('button', { class: 'panel-ver', type: 'button' }, h('span'), icono('derecha', 'icono chev'));
const cabeza = h('div', {}, h('div', { class: 'panel-manija' }), usadas, verTodas);
const demas = h('div', { class: 'panel-demas' }, agrupadas(
  SECCIONES.filter(([ruta]) => !EN_LA_BARRA.includes(ruta) && !MAS_USADAS.includes(ruta)),
  { claseTitulo: 'panel-grupo', dibujar: (seccion) => enlace(seccion, 'panel-demas-link', { conIcono: false }) },
));
const panel = h('nav', { class: 'panel-secciones', id: 'panel-secciones', 'aria-label': 'Más secciones', tabindex: '-1' },
  cabeza, demas);
const velo = h('div', { class: 'panel-velo' });
tabs.before(velo, panel);

// ---------------------------------------------------------------- panel

function rotularVerTodas() {
  verTodas.firstChild.textContent = posicion === TODAS
    ? textoPanel('panel.menu.menos', 'Ver menos') : textoPanel('panel.menu.todas', 'Todas las secciones');
}

function medirPanel() {
  rotularVerTodas(); // los textos del panel llegan de la base después de cargar este módulo
  const alto = cabeza.offsetHeight;
  // offsetTop: el lugar de la barra sin contar lo que la sube el teclado, que se cierra al abrir el panel.
  const lugar = tabs.offsetTop - document.querySelector('.barra').getBoundingClientRect().bottom;
  const entero = demas.scrollHeight;
  const altoDemas = Math.min(entero, lugar - alto - AIRE);
  demas.classList.toggle('con-scroll', entero > altoDemas);
  topes = [0, alto, alto + altoDemas];
}

// Lo deja abierto hasta `avance` px: primero aparecen las más usadas y después se estira con las demás.
function abrirHasta(avance) {
  panel.style.setProperty('--abierto', Math.min(1, Math.max(0, avance / topes[USADAS])));
  panel.style.setProperty('--alto-demas', `${Math.min(topes[TODAS], Math.max(topes[USADAS], avance)) - topes[USADAS]}px`);
}

function ponerPanel(nueva) {
  const estabaAbierto = posicion !== CERRADO;
  posicion = nueva;
  const abierto = posicion !== CERRADO;
  panel.classList.remove('con-dedo');
  panel.classList.toggle('abierto', abierto);
  velo.classList.toggle('abierto', abierto);
  abrirHasta(topes[posicion]);
  mas.setAttribute('aria-expanded', abierto);
  verTodas.setAttribute('aria-expanded', posicion === TODAS);
  rotularVerTodas();
  demas.inert = posicion !== TODAS;
  if (abierto) tabs.classList.remove('chica');
  if (abierto === estabaAbierto) return;
  vista.inert = abierto;
  if (abierto) panel.focus({ preventScroll: true });
  else if (panel.contains(document.activeElement)) mas.focus({ preventScroll: true });
}

export function cerrarPanel() {
  if (posicion !== CERRADO) ponerPanel(CERRADO);
}

mas.onclick = () => {
  if (posicion !== CERRADO) return cerrarPanel();
  medirPanel();
  ponerPanel(USADAS);
};
verTodas.onclick = () => ponerPanel(posicion === TODAS ? USADAS : TODAS);
velo.onclick = cerrarPanel;
// Tocar la sección en la que ya se está no cambia la dirección: el panel se cierra igual.
panel.addEventListener('click', (e) => { if (e.target.closest('a')) cerrarPanel(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarPanel(); });
LATERAL.addEventListener('change', cerrarPanel);
// Si cambia el alto de la página con el panel abierto (se giró el celular o se cerró el teclado), se vuelve a medir.
window.addEventListener('resize', () => {
  if (posicion === CERRADO) return;
  medirPanel();
  ponerPanel(posicion);
});

// Deslizar para arriba desde la barra abre el panel y lo estira; para abajo, lo achica y lo cierra. Con el teclado abierto no:
// el panel quedaría atrás.
const arrastrePanel = {
  empieza: ({ target }) => !esLateral() && !document.body.classList.contains('con-teclado') && !target.closest('.con-scroll'),
  mueve: (corrido) => {
    if (!panel.classList.contains('abierto')) medirPanel();
    panel.classList.add('abierto', 'con-dedo');
    abrirHasta(topes[posicion] - corrido);
  },
  suelta: (corrido, velocidad) => ponerPanel(topeMasCercano(topes[posicion] - corrido, -velocidad, topes)),
};
arrastrar(tabs, 'y', arrastrePanel);
arrastrar(panel, 'y', arrastrePanel);

// ---------------------------------------------------------------- deslizar entre las pestañas de Producción

const BORDE = 24; // px de cada costado: ahí el gesto es del celular (volver)
arrastrar(vista, 'x', {
  empieza: ({ target, clientX }) => !esLateral() && lugarEnProduccion(location.hash) >= 0
    && clientX > BORDE && clientX < innerWidth - BORDE && !target.closest('input, select, textarea, svg'),
  mueve: (corrido) => {
    const hayVecino = PRODUCCION[lugarEnProduccion(location.hash) - Math.sign(corrido)];
    vista.firstElementChild.style.translate = `${corrido * (hayVecino ? 0.4 : 0.12)}px`;
  },
  suelta: (corrido, velocidad) => {
    const pantalla = vista.firstElementChild;
    animar(pantalla, [{ translate: pantalla.style.translate }, { translate: '0px' }]);
    pantalla.style.translate = '';
    const vecino = vecinoAlDeslizar(lugarEnProduccion(location.hash),
      { corrido, velocidad, ancho: innerWidth, cantidad: PRODUCCION.length });
    if (vecino !== null) location.hash = `#/${PRODUCCION[vecino][0]}`;
  },
});

// ---------------------------------------------------------------- barra

// Marca dónde se está. En el celular, lo que no está en la barra se marca en "Más".
export function marcarSeccion(actual) {
  for (const a of document.querySelectorAll('#tabs a, #panel-secciones a')) {
    const es = a.dataset.ruta === actual;
    a.classList.toggle('activo', es);
    if (es) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  mas.classList.toggle('activo', !EN_LA_BARRA.includes(actual));
  tabs.classList.remove('chica');
}

// Al bajar se achica para dejar ver más; al subir un poco, vuelve.
let alturaAnterior = 0;
window.addEventListener('scroll', () => {
  const altura = Math.max(0, window.scrollY);
  if (Math.abs(altura - alturaAnterior) < 8) return;
  tabs.classList.toggle('chica', altura > alturaAnterior && altura > 60);
  alturaAnterior = altura;
}, { passive: true });
