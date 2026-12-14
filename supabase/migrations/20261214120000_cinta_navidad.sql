-- Cinta de la decoración de Navidad (temporada/navidad.js): editable desde /admin → Web.
-- Solo se ve mientras la web está decorada (hasta Reyes, el miércoles 6/1/2027).
insert into contenido_web (clave, seccion, orden, etiqueta, ayuda, tipo, valor, original)
values ('navidad.cinta', 'Inicio', 0, 'Cinta de Navidad',
  'Arriba de todo en la portada. Solo se ve mientras la web está decorada de Navidad (hasta el 6/1).',
  'texto', 'Edición Navidad: regalá rolls estas fiestas', 'Edición Navidad: regalá rolls estas fiestas')
on conflict (clave) do nothing;
