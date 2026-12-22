-- Libro independiente. Ningún movimiento aquí alimenta la liquidación.
begin;
create function public.fn_abonos_directos_rrhh() returns boolean
language sql stable set search_path = public as $$
  select coalesce(fn_rrhh_ve_todo() and fn_tiene_permiso_seccion('rrhh','abonos','trabajar'), false)
$$;
revoke all on function public.fn_abonos_directos_rrhh() from public, anon;
grant execute on function public.fn_abonos_directos_rrhh() to authenticated;

create table public.abonos_directos (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados(id),
  fecha date not null check (isfinite(fecha)),
  monto bigint not null check (monto between 1 and 999999999999),
  concepto text not null check (length(trim(concepto)) between 1 and 300),
  quincena date not null check (extract(day from quincena) in (1,16) and isfinite(quincena)),
  medio text not null check (medio in ('transferencia','efectivo','otro')),
  referencia text not null check (length(trim(referencia)) between 1 and 120),
  tercero boolean not null default false check (not tercero or medio = 'transferencia'),
  registrado_por uuid not null default auth.uid() references public.perfiles(id),
  registrado_en timestamptz not null default now(),
  soporte text unique,
  adjuntado_por uuid references public.perfiles(id),
  adjuntado_en timestamptz,
  conciliacion text check (length(trim(conciliacion)) between 1 and 300),
  conciliado_por uuid references public.perfiles(id),
  conciliado_en timestamptz,
  validado boolean not null default false,
  validado_por uuid references public.perfiles(id),
  validado_en timestamptz,
  unique (empleado_id,fecha,monto)
);
create unique index abonos_directos_ref on public.abonos_directos
  (medio, lower(regexp_replace(referencia,'[[:space:]]','','g')));
alter table public.abonos_directos enable row level security;
revoke all on public.abonos_directos from public, anon, authenticated;
grant select, insert (empleado_id,fecha,monto,concepto,quincena,medio,referencia,tercero),
  update (soporte,conciliacion,validado) on public.abonos_directos to authenticated;
create policy directos_rrhh on public.abonos_directos for all to authenticated
  using (fn_abonos_directos_rrhh()) with check (fn_abonos_directos_rrhh());

-- Serializar ambos caminos por perfil. El flujo clásico no tiene referencia bancaria.
create function public.fn_directo_duplicado() returns trigger
language plpgsql security definer set search_path = public as $$
declare perfil uuid;
begin
  if tg_table_name = 'abonos' then
    if new.estado <> 'desembolsado' then return new; end if;
    perform pg_advisory_xact_lock(hashtextextended(new.persona_id::text,0));
    if exists (select from abonos_directos d join empleados e on e.id=d.empleado_id
      where e.perfil_id=new.persona_id and d.fecha=new.fecha_desembolso and d.monto=new.monto_aprobado)
    then raise exception 'Posible duplicado de un pago directo. Revisar con RRHH.'; end if;
  else
    select perfil_id into perfil from empleados where id=new.empleado_id;
    if perfil = auth.uid() then raise exception 'No puedes registrar tu propio abono.'; end if;
    if new.fecha > (now() at time zone 'America/Bogota')::date then raise exception 'Fecha futura.'; end if;
    perform pg_advisory_xact_lock(hashtextextended(perfil::text,0));
    if exists (select from abonos where persona_id=perfil and estado='desembolsado'
      and fecha_desembolso=new.fecha and monto_aprobado=new.monto)
    then raise exception 'Ya existe una solicitud desembolsada con esos datos.'; end if;
  end if;
  return new;
end $$;
create trigger directo_duplicado after insert on public.abonos_directos
  for each row execute function public.fn_directo_duplicado();
create trigger solicitud_duplicada after insert or update on public.abonos
  for each row execute function public.fn_directo_duplicado();

create function public.fn_directo_evidencia() returns trigger
language plpgsql security definer set search_path = public as $$
declare tope numeric;
begin
  if old.validado or exists (select from empleados where id=old.empleado_id and perfil_id=auth.uid())
    then raise exception 'Pago validado o propio.'; end if;
  if new.soporte is distinct from old.soporte then
    if old.soporte is not null or split_part(new.soporte,'/',1) <> old.id::text
       or not exists (select from storage.objects where bucket_id='rrhh-directos' and name=new.soporte)
      then raise exception 'Soporte inválido o ya registrado.'; end if;
    new.adjuntado_por := auth.uid(); new.adjuntado_en := now();
  end if;
  if new.conciliacion is distinct from old.conciliacion then
    if not old.tercero or old.conciliacion is not null or old.soporte is null
      then raise exception 'Se requiere transferencia a tercero con soporte sin conciliar.'; end if;
    new.conciliado_por := auth.uid(); new.conciliado_en := now();
  end if;
  if new.validado then
    select monto_maximo_abono into tope from rrhh_aprobadores where perfil_id=auth.uid();
    if fn_es_aprobador_rrhh('abonos') is not true or old.monto > tope
       or old.soporte is null or (old.tercero and old.conciliacion is null)
      then raise exception 'Se requiere aprobador con cupo, soporte y conciliación si aplica.'; end if;
    new.validado_por := auth.uid(); new.validado_en := now();
  end if;
  return new;
end $$;
create trigger directo_evidencia before update on public.abonos_directos
  for each row execute function public.fn_directo_evidencia();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('rrhh-directos','rrhh-directos',false,10485760,array['image/jpeg','image/png','application/pdf']);
create policy directos_leer on storage.objects for select to authenticated
  using (bucket_id='rrhh-directos' and fn_abonos_directos_rrhh());
create policy directos_subir on storage.objects for insert to authenticated
  with check (bucket_id='rrhh-directos' and exists (
    select from public.abonos_directos d where d.id::text=split_part(name,'/',1) and d.soporte is null
  ));
commit;
