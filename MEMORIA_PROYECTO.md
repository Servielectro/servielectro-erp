# Memoria del proyecto — Servielectro ERP

Contexto vivo del proyecto. Quien retome el ERP (persona o asistente) lee este
archivo primero, luego `CLAUDE.md` (reglas duras) y `docs/ERP-Servielectro-Modulo1-Proyectos.md`
(diseño del modelo de costos y decisiones abiertas).

Reconstruido el 2026-12-15 leyendo el repositorio y la base de datos.

## Qué es

ERP interno de Servicios Electrónicos Industriales S.A.S. (Servielectro, Bogotá).
Lo usa la empresa de punta a punta: comercial, proyectos, RRHH, SG-SST, contable,
licitaciones y el portal del cliente. Dueño y decisor: Jhojan.

## Dónde vive

| Pieza | Dónde |
|---|---|
| Código | `github.com/Servielectro/servielectro-erp`, rama `master` |
| Base de datos | Supabase, proyecto `servielectro-erp` (ref `ehbgasnmsbqxruvjavis`, us-east-1), org compartida con `terra-perfumeria` |
| Despliegue | Vercel, proyecto `servielectro-erp` (cuenta `servielectrobogota-3155`) |
| IA | Google Gemini, una sola clave `GEMINI_API_KEY` (nunca con prefijo `NEXT_PUBLIC_`) |

Parking vive en **otra cuenta de Supabase**. El conector de Supabase solo ve una
organización a la vez: si está conectado a la de Parking, el ERP no se ve, y al revés.

## Con qué está hecho

Next.js 16.3.6 (App Router) + React 19 + TypeScript + Tailwind 4, Supabase
(`@supabase/ssr`), PWA instalable (Windows y tablet Android desde el navegador).
Sin framework de UI de terceros. `zod` para validación, `pdf-lib` y `pdfjs-dist`
para documentos, `xlsx` para importar/exportar.

Tamaño: ~433 archivos en `src/`, ~65.000 líneas.

## Módulos (tabla `modulos`, 15)

Configuración, Comercial, Financiero, Contable, Marketing, Administrativo, RRHH,
Técnico, Operativo, Licitaciones, Planificación, Proyectos, SG-SST, Contratistas,
Portal del cliente.

La navegación sale de **una sola lista**: `src/lib/menu.ts` (barra, hamburguesa y
buscador muestran lo mismo). Si se agrega una sección allá, se agrega también en la
tabla `modulo_secciones`.

Roles creados (tabla `roles`, 9): Administrador, Coordinador, Técnicos, RRHH,
SG-SST, Contabilidad, Contratistas, Cliente, Usuario Prueba.

## Reglas de la casa (no romper)

1. **Nunca un atajo de login por variable de entorno.** Ver `CLAUDE.md`: una
   variable mal cargada deja el ERP abierto con solo la URL (costos, márgenes,
   datos de clientes). Antes de desplegar, `grep` por condiciones que salteen `if (!user)`.
2. **Tres capas de seguridad, en este orden:** ocultar en el menú es comodidad;
   `requierePermiso()` en el layout/página del servidor protege la pantalla; la
   **RLS** protege los datos. Nunca confiar solo en la primera.
3. **Permisos:** tres niveles — `consultar`, `trabajar`, `responsable` — más el
   indicador `ve_datos_sensibles`. Todo se resuelve con las funciones de la base
   `fn_mis_permisos` / `fn_tiene_permiso`; `src/lib/permisos.ts` no tiene reglas
   propias. Los recortes por sección (migración 122) viven en `permisos_rol_seccion`:
   **sin fila = se ve completa**.
4. **Las fórmulas de precio están duplicadas a propósito** entre `src/lib/pricing.ts`
   y las migraciones `...0004_cotizaciones.sql`, `...0006_vistas_analiticas.sql` y
   `...0012_factor_recargo_iterativo.sql`. Si se cambia una, se cambian las dos.
   Verificadas contra el proyecto real Tintalá.
5. **Migraciones:** numeradas, idempotentes, cada una con su reversa en
   `supabase/rollbacks/` con el mismo número, y verificación en `supabase/verificaciones/`.
   148 archivos en el repo (última serie: 153). La historia de la CLI registra 84
   porque varias se aplicaron a mano en el SQL Editor: el repo manda, no
   `supabase_migrations.schema_migrations`.
6. **Nada se expone por defecto** en el portal del cliente: sin fila en
   `cliente_portal_documentos`, el cliente no lo ve. El rol Cliente exige enlace.
7. **Hay tres «clientes» y no son lo mismo:** la ficha (Administrativo, se crea y
   edita ahí), el espejo de Siigo (Contable, solo lectura) y el seguimiento (CRM).

## Estado por módulo

**Funcionando y en uso:** Comercial (cotizaciones con AIU/IVA, catálogo de 834
ítems, CRM), Administrativo (clientes con lectura de RUT por IA, referenciados,
comisiones), RRHH (personal, contratos laborales con plantillas, gastos, abonos,
permisos, caja menor, liquidación), SG-SST (plantillas, formatos, plan anual de 60
ítems, capacitaciones, equipos, eventos, reportes de actos inseguros), Proyectos
(actas con firma en dispositivo, reuniones), Operativo (visitas con fotos y firmas,
tareas), Configuración (usuarios, grupos, permisos, consecutivos), Portal del cliente.

**Lo último que se tocó (noviembre):** Licitaciones — radar de SECOP II (función de
borde `barrer-secop`, migración 143), ficha del proceso y puerta GO/NO-GO (147),
documentos a Storage (148), afinar criterios (149); Marketing — guion por bloques,
generador de prompts, métricas y retorno al CRM (151); Usuarios — cambiar correo,
dar de baja, reactivar, eliminar (153); CRM — de qué publicación vino el negocio.

**Modelo de datos listo sin pantalla o sin uso real:** ejecución del proyecto
(`proyecto_ejecucion_items` en 0), flujo de caja, Contratistas (todas las tablas en
0), el espejo de Siigo (`siigo_*` en 0 — la conexión existe, no se ha sincronizado),
liquidaciones y desprendibles de nómina.

**Funciones de borde (Supabase):** `barrer-secop`, `enviar-push`, `respaldar-drive`.

## Pendientes conocidos

- README desactualizado: hablaba de «Módulo 1, Proyectos sin pantalla». Corregido hoy.
- Conectar de verdad la sincronización con Siigo.
- Decisiones abiertas del modelo de costos: `docs/...Modulo1-Proyectos.md` §13
  (comisión comercial y el caso IVA_FULL para renta).
- Varias marcas comerciales: posible requisito futuro, sin confirmar (§19).

## Documentos de diseño en `docs/`

Modelo de costos y proyectos (el grande), SG-SST, referencias de Datascope/Sabentis/
Novasoft, contratos laborales (NexGo), CRM y clientes (NexGo), ficha de empleado
(NexGo), solicitud de permiso, orden de servicio digital y tareas (2Workers),
ubicación en Google Maps, detalle de visita, respaldo a Drive, y qué copiar de Licitta.
