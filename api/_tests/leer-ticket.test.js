// Pruebas de /api/leer-ticket (la lectura en segundo plano de un ticket): node --test api/_tests/*.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../leer-ticket.js');
const { leerTicket } = require('../_lib/tickets.js');
const { armarAvisoTicket } = require('../_lib/push.js');
const { correrHandler, respuestaHttp, sinLogs, supabaseFalso } = require('./_ayudas.js');

const ID = '0b9c2b56-6c1e-4a55-9f0e-2f4d3c1b7a90';
const env = { SUPABASE_SERVICE_ROLE_KEY: 'eyJ' };
const pedir = (body, responder) => correrHandler(handler, { method: 'POST', headers: {}, body }, { env, responder });
const conFoto = (url) => url.includes('/storage/')
  ? { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2]).buffer }
  : respuestaHttp(null);

test('solo acepta el id de un ticket', async () => {
  for (const body of [{}, { id: 'x' }, { id: [ID] }, { id: `${ID}&estado=eq.leido` }]) {
    const { res, llamadas } = await pedir(body);
    assert.equal(res.statusCode, 400);
    assert.equal(llamadas.length, 0);
  }
  assert.equal((await correrHandler(handler, { method: 'GET', headers: {} }, { env })).res.statusCode, 405);
});

test('si el ticket ya se leyó o lo está leyendo otro pedido, no hace nada más', async () => {
  const { res, llamadas } = await pedir({ id: ID }, () => respuestaHttp(null));
  assert.equal(res.statusCode, 202);
  assert.deepEqual(llamadas.map((l) => [l.url.split('/').at(-1), l.cuerpo]), [['tomar_ticket', { p_id: ID }]]);
});

test('guarda los renglones leídos', async () => {
  const { conf, llamadas } = supabaseFalso(conFoto);
  const leido = await leerTicket({ id: ID, ruta: 'a.jpg' }, conf, async (foto) => [`${foto.length} bytes`]);
  assert.equal(leido, true);
  assert.equal(llamadas[0].url, 'https://x/storage/v1/object/tickets/a.jpg');
  assert.equal(llamadas[1].url, `https://x/rest/v1/tickets?id=eq.${ID}`);
  assert.deepEqual(llamadas[1].cuerpo, { estado: 'leido', renglones: ['2 bytes'] });
});

test('sin texto, o si falla la lectura, el ticket queda como fallido', async () => {
  for (const leer of [async () => [], async () => { throw new Error('foto rota'); }]) {
    const { conf, llamadas } = supabaseFalso(conFoto);
    await sinLogs(async () => assert.equal(await leerTicket({ id: ID, ruta: 'a.jpg' }, conf, leer), false));
    assert.deepEqual(llamadas.at(-1).cuerpo, { estado: 'fallo' });
  }
});

test('si la conexión se cortó durante la lectura, anota el resultado en un segundo intento', async () => {
  let intentos = 0;
  const { conf, llamadas } = supabaseFalso((url) => {
    if (url.includes('/rest/') && ++intentos === 1) throw new TypeError('fetch failed');
    return conFoto(url);
  });
  assert.equal(await leerTicket({ id: ID, ruta: 'a.jpg' }, conf, async () => ['TOTAL 10,00']), true);
  assert.deepEqual(llamadas.at(-1).cuerpo, { estado: 'leido', renglones: ['TOTAL 10,00'] });
});

test('el aviso abre la revisión del ticket, o la lista si no se pudo leer', () => {
  assert.equal(armarAvisoTicket(ID, true).url, `/admin/#/compras/${ID}`);
  assert.equal(armarAvisoTicket(ID, false).url, '/admin/#/compras');
});
