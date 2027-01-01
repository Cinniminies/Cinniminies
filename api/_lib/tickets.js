// Lee los tickets que se suben desde /admin → Compras: baja la foto del bucket privado, la pasa por el OCR y deja los
// renglones en la tabla `tickets`, para que alguien los revise.
const { encabezados, rpc } = require('./supabase.js');

async function bajarFoto(ruta, { url, clave, fetch: pedir = fetch }) {
  const r = await pedir(`${url}/storage/v1/object/tickets/${ruta}`, { headers: encabezados(clave) });
  if (!r.ok) throw new Error(`Storage respondió ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function anotar(id, cambios, { url, clave, fetch: pedir = fetch }) {
  const guardar = () => pedir(`${url}/rest/v1/tickets?id=eq.${id}`, {
    method: 'PATCH',
    headers: { ...encabezados(clave), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(cambios),
  });
  // El OCR no suelta el procesador por varios segundos y la conexión que quedó abierta se corta: el primer intento puede
  // salir por ella y fallar. Repetirlo no duplica nada.
  const r = await guardar().catch(guardar);
  if (!r.ok) throw new Error(`Supabase respondió ${r.status} al anotar el ticket`);
}

// La ruta de la foto si hay que leerla, o null si ya se leyó o la está leyendo otro pedido.
const tomarTicket = (id, conf) => rpc('tomar_ticket', { p_id: id }, conf);

// Lee la foto con `leerRenglones(buffer)` y anota el resultado. Devuelve si se leyó algo.
async function leerTicket({ id, ruta }, conf, leerRenglones) {
  let renglones = [];
  try {
    renglones = await leerRenglones(await bajarFoto(ruta, conf));
  } catch (e) {
    console.error('Lectura del ticket:', e.message);
  }
  const leido = renglones.length > 0;
  await anotar(id, leido ? { estado: 'leido', renglones } : { estado: 'fallo' }, conf);
  return leido;
}

module.exports = { tomarTicket, leerTicket };
