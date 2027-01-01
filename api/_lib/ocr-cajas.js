// Cuentas del OCR, sin la foto ni los modelos: de la salida de los modelos de PaddleOCR a renglones de texto. Las usa
// ocr.js.

const UMBRAL_TEXTO = 0.3; // desde qué probabilidad un punto del mapa es texto
const UMBRAL_CAJA = 0.5; // probabilidad media mínima de una caja entera
const AGRANDAR = 1.6; // el modelo marca el centro de las letras: la caja se agranda para no cortarlas
const LADO_MINIMO = 3;

// Zonas de puntos vecinos con texto: [{ bordes: [[x, y]…], media }]. De cada fila alcanza con sus dos puntas.
function zonasDeTexto(mapa, ancho, alto) {
  const visto = new Uint8Array(mapa.length);
  const zonas = [];
  for (let inicio = 0; inicio < mapa.length; inicio++) {
    if (visto[inicio] || mapa[inicio] <= UMBRAL_TEXTO) continue;
    const puntas = new Map();
    const pila = [inicio];
    visto[inicio] = 1;
    let suma = 0;
    let puntos = 0;
    while (pila.length) {
      const i = pila.pop();
      const x = i % ancho;
      const y = (i - x) / ancho;
      suma += mapa[i];
      puntos++;
      const punta = puntas.get(y);
      if (!punta) puntas.set(y, [x, x]);
      else if (x < punta[0]) punta[0] = x;
      else if (x > punta[1]) punta[1] = x;
      for (let vy = Math.max(0, y - 1); vy <= Math.min(alto - 1, y + 1); vy++) {
        for (let vx = Math.max(0, x - 1); vx <= Math.min(ancho - 1, x + 1); vx++) {
          const vecino = vy * ancho + vx;
          if (!visto[vecino] && mapa[vecino] > UMBRAL_TEXTO) { visto[vecino] = 1; pila.push(vecino); }
        }
      }
    }
    const bordes = [...puntas].flatMap(([y, [desde, hasta]]) => [[desde, y], [hasta, y]]);
    zonas.push({ bordes, media: suma / puntos });
  }
  return zonas;
}

// El contorno convexo de una lista de puntos.
function contorno(puntos) {
  const orden = [...puntos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const giro = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const mitad = (lista) => {
    const lado = [];
    for (const p of lista) {
      while (lado.length > 1 && giro(lado.at(-2), lado.at(-1), p) <= 0) lado.pop();
      lado.push(p);
    }
    return lado.slice(0, -1);
  };
  return [...mitad(orden), ...mitad(orden.reverse())];
}

// El rectángulo más chico que encierra los puntos, inclinado lo que haga falta: { x, y (centro), ancho, alto, angulo }.
function rectanguloMinimo(puntos) {
  const borde = contorno(puntos);
  let mejor = null;
  borde.forEach((a, i) => {
    const b = borde[(i + 1) % borde.length];
    // Un rectángulo girado 90° es el mismo: se toma el giro que deja el texto acostado.
    const cuarto = Math.PI / 2;
    const crudo = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const angulo = crudo - Math.round(crudo / cuarto) * cuarto;
    const [cos, sen] = [Math.cos(angulo), Math.sin(angulo)];
    const us = borde.map(([x, y]) => x * cos + y * sen);
    const vs = borde.map(([x, y]) => y * cos - x * sen);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const area = (u1 - u0) * (v1 - v0);
    if (mejor && area >= mejor.area) return;
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
    mejor = { area, x: u * cos - v * sen, y: u * sen + v * cos, ancho: u1 - u0, alto: v1 - v0, angulo };
  });
  return mejor;
}

// Mapa de probabilidad del modelo de detección → cajas con texto, en la escala del mapa.
function cajasDeTexto(mapa, ancho, alto) {
  const cajas = [];
  for (const { bordes, media } of zonasDeTexto(mapa, ancho, alto)) {
    if (media < UMBRAL_CAJA || bordes.length < 2 * LADO_MINIMO) continue;
    const caja = rectanguloMinimo(bordes);
    if (Math.min(caja.ancho, caja.alto) < LADO_MINIMO) continue;
    const margen = (caja.ancho * caja.alto * AGRANDAR) / (2 * (caja.ancho + caja.alto));
    cajas.push({ x: caja.x, y: caja.y, ancho: caja.ancho + 2 * margen, alto: caja.alto + 2 * margen, angulo: caja.angulo });
  }
  return cajas;
}

// Salida del modelo de lectura (pasos × clases) → { texto, confianza }. La clase 0 es "nada"; la última, el espacio. Una
// letra repetida en pasos seguidos es la misma letra.
function descifrar(datos, pasos, clases, letras) {
  let texto = '';
  let suma = 0;
  let leidas = 0;
  let anterior = 0;
  for (let paso = 0; paso < pasos; paso++) {
    let mejor = 0;
    for (let c = 1; c < clases; c++) if (datos[paso * clases + c] > datos[paso * clases + mejor]) mejor = c;
    if (mejor && mejor !== anterior) {
      texto += letras[mejor - 1] ?? ' ';
      suma += datos[paso * clases + mejor];
      leidas++;
    }
    anterior = mejor;
  }
  return { texto: texto.trim(), confianza: leidas ? suma / leidas : 0 };
}

// Cajas leídas ({ x, y, ancho, alto, angulo, texto }) → los renglones del ticket, de arriba a abajo. Un papel curvo no
// tiene una sola inclinación: la altura de cada par de cajas se compara siguiendo la inclinación de las dos.
function renglones(cajas) {
  const distancia = (a, b) => Math.abs(b.y - a.y - (b.x - a.x) * Math.tan((a.angulo + b.angulo) / 2));
  const sePisan = (a, b) => Math.abs(a.x - b.x) < (a.ancho + b.ancho) / 2 * 0.8;
  const pares = cajas.flatMap((a, i) => cajas.slice(i + 1)
    .filter((b) => !sePisan(a, b) && distancia(a, b) < 0.5 * Math.min(a.alto, b.alto))
    .map((b) => ({ a, b, d: distancia(a, b) / Math.min(a.alto, b.alto) + Math.abs(a.x - b.x) * 1e-5 })))
    .sort((p, q) => p.d - q.d);
  const filaDe = new Map(cajas.map((c) => [c, [c]]));
  // Primero los pares más alineados: así un total no se pega al producto de arriba.
  for (const { a, b } of pares) {
    const [fa, fb] = [filaDe.get(a), filaDe.get(b)];
    if (fa === fb || fa.some((c) => fb.some((otra) => sePisan(c, otra)))) continue;
    fa.push(...fb);
    for (const c of fb) filaDe.set(c, fa);
  }
  const filas = [...new Set(filaDe.values())].map((fila) => fila.sort((a, b) => a.x - b.x));
  const altura = (fila) => fila.reduce((total, c) => total + c.y, 0) / fila.length;
  return filas.sort((a, b) => altura(a) - altura(b)).map((fila) => fila.map((c) => c.texto).join(' '));
}

module.exports = { cajasDeTexto, descifrar, renglones };
