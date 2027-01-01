-- Compras por foto: /admin → Compras lee la foto de un ticket y guarda los renglones elegidos de una sola vez.

-- Guarda varias compras juntas (lista de lo que recibe registrar_compra). Si una falla no queda ninguna: un ticket a
-- medio cargar haría que al reintentar se dupliquen las que sí entraron. Devuelve los ids, para poder deshacer.
create function registrar_compras(p jsonb) returns uuid[]
language plpgsql set search_path = public
as $$
declare
  v_compra jsonb;
  v_ids uuid[] := '{}';
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) = 0 then
    raise exception 'Elegí al menos un producto del ticket';
  end if;
  for v_compra in select * from jsonb_array_elements(p) loop
    v_ids := v_ids || (registrar_compra(v_compra)->>'compra_id')::uuid;
  end loop;
  return v_ids;
end;
$$;
revoke all on function public.registrar_compras(jsonb) from public, anon;
grant execute on function public.registrar_compras(jsonb) to authenticated;

insert into contenido_web (clave, seccion, orden, etiqueta, ayuda, tipo, valor, original)
select clave, 'Panel de gestión', orden, etiqueta, ayuda, tipo, valor, valor from (values
  ('panel.compras.foto_boton', 509, 'texto', 'Compras · Botón para leer un ticket',
    'Arriba del formulario de compras. Abre la cámara o las fotos.',
    'Cargar con la foto del ticket'),
  ('panel.compras.foto_leyendo', 510, 'texto', 'Compras · Mientras se lee el ticket',
    'En el botón, mientras espera la lectura.',
    'Leyendo el ticket…'),
  ('panel.compras.ticket_titulo', 511, 'texto', 'Compras · Título de la revisión del ticket',
    'Arriba de los productos leídos.',
    'Revisá el ticket'),
  ('panel.compras.ticket_ayuda', 512, 'texto', 'Compras · Ayuda de la revisión del ticket',
    'Debajo del título de la revisión.',
    'Marcá lo que es de Cinniminies y corregí lo que haga falta. Nada se guarda hasta que toques Guardar.'),
  ('panel.compras.ticket_coincide', 513, 'texto', 'Compras · La suma del ticket da bien',
    'Cuando los productos leídos suman el total. {total} es el total del ticket.',
    'Los productos suman el total del ticket: {total}'),
  ('panel.compras.ticket_no_coincide', 514, 'texto', 'Compras · La suma del ticket no da',
    'Cuando los productos leídos no suman el total. {suma} es la suma y {total} el total del ticket.',
    'Los productos suman {suma} y el ticket dice {total}: revisá los montos'),
  ('panel.compras.ticket_sin_total', 515, 'texto', 'Compras · No se leyó el total del ticket',
    'Cuando no se pudo leer el total. {suma} es la suma de los productos.',
    'No se leyó el total del ticket. Los productos suman {suma}: comparalo con el papel'),
  ('panel.compras.ticket_sin_fecha', 516, 'texto', 'Compras · No se leyó la fecha del ticket',
    'Cuando no se pudo leer la fecha y queda la de hoy.',
    'No se leyó la fecha: quedó la de hoy'),
  ('panel.compras.ticket_falta_dato', 517, 'texto', 'Compras · Falta un dato en un producto del ticket',
    'Al guardar. {producto} es el producto al que le falta qué es, la cantidad o el total.',
    'Completá qué es, la cantidad y el total de "{producto}"'),
  ('panel.compras.ticket_guardado', 518, 'texto', 'Compras · Aviso de ticket guardado',
    'Después de guardar. {compras} es cuántas ("3 compras") y {monto} la suma.',
    'Ticket guardado: {compras} por {monto}')
) as t(clave, orden, tipo, etiqueta, ayuda, valor)
on conflict (clave) do nothing;
