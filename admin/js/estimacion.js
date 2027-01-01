import { normalizar, redondear } from './util.js';
import { FACTOR_UNIDAD, UNIDADES_CARGA, presentacion } from './compra.js';

// Completa lo que el ticket no dice con las compras anteriores: qué insumo es cada producto, cuánto trae, cuánto salió y
// dónde se compró. `compras` es siempre el historial, de la más nueva a la más vieja.

const PALABRAS_VACIAS = new Set(['de', 'la', 'el', 'los', 'las', 'del', 'x', 'con', 'y']);
const palabras = (texto) => normalizar(texto).split(/[^a-z0-9]+/).filter((p) => p && !PALABRAS_VACIAS.has(p));

// ¿La palabra del ticket es la buscada? Vale abreviada (HAR), en plural o, si es larga, con una letra mal leída.
function esLaPalabra(impresa, buscada) {
  if (impresa === buscada || `${buscada}s` === impresa) return true;
  if (impresa.length >= 3 && buscada.startsWith(impresa)) return true;
  if (impresa.length !== buscada.length || buscada.length < 6) return false;
  return [...buscada].filter((letra, i) => letra !== impresa[i]).length === 1;
}

// Cuántas de las palabras `buscadas` están en lo impreso; 0 si falta alguna. Un nombre corto tiene que estar al principio:
// "MANTECA 200G" es manteca, pero "GALLETITAS DE MANTECA" no.
function coincidencia(impresas, { buscadas, alPrincipio }) {
  const estan = buscadas.length && buscadas.every((b) => impresas.some((p) => esLaPalabra(p, b)));
  if (!estan || ((alPrincipio || buscadas.length === 1) && !esLaPalabra(impresas[0], buscadas[0]))) return 0;
  return buscadas.length;
}

// Devuelve la función que dice qué insumo es un producto del ticket: descripción → id, o ''. Mira cómo se llamó en las
// compras anteriores (así, lo que se elige a mano una vez queda aprendido) y el nombre del insumo. Gana el que coincide en
// más palabras. El historial se recorre una sola vez, no una por producto.
export function reconocedor({ insumos, compras }) {
  const activos = insumos.filter((i) => i.activo);
  const ids = new Set(activos.map((i) => i.id));
  const insumosDe = new Map(); // nombre usado → ids, del más reciente al más viejo
  for (const c of compras) {
    const nombre = normalizar(c.descripcion);
    if (ids.has(c.insumo_id)) insumosDe.set(nombre, (insumosDe.get(nombre) ?? new Set()).add(c.insumo_id));
  }
  const conocidos = [
    ...activos.map((i) => ({ id: i.id, buscadas: palabras(i.nombre), alPrincipio: true })),
    // Un nombre que se usó para varios insumos ("Cajas") no dice cuál es.
    ...[...insumosDe].filter(([, usados]) => usados.size === 1)
      .map(([nombre, [id]]) => ({ id, buscadas: palabras(nombre), alPrincipio: false })),
  ];
  return (descripcion) => {
    const [igual] = insumosDe.get(normalizar(descripcion)) ?? [];
    const impresas = palabras(descripcion);
    if (igual || !impresas.length) return igual ?? '';
    return conocidos.map((c) => ({ id: c.id, puntos: coincidencia(impresas, c) }))
      .reduce((a, b) => (b.puntos > a.puntos ? b : a), { id: '', puntos: 0 }).id;
  };
}

const enBase = (c) => Number(c.cantidad_base);
const comprasDe = (insumo, compras) => compras.filter((c) => c.insumo_id === insumo.id && enBase(c) && Number(c.total));

const CONTENIDO = {
  g: /(\d+(?:[.,]\d+)?)\s*(kgs?|k|grs?|g)\b/i,
  ml: /(\d+(?:[.,]\d+)?)\s*(lts?|l|ml|cc)\b/i,
  cm: /(\d+(?:[.,]\d+)?)\s*(mts?|m|cm)\b/i,
  un: /(?:\bx\s*(\d+)|(\d+)\s*(?:unidades|uds?|un|u))\b/i,
  paq: /\bx\s*(\d+)\b/i,
};
const GRANDES = /^(k|l|m(ts?)?$)/i; // kg, litro o metro: la otra es la unidad base
const POR_NOMBRE = [[/\bmedia docena\b/, 6], [/\bdocenas?\b/, 12], [/\bmaples?\b/, 30]];

// Lo que trae un envase según su nombre, en la unidad base ("HARINA 0000 5K" → 5000), o null.
function contenidoDe(descripcion, unidadBase) {
  const partes = descripcion.match(CONTENIDO[unidadBase]);
  if (partes) {
    const numero = Number((partes[1] ?? partes[2]).replace(',', '.'));
    return GRANDES.test(partes[2]) ? numero * presentacion(unidadBase).factor : numero;
  }
  return unidadBase === 'un' ? POR_NOMBRE.find(([nombre]) => nombre.test(normalizar(descripcion)))?.[1] ?? null : null;
}

// Cantidad en la unidad base → { cantidad, unidad } en la unidad más cómoda: 5000 g → 5 kg, 400 g → 400 g.
function enUnidad(base, unidadBase) {
  const { unidad, factor } = presentacion(unidadBase);
  return base >= factor ? { cantidad: base / factor, unidad } : { cantidad: base, unidad: UNIDADES_CARGA[unidadBase].at(-1) };
}

// La cantidad (en unidad base) que dice el ticket, o null. `costo`: lo que salió la unidad base la última vez.
function cantidadLeida({ descripcion, unidades, medida, total }, insumo, costo) {
  const contenido = contenidoDe(descripcion, insumo.unidad_base);
  if (contenido) {
    // No todos los tickets dicen cuántos se llevaron: el precio de siempre lo delata.
    const porPrecio = costo && total ? Math.round(total / (contenido * costo)) : 1;
    return contenido * (unidades || Math.max(1, porPrecio));
  }
  if (!unidades) return null;
  if (insumo.unidad_base === 'g' && /^k/.test(medida ?? '')) return unidades * FACTOR_UNIDAD.kg; // vendido por peso
  if (!['un', 'paq'].includes(insumo.unidad_base)) return null;
  // "1 UN" puede ser un maple o una caja de varios: si el precio no se parece al de siempre, no es la cantidad.
  const veces = costo && total ? total / (unidades * costo) : 1;
  return veces > 0.5 && veces < 2 ? unidades : null;
}

// Cuánto se compró (en unidad base) por lo que se pagó: lo más parecido entre las cantidades que se suelen comprar.
function cantidadPorPrecio(total, costo, habituales) {
  const calculada = total / costo;
  const opciones = habituales.map((h) => h * Math.max(1, Math.round(calculada / h)));
  const error = (opcion) => Math.abs(opcion / calculada - 1);
  const mejor = opciones.reduce((a, b) => (error(b) < error(a) ? b : a));
  return error(mejor) <= 0.25 ? mejor : Number(calculada.toPrecision(2));
}

// Un producto del ticket ({ descripcion, total, unidades, medida }) y su insumo → { cantidad, unidad, total, estimados }.
// `estimados` dice qué se completó con el historial ('cantidad', 'total'); lo que no se pudo queda en null.
export function completarProducto(producto, insumo, compras) {
  const sinCantidad = { cantidad: null, unidad: null, total: producto.total, estimados: [] };
  if (!insumo) return sinCantidad;
  const anteriores = comprasDe(insumo, compras);
  const [ultima] = anteriores;
  const costo = ultima ? Number(ultima.total) / enBase(ultima) : null;

  const leida = cantidadLeida(producto, insumo, costo);
  if (!leida && !ultima) return sinCantidad;
  const base = leida
    ?? (producto.total ? cantidadPorPrecio(producto.total, costo, anteriores.map(enBase)) : enBase(ultima));
  const total = producto.total ?? (costo ? redondear(base * costo) : null);
  return {
    ...enUnidad(base, insumo.unidad_base),
    total,
    estimados: [leida ? null : 'cantidad', producto.total == null && total ? 'total' : null].filter(Boolean),
  };
}

// Dónde se suelen comprar esos insumos: el último lugar de cada uno, el que más se repite. '' si nunca se compraron.
export function estimarLugar(insumos, compras) {
  const veces = new Map();
  for (const id of insumos) {
    const lugar = compras.find((c) => c.insumo_id === id && c.proveedor)?.proveedor;
    if (lugar) veces.set(lugar, (veces.get(lugar) || 0) + 1);
  }
  return [...veces].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}
