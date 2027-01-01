-- Tickets por revisar: la foto se sube desde /admin → Compras y la lee /api/leer-ticket en segundo plano, así se puede salir
-- de la app apenas se saca. El ticket (fila y foto) se borra al guardar la compra o al descartarlo: tiene datos personales.

create table tickets (
  id uuid primary key default gen_random_uuid(),
  creado_en timestamptz not null default now(),
  foto text not null unique,                 -- ruta dentro del bucket "tickets"
  estado text not null default 'pendiente' check (estado in ('pendiente', 'leyendo', 'leido', 'fallo')),
  intentos int not null default 0,
  empezado_en timestamptz,                   -- cuándo arrancó la última lectura
  renglones jsonb check (jsonb_typeof(renglones) = 'array')  -- el texto leído; lo entiende admin/js/lectura.js
);
alter table tickets enable row level security;
revoke all on tickets from anon;
create policy "solo admins" on tickets for all to authenticated
  using ((select privado.es_admin())) with check ((select privado.es_admin()));

-- Le da el ticket a una sola lectura y devuelve la ruta de la foto, o null si no hay nada que leer. Una lectura que lleva
-- más de 5 minutos se cortó: se vuelve a intentar, hasta 3 veces.
create function tomar_ticket(p_id uuid) returns text
language plpgsql set search_path = public
as $$
declare
  t tickets;
begin
  select * into t from tickets where id = p_id for update;
  if t.id is null or t.estado in ('leido', 'fallo')
     or (t.estado = 'leyendo' and t.empezado_en > now() - interval '5 minutes') then
    return null;
  end if;
  if t.intentos >= 3 then
    update tickets set estado = 'fallo' where id = p_id;
    return null;
  end if;
  update tickets set estado = 'leyendo', intentos = intentos + 1, empezado_en = now() where id = p_id;
  return t.foto;
end;
$$;
revoke all on function public.tomar_ticket(uuid) from public, anon, authenticated;
grant execute on function public.tomar_ticket(uuid) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tickets', 'tickets', false, 4194304, array['image/jpeg']);
create policy "admins suben tickets" on storage.objects for insert to authenticated
  with check (bucket_id = 'tickets' and (select privado.es_admin()));
create policy "admins ven tickets" on storage.objects for select to authenticated
  using (bucket_id = 'tickets' and (select privado.es_admin()));
create policy "admins borran tickets" on storage.objects for delete to authenticated
  using (bucket_id = 'tickets' and (select privado.es_admin()));

delete from contenido_web where clave = 'panel.compras.foto_leyendo';
insert into contenido_web (clave, seccion, orden, etiqueta, ayuda, tipo, valor, original)
select clave, 'Panel de gestión', orden, etiqueta, ayuda, 'texto', valor, valor from (values
  ('panel.compras.foto_subiendo', 510, 'Compras · Mientras sube la foto del ticket',
    'En el botón, hasta que la foto está arriba.',
    'Subiendo la foto…'),
  ('panel.compras.foto_subida', 523, 'Compras · La foto del ticket ya subió',
    'Aviso cuando ya se puede salir de la app.',
    'Foto subida. Ya podés salir de la app: te avisamos cuando esté leído'),
  ('panel.compras.tickets', 524, 'Compras · Título de los tickets por revisar',
    'Arriba de los tickets que todavía no se guardaron.',
    'Tickets por revisar'),
  ('panel.compras.ticket_descartar', 525, 'Compras · Pregunta antes de descartar un ticket',
    'Descartar borra la foto y lo leído.',
    '¿Descartar este ticket? Se borra la foto y no se guarda ninguna compra.'),
  ('panel.compras.ticket_no_esta', 526, 'Compras · El ticket ya no está',
    'Al abrir el aviso de un ticket que ya se guardó o se descartó.',
    'Ese ticket ya se guardó o se descartó'),
  ('panel.compras.ticket_sin_borrar', 527, 'Compras · La compra se guardó pero el ticket quedó en la lista',
    'Si falla borrar el ticket después de guardar la compra.',
    'La compra se guardó, pero el ticket quedó en la lista: descartalo')
) as t(clave, orden, etiqueta, ayuda, valor)
on conflict (clave) do nothing;
