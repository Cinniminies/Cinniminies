-- Textos de la lectura de tickets en /admin → Compras: lo que se estima con las compras anteriores y la foto que no se lee.
insert into contenido_web (clave, seccion, orden, etiqueta, ayuda, tipo, valor, original)
select clave, 'Panel de gestión', orden, etiqueta, ayuda, 'texto', valor, valor from (values
  ('panel.compras.foto_sin_productos', 519, 'Compras · No se pudo leer el ticket',
    'Cuando en la foto no se encuentra ningún producto ni el total.',
    'No se pudo leer el ticket. Probá con otra foto: estirado, derecho y con buena luz'),
  ('panel.compras.ticket_sin_nombre', 520, 'Compras · Producto sin nombre',
    'Cuando el papel trae solo el total, como el comprobante de la tarjeta.',
    'Compra sin detalle'),
  ('panel.compras.ticket_estimado', 521, 'Compras · Dato estimado en un producto del ticket',
    'Debajo de la cantidad y el total. {datos} es lo que se estimó: "la cantidad", "el total" o los dos.',
    'El ticket no dice {datos}: es lo estimado por las compras anteriores'),
  ('panel.compras.ticket_lugar_estimado', 522, 'Compras · Lugar estimado',
    'Debajo del lugar, cuando el ticket no dice el comercio.',
    'El ticket no dice dónde: es donde se suele comprar esto')
) as t(clave, orden, etiqueta, ayuda, valor)
on conflict (clave) do nothing;
