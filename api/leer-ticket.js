// POST /api/leer-ticket { id } → lee la foto de un ticket ya subido por /admin → Compras. Contesta enseguida y lee en
// segundo plano; al terminar manda un aviso push. No pide sesión: el id es un uuid al azar que solo crea un admin, cada
// ticket se lee una vez (tomar_ticket) y la respuesta no cuenta nada de él.
const { configuracionLista, responderJson, metodoPermitido, leerCuerpoJson } = require('./_lib/supabase.js');
const { configuracionPush, armarAvisoTicket, mandarAviso } = require('./_lib/push.js');
const { enSegundoPlano } = require('./_lib/segundo-plano.js');
const { tomarTicket, leerTicket } = require('./_lib/tickets.js');

const MAX_CUERPO = 200;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

class ErrorTicket extends Error {}

async function leerYAvisar(ticket, conf) {
  try {
    // El OCR se carga acá para que un problema con los modelos quede anotado en el ticket.
    const leido = await leerTicket(ticket, conf, (foto) => require('./_lib/ocr.js').leerRenglones(foto));
    await mandarAviso(armarAvisoTicket(ticket.id, leido), conf, require('web-push'), configuracionPush());
  } catch (e) {
    console.error('Ticket:', e.message);
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!metodoPermitido(req, res, ['POST'])) return;
  const conf = configuracionLista(res);
  if (!conf) return;
  try {
    const invalido = () => new ErrorTicket('Ticket inválido');
    const cuerpo = await leerCuerpoJson(req, { maximo: MAX_CUERPO, muyGrande: invalido, invalido });
    const id = cuerpo?.id;
    if (typeof id !== 'string' || !UUID.test(id)) throw invalido();
    const ruta = await tomarTicket(id, conf);
    responderJson(res, 202, { ok: true });
    if (ruta) enSegundoPlano(leerYAvisar({ id, ruta }, conf));
  } catch (e) {
    if (e instanceof ErrorTicket) {
      responderJson(res, 400, { error: e.message });
      return;
    }
    console.error(e);
    responderJson(res, 502, { error: 'No se pudo leer el ticket' });
  }
};
