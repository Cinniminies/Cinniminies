import { sb, q, rpc } from '../db.js';
import { h, vaciar, chips, campo, campoFecha, hoyISO, fechaCorta, pesos, numero, toast, conBoton, campoPesos } from '../util.js';
import { catalogo } from '../catalogo.js';
import { irA } from '../app.js';
import { subnavProduccion, libroCaja, elegirUnidad, selectorInsumo } from '../componentes.js';
import { precioDeCompra } from '../compra.js';
import { estimarLugar } from '../estimacion.js';
import { abrirTicket, avisarCompras, bandejaTickets, revisionTicket, textoSinLeer } from '../ticket.js';
import { textoPanel } from '../textos.js';

// Lo que se recuerda entre cargas (el lugar y la fecha suelen repetirse en una misma salida).
const recordar = { fecha: null, proveedor: '' };

const listaLugares = (lugares) => h('datalist', { id: 'lista-lugares' }, lugares.map((l) => h('option', { value: l })));

// `id`: el ticket que se abre para revisar (#/compras/<id>, el link del aviso).
export async function mostrar(cont, { id } = {}) {
  const [cat, historial, costos, anteriores] = await Promise.all([
    catalogo(),
    q(sb.from('compras').select('id,fecha,proveedor,descripcion,cantidad,unidad,total,categoria,insumos(nombre)')
      .order('fecha', { ascending: false }).order('creado_en', { ascending: false }).limit(30)),
    q(sb.from('v_costo_insumo').select('insumo_id,costo_unitario')),
    q(sb.from('compras').select('insumo_id,categoria,descripcion,proveedor,cantidad_base,total')
      .order('fecha', { ascending: false }).order('creado_en', { ascending: false }).limit(1000)),
  ]);
  const costoDe = Object.fromEntries(costos.map((c) => [c.insumo_id, c.costo_unitario]));
  const lugares = [...new Set(anteriores.map((c) => c.proveedor).filter(Boolean))].sort();
  if (id) {
    const abierto = await abrirTicket(id, lugares);
    if (abierto?.ticket) {
      vaciar(cont, listaLugares(lugares), revisionTicket(cat, abierto, {
        compras: anteriores, costoDe,
        alTerminar: (datos) => { Object.assign(recordar, datos); irA('#/compras'); },
      }));
      return;
    }
    toast(abierto ? textoSinLeer() : textoPanel('panel.compras.ticket_no_esta', 'Ese ticket ya se guardó o se descartó'));
  }
  const f = { fecha: recordar.fecha || hoyISO(), insumo: '', proveedor: recordar.proveedor, descripcion: '', cantidad: '', unidad: null, total: '', notas: '' };

  const unidadesCont = h('div');
  const sugerenciasCont = h('div', { style: 'margin:-.4rem 0 .9rem' });
  const inputDescripcion = h('input', { placeholder: 'Harina Uruguay 0000', oninput: (e) => { f.descripcion = e.target.value; } });
  // El lugar se completa solo al elegir el producto, salvo que ya lo hayan escrito a mano.
  let lugarAMano = false;
  const inputLugar = h('input', {
    value: f.proveedor, list: 'lista-lugares',
    oninput: (e) => { f.proveedor = e.target.value; lugarAMano = Boolean(f.proveedor.trim()); },
  });
  const vistaPrevia = h('p', { class: 'ayuda' });
  const insumo = () => (f.insumo && !f.insumo.startsWith('__') ? cat.insumo(f.insumo) : null);

  // Los nombres con los que ya se cargó ese insumo, los más usados primero (a igual uso, el más reciente).
  function dibujarSugerencias() {
    const esDe = (c) => (f.insumo.startsWith('__') ? !c.insumo_id && c.categoria === f.insumo.slice(2) : c.insumo_id === f.insumo);
    const usos = new Map();
    for (const c of f.insumo ? anteriores.filter(esDe) : []) {
      const d = c.descripcion?.trim();
      if (d) usos.set(d, (usos.get(d) || 0) + 1);
    }
    const lista = [...usos].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([d]) => ({ valor: d, texto: d }));
    vaciar(sugerenciasCont, lista.length
      ? chips(lista, null, (d) => { f.descripcion = d; inputDescripcion.value = d; })
      : null);
  }

  // Donde se compró ese insumo la última vez; si nunca se compró, el lugar de la carga anterior.
  function completarLugar() {
    if (lugarAMano) return;
    f.proveedor = estimarLugar([f.insumo], anteriores) || recordar.proveedor;
    inputLugar.value = f.proveedor;
  }

  function previa() {
    vaciar(vistaPrevia, f.insumo === '__otro'
      ? textoPanel('panel.compras.otro_ayuda',
        'Si es algo para trabajar mejor (palote, moldes…), cargalo en Gastos → Mejoras del negocio.')
      : precioDeCompra(insumo(), f, costoDe[f.insumo]));
  }

  const selInsumo = selectorInsumo(cat, {
    conOtro: true,
    alCambiar: (v) => { f.insumo = v; elegirUnidad(unidadesCont, insumo(), f, previa); dibujarSugerencias(); completarLugar(); previa(); },
  });

  const guardar = h('button', { class: 'btn primario bloque', type: 'button' }, 'Guardar compra');
  guardar.onclick = () => conBoton(guardar, async () => {
    if (!f.insumo) throw new Error(textoPanel('panel.compras.falta_insumo', 'Elegí qué compraste'));
    const p = {
      fecha: f.fecha, proveedor: f.proveedor, descripcion: f.descripcion, notas: f.notas,
      total: f.total === '' ? null : Number(f.total),
    };
    if (f.insumo.startsWith('__')) {
      p.categoria = f.insumo.slice(2);
      if (!f.descripcion.trim()) throw new Error(textoPanel('panel.falta_descripcion', 'Poné una descripción'));
    } else {
      Object.assign(p, { insumo_id: f.insumo, cantidad: f.cantidad === '' ? null : Number(f.cantidad), unidad: f.unidad });
    }
    const r = await rpc('registrar_compra', { p });
    Object.assign(recordar, { fecha: f.fecha, proveedor: f.proveedor });
    avisarCompras(textoPanel('panel.compras.guardada', 'Compra guardada: {monto}', { monto: pesos(p.total) }), [r.compra_id]);
    irA('#/compras');
  });

  const bandeja = bandejaTickets(lugares);
  const formulario = h('div', { class: 'card' },
    campoFecha(f.fecha, (v) => { f.fecha = v; }),
    campo('Qué', selInsumo),
    campo('Descripción', inputDescripcion),
    sugerenciasCont,
    campo('Lugar', inputLugar),
    h('div', { class: 'fila-campos' },
      campo('Cantidad', h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', oninput: (e) => { f.cantidad = e.target.value; previa(); } })),
      campo('Total pagado', campoPesos({ oninput: (e) => { f.total = e.target.value; previa(); } }))),
    unidadesCont,
    vistaPrevia,
    campo('Notas', h('input', { oninput: (e) => { f.notas = e.target.value; } })),
    guardar);

  vaciar(cont,
    subnavProduccion('compras'),
    listaLugares(lugares),
    h('div', { class: 'dos-col' },
    h('div', { class: 'col-fija' },
      h('h2', { class: 'solo-lateral' }, textoPanel('panel.cargar_compra', 'Cargar una compra')),
      bandeja.elemento, formulario),

    h('div', {},
    h('h2', {}, textoPanel('panel.compras.ultimas', 'Últimas compras')),
    libroCaja(historial.map((c) => {
      const borrar = h('button', { class: 'btn chico peligro', 'aria-label': `Borrar la compra ${c.descripcion || c.insumos?.nombre || c.categoria}` }, 'Borrar');
      borrar.onclick = () => conBoton(borrar, async () => {
        const pregunta = textoPanel('panel.compras.borrar_confirmar', '¿Borrar la compra "{compra}" del {fecha}?',
          { compra: c.descripcion || c.insumos?.nombre, fecha: fechaCorta(c.fecha) });
        if (!confirm(pregunta)) return;
        await q(sb.from('compras').delete().eq('id', c.id));
        toast(textoPanel('panel.compras.borrada', 'Compra borrada'));
        irA('#/compras');
      });
      return {
        fecha: c.fecha,
        titulo: c.descripcion || c.insumos?.nombre || c.categoria,
        detalle: [c.proveedor, c.cantidad ? `${numero(c.cantidad)} ${c.unidad || ''}` : null].filter(Boolean).join(' · '),
        monto: c.total,
        accion: borrar,
      };
    }), textoPanel('panel.compras.vacio', 'Todavía no hay compras.'), { cortada: historial.length >= 30 }))));
  await bandeja.actualizar();
}
