import { sb, q } from './db.js';
import { h, vaciar, campo, toast, conBoton, animar, debounce } from './util.js';
import { icono } from './iconos.js';
import { cargarTextosPanel, textoPanel } from './textos.js';

// Rutas: '#/ventas/:id' → { id }. Cada vista exporta `mostrar(contenedor, params)`.
// [título, módulo, pestaña que se marca, a dónde vuelve "←" (null = es una pantalla principal)]
const RUTAS = {
  panel: ['Inicio', () => import('./vistas/panel.js'), 'panel', null],
  venta: ['Nueva venta', () => import('./vistas/venta.js'), 'venta', null],
  ventas: ['Ventas', () => import('./vistas/ventas.js'), 'ventas', null],
  tandas: ['Producción', () => import('./vistas/tandas.js'), 'produccion', null],
  stock: ['Producción', () => import('./vistas/stock.js'), 'produccion', null],
  compras: ['Producción', () => import('./vistas/compras.js'), 'produccion', null],
  comprar: ['Producción', () => import('./vistas/comprar.js'), 'produccion', null],
  plan: ['Producción', () => import('./vistas/plan.js'), 'produccion', null],
  mas: ['Más', () => import('./vistas/mas.js'), 'mas', null],
  dispositivos: ['Dispositivos', () => import('./vistas/dispositivos.js'), 'mas', '#/mas'],
  web: ['Textos e imágenes de la web', () => import('./vistas/web.js'), 'mas', '#/mas'],
  pedidos: ['Pedidos web', () => import('./vistas/pedidos.js'), 'mas', '#/mas'],
  cierre: ['Cierre de mes', () => import('./vistas/cierre.js'), 'mas', '#/mas'],
  recomendaciones: ['Recomendaciones', () => import('./vistas/recomendaciones.js'), 'mas', '#/mas'],
  promos: ['Promociones', () => import('./vistas/promos.js'), 'mas', '#/mas'],
  gastos: ['Gastos e ingresos', () => import('./vistas/gastos.js'), 'mas', '#/mas'],
  clientes: ['Clientes', () => import('./vistas/clientes.js'), 'mas', '#/mas'],
  catalogo: ['Costos y márgenes', () => import('./vistas/catalogo.js'), 'mas', '#/mas'],
  sabores: ['Sabores', () => import('./vistas/sabores.js'), 'mas', '#/mas'],
  insumos: ['Insumos', () => import('./vistas/insumos.js'), 'mas', '#/mas'],
  formatos: ['Formatos', () => import('./vistas/formatos.js'), 'mas', '#/mas'],
  precios: ['Precios', () => import('./vistas/precios.js'), 'mas', '#/mas'],
  redes: ['Redes', () => import('./vistas/redes.js'), 'mas', '#/mas'],
  visitas: ['Visitas a la web', () => import('./vistas/visitas.js'), 'mas', '#/mas'],
};
// Subpantallas: a dónde vuelve "←" desde una ficha o un formulario.
function volverDe(ruta, id, accion) {
  if (ruta === 'ventas' && id && accion === 'editar') return [`#/ventas/${id}`, 'Editar venta'];
  if (ruta === 'ventas' && id) return ['#/ventas', 'Venta'];
  if (ruta === 'stock' && id === 'conteo') return ['#/stock', 'Cargar conteo'];
  if (ruta === 'stock' && id === 'desvios') return ['#/stock', 'Desvíos'];
  if (ruta === 'stock' && id === 'perdida') return ['#/stock', 'Registrar pérdida'];
  const nuevo = { sabores: 'Nuevo sabor', insumos: 'Nuevo insumo', formatos: 'Nuevo formato' };
  if (id && ['clientes', 'sabores', 'insumos', 'formatos'].includes(ruta)) {
    return [`#/${ruta}`, id === 'nuevo' ? nuevo[ruta] : RUTAS[ruta][0]];
  }
  return [RUTAS[ruta][3], RUTAS[ruta][0]];
}

// Producción agrupa cinco pantallas; la pestaña vuelve a la última que se usó.
export const PRODUCCION = [['plan', 'Plan'], ['tandas', 'Tandas'], ['stock', 'Stock'], ['compras', 'Compras'], ['comprar', '¿Qué compro?']];
const ultimaProduccion = () => {
  try { return sessionStorage.getItem('produccion') || 'tandas'; } catch { return 'tandas'; }
};

// Menú. En el celular: 5 pestañas abajo ('ambos' + 'celular'). En pantallas grandes: menú lateral
// con todas las secciones ('ambos' + 'lateral'), así Producción y lo que estaba en "Más" quedan a un
// clic y "Más" pasa a ser solo la cuenta.
// [clave, texto, ícono, destino, dónde, grupo del menú lateral]. "+ Venta" va al medio en el celular
// y arriba de todo en el menú lateral (por CSS).
const MENU = [
  ['panel', 'Inicio', 'inicio', () => '#/panel', 'ambos'],
  ['ventas', 'Ventas', 'ventas', () => '#/ventas', 'ambos'],
  ['venta', 'Venta', 'nuevo', () => '#/venta', 'ambos'],
  ['produccion', 'Producción', 'roll', () => `#/${ultimaProduccion()}`, 'celular'],
  ['plan', 'Plan de horneado', 'reloj', () => '#/plan', 'lateral', 'Producción'],
  ['tandas', 'Tandas', 'roll', () => '#/tandas', 'lateral', 'Producción'],
  ['stock', 'Stock', 'stock', () => '#/stock', 'lateral', 'Producción'],
  ['compras', 'Compras', 'bolsa', () => '#/compras', 'lateral', 'Producción'],
  ['comprar', '¿Qué compro?', 'carrito', () => '#/comprar', 'lateral', 'Producción'],
  ['pedidos', 'Pedidos web', 'carrito', () => '#/pedidos', 'lateral', 'Negocio'],
  ['clientes', 'Clientes', 'clientes', () => '#/clientes', 'lateral', 'Negocio'],
  ['recomendaciones', 'Recomendaciones', 'regalo', () => '#/recomendaciones', 'lateral', 'Negocio'],
  ['promos', 'Promociones', 'etiqueta', () => '#/promos', 'lateral', 'Negocio'],
  ['gastos', 'Gastos e ingresos', 'gasto', () => '#/gastos', 'lateral', 'Negocio'],
  ['cierre', 'Cierre de mes', 'grafico', () => '#/cierre', 'lateral', 'Negocio'],
  ['sabores', 'Sabores y recetas', 'roll', () => '#/sabores', 'lateral', 'Catálogo'],
  ['formatos', 'Formatos', 'caja', () => '#/formatos', 'lateral', 'Catálogo'],
  ['precios', 'Precios', 'etiqueta', () => '#/precios', 'lateral', 'Catálogo'],
  ['insumos', 'Insumos', 'bolsa', () => '#/insumos', 'lateral', 'Catálogo'],
  ['catalogo', 'Costos y márgenes', 'grafico', () => '#/catalogo', 'lateral', 'Catálogo'],
  ['web', 'Textos e imágenes', 'etiqueta', () => '#/web', 'lateral', 'Web'],
  ['redes', 'Instagram', 'redes', () => '#/redes', 'lateral', 'Web'],
  ['visitas', 'Visitas', 'grafico', () => '#/visitas', 'lateral', 'Web'],
  ['mas', 'Más', 'menu', () => '#/mas', 'celular'],
  ['cuenta', 'Cuenta', 'llave', () => '#/mas', 'lateral', ' '],
];
const LATERAL = window.matchMedia('(min-width: 900px)');
const esLateral = () => LATERAL.matches;

const vista = document.getElementById('vista');
const tabs = document.getElementById('tabs');
const titulo = document.getElementById('titulo');
const atras = document.getElementById('atras');
const marca = document.getElementById('marca');
atras.append(icono('atras'));

let grupoActual = null;
for (const [clave, texto, ico, , donde, grupo] of MENU) {
  if (grupo && grupo !== grupoActual) {
    tabs.append(h('div', { class: 'tabs-grupo solo-lateral', 'aria-hidden': grupo.trim() ? null : 'true' }, grupo));
  }
  grupoActual = grupo || null;
  tabs.append(h('a', {
    'data-tab': clave,
    class: [clave === 'venta' ? 'tab-principal' : '', donde === 'ambos' ? '' : `solo-${donde}`].join(' ').trim() || null,
  }, h('span', { class: 'ico' }, icono(ico)), h('span', { class: 'tab-texto' }, texto)));
}
// En el celular se marca la pestaña del grupo (Producción, Más); en el menú lateral, la pantalla.
function marcarPestana(pestana, ruta) {
  for (const a of tabs.querySelectorAll('a')) {
    const [clave, , , destino, donde] = MENU.find(([c]) => c === a.dataset.tab);
    a.href = destino();
    const es = donde === 'lateral' ? (clave === 'cuenta' ? ruta === 'mas' : clave === ruta)
      : donde === 'celular' ? clave === pestana
      : clave === pestana || clave === ruta;
    a.classList.toggle('activo', es);
    if (es) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}
export const sesion = { usuario: null, nombre: null, prueba: false };

// El link del mail vuelve con '#access_token=…' o '#error=…&error_description=…'. supabase-js lee
// los tokens; acá se guarda el error para mostrarlo y se limpia la URL para el router ('#/…').
let mensajeLogin = null;
if (location.hash && !location.hash.startsWith('#/')) {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get('error')) {
    mensajeLogin = params.get('error_code') === 'otp_expired'
      ? 'El link venció o ya se usó. Pedí uno nuevo.'
      : `No se pudo entrar: ${params.get('error_description') || params.get('error')}`;
    history.replaceState(null, '', location.pathname);
  }
}

const TRADUCCIONES = [
  [/signups not allowed|user not found/i, 'Ese email no tiene acceso a la app.'],
  [/rate limit|only request this after/i, 'Se mandaron demasiados mails. Esperá un rato y probá de nuevo, o entrá con contraseña.'],
  [/invalid login credentials/i, 'Email o contraseña incorrectos.'],
  [/email not confirmed/i, 'Ese email todavía no está confirmado.'],
];
const traducir = (msg) => TRADUCCIONES.find(([re]) => re.test(msg))?.[1] || msg;

function rutaActual() {
  const [pedida = 'panel', ...resto] = location.hash.replace(/^#\/?/, '').split('/');
  // "Producción" no es una pantalla: abre la última de sus subpantallas que se usó.
  const nombre = pedida === 'produccion' ? ultimaProduccion() : pedida;
  if (nombre !== pedida) history.replaceState(null, '', `#/${nombre}`);
  return [RUTAS[nombre] ? nombre : 'panel', resto];
}

// Barra de arriba (título y "←") y pestaña marcada. Se rehace sola al cambiar el ancho, sin
// volver a cargar la pantalla (no se pierde lo que se estaba escribiendo).
function actualizarBarra(ruta, resto) {
  let [volver, texto] = volverDe(ruta, resto[0], resto[1]);
  // En el menú lateral, lo que era de "Más" es una pantalla principal: sin "←" a una lista que ya no está.
  if (esLateral() && volver === '#/mas') volver = null;
  if (esLateral() && ruta === 'mas') texto = 'Cuenta';
  titulo.textContent = texto;
  document.title = `${texto} · Cinniminies`;
  atras.hidden = !volver;
  marca.hidden = !!volver;
  atras.onclick = () => { location.hash = volver; };
  marcarPestana(RUTAS[ruta][2], ruta);
}

let navegacion = 0;
async function enrutar() {
  if (!sesion.nombre) return;
  const [ruta, resto] = rutaActual();
  const [, cargar, pestana] = RUTAS[ruta];
  const esta = ++navegacion;
  if (pestana === 'produccion' && !resto[0]) {
    try { sessionStorage.setItem('produccion', ruta); } catch { /* sin almacenamiento: vuelve a Tandas */ }
  }
  actualizarBarra(ruta, resto);
  vaciar(vista, h('p', { class: 'cargando' }, 'Cargando…'));
  window.scrollTo(0, 0);
  try {
    const modulo = await cargar();
    if (esta !== navegacion) return; // el usuario ya se fue a otra pantalla
    const cont = h('div');
    await modulo.mostrar(cont, { id: resto[0], accion: resto[1] });
    if (esta === navegacion) {
      vaciar(vista, cont);
      // El contenido aparece en lugar de "Cargando…"; la barra y las pestañas quedan quietas. Solo se desvanece, sin
      // correrse: un transform movería la barra fija de Guardar que va adentro.
      animar(cont, [{ opacity: 0 }, { opacity: 1 }]);
      vista.focus({ preventScroll: true }); // los lectores de pantalla arrancan en el contenido nuevo
    }
  } catch (e) {
    if (esta !== navegacion) return;
    vaciar(vista, h('div', { class: 'card' }, h('p', { class: 'mensaje-error' }, e.message),
      h('button', { class: 'btn', onclick: enrutar }, 'Reintentar')));
  }
}

// ---------------------------------------------------------------- login

function pantallaLogin(mensaje) {
  tabs.hidden = true;
  atras.hidden = true;
  marca.hidden = false;
  titulo.textContent = '';
  let modo = 'clave';
  const cont = h('div', { class: 'login' });

  function dibujar() {
    const email = h('input', { type: 'email', autocomplete: 'email', required: true, placeholder: 'tu@email.com' });
    const clave = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    const codigo = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '123456', required: true });
    const boton = h('button', { class: 'btn primario bloque', type: 'submit' }, modo === 'clave' ? 'Entrar' : 'Mandarme el link');
    let codigoEnviado = false;

    const form = h('form', {
      class: 'card',
      onsubmit: (e) => {
        e.preventDefault();
        mensajeLogin = null;
        conBoton(boton, async () => {
          if (modo === 'clave') {
            const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: clave.value });
            if (error) throw new Error(traducir(error.message));
          } else if (!codigoEnviado) {
            const { error } = await sb.auth.signInWithOtp({
              email: email.value.trim(),
              options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname },
            });
            if (error) throw new Error(traducir(error.message));
            codigoEnviado = true;
            email.readOnly = true;
            form.insertBefore(h('p', { class: 'ayuda' },
              'Listo: revisá tu mail y tocá el link para entrar. Si el mail trae un código, ponelo acá abajo.'), boton);
            form.insertBefore(campo('Código (opcional)', codigo), boton);
            boton.textContent = 'Entrar con el código';
          } else {
            const { error } = await sb.auth.verifyOtp({ email: email.value.trim(), token: codigo.value.trim(), type: 'email' });
            if (error) throw new Error('El código no es válido o ya venció');
          }
        });
      },
    },
    campo('Email', email),
    modo === 'clave' ? campo('Contraseña', clave) : null,
    boton);

    vaciar(cont,
      h('h1', {}, h('img', { class: 'logo-login', src: 'icons/logo.svg', alt: 'Cinniminies' })),
      mensaje ? h('p', { class: 'mensaje-error' }, mensaje) : null,
      form,
      h('p', { class: 'pie' }, modo === 'clave'
        ? h('button', { class: 'link', type: 'button', onclick: () => { modo = 'codigo'; dibujar(); } }, 'Entrar con un link por mail')
        : h('button', { class: 'link', type: 'button', onclick: () => { modo = 'clave'; dibujar(); } }, 'Entrar con contraseña')));
  }

  dibujar();
  vaciar(vista, cont);
}

// ---------------------------------------------------------------- sesión

async function alCambiarSesion(session) {
  if (!session) {
    sesion.usuario = sesion.nombre = null;
    document.getElementById('modo-prueba').hidden = true;
    // Supabase puede avisar dos veces que no hay sesión: el mensaje se mantiene hasta que se intenta entrar
    pantallaLogin(mensajeLogin);
    return;
  }
  if (sesion.usuario === session.user.id && sesion.nombre) return;
  sesion.usuario = session.user.id;
  try {
    const admin = await q(sb.from('usuarios_admin').select('nombre, es_prueba').eq('user_id', session.user.id).maybeSingle());
    if (!admin) {
      sesion.usuario = sesion.nombre = null;
      mensajeLogin = 'Tu usuario no tiene acceso a la app.';
      await sb.auth.signOut(); // dispara SIGNED_OUT → pantallaLogin(mensajeLogin)
      return;
    }
    const disp = await estadoDispositivo();
    if (disp.estado !== 'autorizado') {
      sesion.usuario = null;
      pantallaDispositivo(disp);
      return;
    }
    sesion.nombre = admin.nombre;
    sesion.prueba = admin.es_prueba;
    // El usuario de prueba (migracion/usuario_prueba.py) carga en la base real: que se note.
    await cargarTextosPanel();
    const cinta = document.getElementById('modo-prueba');
    cinta.textContent = textoPanel('panel.modo_prueba', cinta.textContent);
    cinta.hidden = !admin.es_prueba;
    mensajeLogin = null;
  } catch (e) {
    sesion.usuario = null;
    vaciar(vista, h('div', { class: 'card' }, h('p', { class: 'mensaje-error' }, `No se pudo conectar: ${e.message}`),
      h('button', { class: 'btn', onclick: async () => alCambiarSesion((await sb.auth.getSession()).data.session) }, 'Reintentar')));
    return;
  }
  tabs.hidden = false;
  if (!location.hash.startsWith('#/')) history.replaceState(null, '', location.pathname + '#/panel');
  enrutar();
}

// Si la base todavía no tiene los dispositivos autorizados (migración sin aplicar), se sigue como antes.
async function estadoDispositivo() {
  const { data, error } = await sb.rpc('estado_dispositivo');
  if (error && /estado_dispositivo/.test(error.message) && /(find|exist)/i.test(error.message)) return { estado: 'autorizado' };
  if (error) throw new Error(error.message);
  return data;
}

// Nombre sugerido para reconocer el dispositivo en la lista: "iPhone · app", "Android · Chrome"…
function nombreSugerido() {
  const ua = navigator.userAgent;
  const so = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Dispositivo';
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'app'
    : /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'navegador';
  return `${so} · ${app}`;
}

// Bloqueo: con la sesión iniciada pero desde un dispositivo que no está autorizado.
function pantallaDispositivo(disp) {
  tabs.hidden = true;
  atras.hidden = true;
  marca.hidden = false;
  titulo.textContent = '';
  const reintentar = async () => alCambiarSesion((await sb.auth.getSession()).data.session);
  const salir = h('button', { class: 'link', type: 'button', onclick: () => sb.auth.signOut() }, 'Salir');
  const nombre = h('input', { value: disp.nombre || nombreSugerido(), maxlength: 60, required: true });
  const pedir = h('button', { class: 'btn primario bloque', type: 'button' }, 'Pedir autorización');
  pedir.onclick = () => conBoton(pedir, async () => {
    const r = await q(sb.rpc('pedir_dispositivo', { p_nombre: nombre.value }));
    if (r.estado === 'autorizado') { toast('Dispositivo autorizado'); await reintentar(); } else pantallaDispositivo(r);
  });
  const ya = h('button', { class: 'btn primario bloque', type: 'button' }, 'Ya lo autorizaron');
  ya.onclick = () => conBoton(ya, reintentar);

  vaciar(vista, h('div', { class: 'login' },
    h('h1', {}, h('img', { class: 'logo-login', src: 'icons/logo.svg', alt: 'Cinniminies' })),
    h('div', { class: 'card' },
      h('h2', {}, 'Este dispositivo no está autorizado'),
      disp.estado === 'pendiente'
        ? [h('p', {}, 'Ya está pedido. Desde un celular o compu donde ya uses la app, entrá a Más → Dispositivos y autorizá ',
          h('strong', {}, disp.nombre), ' (código ', h('strong', {}, disp.codigo), ').'), ya]
        : [h('p', {}, 'Por seguridad, la app solo funciona en los dispositivos que autorizan ustedes. '
          + 'Pedí la autorización y aprobala desde uno donde ya uses la app (Más → Dispositivos).'),
        campo('Nombre de este dispositivo', nombre, 'Para reconocerlo en la lista.'), pedir]),
    h('p', { class: 'pie' }, salir)));
}

window.addEventListener('hashchange', enrutar);
LATERAL.addEventListener('change', () => { if (sesion.nombre) actualizarBarra(...rutaActual()); });
sb.auth.onAuthStateChange((evento, session) => {
  // Diferido: no se puede llamar a Supabase dentro del callback (bloquea el cliente).
  setTimeout(() => alCambiarSesion(session), 0);
  if (evento === 'PASSWORD_RECOVERY') toast('Elegí una contraseña nueva en Más → Contraseña');
});

// iOS 26 (app instalada y Safari): al cerrar el teclado la barra de abajo a veces queda flotando a mitad
// de pantalla hasta que se scrollea. Pasa sobre todo en páginas largas que se scrollearon con el teclado
// abierto (Conteo): ahí el navegador ya informa las medidas bien, así que no se puede detectar y se cura
// siempre. Ocultar y mostrar la página en el mismo cuadro (no se llega a ver) lo obliga a volver a medir,
// y mover el scroll un píxel y volver es lo mismo que la destraba al scrollear a mano.
const editable = (el) => el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select, [contenteditable]');
function curarVisor() {
  if (editable(document.activeElement)) return; // pasó a otro campo: el teclado sigue abierto
  const y = window.scrollY;
  document.body.style.display = 'none';
  void document.body.offsetHeight;
  document.body.style.display = '';
  window.scrollTo(0, y > 0 ? y - 1 : y + 1);
  requestAnimationFrame(() => window.scrollTo(0, y));
}
// Solo después de salir de un campo (no en cualquier resize: en Android la barra del navegador cambia
// el alto al scrollear). El teclado tarda distinto en cerrarse: se cura enseguida, cuando el visor deja
// de cambiar de tamaño (el resize salta muchas veces mientras baja) y, por las dudas, al segundo.
const curarAlAsentarse = debounce(curarVisor, 100);
document.addEventListener('focusout', (e) => {
  if (!editable(e.target)) return;
  const visor = window.visualViewport;
  visor?.addEventListener('resize', curarAlAsentarse);
  setTimeout(curarVisor, 150);
  setTimeout(() => {
    visor?.removeEventListener('resize', curarAlAsentarse);
    curarVisor();
  }, 1000);
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

export function irA(hash) {
  if (location.hash === hash) enrutar();
  else location.hash = hash;
}

// Vuelve a dibujar la pantalla solo si el usuario sigue en ella (para los "Deshacer" de los avisos,
// que se pueden tocar después de haber cambiado de pantalla).
export function refrescarSi(hash) {
  if (location.hash === hash) enrutar();
}
