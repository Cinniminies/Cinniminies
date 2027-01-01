import { numero, pesos, sumar } from './util.js';
import { textoPanel } from './textos.js';

// Cuentas de la carga de compras, sin pantalla: las usan Compras, la revisión de un ticket (ticket.js) y las pérdidas.

// En qué se carga una cantidad según la unidad base del insumo (la primera es la de siempre: la de los precios) y
// cuánto vale cada una en la unidad base. registrar_compra acepta estas mismas.
export const UNIDADES_CARGA = { g: ['kg', 'g'], ml: ['L', 'ml'], un: ['un'], paq: ['paq'], cm: ['m', 'cm'] };
export const FACTOR_UNIDAD = { g: 1, kg: 1000, ml: 1, L: 1000, un: 1, paq: 1, cm: 1, m: 100 };

// Cómo se muestra el precio de un insumo: el costo por gramo se lee por kg → { unidad: 'kg', factor: 1000 }.
export function presentacion(unidadBase) {
  const [unidad] = UNIDADES_CARGA[unidadBase];
  return { unidad, factor: FACTOR_UNIDAD[unidad] };
}

// "= 5.000 g · $40 por kg (antes $38)": a cuánto sale una compra { cantidad, unidad, total } contra el costo de ahora
// (por unidad base). Vacío si falta algún dato.
export function precioDeCompra(insumo, compra, costoActual) {
  const base = Number(compra.cantidad) * FACTOR_UNIDAD[compra.unidad];
  const total = Number(compra.total);
  if (!insumo || !base || !total) return '';
  const { unidad, factor } = presentacion(insumo.unidad_base);
  const antes = costoActual ? ` (antes ${pesos(costoActual * factor)})` : '';
  return `= ${numero(base)} ${insumo.unidad_base} · ${pesos(total / base * factor)} por ${unidad}${antes}`;
}

// Diferencia en pesos que se acepta entre la suma y el total: los tickets redondean.
const REDONDEO = 1;

// Compara la suma de los renglones con el total del ticket: { coincide, suma }. `coincide` es null si no se leyó el total.
export function controlarSuma(renglones, total) {
  const suma = sumar(renglones, (r) => r.total);
  return { suma, coincide: total == null ? null : Math.abs(suma - total) <= REDONDEO };
}

// Renglón revisado → lo que recibe registrar_compras, o un Error si le falta algo.
export function compraDeRenglon(r, { fecha, proveedor }) {
  const esOtro = r.insumo === '__otro';
  if (!r.insumo || !(Number(r.total) > 0) || !r.descripcion.trim() || (!esOtro && !(Number(r.cantidad) > 0))) {
    throw new Error(textoPanel('panel.compras.ticket_falta_dato', 'Completá qué es, la cantidad y el total de "{producto}"',
      { producto: r.descripcion }));
  }
  const compra = { fecha, proveedor, descripcion: r.descripcion, total: Number(r.total) };
  return esOtro
    ? { ...compra, categoria: 'otro' }
    : { ...compra, insumo_id: r.insumo, cantidad: Number(r.cantidad), unidad: r.unidad };
}
