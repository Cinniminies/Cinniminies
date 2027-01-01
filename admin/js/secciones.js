// Las secciones de la app: [ruta, texto, ícono, grupo]. De acá salen la barra del celular, su panel y el menú lateral de
// las pantallas grandes. "Venta" es la acción principal: va al medio de la barra y arriba de todo en el menú lateral (por CSS).
export const SECCIONES = [
  ['panel', 'Inicio', 'inicio'],
  ['ventas', 'Ventas', 'ventas'],
  ['venta', 'Venta', 'nuevo'],
  ['plan', 'Plan', 'reloj', 'Producción'],
  ['tandas', 'Tandas', 'roll', 'Producción'],
  ['stock', 'Stock', 'stock', 'Producción'],
  ['compras', 'Compras', 'bolsa', 'Producción'],
  ['comprar', '¿Qué compro?', 'carrito', 'Producción'],
  ['pedidos', 'Pedidos web', 'carrito', 'Negocio'],
  ['clientes', 'Clientes', 'clientes', 'Negocio'],
  ['recomendaciones', 'Recomendaciones', 'regalo', 'Negocio'],
  ['promos', 'Promociones', 'etiqueta', 'Negocio'],
  ['gastos', 'Gastos e ingresos', 'gasto', 'Negocio'],
  ['cierre', 'Cierre de mes', 'grafico', 'Negocio'],
  ['sabores', 'Sabores y recetas', 'roll', 'Catálogo'],
  ['formatos', 'Formatos', 'caja', 'Catálogo'],
  ['precios', 'Precios', 'etiqueta', 'Catálogo'],
  ['insumos', 'Insumos', 'bolsa', 'Catálogo'],
  ['catalogo', 'Costos y márgenes', 'grafico', 'Catálogo'],
  ['web', 'Textos e imágenes', 'etiqueta', 'Web y cuenta'],
  ['redes', 'Instagram', 'redes', 'Web y cuenta'],
  ['visitas', 'Visitas', 'grafico', 'Web y cuenta'],
  ['cuenta', 'Cuenta', 'llave', 'Web y cuenta'],
];

// Las que están siempre a mano en la barra del celular.
export const EN_LA_BARRA = ['panel', 'venta'];

// Las que se ven apenas se abre el panel "Más": las más abiertas entre octubre y diciembre de 2026, según las consultas
// que recibió la base. Van fijas: si cambiaran de lugar solas, habría que buscarlas cada vez.
export const MAS_USADAS = ['ventas', 'stock', 'tandas', 'pedidos', 'compras', 'plan'];

// Las pestañas de Producción, en el orden en que se pasan deslizando.
export const PRODUCCION = SECCIONES.filter(([, , , grupo]) => grupo === 'Producción');

// Lugar de una pantalla ('#/stock') entre las pestañas de Producción, o -1 si no es una de ellas.
export const lugarEnProduccion = (hash) => PRODUCCION.findIndex(([ruta]) => hash === `#/${ruta}`);
