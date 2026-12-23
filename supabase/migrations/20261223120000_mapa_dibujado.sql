-- El mapa de la web pasa a ser un dibujo propio (img/mapa-zona.svg): `local.mapa` ya no lo mueve, es la dirección que
-- abre el botón en Google Maps, y el texto del botón se edita como los demás.
update contenido_web
   set etiqueta = 'Dirección del botón del mapa',
       ayuda = 'Vacío = el punto de siempre. Es la dirección (calle, número, ciudad) que se abre en Google Maps; el dibujo no cambia.'
 where clave = 'local.mapa';

insert into contenido_web (clave, seccion, orden, etiqueta, ayuda, tipo, valor, original)
values ('local.mapa_boton', 'Dónde encontrarnos', 8, 'Botón del mapa', 'Abre Google Maps con el punto de retiro.', 'texto',
        'Cómo llegar', 'Cómo llegar')
on conflict (clave) do nothing;
