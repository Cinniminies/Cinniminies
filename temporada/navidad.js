/* Decoración de Navidad (temporal). Se prende sola hasta Reyes, el miércoles 6/1/2027 a la medianoche de Uruguay.
   Para verla después: ?navidad=1 · para apagarla: ?navidad=0.
   Para sacarla del todo: borrar temporada/navidad.*, su <link> y su <script> en index.html, y la fila navidad.cinta
   de contenido_web con una migración (como se hizo con la de Halloween). */
(function () {
  var HASTA = Date.parse('2027-01-07T03:00:00Z');
  var pedido = new URLSearchParams(location.search).get('navidad');
  if (pedido === '0' || (pedido !== '1' && Date.now() >= HASTA)) return;

  document.documentElement.classList.add('tema-navidad');

  // Guirnalda de luces: el cable cae en festones y los focos van colgados sobre la curva, en % del ancho y del alto,
  // así se estira con la pantalla (y con el alto de cada guirnalda) sin deformar los focos.
  var ARRIBA = 6, CAIDA = 34, ALTO = 80;
  function guirnalda(festones, focosPorFeston) {
    var cable = '', focos = '';
    for (var f = 0; f < festones; f++) {
      var desde = (f / festones) * 100, hasta = ((f + 1) / festones) * 100;
      cable += 'M' + desde + ' ' + ARRIBA + 'Q' + (desde + hasta) / 2 + ' ' + (ARRIBA + CAIDA * 2) + ' ' + hasta + ' ' + ARRIBA;
      for (var i = 1; i <= focosPorFeston; i++) {
        var t = i / (focosPorFeston + 1);
        var alto = ARRIBA + CAIDA * 4 * t * (1 - t);
        focos += '<span class="nav-foco" style="left:' + (desde + t * (hasta - desde)).toFixed(2) + '%;top:' +
          (alto / ALTO * 100).toFixed(1) + '%;--i:' + (f * focosPorFeston + i) + '"></span>';
      }
    }
    return '<svg viewBox="0 0 100 ' + ALTO + '" preserveAspectRatio="none"><path d="' + cable + '"/></svg>' + focos;
  }

  // Azúcar impalpable cayendo: pocos granos, cada uno con su lugar, tamaño y ritmo.
  function azucar(cantidad) {
    var granos = '';
    for (var i = 0; i < cantidad; i++) {
      granos += '<span class="nav-grano" style="--x:' + ((i * 37) % 100) + '%;--t:' + (3 + (i % 4)) + 'px;--d:' + (9 + (i * 7) % 8) +
        's;--r:' + (-(i * 1.3) % 14).toFixed(1) + 's"></span>';
    }
    return granos;
  }

  function capa(clase, html) {
    var nodo = document.createElement('div');
    nodo.className = clase;
    nodo.setAttribute('aria-hidden', 'true');
    nodo.innerHTML = html;
    return nodo;
  }

  // La cinta lleva data-contenido: cinniminies.js le pone el texto de /admin → Web cuando llega el catálogo.
  function cinta() {
    var nodo = document.createElement('p');
    nodo.className = 'eyebrow nav-cinta';
    nodo.dataset.contenido = 'navidad.cinta';
    nodo.textContent = 'Edición Navidad: regalá rolls estas fiestas';
    return nodo;
  }

  document.addEventListener('DOMContentLoaded', function () {
    var hero = document.querySelector('.hero');
    if (!hero) return;
    // En el celular (el mismo corte de 980px que navidad.css) van menos festones y menos azúcar:
    // en 390 px los festones de la compu quedan como serrucho.
    var angosto = matchMedia('(max-width: 980px)').matches;
    var deco = capa('nav-deco', '<div class="nav-guirnalda">' + guirnalda(angosto ? 2 : 3, 7) + '</div>' + azucar(angosto ? 13 : 26));
    var fondo = hero.querySelector('.hero-bg');
    if (fondo) fondo.after(deco); else hero.prepend(deco);

    var texto = hero.querySelector('.hero-text');
    if (texto) texto.prepend(cinta());

    var menu = document.querySelector('.menu');
    if (menu) menu.prepend(capa('nav-guirnalda nav-guirnalda-menu', guirnalda(angosto ? 2 : 4, 5)));
  });
})();
