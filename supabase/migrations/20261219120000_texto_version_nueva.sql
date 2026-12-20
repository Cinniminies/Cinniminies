-- Aviso de que el celular ya bajó una versión nueva de /admin (admin/js/version.js), editable como los demás textos del panel.
insert into contenido_web (clave, seccion, orden, etiqueta, ayuda, tipo, valor, original)
select clave, 'Panel de gestión', orden, etiqueta, ayuda, tipo, valor, valor from (values
  ('panel.version_nueva', 19, 'texto', 'Aviso de versión nueva',
    'Cuando hay cambios en la app, al lado del botón Actualizar.',
    'Hay una versión nueva de la app')
) as t(clave, orden, tipo, etiqueta, ayuda, valor)
on conflict (clave) do nothing;
