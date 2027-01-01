import { sb, q, rpc } from './db.js';
import {
  h, vaciar, campo, campoFecha, campoPesos, conBoton, fechaCorta, horaDe, hoyISO, pesos, plural, sumar, toast,
} from './util.js';
import { compraDeRenglon, controlarSuma, precioDeCompra } from './compra.js';
import { completarProducto, estimarLugar, reconocedor } from './estimacion.js';
import { interpretarTicket } from './lectura.js';
import { elegirUnidad, filaLista, linkExterno, monto, pastilla, selectorInsumo } from './componentes.js';
import { refrescarSi } from './app.js';
import { subirAlBucket } from './fotos.js';
import { textoPanel } from './textos.js';

// Compras por foto: el botón que sube la foto de un ticket, la bandeja de los que esperan y la revisión de lo leído. El texto
// lo lee /api/leer-ticket en segundo plano; acá las reglas de lectura.js lo entienden y estimacion.js completa lo que falte
// con las compras anteriores. Todo eso puede equivocarse en un número, así que no se guarda nada sin que alguien lo mire.

const LADO_MAX = 2600; // con más, la foto pesa el doble y se lee igual
const ESPERA = 4000; // entre una mirada y otra a los tickets que se están leyendo
const REPEDIR = 60000; // cada cuánto se vuelve a pedir la lectura, por si se cortó

export const textoSinLeer = () => textoPanel('panel.compras.foto_sin_productos',
  'No se pudo leer el ticket. Probá con otra foto: estirado, derecho y con buena luz');

const seEstaLeyendo = ({ estado }) => estado === 'pendiente' || estado === 'leyendo';

// La función contesta enseguida y lee por su cuenta. Repetir el pedido no molesta: cada ticket lo lee uno solo.
const pedirLectura = (id) => fetch('/api/leer-ticket', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }), keepalive: true,
}).catch(() => {});

async function subirTicket(foto) {
  const ruta = await subirAlBucket('tickets', crypto.randomUUID(), foto, { achicar: { ladoMax: LADO_MAX } });
  const { id } = await q(sb.from('tickets').insert({ foto: ruta }).select('id').single());
  await pedirLectura(id);
}

// Borra el ticket y su foto, que tiene datos personales.
async function borrarTicket({ id, foto }) {
  const { error } = await sb.storage.from('tickets').remove([foto]);
  if (error) throw new Error(error.message);
  await q(sb.from('tickets').delete().eq('id', id));
}

// Botón que pide la foto (cámara o galería) y la sube; después llama a `alSubir`.
function botonTicket(alSubir) {
  const texto = textoPanel('panel.compras.foto_boton', 'Cargar con la foto del ticket');
  const boton = h('button', { class: 'btn bloque', type: 'button', onclick: () => archivo.click() }, texto);
  const archivo = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onchange: () => {
      const [foto] = archivo.files;
      archivo.value = '';
      if (foto) conBoton(boton, () => subir(foto));
    },
  });
  async function subir(foto) {
    boton.textContent = textoPanel('panel.compras.foto_subiendo', 'Subiendo la foto…');
    try {
      await subirTicket(foto);
      toast(textoPanel('panel.compras.foto_subida', 'Foto subida. Ya podés salir de la app: te avisamos cuando esté leído'));
      alSubir();
    } finally {
      boton.textContent = texto;
    }
  }
  return [boton, archivo];
}

// Lo que dice un ticket leído, o null si en el texto no hay ningún monto.
function entenderTicket(renglones, lugares) {
  const ticket = interpretarTicket(renglones, { lugares, hoy: hoyISO() });
  // El comprobante de la tarjeta trae solo el total: queda un producto para completar.
  if (!ticket.productos.length && ticket.total) {
    ticket.productos.push({ descripcion: '', total: ticket.total, unidades: null, medida: null });
  }
  return ticket.productos.some((p) => p.total) ? ticket : null;
}

function botonDescartar(fila, { clase, alBorrar }) {
  const boton = h('button', { class: `btn ${clase} peligro`, type: 'button' }, 'Descartar');
  boton.onclick = () => conBoton(boton, async () => {
    const pregunta = textoPanel('panel.compras.ticket_descartar',
      '¿Descartar este ticket? Se borra la foto y no se guarda ninguna compra.');
    if (!confirm(pregunta)) return;
    await borrarTicket(fila);
    alBorrar();
  });
  return boton;
}

// El botón de la foto y los tickets que esperan. Mientras haya alguno leyéndose, la lista se pone al día sola.
// `lugares`: los nombres ya usados, para reconocer el comercio.
export function bandejaTickets(lugares) {
  const lista = h('div', { 'aria-live': 'polite' });
  let espera;
  let ultimoPedido = 0;

  const filaTicket = (fila) => {
    const subido = `${fechaCorta(hoyISO(new Date(fila.creado_en)))} ${horaDe(fila.creado_en)}`;
    if (seEstaLeyendo(fila)) {
      return filaLista({ titulo: 'Ticket', detalle: subido, derecha: pastilla('neutro', 'Leyendo…') });
    }
    const ticket = fila.estado === 'leido' ? entenderTicket(fila.renglones, lugares) : null;
    if (!ticket) {
      return filaLista({
        titulo: textoSinLeer(),
        detalle: subido, accion: botonDescartar(fila, { clase: 'chico', alBorrar: actualizar }),
      });
    }
    return filaLista({
      href: `#/compras/${fila.id}`, titulo: ticket.comercio || 'Ticket', detalle: subido,
      derecha: ticket.total ? monto(pesos(ticket.total)) : undefined,
    });
  };
  async function actualizar() {
    clearTimeout(espera);
    const filas = await q(sb.from('tickets').select('id,creado_en,foto,estado,renglones').order('creado_en'));
    vaciar(lista, filas.length
      ? [h('h3', {}, textoPanel('panel.compras.tickets', 'Tickets por revisar')), h('ul', { class: 'lista' }, filas.map(filaTicket))]
      : null);
    const leyendo = filas.filter(seEstaLeyendo);
    if (!leyendo.length) return;
    // Lo que quedó a mitad de camino (se cerró la app antes de pedirlo, o se cortó la lectura) se vuelve a pedir.
    if (Date.now() - ultimoPedido > REPEDIR) {
      ultimoPedido = Date.now();
      leyendo.forEach((fila) => pedirLectura(fila.id));
    }
    espera = setTimeout(mirarDeNuevo, ESPERA);
  }
  // Sin señal se sigue esperando; si se fue a otra pantalla, se deja.
  function mirarDeNuevo() {
    if (!lista.isConnected) return;
    actualizar().catch(() => { espera = setTimeout(mirarDeNuevo, ESPERA); });
  }
  return { elemento: h('div', { class: 'tick-bandeja' }, botonTicket(actualizar), lista), actualizar };
}

// El ticket `id` listo para revisar: { fila, ticket, verFoto }, o null si ya no está. `ticket` es null si no se entendió.
export async function abrirTicket(id, lugares) {
  const fila = await q(sb.from('tickets').select('id,foto,renglones').eq('id', id).eq('estado', 'leido').maybeSingle());
  if (!fila) return null;
  const { data } = await sb.storage.from('tickets').createSignedUrl(fila.foto, 3600);
  return { fila, ticket: entenderTicket(fila.renglones, lugares), verFoto: data?.signedUrl };
}

// Aviso de que se guardaron compras, con "Deshacer" para borrarlas por sus ids.
export function avisarCompras(mensaje, ids) {
  toast(mensaje, {
    accion: {
      texto: 'Deshacer',
      fn: async () => {
        await q(sb.from('compras').delete().in('id', ids));
        toast(textoPanel('panel.compras.deshecha', 'Compra deshecha'));
        refrescarSi('#/compras');
      },
    },
  });
}

const lineaSuma = (clase, texto) => h('p', { class: `tick-suma ${clase}` }, texto);

// Aviso de la suma contra el total: es lo que delata un monto mal leído.
function avisoSuma(renglones, total) {
  const { suma, coincide } = controlarSuma(renglones, total);
  const montos = { suma: pesos(suma), total: pesos(total) };
  if (coincide) {
    return lineaSuma('ok',
      textoPanel('panel.compras.ticket_coincide', 'Los productos suman el total del ticket: {total}', montos));
  }
  return lineaSuma('alerta', coincide === null
    ? textoPanel('panel.compras.ticket_sin_total',
      'No se leyó el total del ticket. Los productos suman {suma}: comparalo con el papel', montos)
    : textoPanel('panel.compras.ticket_no_coincide',
      'Los productos suman {suma} y el ticket dice {total}: revisá los montos', montos));
}

const ESTIMADOS = { cantidad: 'la cantidad', total: 'el total' };

// Un producto del ticket: tildado muestra los campos para corregirlo; sin tildar queda en una sola línea.
function filaRenglon(cat, r, { compras, costoDe, alCambiar }) {
  const campos = h('div', { class: 'tick-campos' });
  const unidades = h('div');
  const precio = h('p', { class: 'ayuda' });
  const estimado = h('p', { class: 'tick-estimado' });
  const nombre = h('span', { class: 'tick-nombre' });
  const montoLeido = h('span', { class: 'tick-monto' });
  const insumo = () => cat.insumo(r.insumo);

  const mostrar = () => {
    nombre.textContent = r.descripcion || textoPanel('panel.compras.ticket_sin_nombre', 'Compra sin detalle');
    montoLeido.textContent = pesos(r.total || 0);
    vaciar(precio, precioDeCompra(insumo(), r, costoDe[r.insumo]));
    estimado.textContent = r.estimados.length
      ? textoPanel('panel.compras.ticket_estimado', 'El ticket no dice {datos}: es lo estimado por las compras anteriores',
        { datos: r.estimados.map((clave) => ESTIMADOS[clave]).join(' ni ') })
      : '';
  };
  const actualizar = () => { mostrar(); alCambiar(); };
  // Lo que se escribe a mano deja de ser una estimación y no se vuelve a pisar.
  const entrada = (clave) => ({
    value: r[clave] ?? '',
    oninput: (e) => {
      r[clave] = e.target.value;
      r.aMano.add(clave);
      r.estimados = r.estimados.filter((otra) => otra !== clave);
      actualizar();
    },
  });
  const entradas = {
    descripcion: h('input', entrada('descripcion')),
    cantidad: h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', ...entrada('cantidad') }),
    total: campoPesos(entrada('total')),
  };
  const cantidad = campo('Cantidad', entradas.cantidad);
  function dibujarUnidades() {
    elegirUnidad(unidades, insumo(), r, actualizar);
    cantidad.hidden = r.insumo === '__otro';
  }
  // Al elegir qué es, se completa lo que no se haya escrito a mano.
  function elegirInsumo(id) {
    r.insumo = id;
    const { estimados, unidad, ...completado } = completarProducto(r.producto, insumo(), compras);
    completado.descripcion = r.descripcion || insumo()?.nombre || '';
    for (const [clave, valor] of Object.entries(completado)) {
      if (r.aMano.has(clave)) continue;
      r[clave] = valor;
      entradas[clave].value = valor ?? '';
    }
    if (!r.aMano.has('cantidad')) r.unidad = unidad;
    r.estimados = estimados.filter((clave) => !r.aMano.has(clave));
    dibujarUnidades();
    actualizar();
  }

  campos.append(
    campo('Qué', selectorInsumo(cat, { valor: r.insumo, conOtro: true, alCambiar: elegirInsumo })),
    campo('Descripción', entradas.descripcion),
    h('div', { class: 'fila-campos' }, cantidad, campo('Total pagado', entradas.total)),
    unidades, estimado, precio);
  campos.hidden = !r.incluido;
  dibujarUnidades();
  mostrar();

  return h('li', { class: 'tick-fila' },
    h('label', { class: 'tick-cab' },
      h('input', {
        type: 'checkbox', checked: r.incluido,
        onchange: (e) => { r.incluido = e.target.checked; campos.hidden = !r.incluido; alCambiar(); },
      }),
      nombre, montoLeido),
    campos);
}

// El lugar de la compra. Si el ticket no lo dice, el de siempre para lo que se compró, hasta que se escriba otro.
function campoLugar(datos, lugarEstimado) {
  const aviso = h('p', { class: 'tick-estimado' });
  const input = h('input', {
    value: datos.proveedor, list: 'lista-lugares',
    oninput: (e) => { datos.proveedor = e.target.value; aMano = true; aviso.textContent = ''; },
  });
  let aMano = Boolean(datos.proveedor);
  const estimar = () => {
    if (aMano) return;
    datos.proveedor = lugarEstimado();
    input.value = datos.proveedor;
    aviso.textContent = datos.proveedor
      ? textoPanel('panel.compras.ticket_lugar_estimado', 'El ticket no dice dónde: es donde se suele comprar esto')
      : '';
  };
  return { elemento: h('div', {}, campo('Lugar', input), aviso), estimar };
}

// Revisión de un ticket leído (lo que devuelve abrirTicket). `compras`: las anteriores, de la más nueva a la más vieja;
// `costoDe`: el costo actual de cada insumo por id; `alTerminar(datos)`: se guardó ({ fecha, proveedor }) o se descartó.
export function revisionTicket(cat, { fila, ticket, verFoto }, { compras, costoDe, alTerminar }) {
  const datos = { fecha: ticket.fecha || hoyISO(), proveedor: ticket.comercio || '' };
  // Lo que no es un insumo (una bolsa, algo personal) arranca sin tildar; si además no tiene precio, no es un producto.
  const reconocer = reconocedor({ insumos: cat.insumos, compras });
  const renglones = ticket.productos
    .map((producto) => ({ producto, insumo: reconocer(producto.descripcion) }))
    .filter(({ producto, insumo }) => insumo || producto.total)
    .map(({ producto, insumo }) => ({
      producto, insumo, descripcion: producto.descripcion, incluido: Boolean(insumo), aMano: new Set(),
      ...completarProducto(producto, cat.insumo(insumo), compras),
    }));
  const elegidos = () => renglones.filter((r) => r.incluido);

  const lugar = campoLugar(datos, () => estimarLugar(elegidos().map((r) => r.insumo), compras));
  const suma = h('div', { role: 'status' });
  const guardar = h('button', { class: 'btn primario bloque', type: 'button' });
  const actualizar = () => {
    lugar.estimar();
    vaciar(suma, avisoSuma(renglones, ticket.total));
    guardar.textContent = `Guardar ${plural(elegidos().length, 'compra')} · ${pesos(sumar(elegidos(), (r) => r.total))}`;
    guardar.disabled = !elegidos().length;
  };
  guardar.onclick = () => conBoton(guardar, async () => {
    const nuevas = elegidos().map((r) => compraDeRenglon(r, datos));
    const ids = await rpc('registrar_compras', { p: nuevas });
    avisarCompras(textoPanel('panel.compras.ticket_guardado', 'Ticket guardado: {compras} por {monto}',
      { compras: plural(ids.length, 'compra'), monto: pesos(sumar(nuevas, (c) => c.total)) }), ids);
    // Las compras ya están: si falla el borrado no se puede mostrar como un error al guardar, porque las cargarían de nuevo.
    await borrarTicket(fila).catch(() => toast(textoPanel('panel.compras.ticket_sin_borrar',
      'La compra se guardó, pero el ticket quedó en la lista: descartalo')));
    alTerminar(datos);
  });

  const filas = renglones.map((r) => filaRenglon(cat, r, { compras, costoDe, alCambiar: actualizar }));
  actualizar();
  return h('div', { class: 'card' },
    h('h3', {}, textoPanel('panel.compras.ticket_titulo', 'Revisá el ticket')),
    h('p', { class: 'ayuda' }, textoPanel('panel.compras.ticket_ayuda',
      'Marcá lo que es de Cinniminies y corregí lo que haga falta. Nada se guarda hasta que toques Guardar.')),
    verFoto ? h('p', {}, linkExterno(verFoto, 'Ver la foto')) : null,
    ticket.fecha ? null : lineaSuma('alerta',
      textoPanel('panel.compras.ticket_sin_fecha', 'No se leyó la fecha: quedó la de hoy')),
    campoFecha(datos.fecha, (v) => { datos.fecha = v; }),
    lugar.elemento,
    h('ul', { class: 'tick-lista' }, filas),
    suma, guardar,
    botonDescartar(fila, { clase: 'bloque tick-descartar', alBorrar: alTerminar }));
}
