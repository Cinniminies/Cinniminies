import { normalizar, redondear, sumar } from './util.js';

// Reglas que entienden un ticket: de los renglones de texto del OCR a { comercio, fecha, total, productos }. De todo lo
// impreso solo interesa qué se compró, cuánto, a qué precio y dónde; lo demás se ignora.

const MONTO = String.raw`(?:\d{1,3}(?:[.,]\d{3})+|\d+)[.,]\d{2}(?!\d)`;
const DECIMAL = String.raw`\d+(?:[.,]\d+)?`;
const POR = String.raw`\s*(un|u|uds?|kgs?|gr?|lts?|l|n\/a)?\.?\s*-?\s*`;
// "HARINA 0000 1KG 45,00": el monto cierra el renglón. Sin centavos solo vale con el signo de pesos.
const PRODUCTO = new RegExp(String.raw`^(.*?)(?:^|[\s:$])(-?)\s*\$?\s*(${MONTO}|(?<=\$\s*)\d+)\s*(-?)$`);
const MONTO_FINAL = new RegExp(String.raw`(${MONTO}|(?<=\$\s*)\d+)$`);
// "2,000 UN X 45,00" o "1,00 62,29 62,29" (a veces la x no se lee).
const CANTIDAD = new RegExp(String.raw`^(${DECIMAL})${POR}[x*zk]?\s*\$?\s*(${MONTO})(?:\s+\$?\s*(\S+))?$`, 'i');
// "HARINA 2 x 45,00 90,00": todo en el mismo renglón.
const CON_CANTIDAD = new RegExp(String.raw`^(.*[a-zñ].*?)\s+(${DECIMAL})${POR}[x*]\s*\$?\s*(${MONTO})\s+\$?\s*(${MONTO})$`, 'i');

const ENCABEZADO = /factura|ticket|\br\.?u\.?[tc]\b|moneda|contado|\bfecha\b|\bcaja\b|concepto|descripcion/;
const TOTAL = /^\W*total\b(?!\s*(iva|articulos|items))/;
const SUBTOTAL = /^\W*sub\s*-?total\b/;
const FIN = /^\W*(detalle|adenda|debito|credito|tarjeta|efectivo|cambio|vuelto|iva|redondeo)\b/;
const DESCUENTO = /\b(descuento|desc|dto|bonificacion|bonif)\b/;

// "1.234,50" y "1,234.50" → 1234.5: los dos últimos números después de un punto o una coma son los centavos.
function montoDe(texto) {
  const [, entero, centavos] = texto.match(/^(.*?)(?:[.,](\d{2}))?$/);
  return Number(`${entero.replace(/\D/g, '')}.${centavos || 0}`);
}
const decimalDe = (texto) => Number(texto.replace(',', '.'));
const parecidos = (a, b) => Math.abs(a - b) < 0.02 * Math.max(a, b);

const conCeros = (numero) => numero.replace(/[OC]/gi, '0');

// Deja el renglón como lo esperan las reglas: sin la marca de IVA del final ("[22%]") ni signos que el OCR confunde.
const limpiar = (linea) => linea.replace(/[×✕]/g, 'x').replace(/[_|]/g, ' ')
  // Un cero leído como O o C adentro de un número: "1.0C0", "6OOML".
  .replace(/\b\d[\dOC]*[.,][\dOC]+\b/g, conCeros)
  .replace(/\d[\dO]*O(?=(ml|cc|g|kg?)\b)/gi, conCeros)
  .replace(/\s*[[(]\s*\d+\s*%?\s*[\])]?\s*$/, '').replace(/\s+/g, ' ').trim();
// Sin el código de barras ni la marca "(M)" de adelante.
const nombreDe = (texto) => texto.replace(/^(\(\w\)|\d{4,}\b)\s*/, '').replace(/[\s.:$-]+$/, '').trim();
const esNombre = (texto) => (texto.match(/\p{L}/gu) || []).length >= 3 && !texto.startsWith('(');

// { unidades, medida ('kg', 'un'… o null), precio, total } de un renglón de cantidad por precio, o null.
function cantidadDe(linea) {
  const partes = linea.match(CANTIDAD);
  if (!partes) return null;
  const [, unidades, medida, precio, total] = partes;
  const esMonto = total && new RegExp(`^${MONTO}$`).test(total);
  const porPrecio = redondear(decimalDe(unidades) * montoDe(precio));
  return {
    unidades: decimalDe(unidades), medida: medida?.toLowerCase() ?? null,
    total: esMonto ? montoDe(total) : porPrecio, porPrecio, conTotal: Boolean(total),
  };
}

// { descripcion, total, unidades, medida } de un renglón con nombre y monto, o null. El total es negativo si es un descuento.
function productoDe(linea) {
  const junto = linea.match(CON_CANTIDAD);
  if (junto) {
    const [, nombre, unidades, medida, , total] = junto;
    return {
      descripcion: nombreDe(nombre), total: montoDe(total), unidades: decimalDe(unidades), medida: medida?.toLowerCase() ?? null,
    };
  }
  const partes = linea.match(PRODUCTO);
  if (!partes) return null;
  const [, nombre, menosAntes, monto, menosDespues] = partes;
  const resta = menosAntes || menosDespues || DESCUENTO.test(normalizar(nombre));
  const [, adelante, resto] = nombre.match(/^(\d{1,2})\s*x\s+(.+)$/i) || [null, null, nombre];
  const descripcion = nombreDe(resto);
  if (!resta && !esNombre(descripcion)) return null;
  return { descripcion, total: montoDe(monto) * (resta ? -1 : 1), unidades: adelante ? Number(adelante) : null, medida: null };
}

// Los productos entre el encabezado y el total: [{ descripcion, total, unidades, medida }]. Un nombre suelto, sin monto,
// queda con total null: puede ser un producto al que no se le leyó el precio.
function productosDe(lineas) {
  const productos = [];
  let suelta = null; // una cantidad que puede ser del producto de abajo
  let nombre = null; // un nombre sin monto: el monto puede venir en el renglón de abajo
  const soltarNombre = () => {
    if (nombre) productos.push({ descripcion: nombreDe(nombre), total: null, unidades: null, medida: null });
    nombre = null;
  };
  for (const linea of lineas) {
    const cantidad = cantidadDe(linea);
    const ultimo = productos.at(-1);
    if (cantidad) {
      const { unidades, medida, total } = cantidad;
      if (!nombre && ultimo?.total && !ultimo.unidades && parecidos(ultimo.total, cantidad.porPrecio)) {
        Object.assign(ultimo, { unidades, medida });
      } else if (nombre) {
        productos.push({ descripcion: nombreDe(nombre), total, unidades, medida });
        // Sin su propio total, la cantidad también puede ser del producto que sigue.
        suelta = cantidad.conTotal ? null : { ...cantidad, producto: productos.at(-1) };
        nombre = null;
      } else {
        suelta = cantidad;
      }
      continue;
    }
    const producto = productoDe(linea);
    if (!producto) {
      soltarNombre();
      if (esNombre(linea)) nombre = linea;
      continue;
    }
    if (producto.total < 0) {
      if (ultimo?.total) ultimo.total = redondear(ultimo.total + producto.total);
      continue;
    }
    if (suelta && !producto.unidades && parecidos(producto.total, suelta.porPrecio)) {
      if (suelta.producto) productos.splice(productos.indexOf(suelta.producto), 1);
      Object.assign(producto, { unidades: suelta.unidades, medida: suelta.medida });
    }
    suelta = null;
    soltarNombre();
    productos.push(producto);
  }
  soltarNombre();
  return productos;
}

// Algunos tickets listan los precios sin IVA, o descuentan al final: lo que se pagó de más o de menos entre el subtotal y
// el total se reparte en proporción, porque interesa lo que costó cada producto.
function repartirDiferencia(productos, subtotal, total) {
  const suma = sumar(productos, (p) => p.total);
  const diferencia = Math.abs(total - subtotal);
  if (!subtotal || !total || diferencia < 1 || Math.abs(suma - subtotal) > diferencia / 4) return productos;
  return productos.map((p) => ({ ...p, total: p.total && redondear(p.total * total / subtotal) }));
}

// La primera fecha impresa que puede ser la de la compra: ni futura ni de hace más de un año (un número mal leído).
function fechaDe(lineas, hoy) {
  const haceUnAnio = `${Number(hoy.slice(0, 4)) - 1}${hoy.slice(4)}`;
  for (const linea of lineas) {
    for (const [, d, m, a] of linea.matchAll(/\b(\d{2})[/-](\d{2})[/-](20\d{2}|\d{2})\b/g)) {
      const fecha = `${a.length === 2 ? `20${a}` : a}-${m}-${d}`;
      if (!Number.isNaN(Date.parse(fecha)) && fecha <= hoy && fecha >= haceUnAnio) return fecha;
    }
  }
  return null;
}

const GENERICAS = /\b(super|supermercados?|despensa|almacen|verduleria|fruteria|panaderia|autoservice|s\.?a|srl)\b\.?/g;
const soloLetras = (texto) => normalizar(texto).replace(/[^a-z0-9]/g, '');

// El comercio, del encabezado: uno de los `lugares` ya usados ('Super "La Espiga"' aparece como "LA ESPIGA SRL") o, si
// es nuevo, el primer nombre impreso. Null si no hay ninguno.
function comercioDe(encabezado, lugares) {
  const impreso = encabezado.map(soloLetras);
  const conocido = lugares.find((lugar) => {
    const distintivo = soloLetras(normalizar(lugar).replace(GENERICAS, ''));
    const buscado = distintivo.length >= 4 ? distintivo : soloLetras(lugar);
    return buscado.length >= 4 && impreso.some((texto) => texto.includes(buscado));
  });
  const primero = encabezado.find((linea) => esNombre(linea) && !ENCABEZADO.test(normalizar(linea)));
  return conocido ?? primero ?? null;
}

// Renglones del OCR → { comercio, fecha, total, productos: [{ descripcion, total, unidades, medida }] }; lo que no se leyó
// va en null. `lugares`: los comercios donde ya se compró; `hoy`: AAAA-MM-DD.
export function interpretarTicket(renglones, { lugares, hoy }) {
  const lineas = renglones.map(limpiar).filter(Boolean);
  const claves = lineas.map(normalizar);
  const montoFinal = (i) => {
    const partes = lineas[i]?.match(MONTO_FINAL);
    return partes ? montoDe(partes[1]) : null;
  };
  const esProducto = (i) => (cantidadDe(lineas[i]) || productoDe(lineas[i])) && !TOTAL.test(claves[i]) && !SUBTOTAL.test(claves[i]);
  const desde = lineas.findIndex((_, i) => esProducto(i));
  const finDesde = desde < 0 ? 0 : desde;
  const iTotal = claves.findIndex((clave, i) => i >= finDesde && TOTAL.test(clave));
  const total = iTotal < 0 ? null : montoFinal(iTotal) ?? montoFinal(iTotal + 1) ?? null;
  if (desde < 0) return { comercio: comercioDe(lineas.slice(0, 4), lugares), fecha: fechaDe(lineas, hoy), total, productos: [] };

  const fin = claves.findIndex((clave, i) => i >= desde && (TOTAL.test(clave) || SUBTOTAL.test(clave) || FIN.test(clave)));
  const hasta = fin < 0 ? lineas.length : fin;
  // Los nombres sin monto de arriba del primer producto cuentan solo si ya pasó el encabezado.
  const ultimoEncabezado = claves.slice(0, desde).findLastIndex((clave) => ENCABEZADO.test(clave));
  const inicio = ultimoEncabezado < 0 ? Math.max(0, desde - 1) : ultimoEncabezado + 1;
  const subtotal = sumar(lineas.map((_, i) => i).filter((i) => i >= hasta && SUBTOTAL.test(claves[i])), montoFinal);
  return {
    comercio: comercioDe(lineas.slice(0, inicio), lugares),
    fecha: fechaDe(lineas, hoy),
    total,
    productos: repartirDiferencia(productosDe(lineas.slice(inicio, hasta)), subtotal, total),
  };
}
