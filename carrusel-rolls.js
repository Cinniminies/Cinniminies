/* Carrusel de rolls en 3D, arriba del menú: una fila infinita e inclinada que se mueve arrastrando, con la rueda
   horizontal o con las flechas, y cada roll gira sobre sí mismo al pasarle el mouse (o tocarlo en el celular) o con el
   envión del carrusel.
   Los modelos salen de rolls-3d.js; mientras bajan, o si el navegador no tiene WebGL o el sabor no tiene modelo, se ve
   la foto del sabor.
   Las cuentas (medidas, ubicar, seguir, girarAlPasar) no tocan la página, para poder probarlas con node --test. */
globalThis.carruselRolls = (() => {
  const INCLINACION_PISTA = -10; // grados: la fila sube hacia la derecha
  const DESNIVELES = [-0.053, 0.043, -0.024, 0.057, -0.048, 0.029, -0.038, 0.053]; // × el lado de un roll
  const MINIMO_ROLLS = 8; // con menos, la vuelta no alcanza a cubrir la pantalla y se ve el salto
  const GIRO_PASAR_MS = 2000;
  const ESPERA_PASAR_MS = 260;
  const ENTRADA_MS = 1150;
  const ESCALA_CENTRO = 1.35; // el roll del medio; los de los bordes quedan en ESCALA_BORDE
  const ESCALA_BORDE = 0.55;

  const acotar = (x, min, max) => Math.min(max, Math.max(min, x));

  // Tamaños para una pantalla de `ancho` × `alto` px: separación entre rolls, lado de cada uno y desenfoque máximo.
  function medidas(ancho, alto) {
    const tipo = ancho < 640 ? 'telefono' : ancho < 1024 ? 'tablet' : 'compu';
    const porFila = tipo === 'compu' ? 4 : 3;
    const separacion = (ancho / porFila) * { telefono: 1.15, tablet: 1.265, compu: 0.92 }[tipo];
    const anchoRoll = (ancho / porFila) * { telefono: 1.049, tablet: 1.132, compu: 0.77 }[tipo];
    const lado = Math.min(anchoRoll, alto * 0.72);
    // En el celular no se desenfoca: el blur de cada roll en cada cuadro es lo que más frena la animación ahí.
    return { tipo, separacion, lado, desenfoqueMax: tipo === 'telefono' ? 0 : 4 };
  }

  // Dónde va el roll `i` de `total` con el carrusel corrido `corrimiento` px, en una pista de `ancho` px.
  // Devuelve el centro (x, y), la escala, la inclinación en grados, el brillo, el desenfoque en px y si se ve.
  function ubicar(i, corrimiento, total, m, ancho) {
    const vuelta = m.separacion * total;
    const margen = 2 * m.lado;
    const base = i * m.separacion + corrimiento;
    const crudo = ((base + ancho / 2 + margen) % vuelta + vuelta) % vuelta - margen;
    const q = crudo / ancho;
    const x = crudo + 0.55 * 0.16 * Math.tanh((q - 0.5) / 0.16) * ancho; // se abren un poco los del medio
    const adentro = q >= 0 && q <= 1;
    const cerca = Math.sin(Math.PI * acotar(q, 0, 1)); // 1 en el centro, 0 en los bordes
    const escala = (adentro ? ESCALA_BORDE + cerca * (ESCALA_CENTRO - ESCALA_BORDE) : ESCALA_BORDE)
      * Math.max(0.6, 1 - 0.1 * (Math.abs(crudo - ancho / 2) / m.separacion));
    return {
      x,
      y: DESNIVELES[i % DESNIVELES.length] * m.lado,
      escala,
      inclinacion: Math.sin((base / (3 * m.separacion)) * 2 * Math.PI) * 18,
      brillo: 0.7 + cerca * 0.4,
      desenfoque: m.desenfoqueMax * Math.min(1, ((q - 0.5) * 2) ** 2),
      visible: x + (m.lado * escala) / 2 > 0 && x - (m.lado * escala) / 2 < ancho,
    };
  }

  // Acerca lo que se ve (`actual`) a donde tiene que ir (`destino`): más rápido mientras se arrastra.
  function seguir(actual, destino, dt, arrastrando) {
    return actual + (destino - actual) * (1 - Math.exp(-(arrastrando ? 11 : 2.3) * dt));
  }

  // Curva del giro al pasar el mouse (entrada y salida suaves, de 0 a 1).
  function girarAlPasar(t) {
    return t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2;
  }

  // Cuánto gira cada roll sobre su eje (en radianes) con el carrusel corrido `corrimiento` px: media vuelta por cada
  // separación entre rolls, con el frente yendo para el mismo lado que el dedo.
  function girarConLaFila(corrimiento, m) {
    return (corrimiento / m.separacion) * Math.PI;
  }

  // Un resorte: se acerca a `destino` con algo de rebote; `rigidez` cambia un poco de roll en roll.
  function moverResorte(r, destino, rigidez, dt) {
    r.vel += ((destino - r.valor) * rigidez - r.vel * 9) * dt;
    r.valor += r.vel * dt;
    return Math.abs(destino - r.valor) > 0.001 || Math.abs(r.vel) > 0.001;
  }

  // Arma el carrusel dentro de `raiz` (#carruselRolls) con `sabores` = [{ id, nombre, foto }]. Devuelve { actualizar }
  // para cambiar los sabores cuando llega el catálogo.
  function montar(raiz, sabores) {
    const escena = raiz.querySelector('.carru-escena');
    const pista = raiz.querySelector('.carru-pista');
    const botonPausa = raiz.querySelector('.carru-pausa');
    const pocoMovimiento = matchMedia('(prefers-reduced-motion: reduce)');
    const punteroFino = matchMedia('(hover: hover) and (pointer: fine)');

    let dibujante = null; // se crea recién cuando el carrusel se acerca a la pantalla (crearDibujante)

    let rolls = [];
    let m = medidas(1, 1);
    let ancho = 1, alto = 1;
    let corrimiento = 0, destino = 0, velocidad = 0, ultimoRapido = 0;
    let arrastre = null; // { id, x, t, vel, activo }
    let evitarClick = false;
    let puntero = null; // { x, y } en coordenadas de la pista
    const paralaje = { x: 0, y: 0 };
    let entrada = null; // momento en que empezó la entrada, la primera vez que se ve
    let visible = false, pausado = false, cuadro = 0, ultimoCuadro = 0;

    function armarRolls(lista) {
      const ids = lista.map(s => s.id).join();
      if (rolls.length && ids === rolls.slice(0, lista.length).map(r => r.sabor.id).join()) return;
      const veces = Math.ceil(MINIMO_ROLLS / Math.max(1, lista.length));
      rolls = Array.from({ length: lista.length * veces }, (_, i) => armarRoll(lista[i % lista.length], i, i >= lista.length));
      pista.replaceChildren(...rolls.map(r => r.nodo));
      dimensionar();
    }

    function armarRoll(sabor, i, repetido) {
      const nodo = document.createElement('div');
      nodo.className = 'carru-roll';
      // Los repetidos están para que la fila no se corte; el lector de pantalla nombra cada sabor una sola vez.
      if (repetido) nodo.setAttribute('aria-hidden', 'true');
      else { nodo.setAttribute('role', 'img'); nodo.setAttribute('aria-label', sabor.nombre); }
      const roll = {
        sabor, nodo, indice: i,
        lienzo: null,
        giroBase: i * 1.3, // cada roll arranca mostrando otra parte de la espiral
        giroDibujado: null,
        pasar: { quiere: false, desde: 0, inicio: null },
        rigidez: 70 + ((i * 37) % 21) - 10,
        resortes: Object.fromEntries(['giro', 'inclinacion', 'alzada', 'tx', 'ty'].map(n => [n, { valor: 0, vel: 0 }])),
      };
      nodo.append(fotoDe(sabor));
      if (dibujante) ponerModelo(roll);
      nodo.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse' && punteroFino.matches) pedirVuelta(roll);
      });
      nodo.addEventListener('pointerleave', () => { roll.pasar.quiere = false; });
      return roll;
    }

    // Pide la vuelta entera del roll (al pasarle el mouse o al tocarlo); calcularGiroPasar decide cuándo arranca.
    function pedirVuelta(roll) {
      if (pocoMovimiento.matches) return;
      roll.pasar.quiere = true;
      roll.pasar.desde = performance.now();
      despertar();
    }

    function fotoDe(sabor) {
      const foto = document.createElement('img');
      foto.className = 'carru-foto';
      foto.src = sabor.foto || '';
      foto.alt = '';
      foto.loading = 'lazy';
      foto.draggable = false;
      return foto;
    }

    // Cambia la foto del roll por su modelo en 3D cuando termina de bajar. Si el sabor no tiene modelo, queda la foto.
    function ponerModelo(roll) {
      dibujante?.cargar(roll.sabor.id).then(() => {
        if (!dibujante || !rolls.includes(roll)) return;
        roll.lienzo = document.createElement('canvas');
        ajustarLienzo(roll, ladoLienzo());
        roll.nodo.replaceChildren(roll.lienzo);
        despertar();
      }, (e) => console.warn('Queda la foto:', e.message));
    }

    // Los modelos pesan, y crear WebGL y compilar los shaders frena la página: se hace recién cuando hace falta.
    function crearDibujante() {
      try {
        dibujante = globalThis.rolls3d.crearDibujante({ alPerderse: pasarAFotos });
      } catch (e) {
        console.warn('Sin rolls en 3D, quedan las fotos:', e.message);
      }
      if (dibujante) rolls.forEach(ponerModelo);
    }

    // Cambiar el tamaño de un lienzo lo borra: solo se toca si cambió, y se marca para dibujarlo de nuevo.
    function ajustarLienzo(roll, lado) {
      if (roll.lienzo.width !== lado) roll.lienzo.width = roll.lienzo.height = lado;
      roll.giroDibujado = null;
    }

    // Si se pierde WebGL (o no arrancó bien), cada roll pasa a su foto y se suelta lo de la placa de video.
    function pasarAFotos() {
      if (!dibujante) return;
      const viejo = dibujante;
      dibujante = null;
      viejo.cerrar();
      rolls.forEach(r => { r.lienzo = null; r.nodo.replaceChildren(fotoDe(r.sabor)); });
    }

    function dimensionar() {
      ancho = escena.clientWidth || 1;
      m = medidas(ancho, innerHeight);
      // Alto: el roll más grande con su desnivel, más lo que sube y baja la pista inclinada en los bordes.
      alto = m.lado * (ESCALA_CENTRO + 0.1) + Math.tan(Math.abs(INCLINACION_PISTA) * Math.PI / 180) * ancho * 0.6;
      raiz.style.setProperty('--carru-alto', `${Math.round(alto)}px`);
      raiz.style.setProperty('--carru-lado', `${Math.round(m.lado)}px`);
      const lado = ladoLienzo();
      rolls.forEach(r => r.lienzo && ajustarLienzo(r, lado));
      pintar(0);
    }

    // Los lienzos se pintan al tamaño del roll más grande (ESCALA_CENTRO) y con pantallas retina hasta ×2, sin pasar de
    // 12 millones de píxeles entre todos.
    function ladoLienzo() {
      const densidad = Math.min(2, devicePixelRatio || 1);
      return Math.min(Math.round(m.lado * ESCALA_CENTRO * densidad), Math.floor(Math.sqrt(12e6 / Math.max(1, rolls.length))));
    }

    const vaRapido = () => Math.abs(velocidad) > m.separacion * 1.4;

    // Avanza todo `dt` segundos y lo pone en pantalla. Devuelve si algo se sigue moviendo.
    function pintar(dt) {
      const ahora = performance.now();
      const quieto = pocoMovimiento.matches;
      const anterior = corrimiento;
      corrimiento = quieto ? destino : seguir(corrimiento, destino, dt, Boolean(arrastre?.activo));
      velocidad = dt > 0 ? (corrimiento - anterior) / dt : 0;
      const rapidez = Math.min(1, Math.abs(velocidad) / (m.separacion * 4));
      if (vaRapido()) ultimoRapido = ahora;
      let enMovimiento = Math.abs(destino - corrimiento) > 0.1;

      const objetivoParalaje = puntero && !quieto
        ? { x: -(puntero.x / ancho - 0.5) * 14, y: -(puntero.y / alto) * 8 } : { x: 0, y: 0 };
      for (const eje of ['x', 'y']) {
        paralaje[eje] += (objetivoParalaje[eje] - paralaje[eje]) * (1 - Math.exp(-6 * dt));
        enMovimiento ||= Math.abs(objetivoParalaje[eje] - paralaje[eje]) > 0.05;
      }

      const avance = entrada === null ? 0 : Math.min(1, (ahora - entrada) / ENTRADA_MS);
      const suave = 1 - (1 - avance) ** 3;
      if (avance < 1) enMovimiento = true;
      const subida = quieto ? 0 : (1 - suave) * 56;
      const crecer = quieto ? 1 : 0.9 + 0.1 * suave;
      pista.style.opacity = String(suave);
      pista.style.transform = `translate3d(${paralaje.x}px, ${paralaje.y + subida}px, 0) `
        + `rotate(${INCLINACION_PISTA}deg) scale(${crecer})`;

      for (const r of rolls) enMovimiento = ponerRoll(r, { dt, ahora, quieto, rapidez }) || enMovimiento;
      return enMovimiento;
    }

    function ponerRoll(r, { dt, ahora, quieto, rapidez }) {
      const u = ubicar(r.indice, corrimiento, rolls.length, m, ancho);
      r.nodo.hidden = !u.visible;
      if (!u.visible) return false;

      // Tirón hacia el mouse: fuerte encima del roll y se apaga lejos (campana de radio 1.6 rolls).
      let tiron = { x: 0, y: 0, inclinacion: 0, alzada: 0 };
      if (puntero && !quieto) {
        const dx = puntero.x - u.x, dy = puntero.y - (alto / 2 + u.y);
        const distancia = Math.hypot(dx, dy) || 1;
        const peso = Math.exp(-((distancia / (m.lado * 1.6)) ** 2));
        tiron = { x: (dx / distancia) * 16 * peso, y: (dy / distancia) * 16 * peso,
          inclinacion: 5 * peso * acotar(dx / (m.lado * 1.6), -1, 1), alzada: 0.05 * peso };
      }
      // Con el envión del carrusel el roll gira (hasta 38°) y se recuesta contra el movimiento. En el celular, en
      // cambio, rueda sobre su eje con la fila (girarConLaFila) y no hace falta ese medio giro que vuelve.
      const sentido = Math.sign(velocidad);
      const rueda = !quieto && !punteroFino.matches;
      const objetivos = {
        giro: quieto || rueda ? 0 : -acotar(velocidad / (m.separacion * 3), -1, 1) * (38 * Math.PI / 180),
        inclinacion: tiron.inclinacion - sentido * rapidez * 8,
        alzada: tiron.alzada,
        tx: tiron.x,
        ty: tiron.y,
      };
      let seMueve = false;
      for (const [nombre, objetivo] of Object.entries(objetivos)) {
        if (quieto) Object.assign(r.resortes[nombre], { valor: objetivo, vel: 0 });
        else seMueve = moverResorte(r.resortes[nombre], objetivo, r.rigidez, dt) || seMueve;
      }

      const giroPasar = calcularGiroPasar(r, ahora);
      if (r.pasar.inicio !== null) seMueve = true;
      const { giro, inclinacion, alzada, tx, ty } = r.resortes;
      const escala = u.escala * (1 + alzada.valor) * (1 - 0.05 * rapidez);
      const desenfoque = m.desenfoqueMax ? u.desenfoque + rapidez * 2 : 0;
      r.nodo.style.transform = `translate3d(${u.x - m.lado / 2 + tx.valor}px, ${u.y + ty.valor}px, 0) `
        + `rotate(${u.inclinacion + inclinacion.valor}deg) scale(${escala})`;
      r.nodo.style.filter = `brightness(${u.brillo.toFixed(3)}) blur(${desenfoque.toFixed(2)}px)`;
      r.nodo.style.zIndex = String(Math.round(escala * 100));

      const giroTotal = r.giroBase + giroPasar + giro.valor + (rueda ? girarConLaFila(corrimiento, m) : 0);
      if (dibujante && r.lienzo && (r.giroDibujado === null || Math.abs(giroTotal - r.giroDibujado) > 0.002)) {
        dibujante.dibujar(r.sabor.id, giroTotal, r.lienzo);
        r.giroDibujado = giroTotal;
      }
      return seMueve;
    }

    // Vuelta entera al pasar el mouse. Si el carrusel viene rápido espera; y si el mouse ya estaba ahí cuando el roll
    // llegó (el que se movió fue el carrusel), espera además que se quede quieto un rato.
    function calcularGiroPasar(r, ahora) {
      const p = r.pasar;
      if (p.inicio === null && p.quiere) {
        const llegoMoviendose = p.desde < ultimoRapido && ahora - ultimoRapido < ESPERA_PASAR_MS;
        if (!vaRapido() && !llegoMoviendose) { p.inicio = ahora; p.quiere = false; }
      }
      if (p.inicio === null) return 0;
      const t = (ahora - p.inicio) / GIRO_PASAR_MS;
      if (t >= 1) { p.inicio = null; return 0; }
      return girarAlPasar(t) * 2 * Math.PI;
    }

    function cuadroSiguiente(ahora) {
      cuadro = 0;
      const dt = Math.min((ahora - ultimoCuadro) / 1000, 1 / 30);
      ultimoCuadro = ahora;
      const sigue = pintar(dt) || rolls.some(r => r.pasar.quiere);
      if (sigue) despertar();
    }

    // Pide cuadros solo mientras el carrusel se ve, no está en pausa y la pestaña está a la vista.
    function despertar() {
      if (cuadro || !visible || pausado || document.hidden) return;
      ultimoCuadro = performance.now();
      cuadro = requestAnimationFrame(cuadroSiguiente);
    }

    function dormir() {
      cancelAnimationFrame(cuadro);
      cuadro = 0;
    }

    function moverA(nuevo) {
      if (pausado) return;
      destino = nuevo;
      despertar();
    }

    // El puntero en coordenadas de la pista (que está girada sobre su centro).
    function enPista(e) {
      const caja = escena.getBoundingClientRect();
      const dx = e.clientX - caja.left - caja.width / 2, dy = e.clientY - caja.top - caja.height / 2;
      const a = -INCLINACION_PISTA * Math.PI / 180;
      return { x: dx * Math.cos(a) - dy * Math.sin(a) + ancho / 2, y: dx * Math.sin(a) + dy * Math.cos(a) + alto / 2 };
    }

    // Arrastre: recién se toma el puntero pasados 6 px, para no robarle el toque a un scroll vertical o a un click.
    escena.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      arrastre = { id: e.pointerId, x: e.clientX, t: e.timeStamp, vel: 0, inicioX: e.clientX, activo: false };
    });
    escena.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') { puntero = enPista(e); despertar(); }
      if (!arrastre || e.pointerId !== arrastre.id) return;
      if (!arrastre.activo) {
        if (Math.abs(e.clientX - arrastre.inicioX) < 6) return;
        arrastre.activo = true;
        escena.setPointerCapture(e.pointerId);
        escena.classList.add('is-arrastrando');
      }
      const dx = e.clientX - arrastre.x;
      arrastre.vel = 0.72 * arrastre.vel + 0.28 * (dx / Math.max(1, e.timeStamp - arrastre.t));
      arrastre.x = e.clientX;
      arrastre.t = e.timeStamp;
      moverA(destino + dx * 1.5);
    });
    const soltar = (e, cancelado) => {
      if (!arrastre || e.pointerId !== arrastre.id) return;
      if (arrastre.activo) {
        evitarClick = !cancelado;
        if (escena.hasPointerCapture(e.pointerId)) escena.releasePointerCapture(e.pointerId);
        escena.classList.remove('is-arrastrando');
        if (!cancelado && !pocoMovimiento.matches) moverA(destino + acotar(arrastre.vel, -3.5, 3.5) * 1.5 * 190);
      } else if (!cancelado && e.pointerType !== 'mouse') {
        // En el celular no hay mouse que pase por encima: el roll gira al tocarlo.
        const tocado = rolls.find(r => r.nodo.contains(e.target));
        if (tocado) pedirVuelta(tocado);
      }
      arrastre = null;
      despertar();
    };
    escena.addEventListener('pointerup', (e) => soltar(e, false));
    escena.addEventListener('pointercancel', (e) => soltar(e, true));
    // Con el dedo, el navegador captura el toque en el roll tocado; cuando la escena se lo queda, el roll recibe su
    // propio lostpointercapture, que sube hasta acá. Ese no es un soltar: cortaba el arrastre en el primer movimiento.
    escena.addEventListener('lostpointercapture', (e) => { if (e.target === escena) soltar(e, true); });
    escena.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { puntero = null; despertar(); } });
    // Después de arrastrar, el click que dispara el navegador al soltar no tiene que hacer nada.
    escena.addEventListener('click', (e) => {
      if (!evitarClick) return;
      evitarClick = false;
      e.preventDefault();
      e.stopPropagation();
    }, { capture: true });

    // Rueda: solo la horizontal (trackpad o Shift + rueda). La vertical sigue bajando la página: el carrusel está en
    // el medio de la web y no tiene que trabar el scroll.
    escena.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || pausado) return;
      e.preventDefault();
      moverA(destino - e.deltaX * (e.deltaMode === 1 ? 16 : 1) * 1.15);
    }, { passive: false });

    escena.addEventListener('keydown', (e) => {
      const paso = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
      if (!paso) return;
      e.preventDefault();
      moverA(destino + paso * m.separacion);
    });

    botonPausa.addEventListener('click', () => {
      pausado = !pausado;
      botonPausa.setAttribute('aria-pressed', String(pausado));
      botonPausa.setAttribute('aria-label', pausado ? 'Reanudar el carrusel' : 'Pausar el carrusel');
      if (pausado) { destino = corrimiento; dormir(); } else despertar();
    });

    document.addEventListener('visibilitychange', () => (document.hidden ? dormir() : despertar()));
    const alVerse = new IntersectionObserver(([registro]) => {
      visible = registro.isIntersecting;
      if (visible && entrada === null) entrada = performance.now();
      if (visible) despertar(); else dormir();
    }, { threshold: 0.15 });
    alVerse.observe(escena);
    const alAcercarse = new IntersectionObserver(([registro]) => {
      if (!registro.isIntersecting) return;
      alAcercarse.disconnect();
      crearDibujante();
    }, { rootMargin: '600px 0px' });
    alAcercarse.observe(escena);
    const alCambiarTamano = new ResizeObserver(() => dimensionar());
    alCambiarTamano.observe(escena);

    armarRolls(sabores);
    raiz.classList.add('is-listo');

    return { actualizar: armarRolls };
  }

  return { medidas, ubicar, seguir, girarAlPasar, girarConLaFila, montar };
})();
