-- El roll que se horneaba con el scroll pasó a ser un carrusel de rolls en 3D, sin texto debajo: el de la animación
-- ya no se ve en ningún lado y solo quedaba en /admin → Web.
delete from contenido_web where clave = 'menu.animacion';
