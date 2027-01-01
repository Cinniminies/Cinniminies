// Gestos con el dedo. Con mouse no hacen nada: ahí están los botones.

const MINIMO = 8; // px que se mueve el dedo antes de saber si es un toque o un arrastre
const ENVION = 300; // ms que "sigue de largo" el dedo al soltar: un tirón corto y rápido vale como uno largo

// A qué tope va el panel al soltarlo: el más cercano a donde lo llevaba el envión. `topes`: alturas en px, de menor a mayor.
export function topeMasCercano(avance, velocidad, topes) {
  const destino = avance + velocidad * ENVION;
  const distancias = topes.map((tope) => Math.abs(tope - destino));
  return distancias.indexOf(Math.min(...distancias));
}

// A qué lugar se pasa al deslizar de costado (el dedo a la izquierda trae la siguiente), o null si no alcanza o no hay más.
export function vecinoAlDeslizar(lugar, { corrido, velocidad, ancho, cantidad }) {
  const destino = corrido + velocidad * ENVION;
  if (Math.abs(destino) < ancho * 0.35 || Math.sign(destino) !== Math.sign(corrido)) return null;
  const vecino = lugar - Math.sign(corrido);
  return vecino >= 0 && vecino < cantidad ? vecino : null;
}

// Avisa mientras un dedo se arrastra por `zona` en un eje ('x' o 'y'): `mueve(corrido)` en px y, al soltar,
// `suelta(corrido, velocidad)` en px y px/ms. `empieza(evento)` dice si ese toque puede ser un arrastre.
// La zona necesita el `touch-action` que le deje ese eje a la app; si no, el navegador corta el gesto para scrollear.
export function arrastrar(zona, eje, { empieza, mueve, suelta }) {
  let dedo = null;
  let soltado = -Infinity;
  const corridoDe = (e) => (eje === 'x' ? [e.clientX - dedo.x, e.clientY - dedo.y] : [e.clientY - dedo.y, e.clientX - dedo.x]);

  zona.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !e.isPrimary || !empieza(e)) return;
    dedo = { id: e.pointerId, x: e.clientX, y: e.clientY, arrastra: false, corrido: 0, velocidad: 0, hora: e.timeStamp };
  });
  zona.addEventListener('pointermove', (e) => {
    if (e.pointerId !== dedo?.id) return;
    const [corrido, alCostado] = corridoDe(e);
    if (!dedo.arrastra) {
      if (Math.hypot(corrido, alCostado) < MINIMO) return;
      if (Math.abs(corrido) <= Math.abs(alCostado)) { dedo = null; return; }
      dedo.arrastra = true;
      zona.setPointerCapture(e.pointerId);
    }
    dedo.velocidad = (corrido - dedo.corrido) / Math.max(1, e.timeStamp - dedo.hora);
    dedo.corrido = corrido;
    dedo.hora = e.timeStamp;
    mueve(corrido);
  });
  const terminar = (e, { cortado }) => {
    if (e.pointerId !== dedo?.id) return;
    const { arrastra, corrido, velocidad, hora } = dedo;
    dedo = null;
    if (!arrastra) return;
    soltado = e.timeStamp;
    const quieto = e.timeStamp - hora > 80; // frenó antes de soltar: no hay envión
    if (cortado) suelta(0, 0); else suelta(corrido, quieto ? 0 : velocidad);
  };
  zona.addEventListener('pointerup', (e) => terminar(e, { cortado: false }));
  zona.addEventListener('pointercancel', (e) => terminar(e, { cortado: true }));
  // Soltar arriba de un link no es tocarlo.
  zona.addEventListener('click', (e) => {
    if (e.timeStamp - soltado > 300) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
}
