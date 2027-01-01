// Lee el texto de una foto con PaddleOCR (PP-OCRv5 liviano), en la función de Vercel: sin servicios de afuera ni costo por
// foto. El motor es onnxruntime-web (WebAssembly) porque el nativo, onnxruntime-node, pesa más de lo que entra en una función.
const fs = require('node:fs');
const path = require('node:path');
const { cajasDeTexto, descifrar, renglones } = require('./ocr-cajas.js');

const LADO_MAX = 2000; // de la foto donde se buscan los textos
const LADO_MIN = 736;
const MULTIPLO = 32; // el modelo de detección pide medidas múltiplo de 32
const ALTO_LECTURA = 48; // alto de renglón que espera el modelo de lectura
const ANCHO_MINIMO = 96;
const CONFIANZA_MINIMA = 0.5;
const CANALES = 3;

const archivo = (nombre) => fs.readFileSync(path.join(__dirname, '..', '_modelos', nombre));

// Los modelos se cargan una vez y quedan para la próxima foto, mientras Vercel no apague la función.
let cargados;
const cargar = () => cargados ??= (async () => {
  const ort = require('onnxruntime-web');
  ort.env.wasm.numThreads = 1; // la función tiene un solo procesador
  const [deteccion, lectura] = await Promise.all(['pp-ocrv5-deteccion.onnx', 'pp-ocrv5-lectura-latin.onnx']
    .map((nombre) => ort.InferenceSession.create(archivo(nombre))));
  return { ort, deteccion, lectura, letras: archivo('pp-ocrv5-letras-latin.txt').toString('utf8').split('\n') };
})();

async function correr(ort, sesion, valores, ancho, alto) {
  const entrada = new ort.Tensor('float32', valores, [1, CANALES, alto, ancho]);
  const salida = await sesion.run({ [sesion.inputNames[0]]: entrada });
  return salida[sesion.outputNames[0]];
}

// Los puntos como los espera PaddleOCR: por canal, azul primero, de -1 a 1. `color(x, y, canal)` da el valor de 0 a 255.
function entradaDe(ancho, alto, color) {
  const valores = new Float32Array(CANALES * ancho * alto);
  let i = 0;
  for (let canal = CANALES - 1; canal >= 0; canal--) {
    for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) valores[i++] = color(x, y, canal) / 127.5 - 1;
  }
  return valores;
}

async function buscarCajas({ ort, deteccion }, foto) {
  const achicar = Math.min(1, LADO_MAX / Math.max(foto.ancho, foto.alto));
  const escala = Math.max(achicar, LADO_MIN / Math.min(foto.ancho, foto.alto));
  const medida = (lado) => Math.max(1, Math.round(lado * escala / MULTIPLO)) * MULTIPLO;
  const [ancho, alto] = [medida(foto.ancho), medida(foto.alto)];
  const puntos = await foto.imagen.clone().resize(ancho, alto, { fit: 'fill' }).raw().toBuffer();
  const valores = entradaDe(ancho, alto, (x, y, canal) => puntos[(y * ancho + x) * CANALES + canal]);
  const { data: mapa } = await correr(ort, deteccion, valores, ancho, alto);
  const [ex, ey] = [foto.ancho / ancho, foto.alto / alto];
  return cajasDeTexto(mapa, ancho, alto)
    .map((c) => ({ ...c, x: c.x * ex, y: c.y * ey, ancho: c.ancho * ex, alto: c.alto * ey }));
}

// El color de la foto en un punto con decimales: el promedio de los cuatro vecinos, según lo cerca que esté de cada uno.
function colorEn({ puntos, ancho, alto }, x, y, canal) {
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  if (x0 < 0 || y0 < 0 || x0 >= ancho - 1 || y0 >= alto - 1) return 127.5;
  const i = (y0 * ancho + x0) * CANALES + canal;
  const [fx, fy] = [x - x0, y - y0];
  const abajo = i + ancho * CANALES;
  return (puntos[i] * (1 - fx) + puntos[i + CANALES] * fx) * (1 - fy)
    + (puntos[abajo] * (1 - fx) + puntos[abajo + CANALES] * fx) * fy;
}

// Endereza el texto de una caja, lo lleva al alto que espera el modelo y lo lee.
async function leerCaja({ ort, lectura, letras }, foto, caja) {
  const escala = caja.alto / ALTO_LECTURA;
  const anchoTexto = Math.ceil(caja.ancho / escala);
  const ancho = Math.max(ANCHO_MINIMO, anchoTexto);
  const [cos, sen] = [Math.cos(caja.angulo) * escala, Math.sin(caja.angulo) * escala];
  const valores = entradaDe(ancho, ALTO_LECTURA, (x, y, canal) => {
    if (x >= anchoTexto) return 127.5;
    const [dx, dy] = [x + 0.5 - anchoTexto / 2, y + 0.5 - ALTO_LECTURA / 2];
    return colorEn(foto, caja.x + dx * cos - dy * sen, caja.y + dx * sen + dy * cos, canal);
  });
  const { data, dims: [, pasos, clases] } = await correr(ort, lectura, valores, ancho, ALTO_LECTURA);
  return { ...caja, ...descifrar(data, pasos, clases, letras) };
}

// Una foto (Buffer) → los renglones de texto, de arriba a abajo.
async function leerRenglones(buffer) {
  const modelos = await cargar();
  // rotate() sin ángulo la endereza según cómo estaba el celular.
  const imagen = require('sharp')(buffer).rotate().flatten({ background: '#fff' }).toColourspace('srgb');
  const { data: puntos, info } = await imagen.clone().raw().toBuffer({ resolveWithObject: true });
  const foto = { imagen, puntos, ancho: info.width, alto: info.height };
  const leidas = [];
  for (const caja of await buscarCajas(modelos, foto)) leidas.push(await leerCaja(modelos, foto, caja));
  return renglones(leidas.filter((c) => c.texto && c.confianza >= CONFIANZA_MINIMA));
}

module.exports = { leerRenglones };
