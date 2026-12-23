import { sb, q, rpc } from '../db.js';
import { h, vaciar, chips, campo, campoFecha, hoyISO, fechaCorta, pesos, numero, toast, conBoton, campoPesos } from '../util.js';
import { catalogo } from '../catalogo.js';
import { irA, refrescarSi } from '../app.js';
import { subnavProduccion, libroCaja, chipsUnidad } from '../componentes.js';
import { textoPanel } from '../textos.js';

// Unidades que se pueden elegir según la unidad base del insumo (la primera es la de siempre).
const UNIDADES = { g: ['kg', 'g'], ml: ['L', 'ml'], un: ['un'], paq: ['paq'], cm: ['m', 'cm'] };
const FACTOR = { g: 1, kg: 1000, ml: 1, L: 1000, un: 1, paq: 1, cm: 1, m: 100 };

// Lo que se recuerda entre cargas (el lugar y la fecha suelen repetirse en una misma salida).
const recordar = { fecha: null, proveedor: '' };

export async function mostrar(cont) {
  const [cat, historial, costos, anteriores] = await Promise.all([
    catalogo(),
    q(sb.from('compras').select('id,fecha,proveedor,descripcion,cantidad,unidad,total,categoria,insumos(nombre)')
      .order('fecha', { ascending: false }).order('creado_en', { ascending: false }).limit(30)),
    q(sb.from('v_costo_insumo').select('insumo_id,costo_unitario,presentacion,precio_presentacion')),
    q(sb.from('compras').select('insumo_id,categoria,descripcion,proveedor')
      .order('fecha', { ascending: false }).order('creado_en', { ascending: false }).limit(1000)),
  ]);
  const costoDe = Object.fromEntries(costos.map((c) => [c.insumo_id, c]));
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

  function dibujarUnidades() {
    const i = insumo();
    if (!i) { vaciar(unidadesCont); f.unidad = null; return; }
    const lista = UNIDADES[i.unidad_base];
    if (!lista.includes(f.unidad)) f.unidad = lista[0];
    vaciar(unidadesCont, chipsUnidad(lista, f.unidad, (u) => { f.unidad = u; previa(); }));
  }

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
    const ultima = insumo() && anteriores.find((c) => c.insumo_id === f.insumo && c.proveedor);
    f.proveedor = ultima ? ultima.proveedor : recordar.proveedor;
    inputLugar.value = f.proveedor;
  }

  function previa() {
    const i = insumo();
    const cant = Number(f.cantidad);
    const total = Number(f.total);
    if (f.insumo === '__otro') {
      vaciar(vistaPrevia,
        textoPanel('panel.compras.otro_ayuda',
          'Si es algo para trabajar mejor (palote, moldes…), cargalo en Gastos → Mejoras del negocio.'));
      return;
    }
    if (!i || !cant || !total) { vaciar(vistaPrevia); return; }
    const base = cant * FACTOR[f.unidad];
    const unitario = total / base;
    const antes = costoDe[i.id]?.costo_unitario;
    const porPresentacion = { g: 1000, ml: 1000, cm: 100 }[i.unidad_base] || 1;
    const txtUnidad = { g: 'kg', ml: 'L', cm: 'm' }[i.unidad_base] || i.unidad_base;
    vaciar(vistaPrevia,
      `= ${numero(base)} ${i.unidad_base} · ${pesos(unitario * porPresentacion)} por ${txtUnidad}`,
      antes ? ` (antes ${pesos(antes * porPresentacion)})` : '');
  }

  const selInsumo = h('select', {
    onchange: (e) => { f.insumo = e.target.value; dibujarUnidades(); dibujarSugerencias(); completarLugar(); previa(); },
  },
  h('option', { value: '' }, 'Elegí qué compraste…'),
  h('optgroup', { label: 'Ingredientes' },
    cat.insumos.filter((i) => i.tipo === 'ingrediente' && i.activo).map((i) => h('option', { value: i.id }, i.nombre))),
  h('optgroup', { label: 'Packaging' },
    cat.insumos.filter((i) => i.tipo === 'packaging' && i.activo).map((i) => h('option', { value: i.id }, i.nombre))),
  h('optgroup', { label: 'Otros (no entran en costos ni stock)' },
    h('option', { value: '__otro' }, 'Otro')));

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
    toast(textoPanel('panel.compras.guardada', 'Compra guardada: {monto}', { monto: pesos(p.total) }), {
      accion: {
        texto: 'Deshacer',
        fn: async () => {
          await q(sb.from('compras').delete().eq('id', r.compra_id));
          toast(textoPanel('panel.compras.deshecha', 'Compra deshecha'));
          refrescarSi('#/compras');
        },
      },
    });
    irA('#/compras');
  });

  vaciar(cont,
    subnavProduccion('compras'),
    h('div', { class: 'dos-col' },
    h('div', { class: 'col-fija' },
      h('h2', { class: 'solo-lateral' }, textoPanel('panel.cargar_compra', 'Cargar una compra')),
      h('div', { class: 'card' },
      campoFecha(f.fecha, (v) => { f.fecha = v; }),
      campo('Qué', selInsumo),
      campo('Descripción', inputDescripcion),
      sugerenciasCont,
      campo('Lugar', inputLugar),
      h('datalist', { id: 'lista-lugares' },
        [...new Set(anteriores.map((c) => c.proveedor).filter(Boolean))].sort().map((p) => h('option', { value: p }))),
      h('div', { class: 'fila-campos' },
        campo('Cantidad', h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', oninput: (e) => { f.cantidad = e.target.value; previa(); } })),
        campo('Total pagado', campoPesos({ oninput: (e) => { f.total = e.target.value; previa(); } }))),
      unidadesCont,
      vistaPrevia,
      campo('Notas', h('input', { oninput: (e) => { f.notas = e.target.value; } })),
      guardar)),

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
}
