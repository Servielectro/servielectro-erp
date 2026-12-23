// Desde la raíz, copiar este archivo a un directorio temporal con @electric-sql/pglite@0.6.4 y ejecutar con node.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const sql = (s) => db.exec(s);
const dir = "supabase/migrations/";
const migration = (n) =>
  readFileSync(
    dir + readdirSync(dir).find((f) => f.includes("000" + n + "_")),
    "utf8",
  );
const fn = (n, name) =>
  migration(n)
    .split("create or replace function public." + name)[1]
    .split("$$;")[0];
const uid = (n) => "'00000000-0000-4000-8000-00000000000" + n + "'";
const actor = (n) => sql("set test.actor=" + uid(n));
await sql(`
create role anon; create role authenticated;
create schema auth; create schema storage;
create function auth.uid() returns uuid language sql as $$ select current_setting('test.actor')::uuid $$;
create table perfiles(id uuid primary key);
insert into perfiles values (${uid(1)}),(${uid(2)}),(${uid(3)});
create table empleados(id uuid primary key,perfil_id uuid);
insert into empleados values (${uid(4)},${uid(1)});
create table rrhh_aprobadores(perfil_id uuid,monto_maximo_abono numeric);
insert into rrhh_aprobadores values (${uid(3)},10);
create function fn_rrhh_ve_todo() returns boolean language sql as $$select auth.uid() <> ${uid(1)}$$;
alter table rrhh_aprobadores add aprueba_permisos boolean default false, add aprueba_abonos boolean default true;
create type nivel_permiso as enum ('consultar','trabajar','responsable');
alter table perfiles add rol_id uuid;
update perfiles set rol_id=id;
create table permisos_rol(rol_id uuid, modulo_id text, nivel nivel_permiso);
insert into permisos_rol select id,'rrhh','trabajar' from perfiles;
create table permisos_rol_seccion(rol_id uuid,modulo_id text,seccion_id text,visible boolean,nivel nivel_permiso);
insert into permisos_rol_seccion values (${uid(2)},'rrhh','abonos',true,'consultar');
create function public.fn_permiso_seccion${fn("122", "fn_permiso_seccion")}$$;
create function public.fn_tiene_permiso_seccion${fn("122", "fn_tiene_permiso_seccion")}$$;
create function public.fn_es_aprobador_rrhh${fn("64", "fn_es_aprobador_rrhh")}$$;
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
${migration("64").match(/create table if not exists public\.abonos [\s\S]*?\n\);/)[0]}
alter table abonos rename column motivo to justificacion;
alter table abonos add fecha_requerida date,add urgencia_calamidad boolean,add monto_aprobado numeric;
create function public.fn_abono_fecha_bloqueada${fn("68", "fn_abono_fecha_bloqueada")}$$;
create function public.fn_abonos_reglas${fn("84", "fn_abonos_reglas")}$$;
create trigger reglas before insert or update on abonos for each row execute function fn_abonos_reglas();
grant usage on schema auth,storage to authenticated;
grant select,insert,update on abonos,storage.objects to authenticated;
grant select on rrhh_aprobadores to authenticated;

`);
await sql(migration("154"));
await sql("set role authenticated");
const pago = `insert into abonos_directos(empleado_id,fecha,monto,concepto,quincena,medio,referencia,tercero)
values (${uid(4)},'2001-01-01',1,'test','2001-02-16','transferencia','TEST',true)`;
await actor(1);
await assert.rejects(sql(pago), /row-level/);
await sql(
  "insert into abonos(monto,justificacion,urgencia_calamidad,fecha_requerida) values(2,'test',true,(now() at time zone 'America/Bogota')::date)",
);
await actor(2);

await assert.rejects(sql(pago), /row-level/);
await sql(
  "reset role; update permisos_rol_seccion set visible=false,nivel='trabajar'; set role authenticated",
);
await assert.rejects(sql(pago), /row-level/);
await sql(
  "reset role; update permisos_rol_seccion set visible=true; set role authenticated",
);
await assert.rejects(sql(pago.replace("2001-01-01", "2999-01-01")), /futura/);
await sql(pago);
await assert.rejects(sql(pago), /duplicate/);
await assert.rejects(
  sql(pago.replace(",1,", ",2,").replace("TEST", " test ")),
  /duplicate/,
);
await assert.rejects(sql("update abonos_directos set monto=2"), /permission/);
const validar = "update abonos_directos set validado=true";
await assert.rejects(
  sql("update abonos_directos set soporte='inventado'"),
  /Soporte/,
);
await sql(
  "insert into storage.objects select 'rrhh-directos',id||'/test' from abonos_directos; update abonos_directos set soporte=id||'/test'",
);
await actor(3);
await assert.rejects(sql(validar), /conciliación/);
await actor(2);
await sql("update abonos_directos set conciliacion='test'");
await assert.rejects(sql(validar), /aprobador/);
await actor(3);
await sql(
  "reset role; update rrhh_aprobadores set monto_maximo_abono=0.5; set role authenticated",
);
await assert.rejects(sql(validar), /cupo/);
await sql(
  "reset role; update rrhh_aprobadores set monto_maximo_abono=10; set role authenticated",
);
await sql(validar);
await assert.rejects(
  sql("update abonos_directos set soporte=null"),
  /validado/,
);
const desembolso =
  "update abonos set estado='desembolsado',monto_aprobado=2,pantallazo_path='abonos/'||id||'/test',fecha_desembolso=fecha_solicitud";
await assert.rejects(
  sql(desembolso.replace("=fecha_solicitud", "=fecha_solicitud-1")),
  /anterior/,
);
await sql(desembolso);
await assert.rejects(
  sql(
    pago
      .replace(
        "'2001-01-01',1",
        "(now() at time zone 'America/Bogota')::date,2",
      )
      .replace("TEST", "OTRO"),
  ),
  /solicitud desembolsada/,
);
await actor(1);
assert.equal((await db.query("select * from abonos_directos")).rows.length, 0);
assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
await assert.rejects(
  sql("insert into storage.objects values ('rrhh-directos','invalido/test')"),
  /row-level/,
);
await db.close();
console.log("OK");
