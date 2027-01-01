# /admin: app de gestión

App para cargar ventas, tandas, compras y gastos desde el celular. Es un sitio estático, igual que
la web pública: HTML, CSS y módulos ES, sin nada que compilar. Vercel la sirve tal cual en
`https://cinniminies.emprendeuy.com/admin/`.

- **Datos:** Supabase, con `@supabase/supabase-js` desde jsDelivr. La URL y la clave *publishable*
  están en `js/config.js`: son públicas, y la seguridad la da la RLS (solo los usuarios de
  `usuarios_admin` leen y escriben).
- **Reglas de negocio:** en la base (`supabase/migrations/`). La app llama a `calcular_venta`
  (el resumen en vivo), `registrar_venta`, `actualizar_venta`, `registrar_tanda`,
  `registrar_compra`, `fusionar_clientes`, `guardar_receta`, `guardar_packaging_caja`,
  `fijar_precio`, `registrar_conteo`, `que_comprar`, `plan_horneado`, `cajas_plan` y `registrar_horneado`. El navegador no calcula precios ni costos
  que se guarden (solo muestra una estimación en vivo del costo de una receta mientras se edita).
- **PWA:** `manifest.webmanifest`, íconos en `icons/` y `sw.js`, que guarda la app en el celular para que
  abra sin esperar a la red. En la compu se instala desde el navegador (Chrome, Edge o Brave) y abre en su propia ventana;
  el menú de la app tiene accesos directos a Nueva venta, Ventas, Producción y Pedidos web (`shortcuts`). Los datos siempre vienen de la base: sin conexión abre, pero no carga nada.
- **Versiones:** al abrir (o al volver después de un rato) `sw.js` busca cambios, baja la versión entera aparte y la app
  avisa "Hay una versión nueva" con **Actualizar**; si no se toca, se estrena la próxima vez que se abre. Un archivo nuevo
  en `js/` se suma a `ARCHIVOS` de `sw.js` (lo controla `tests/sw.test.mjs`). En `127.0.0.1` no se guarda nada; para
  probarlo: `http://app.localhost:8777/admin/`.
- **Navegación:** al volver a una pantalla de consulta se ve al instante como estaba y se actualiza por detrás
  (último dato de cada fila de `RUTAS`, en `js/app.js`); guardar algo las descarta. Una función de la base que solo lee
  se suma a `FUNCIONES_DE_LECTURA` de `js/db.js`. Los cambios de pantalla usan View Transitions (iOS 18+).

## Estructura

| Archivo | Qué es |
|---|---|
| `index.html`, `app.css` | La estructura (barra de arriba y navegación) y los estilos, con la paleta del logo (tokens en `:root`, claro y oscuro). |
| `js/app.js` | Login, control de acceso y rutas (`#/panel`, `#/venta`, `#/ventas/:id`, …). |
| `js/secciones.js` | El menú: todas las secciones por grupo, las de la barra y las más usadas. Sumar una sección es una fila acá y otra en `RUTAS`. |
| `js/navegacion.js`, `js/gestos.js` | La barra flotante del celular, el panel "Más" y el menú lateral; los gestos con el dedo. |
| `js/teclado.js` | Mantiene la barra flotante apoyada en el teclado del celular y la destraba al cerrarlo (iOS 26). |
| `js/db.js`, `js/catalogo.js` | Cliente de Supabase y catálogo en memoria (sabores, formatos, insumos). |
| `js/version.js` | Registra `sw.js` y avisa cuando hay una versión nueva. |
| `js/componentes.js` | Piezas de varias pantallas: fila de lista, etiquetas, tarjeta de un número, caja vacía, link externo, selector de cliente con autocompletar, editor de productos (formatos + sabores + caja), precios, libro de caja y rolls por sabor. |
| `js/util.js` | Formatos (`$1.234,50`, fechas de Montevideo), links de WhatsApp, chips, steppers, campos, avisos y movimiento (`animar`, `entrar`, `rodarNumero`, `abrirLugar`, `cerrarLugar`, `escalonado`, con los tokens `--mov-*` de `app.css` y respetando "reducir movimiento"). |
| `js/cifras.js` | `pesos` y el texto de la variación, compartidos con los avisos push de `api/` (es un script común que también se carga con `require`). |
| `js/tema.js` | Aplica el tema elegido antes de pintar (script común, no módulo, cargado antes del CSS). |
| `js/textos.js` | `textoPanel`: los textos del panel que se editan en Web → Textos e imágenes (filas `panel.*`). |
| `js/tiempos.js`, `js/desvios.js`, `js/historial.js`, `js/redes.js` | Cuentas puras (con pruebas): tiempo del horneado, desvíos de stock, historial de precios de un insumo y sugerencias de Instagram. |
| `js/fotos.js`, `js/push.js`, `js/recomendacion.js` | Fotos al bucket (las achica `/achicar-imagen.js`, compartido con la web), suscripción a los avisos push y lo común del descuento por recomendación. |
| `js/iconos.js` | Íconos de línea (un solo estilo para pestañas, menú y accesos). |
| `js/graficos.js` | Gráficos sin librerías, uno por tipo de dato: `linea` (en el tiempo), `areas` (dos montos anidados por mes), `partes` (parte de un total), `pesas` (dos valores por fila), `composicion` (100 % por fila) y `puntos` (cada caso por grupo). Colores validados para daltonismo en los dos temas, detalle al tocar o con teclado y tabla con los números. |
| `js/vistas/*.js` | Una pantalla por archivo. Carga: panel, venta, ventas, tandas, compras, gastos, clientes. Catálogo (etapa 3): catalogo, sabores, insumos, formatos, precios. Stock: stock (con conteos) y comprar ("¿Qué compro?"). |
| `tests/` | Pruebas de las funciones sin DOM: `node --test admin/tests/*.test.mjs`. Lo que usa `db.js` se prueba con el Supabase falso de `_supabase-falso.mjs` (lo carga `_cargador.mjs` en lugar del de la CDN). |

Las reglas de la base tienen sus pruebas en `supabase/tests/reglas.sql`.

En cada PR contra `main` y en cada push a `main`, el Action `.github/workflows/pruebas.yml` corre `node --check` de todo
el JS, estas pruebas y las de `api/_tests/`. Las reglas de la base se siguen corriendo a mano.

## Sabores: eliminar y fotos

- **Eliminar sabor** (en la ficha): si nunca se usó, se borra con su receta y precios; si tiene ventas o
  tandas, queda como *eliminado* (inactivo, fuera de la web y de la lista, en "Eliminados" para
  restaurarlo). Lo decide la función `eliminar_sabor` de la base.
- **Foto para la web:** "Subir foto" achica la imagen en el navegador (lado mayor 1200 px, WebP o JPEG) y
  la sube al bucket público `sabores` de Supabase Storage (solo admins pueden subir o borrar). Se guarda la
  URL pública en `sabores.foto` al tocar Guardar; al cambiarla o quitarla, la anterior se borra del bucket.
  También se puede poner una ruta del sitio (`img/…`) o un link.

## Pedidos web (Etapa 6)

La web guarda cada pedido en `pedidos` (vía `/api/pedidos`). En **Pedidos web** se ven los nuevos, con
WhatsApp al cliente, **Confirmar como venta** (queda pendiente de cobro, con el total que vio el cliente) o
**Rechazar**. Los pedidos nuevos aparecen también en Inicio → "Para hacer".

Cada pedido nuevo muestra a qué cliente va la venta (lee `v_pedidos`): el de la libreta con ese celular
(`cliente_por_telefono`, últimos 8 dígitos) con sus compras y "Es otro cliente", o "Cliente nuevo" con
"Elegir de la libreta". Se puede elegir uno existente (si no tiene celular, se ofrece guardárselo) o crear
uno nuevo (precargado con el celular del pedido y origen Web).

**Sábado de entrega** (ideas 2.9 y 6.8): la fecha de una venta es siempre el sábado en que se entrega; el día
en que entró el pedido queda en `ventas.pedido_el` (con él se toman precios y promos). Los pedidos de un sábado
cierran el jueves a las 23:59; pasado el cierre van al sábado siguiente, en la web y en **+ Venta**. El cierre y los
sábados sin horneado se cambian abajo de todo en Pedidos web (`parametros.cierre_dia`/`cierre_hora`,
`sabados_sin_horneado`). La regla está en la base (`sabado_de_pedido`); la web muestra el sábado arriba del carrito.

**Avisos push** (Más → Cuenta → "Avisarme de pedidos nuevos"): por dispositivo. Guarda la suscripción en
`push_suscripciones` (`js/push.js`) y `sw.js` muestra el aviso; tocarlo abre Pedidos web. En iPhone solo
funciona con la app agregada a la pantalla de inicio (iOS 16.4+); en Safari común la fila explica cómo.

## Tema claro u oscuro (idea 7.5)

**Más → Cuenta → Tema**: Automático (sigue al celular, el de siempre), Claro u Oscuro, por dispositivo (se guarda en
`localStorage`, clave `cinniminies.tema`). `js/tema.js` (un `<script src>` sin `defer` en el `<head>`, antes del CSS; en un
archivo y no en línea por la CSP de /admin) lo aplica antes de pintar como `data-tema="claro"` u `"oscuro"` en `<html>`
(en Automático, según el celular y cambiando con él) y pone el fondo del tema en `theme-color`. Los tokens oscuros de `app.css` están una sola vez, en `:root[data-tema="oscuro"]`; los
gráficos usan esos tokens, así que siguen al tema solos, y el logo de la barra va en línea en `index.html` (no como
`<img>`) por lo mismo.

## Cierre de mes (idea 4.4)

**Más → Cierre de mes** (`#/cierre/AAAA-MM-01`; sin mes, el mes pasado): vendido, ganancia, resultado, ventas,
clientes (y cuántos nuevos) contra el mes anterior, rolls por sabor, lo vendido cada sábado y los que más compraron.
Lo arma la base (`cierre_mes`). **Guardar PDF** imprime la pantalla (sin barra ni menú, siempre en claro) y
**Mandar por WhatsApp** arma el resumen en texto. El día 1 a las 9 el cron de Vercel (`/api/cierre-mes`) manda un
aviso push con el link al mes que terminó, a los mismos celulares que reciben los pedidos nuevos.

## Visitas a la web (idea 6.2)

**Más → Visitas** (`#/visitas`): cuántos entraron en los últimos 7 o 30 días o en el mes, contra el período
anterior; hasta dónde llegan (entraron → abrieron el carrito → tocaron "Pedir ahora" → mandaron el pedido), de dónde
vienen (Instagram, WhatsApp, Google…; sale de `?utm_source=` o de la página anterior) y las visitas por día.
La web manda cada paso a `/api/visita` con `sendBeacon`: un número al azar por pestaña, sin cookies ni datos
personales, y la IP solo como hash para limitar abusos. Los bots y el servidor local (modo prueba) no cuentan.
Lo guarda `registrar_visita` en `visitas` y lo resume `resumen_visitas`.

## Plan de horneado (fase 2 · 3.1 + 3.2)

**Producción → Plan** calcula cuántas tandas hacer para el sábado que viene con las ventas marcadas **Por hacer**
de ese sábado o de antes (las de sábados siguientes esperan su semana; se marca al cargar la venta o desde su ficha; los pedidos web confirmados entran solos). El cobro no importa:
un pedido pagado por adelantado sigue por hacer. Cada pedido se puede destildar para dejarlo afuera esta vez.
Los sabores con **masa propia** (Oreo; se marca en la ficha del sabor) van en tandas aparte; los demás hacen
tandas enteras y juntan lo que sobra en tandas mezcladas, sin partir un sabor entre dos tandas; los lugares
libres se completan con el sabor elegido.
El cálculo lo hace `plan_horneado` en la base. "Ver qué comprar" lleva las tandas (con fracciones: una tanda
mezclada usa una parte de la receta de cada sabor) a ¿Qué compro?, y "Registrar horneado" (`registrar_horneado`)
carga las tandas y marca los pedidos como hechos.
Abajo muestra las **cajas de los pedidos** (`cajas_plan`: cajas, papel manteca y stickers) contra el stock disponible,
que cuenta como disponibles las cajas de los pedidos que todavía no se hicieron; "Ver qué comprar" también las suma.
Los rolls extra quedan en una sección plegada: por ahora trabajan solo por pedido y venden lo que sobra.

## Compras con la foto del ticket

Compras → "Cargar con la foto del ticket". Apenas sube la foto (2 o 3 segundos) se puede salir de la app: la lectura sigue en
Vercel y avisa con un push. Sin servicios de afuera ni costo por ticket.

1. `js/ticket.js` achica la foto (2600 px, unos 350 KB), la sube al bucket privado `tickets`, anota la fila en la tabla
   `tickets` y llama a `/api/leer-ticket`, que contesta enseguida.
2. `api/_lib/ocr.js` lee el texto en segundo plano con PaddleOCR (`api/_modelos/`, sobre `onnxruntime-web`): entre 7 y 21 segundos
   de procesador por ticket y hasta 700 MB. `tomar_ticket` evita que se lea dos veces y reintenta lo que se cortó.
3. `js/lectura.js` saca del texto los productos, las cantidades, los montos, el total, la fecha y el comercio. Lo demás se ignora.
4. `js/estimacion.js` reconoce qué insumo es cada producto y completa con las compras anteriores lo que el ticket no dice: la
   cantidad, el precio o el lugar. Lo estimado queda marcado. Un producto que se eligió a mano una vez se reconoce la próxima.
5. La revisión (`#/compras/<id>`) compara la suma con el total y guarda con `registrar_compras` (todo o nada). Al guardar o
   descartar se borran la foto y lo leído, que tienen datos personales.

## Aviso del viernes con las compras (idea 3.6)

Los viernes a las 9 el cron de Vercel (`/api/compras-sabado`) manda un aviso push con lo que falta comprar para el
sábado (los insumos y el total estimado), a los mismos celulares que reciben los pedidos nuevos. Lo arma la base
(`compras_sabado`) con el plan que Producción → Plan elige por defecto: todos los pedidos por hacer de ese sábado o de
antes, con sus cajas. Sin pedidos por hacer no avisa. Al tocarlo abre ¿Qué compro? con ese plan cargado
(`#/comprar/AAAA-MM-DD`), donde está **Mandar por WhatsApp**.

## Web: textos e imágenes (Etapa 7)

**Web → Textos e imágenes** edita lo que dice la web pública (inicio, dónde encontrarnos, contacto, WhatsApp,
Instagram, texto de pedido recibido) y la foto de fondo del inicio. Cada campo es una fila de
`contenido_web`; "Volver al original" restaura el valor de fábrica. La web lo muestra en unos 5 minutos.

En la misma pantalla, **Panel de gestión** tiene los textos del propio panel (filas `panel.*`): títulos, ayudas,
vacíos y avisos de cada vista, agrupados por pantalla (la etiqueta empieza con su nombre). En el código se leen con
`textoPanel('panel.<vista>.<clave>', 'texto por defecto', vars)` (`js/textos.js`); el defecto es el mismo texto de la
fila, así que si la fila falta el panel se ve igual. Al guardar un `panel.*` se recargan y se ven en la próxima pantalla.

## Navegación

- **Celular:** barra flotante con Inicio, **+ Venta** y **Más**; es de vidrio, la única pieza con transparencia. Se achica al
  bajar. En un formulario, su botón de guardar ocupa el lugar de + Venta. Al escribir, sube con el teclado y queda apoyada en él.
  - **Más** abre un panel con las seis secciones más usadas; "Todas las secciones" muestra el resto por grupo.
  - **Gestos:** deslizar para arriba desde la barra abre el panel (más arriba, todo) y para abajo lo cierra; de costado se pasa
    entre Plan, Tandas, Stock, Compras y ¿Qué compro?. Todo se puede hacer también tocando.
- **Compu y tablet (≥ 900 px):** menú lateral con todo a un clic: "+ Venta" arriba, Inicio, Ventas y los grupos. Sin las pestañas
  internas de Producción.
- Las secciones, sus grupos y las más usadas están en `js/secciones.js`.
- Toda subpantalla tiene **←** arriba (vuelve a la pantalla de la que depende) y el título en la barra.
- **Inicio**: la semana de pedidos (cuántos entraron cada día y los rolls del sábado), "Para hacer" (pedidos web nuevos,
  cobros pendientes y stock para reponer), accesos para cargar, resumen del período con variación (el mes en curso se
  compara con el mismo tramo del mes anterior), gráficos de vendido por mes y rolls por sabor, la plata acumulada y
  las últimas ventas.

## Probar en local

```sh
python3 -m http.server 8777
# abrir http://localhost:8777/admin/
```

Usa la base real: lo que se cargue en local queda en Supabase.

## Login

Dos formas, en la misma pantalla:

1. **Link por mail:** Supabase manda un link para entrar. Con el mail que trae Supabase por defecto
   la plantilla no se puede editar y trae solo el link (sin código).
2. **Contraseña:** después de entrar la primera vez con el link, cada uno elige su contraseña en
   *Más → Cuenta → Contraseña*.

**En el iPhone:** la app instalada en la pantalla de inicio no comparte la sesión con Safari, y el
link del mail se abre en Safari. Por eso, la primera vez: entrar con el link en Safari, poner una
contraseña en *Más → Cuenta → Contraseña* y, en la app instalada, entrar con email y contraseña. En Android
y en la compu el link funciona directo.

Si más adelante configuran un SMTP propio, se puede editar la plantilla *Magic link or OTP* y sumar
el código (`{{ .Token }}`): la pantalla de login ya tiene el campo para escribirlo.

El registro público está desactivado: solo entran los usuarios creados con
`migracion/crear_admins.py`.

Para probar en local hay un usuario de prueba fijo (`migracion/usuario_prueba.py`, con
`usuarios_admin.es_prueba`): con `node scripts/servidor-dev.js` andando, `http://127.0.0.1:8777/dev/entrar-prueba`
entra con él. Mientras está adentro, la barra muestra "Modo prueba": lo que cargue va a la base real.

### Configuración de Supabase

- **Authentication → URL Configuration** (al dominio propio el 29/10): *Site URL*
  `https://cinniminies.emprendeuy.com/admin/`; *Redirect URLs* `https://cinniminies.emprendeuy.com/admin/**`
  y `http://localhost:8777/admin/**`. `cinniminies.vercel.app` redirige al dominio nuevo desde Vercel.
- **Envío de mails:** el servicio de mail que trae Supabase solo manda a los miembros de la
  organización y tiene un límite bajo por hora. Si a alguien no le llega el link, sumalo a la
  organización de Supabase o configurá un SMTP propio (*Authentication → Emails → SMTP Settings*).
