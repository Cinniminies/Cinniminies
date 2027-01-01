// Deja una tarea andando después de responder: waitUntil le pide a Vercel que no corte la función hasta que termine.
// Fuera de Vercel no hace falta: la tarea sigue sola.
function enSegundoPlano(tarea) {
  try { require('@vercel/functions').waitUntil(tarea); } catch { /* fuera de Vercel */ }
}

module.exports = { enSegundoPlano };
