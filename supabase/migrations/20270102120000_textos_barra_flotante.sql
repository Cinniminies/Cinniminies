-- La barra flotante de /admin: el botón del panel "Más" que muestra todas las secciones o vuelve a las más usadas.
insert into contenido_web (clave, seccion, orden, etiqueta, ayuda, tipo, valor, original)
select clave, 'Panel de gestión', orden, etiqueta, ayuda, 'texto', valor, valor from (values
  ('panel.menu.todas', 2215, 'Más · Ver todas',
    'En el celular, el botón del panel Más que muestra el resto de las secciones.', 'Todas las secciones'),
  ('panel.menu.menos', 2216, 'Más · Ver menos',
    'En el celular, el mismo botón cuando ya se ven todas.', 'Ver menos')
) as t(clave, orden, etiqueta, ayuda, valor)
on conflict (clave) do nothing;

-- Los detalles de la lista vieja de "Más", que el panel reemplaza. Si alguno se editó, se conserva.
delete from contenido_web where valor = original and clave in (
  'panel.mas.pedidos', 'panel.mas.clientes', 'panel.mas.recomendaciones', 'panel.mas.promos',
  'panel.mas.gastos', 'panel.mas.cierre', 'panel.mas.sabores', 'panel.mas.formatos',
  'panel.mas.precios', 'panel.mas.insumos', 'panel.mas.catalogo', 'panel.mas.web',
  'panel.mas.redes', 'panel.mas.visitas');
