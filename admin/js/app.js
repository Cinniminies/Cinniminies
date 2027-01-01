import { sb, q, alEscribir } from './db.js';
import { h, vaciar, campo, toast, mostrarError, conBoton, transicionar, debounce } from './util.js';
import { icono } from './iconos.js';
import { EN_LA_BARRA, MAS_USADAS, lugarEnProduccion } from './secciones.js';
import { marcarSeccion, cerrarPanel } from './navegacion.js';
import { cargarTextosPanel, textoPanel } from './textos.js';
import { cuidarVersion } from './version.js';

// Rutas: '#/ventas/:id' → { id }. Cada vista exporta `mostrar(contenedor, params)`.
// [título, módulo, si se conserva al dejarla]
// Se conservan las de consulta (pantallasGuardadas); los formularios y las calculadoras arrancan con los datos del momento.
const RUTAS = {
  panel: ['Inicio', () => import('./vistas/panel.js'), true],
  venta: ['Nueva venta', () => import('./vistas/venta.js')],
  ventas: ['Ventas', () => import('./vistas/ventas.js'), true],
  tandas: ['Producción', () => import('./vistas/tandas.js'), true],
  stock: ['Producción', () => import('./vistas/stock.js'), true],
  compras: ['Producción', () => import('./vistas/compras.js'), true],
  comprar: ['Producción', () => import('./vistas/comprar.js')],
  plan: ['Producción', () => import('./vistas/plan.js')],
  cuenta: ['Cuenta', () => import('./vistas/cuenta.js'), true],
  dispositivos: ['Dispositivos', () => import('./vistas/dispositivos.js')],
  web: ['Textos e imágenes de la web', () => import('./vistas/web.js')],
  pedidos: ['Pedidos web', () => import('./vistas/pedidos.js'), true],
  cierre: ['Cierre de mes', () => import('./vistas/cierre.js')],
  recomendaciones: ['Recomendaciones', () => import('./vistas/recomendaciones.js')],
  promos: ['Promociones', () => import('./vistas/promos.js')],
  gastos: ['Gastos e ingresos', () => import('./vistas/gastos.js'), true],
  clientes: ['Clientes', () => import('./vistas/clientes.js'), true],
  catalogo: ['Costos y márgenes', () => import('./vistas/catalogo.js'), true],
  sabores: ['Sabores', () => import('./vistas/sabores.js'), true],
  insumos: ['Insumos', () => import('./vistas/insumos.js'), true],
  formatos: ['Formatos', () => import('./vistas/formatos.js'), true],
  precios: ['Precios', () => import('./vistas/precios.js')],
  redes: ['Redes', () => import('./vistas/redes.js'), true],
  visitas: ['Visitas a la web', () => import('./vistas/visitas.js'), true],
};
// Subpantallas: a dónde vuelve "←" desde una ficha o un formulario.
function volverDe(ruta, id, accion) {
  if (ruta === 'ventas' && id && accion === 'editar') return [`#/ventas/${id}`, 'Editar venta'];
  if (ruta === 'ventas' && id) return ['#/ventas', 'Venta'];
  if (ruta === 'stock' && id === 'conteo') return ['#/stock', 'Cargar conteo'];
  if (ruta === 'stock' && id === 'desvios') return ['#/stock', 'Desvíos'];
  if (ruta === 'stock' && id === 'perdida') return ['#/stock', 'Registrar pérdida'];
  if (ruta === 'compras' && id) return ['#/compras', 'Ticket'];
  const nuevo = { sabores: 'Nuevo sabor', insumos: 'Nuevo insumo', formatos: 'Nuevo formato' };
  if (id && ['clientes', 'sabores', 'insumos', 'formatos'].includes(ruta)) {
    return [`#/${ruta}`, id === 'nuevo' ? nuevo[ruta] : RUTAS[ruta][0]];
  }
  return [ruta === 'dispositivos' ? '#/cuenta' : null, RUTAS[ruta][0]];
}

const vista = document.getElementById('vista');
const tabs = document.getElementById('tabs');
const titulo = document.getElementById('titulo');
const atras = document.getElementById('atras');
const marca = document.getElementById('marca');
atras.append(icono('atras'));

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
  const [nombre, ...resto] = location.hash.replace(/^#\/?/, '').split('/');
  return [RUTAS[nombre] ? nombre : 'panel', resto];
}

// Barra de arriba (título y "←") y sección marcada.
function actualizarBarra(ruta, resto) {
  const [volver, texto] = volverDe(ruta, resto[0], resto[1]);
  titulo.textContent = texto;
  document.title = `${texto} · Cinniminies`;
  atras.hidden = !volver;
  marca.hidden = !!volver;
  atras.onclick = () => { location.hash = volver; };
  marcarSeccion(ruta);
}

// Lo que tarda en aparecer "Cargando…": hasta ahí sigue a la vista la pantalla anterior, sin parpadeo.
const DEMORA_CARGANDO = 250;

let navegacion = 0;
// Pantallas ya vistas: al volver a una se muestra al instante como estaba mientras se actualiza por detrás. Después de
// guardar algo quedaron viejas todas, porque casi todo se cruza (una venta mueve Inicio, Stock y Clientes).
const pantallasGuardadas = new Map(); // hash → { hash, cont, scroll }
alEscribir(() => pantallasGuardadas.clear());

// La pantalla a la vista: { hash, cont, tocada, escrita }, o null si hay otra cosa (cargando, login, un error).
let enPantalla = null;
vista.addEventListener('click', () => { if (enPantalla) enPantalla.tocada = true; }, true);
vista.addEventListener('input', () => { if (enPantalla) enPantalla.escrita = true; }, true);

// El gesto de volver del iPhone ya mueve la pantalla: animarla de nuevo se vería doble. `popstate` llega antes que `hashchange`.
let animadaPorElSistema = false;
window.addEventListener('popstate', (e) => { animadaPorElSistema = !!e.hasUAVisualTransition; });
history.scrollRestoration = 'manual'; // el scroll de cada pantalla lo repone ponerPantalla

// Entrar a una ficha desde su lista va hacia adelante; volver a la lista, hacia atrás; lo demás se funde.
// `volver` es a dónde lleva "←" en cada una. Las pestañas de Producción van una al lado de la otra.
function direccionEntre(desde, hacia) {
  const [salida, llegada] = [desde?.hash, hacia.hash].map(lugarEnProduccion);
  if (salida >= 0 && llegada >= 0 && salida !== llegada) return llegada > salida ? 'adelante' : 'atras';
  if (hacia.volver && hacia.volver === desde?.hash) return 'adelante';
  return desde?.volver === hacia.hash ? 'atras' : 'fundido';
}
let lugar = null; // { hash, volver } de la última pantalla a la que se fue

// Guarda la pantalla que se deja, para volver a ella al instante. Si quedó algo escrito a medias, no.
function dejarPantalla() {
  if (enPantalla?.conservar && !enPantalla.escrita) {
    const { hash, cont, conservar } = enPantalla;
    pantallasGuardadas.set(hash, { hash, cont, conservar, scroll: window.scrollY });
  }
  enPantalla = null;
  vista.inert = true; // sigue a la vista hasta que llega la nueva, pero ya no se toca
}

function ponerPantalla({ hash, cont, conservar, scroll = 0 }, direccion) {
  enPantalla = { hash, cont, conservar };
  const cambiar = () => {
    if (enPantalla?.cont !== cont) return; // la transición espera un cuadro y en el medio se fue a otra
    vista.inert = false;
    vaciar(vista, cont);
    window.scrollTo(0, scroll);
    vista.focus({ preventScroll: true }); // los lectores de pantalla arrancan en el contenido nuevo
  };
  if (!direccion || animadaPorElSistema) cambiar();
  else transicionar(cambiar, { cont, direccion });
  animadaPorElSistema = false;
}

// Cambia el contenido en su lugar por el actualizado, sin que se note: mismo scroll y sin repetir las entradas.
function actualizarPantalla(pantalla) {
  ponerPantalla({ ...pantalla, scroll: window.scrollY });
  for (const animacion of pantalla.cont.getAnimations?.({ subtree: true }) || []) animacion.finish();
}

// Muestra en la página algo que no es una pantalla (cargando, login, un error).
function ponerAviso(...contenido) {
  enPantalla = null;
  vista.inert = false;
  vaciar(vista, ...contenido);
}

const ponerError = (mensaje, reintentar) => ponerAviso(h('div', { class: 'card' },
  h('p', { class: 'mensaje-error' }, mensaje), h('button', { class: 'btn', onclick: reintentar }, 'Reintentar')));

function ponerCargando() {
  ponerAviso(h('p', { class: 'cargando' }, 'Cargando…'));
  window.scrollTo(0, 0);
}

async function enrutar() {
  if (!sesion.nombre) return;
  const [ruta, resto] = rutaActual();
  const [, cargar, seConserva] = RUTAS[ruta];
  const hash = `#/${[ruta, ...resto].join('/')}`;
  const esta = ++navegacion;
  cerrarPanel();
  const destino = { hash, volver: volverDe(ruta, resto[0], resto[1])[0] };
  const direccion = direccionEntre(lugar, destino);
  lugar = destino;
  const esLaMisma = enPantalla?.hash === hash; // se guardó algo y se vuelve a dibujar
  if (!esLaMisma) dejarPantalla();
  actualizarBarra(ruta, resto);
  const guardada = !esLaMisma && pantallasGuardadas.get(hash);
  if (guardada) ponerPantalla(guardada, direccion);
  const yaSeVe = esLaMisma || !!guardada;
  const demora = yaSeVe ? null : setTimeout(ponerCargando, DEMORA_CARGANDO);
  try {
    const modulo = await cargar();
    if (esta !== navegacion) return; // el usuario ya se fue a otra pantalla
    const cont = h('div');
    await modulo.mostrar(cont, { id: resto[0], accion: resto[1] });
    if (esta !== navegacion) return;
    const nueva = { hash, cont, conservar: seConserva && !resto.length };
    if (!yaSeVe) ponerPantalla(nueva, direccion);
    // Si ya empezó a usar la guardada, no se le cambia abajo del dedo.
    else if (esLaMisma || !(enPantalla?.tocada || enPantalla?.escrita)) actualizarPantalla(nueva);
    precargarVistas();
  } catch (e) {
    if (esta !== navegacion) return;
    if (guardada) mostrarError(e);
    else ponerError(e.message, enrutar);
  } finally {
    clearTimeout(demora);
  }
}

// Con la primera pantalla lista (y ya quieta), trae los módulos de las que más se usan: al tocarlas solo faltan los datos.
let precargadas = false;
function precargarVistas() {
  if (precargadas) return;
  precargadas = true;
  setTimeout(() => {
    for (const ruta of [...EN_LA_BARRA, ...MAS_USADAS]) RUTAS[ruta][1]().catch(() => {});
  }, 1000);
}

// Al salir de la sesión no queda nada de ella: ni pantallas en memoria ni una a medio cargar.
function cerrarPantallas() {
  navegacion++;
  cerrarPanel();
  pantallasGuardadas.clear();
  lugar = null;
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
  ponerAviso(cont);
}

// ---------------------------------------------------------------- sesión

const reintentarSesion = async () => alCambiarSesion((await sb.auth.getSession()).data.session);

async function alCambiarSesion(session) {
  if (!session) {
    sesion.usuario = sesion.nombre = null;
    document.getElementById('modo-prueba').hidden = true;
    cerrarPantallas();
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
    ponerError(`No se pudo conectar: ${e.message}`, reintentarSesion);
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
  const salir = h('button', { class: 'link', type: 'button', onclick: () => sb.auth.signOut() }, 'Salir');
  const nombre = h('input', { value: disp.nombre || nombreSugerido(), maxlength: 60, required: true });
  const pedir = h('button', { class: 'btn primario bloque', type: 'button' }, 'Pedir autorización');
  pedir.onclick = () => conBoton(pedir, async () => {
    const r = await q(sb.rpc('pedir_dispositivo', { p_nombre: nombre.value }));
    if (r.estado === 'autorizado') { toast('Dispositivo autorizado'); await reintentarSesion(); } else pantallaDispositivo(r);
  });
  const ya = h('button', { class: 'btn primario bloque', type: 'button' }, 'Ya lo autorizaron');
  ya.onclick = () => conBoton(ya, reintentarSesion);

  ponerAviso(h('div', { class: 'login' },
    h('h1', {}, h('img', { class: 'logo-login', src: 'icons/logo.svg', alt: 'Cinniminies' })),
    h('div', { class: 'card' },
      h('h2', {}, 'Este dispositivo no está autorizado'),
      disp.estado === 'pendiente'
        ? [h('p', {}, 'Ya está pedido. Desde un celular o compu donde ya uses la app, ',
          'entrá a Más → Cuenta → Dispositivos y autorizá ',
          h('strong', {}, disp.nombre), ' (código ', h('strong', {}, disp.codigo), ').'), ya]
        : [h('p', {}, 'Por seguridad, la app solo funciona en los dispositivos que autorizan ustedes. '
          + 'Pedí la autorización y aprobala desde uno donde ya uses la app (Más → Cuenta → Dispositivos).'),
        campo('Nombre de este dispositivo', nombre, 'Para reconocerlo en la lista.'), pedir]),
    h('p', { class: 'pie' }, salir)));
}

window.addEventListener('hashchange', enrutar);
sb.auth.onAuthStateChange((evento, session) => {
  // Diferido: no se puede llamar a Supabase dentro del callback (bloquea el cliente).
  setTimeout(() => alCambiarSesion(session), 0);
  if (evento === 'PASSWORD_RECOVERY') toast('Elegí una contraseña nueva en Más → Cuenta → Contraseña');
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

cuidarVersion();

export function irA(hash) {
  if (location.hash === hash) enrutar();
  else location.hash = hash;
}

// Vuelve a dibujar la pantalla solo si el usuario sigue en ella (para los "Deshacer" de los avisos,
// que se pueden tocar después de haber cambiado de pantalla).
export function refrescarSi(hash) {
  if (location.hash === hash) enrutar();
}
