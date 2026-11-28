/* Rolls en 3D para el carrusel del menú (carrusel-rolls.js). Cada sabor es un escaneo de un roll de verdad, en
   rolls-3d/<id del sabor>.glb (los prepara scripts/preparar-rolls-3d.py a partir de los de Scaniverse).
   Se dibujan con WebGL a mano, sin librerías, en un solo contexto que comparten todos los rolls. leerGlb no toca la
   página, para poder probarla con node --test. */
globalThis.rolls3d = (() => {
  const CARPETA = 'rolls-3d';
  const GLB = 0x46546c67; // "glTF"
  const BLOQUE_JSON = 0x4e4f534a;
  const BLOQUE_BIN = 0x004e4942;
  const TIPOS = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const TAMANOS = { SCALAR: 1, VEC2: 2, VEC3: 3 };

  // Lee un .glb de un roll (un objeto, una malla con posición, normal, UV e índices, y su textura).
  // Devuelve { posiciones, normales, uvs, indices, imagen: { bytes, tipo } }, con los arreglos apuntando al mismo buffer.
  function leerGlb(buffer) {
    const datos = new DataView(buffer);
    if (datos.getUint32(0, true) !== GLB) throw new Error('No es un archivo .glb');
    const largoJson = datos.getUint32(12, true);
    if (datos.getUint32(16, true) !== BLOQUE_JSON) throw new Error('El .glb no empieza con su JSON');
    const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, largoJson)));
    const inicioBin = 20 + largoJson + 8;
    if (datos.getUint32(inicioBin - 4, true) !== BLOQUE_BIN) throw new Error('El .glb no trae datos binarios');

    const vista = (i) => gltf.bufferViews[i];
    const leer = (i) => {
      const a = gltf.accessors[i];
      const v = vista(a.bufferView);
      const Tipo = TIPOS[a.componentType];
      return new Tipo(buffer, inicioBin + (v.byteOffset || 0) + (a.byteOffset || 0), a.count * TAMANOS[a.type]);
    };
    const primitiva = gltf.meshes[0].primitives[0];
    const textura = gltf.materials[primitiva.material].pbrMetallicRoughness.baseColorTexture;
    const imagen = gltf.images[gltf.textures[textura.index].source];
    const vistaImagen = vista(imagen.bufferView);
    return {
      posiciones: leer(primitiva.attributes.POSITION),
      normales: leer(primitiva.attributes.NORMAL),
      uvs: leer(primitiva.attributes.TEXCOORD_0),
      indices: leer(primitiva.indices),
      imagen: {
        bytes: new Uint8Array(buffer, inicioBin + (vistaImagen.byteOffset || 0), vistaImagen.byteLength),
        tipo: imagen.mimeType,
      },
    };
  }

  // Baja el .glb del sabor `id` y lo deja listo para WebGL: la malla de leerGlb con la imagen ya decodificada.
  async function pedirRoll(id) {
    const respuesta = await fetch(`${CARPETA}/${encodeURIComponent(id)}.glb`);
    if (!respuesta.ok) throw new Error(`Sin modelo 3D para ${id} (${respuesta.status})`);
    const malla = leerGlb(await respuesta.arrayBuffer());
    const imagen = await createImageBitmap(new Blob([malla.imagen.bytes], { type: malla.imagen.tipo }));
    return { ...malla, imagen };
  }

  // Cámara: de frente y desde arriba, como se mira una bandeja. La luz principal viene de arriba a la izquierda.
  const ELEVACION = (34 * Math.PI) / 180;
  const VERTICE = `
    attribute vec3 aPosicion; attribute vec3 aNormal; attribute vec2 aUv;
    uniform vec2 uGiro; uniform vec2 uElevacion; uniform float uMitad; uniform float uCentro;
    varying vec3 vNormal; varying vec2 vUv; varying float vAltura;
    vec3 girar(vec3 p) { return vec3(uGiro.x * p.x + uGiro.y * p.z, p.y, -uGiro.y * p.x + uGiro.x * p.z); }
    void main() {
      vec3 p = girar(aPosicion);
      vNormal = girar(aNormal); vUv = aUv; vAltura = aPosicion.y;
      float enPantalla = p.y * uElevacion.x - p.z * uElevacion.y;
      float cercania = p.y * uElevacion.y + p.z * uElevacion.x;
      gl_Position = vec4(p.x / uMitad, (enPantalla - uCentro) / uMitad, -cercania / 3.0, 1.0);
    }`;
  // La textura del escaneo ya trae la luz de la foto: acá solo se suma un poco de sombra y de luz según hacia dónde
  // mira cada parte, para que al girar se note el volumen sin oscurecerlo dos veces.
  const FRAGMENTO = `
    precision mediump float;
    uniform sampler2D uTextura; uniform vec3 uLuz;
    varying vec3 vNormal; varying vec2 vUv; varying float vAltura;
    void main() {
      vec3 n = normalize(vNormal);
      if (!gl_FrontFacing) n = -n;
      float luz = 0.78 + 0.32 * max(dot(n, uLuz), 0.0);
      float apoyo = mix(0.8, 1.0, smoothstep(0.0, 0.25, vAltura));
      vec4 color = texture2D(uTextura, vUv);
      gl_FragColor = vec4(color.rgb * luz * apoyo, 1.0);
    }`;

  function compilar(gl, tipo, fuente) {
    const shader = gl.createShader(tipo);
    gl.shaderSource(shader, fuente);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  // Un contexto WebGL para todos los rolls: dibuja uno por vez y lo copia al <canvas> 2D de cada roll. Devuelve null si
  // el navegador no tiene WebGL. `alPerderse` se llama si el navegador se queda sin el contexto (pasa en celulares).
  function crearDibujante({ alPerderse } = {}) {
    const lienzo = document.createElement('canvas');
    const gl = lienzo.getContext('webgl');
    if (!gl) return null;
    lienzo.addEventListener('webglcontextlost', (e) => { e.preventDefault(); alPerderse?.(); });
    const indices32 = gl.getExtension('OES_element_index_uint');

    const programa = gl.createProgram();
    const shaders = [compilar(gl, gl.VERTEX_SHADER, VERTICE), compilar(gl, gl.FRAGMENT_SHADER, FRAGMENTO)];
    shaders.forEach(s => gl.attachShader(programa, s));
    gl.linkProgram(programa);
    if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(programa));
    gl.useProgram(programa);
    const uniforme = (nombre) => gl.getUniformLocation(programa, nombre);
    gl.uniform2f(uniforme('uElevacion'), Math.cos(ELEVACION), Math.sin(ELEVACION));
    // Encuadre: el roll entero entra en un cuadrado, con aire alrededor.
    gl.uniform1f(uniforme('uMitad'), 1.15);
    gl.uniform1f(uniforme('uCentro'), 0.45);
    const luz = [-0.55, 0.7, 0.45], largoLuz = Math.hypot(...luz);
    gl.uniform3fv(uniforme('uLuz'), luz.map(v => v / largoLuz));
    gl.uniform1i(uniforme('uTextura'), 0);
    const uGiro = uniforme('uGiro');
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);

    const atributos = [['aPosicion', 'posiciones', 3], ['aNormal', 'normales', 3], ['aUv', 'uvs', 2]]
      .map(([nombre, campo, tamano]) => ({ lugar: gl.getAttribLocation(programa, nombre), campo, tamano }));
    atributos.forEach(a => gl.enableVertexAttribArray(a.lugar));
    const pedidos = new Map(); // id del sabor → promesa de pedirRoll
    const mallas = new Map(); // id del sabor → { buffers, indices, tipoIndice, cantidad, textura }

    function subir(id, malla) {
      const buffers = atributos.map(a => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, malla[a.campo], gl.STATIC_DRAW);
        return b;
      });
      const indices = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, malla.indices, gl.STATIC_DRAW);
      const textura = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, textura);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, malla.imagen);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      malla.imagen.close();
      const tipoIndice = malla.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      mallas.set(id, { buffers, indices, tipoIndice, cantidad: malla.indices.length, textura });
    }

    // Baja y sube a la placa de video el roll `id` una sola vez. Resuelve cuando ya se puede dibujar; falla si el
    // sabor no tiene modelo (o el navegador no puede con índices de 32 bits).
    function cargar(id) {
      if (!pedidos.has(id)) {
        pedidos.set(id, pedirRoll(id).then(malla => {
          if (malla.indices instanceof Uint32Array && !indices32) throw new Error('Sin índices de 32 bits');
          if (gl.isContextLost()) malla.imagen.close();
          else subir(id, malla);
        }));
      }
      return pedidos.get(id);
    }

    // Dibuja el roll `id` girado `giro` radianes sobre su eje y lo copia al canvas 2D `destino` (del mismo tamaño).
    function dibujar(id, giro, destino) {
      const malla = mallas.get(id);
      if (!malla || gl.isContextLost()) return;
      if (lienzo.width !== destino.width || lienzo.height !== destino.height) {
        lienzo.width = destino.width;
        lienzo.height = destino.height;
        gl.viewport(0, 0, lienzo.width, lienzo.height);
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      atributos.forEach((a, i) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, malla.buffers[i]);
        gl.vertexAttribPointer(a.lugar, a.tamano, gl.FLOAT, false, 0, 0);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, malla.indices);
      gl.bindTexture(gl.TEXTURE_2D, malla.textura);
      gl.uniform2f(uGiro, Math.cos(giro), Math.sin(giro));
      gl.drawElements(gl.TRIANGLES, malla.cantidad, malla.tipoIndice, 0);
      const ctx = destino.getContext('2d');
      ctx.clearRect(0, 0, destino.width, destino.height);
      ctx.drawImage(lienzo, 0, 0);
    }

    // Suelta todo lo de la placa de video: buffers, texturas, shaders, programa y el contexto.
    function cerrar() {
      mallas.forEach(m => {
        m.buffers.forEach(b => gl.deleteBuffer(b));
        gl.deleteBuffer(m.indices);
        gl.deleteTexture(m.textura);
      });
      mallas.clear();
      shaders.forEach(s => gl.deleteShader(s));
      gl.deleteProgram(programa);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }

    return { cargar, dibujar, cerrar };
  }

  return { leerGlb, crearDibujante };
})();
