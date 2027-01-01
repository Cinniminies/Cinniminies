// Versión exacta a propósito: con @2 entraba sola cualquier versión nueva, aunque viniera comprometida, y corría con la
// sesión de admin. Para actualizar, cambiar el número a mano después de revisar las notas de la versión.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// Clave de este dispositivo: se genera una vez y viaja en cada pedido (encabezado x-dispositivo). La base
// solo deja leer y escribir desde dispositivos autorizados (/admin → Más → Cuenta → Dispositivos). Si el navegador no
// guarda datos (incógnito), no hay clave y no se puede autorizar.
function claveDispositivo() {
  try {
    let clave = localStorage.getItem('cinniminies.dispositivo');
    if (!clave) {
      clave = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('cinniminies.dispositivo', clave);
    }
    return clave;
  } catch {
    return '';
  }
}

// Funciones de la base que solo leen. Cualquier otra cuenta como escritura: si falta una acá, a lo sumo se vuelve a
// ver "Cargando…"; al revés, se mostraría un dato viejo justo después de guardar.
const FUNCIONES_DE_LECTURA = new Set(['cajas_plan', 'calcular_venta', 'cierre_mes', 'compras_sabado', 'estado_dispositivo',
  'plan_horneado', 'que_comprar', 'resumen_campana', 'resumen_visitas', 'sabado_de_entrega', 'saldo_recomendacion',
  'sin_glaseado_plan']);

// ¿Este pedido a Supabase cambia datos de la base? (Los de sesión y los de fotos no cuentan.)
export function esEscritura(url, metodo = 'GET') {
  const [, recurso] = new URL(url).pathname.split('/rest/v1/');
  if (!recurso || metodo === 'GET' || metodo === 'HEAD') return false;
  return !FUNCIONES_DE_LECTURA.has(recurso.replace('rpc/', ''));
}

// Llama a `fn` cada vez que se escribe algo en la base (para descartar lo que haya en memoria).
let avisarEscritura = () => {};
export const alEscribir = (fn) => { avisarEscritura = fn; };

async function pedir(url, opciones) {
  const respuesta = await fetch(url, opciones);
  if (esEscritura(url, opciones?.method)) avisarEscritura();
  return respuesta;
}

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  // Flujo "implicit" a propósito: el link del mail puede abrirse en otro navegador (en iPhone, Safari
  // en vez de la app instalada) y PKCE solo funciona en el mismo navegador que lo pidió.
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
  global: { headers: { 'x-dispositivo': claveDispositivo() }, fetch: pedir },
});

// Devuelve los datos de una consulta o tira un Error con el mensaje de la base
// (los `raise exception` de las funciones ya vienen en castellano).
export async function q(consulta) {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message || 'Error de conexión');
  return data;
}

export const rpc = (fn, args) => q(sb.rpc(fn, args));

// Cantidad de filas de una tabla que cumplen un filtro, sin traerlas: contar('tandas', (c) => c.eq('sabor_id', id)).
export async function contar(tabla, filtro = (c) => c) {
  const { count, error } = await filtro(sb.from(tabla).select('*', { count: 'exact', head: true }));
  if (error) throw new Error(error.message);
  return count || 0;
}
