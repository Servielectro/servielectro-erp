import type { SupabaseClient } from "@supabase/supabase-js";

// Proyectos (migración 63). Dos lecturas distintas, a propósito:
//   - getProyectosNombres: solo id, código, nombre y estado, por fn_proyectos_nombres(). La
//     usan Operativo y RRHH, que no pueden leer la tabla (trae cliente, cotización y contrato).
//   - la tabla proyectos: solo el módulo Proyectos o Comercial (RLS proyectos_select).

export type EstadoProyecto = "EN_EJECUCION" | "SUSPENDIDO" | "CERRADO";

export const ESTADO_PROYECTO: Record<EstadoProyecto, string> = {
  EN_EJECUCION: "En ejecución",
  SUSPENDIDO: "Suspendido",
  CERRADO: "Cerrado",
};

export interface ProyectoNombre {
  id: string;
  codigo: string;
  nombre: string;
  estado: EstadoProyecto;
}

/** Null si la función no existe todavía (migración 63 sin correr) o no hay permiso. */
export async function getProyectosNombres(supabase: SupabaseClient): Promise<ProyectoNombre[] | null> {
  const { data, error } = await supabase.rpc("fn_proyectos_nombres");
  if (error) return null;
  return (data ?? []) as ProyectoNombre[];
}

export interface Proyecto {
  id: string;
  codigo: string;
  nombre: string;
  estado: EstadoProyecto;
  descripcion: string | null;
  fecha_inicio: string | null;
  fecha_fin_estimada: string | null;
  /** Lo pone «Cerrar proyecto»; vacío mientras no esté cerrado. */
  fecha_cierre: string | null;
  cliente_id: string | null;
  cotizacion_aprobada_id: string | null;
  created_at: string;
}

export const COLUMNAS_PROYECTO =
  "id, codigo, nombre, estado, descripcion, fecha_inicio, fecha_fin_estimada, fecha_cierre, cliente_id, cotizacion_aprobada_id, created_at";

/** Una plantilla de acta cierra el proyecto si su nombre dice «entrega» o «cierre». */
export const ES_ACTA_DE_CIERRE = /entrega|cierre/i;

export interface ActaDeCierre {
  id: string;
  nombre: string;
  /** Día (Bogotá) en que quedó firmada y sellada: es la fecha de cierre del proyecto. */
  fechaFirma: string;
}

/**
 * Actas de entrega o de cierre de la obra ya firmadas y selladas, la más reciente primero.
 * La fecha de cierre del proyecto sale de aquí, nunca de lo que alguien escriba.
 */
export async function getActasDeCierre(supabase: SupabaseClient, proyectoId: string): Promise<ActaDeCierre[]> {
  const { data } = await supabase
    .from("sst_formatos")
    .select("id, sellado_en, sst_plantillas(nombre)")
    .eq("ambito", "proyectos")
    .eq("proyecto_id", proyectoId)
    .in("estado", ["firmado", "aprobado"])
    .not("sellado_en", "is", null)
    .order("sellado_en", { ascending: false });
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" });
  return ((data ?? []) as unknown as { id: string; sellado_en: string; sst_plantillas: { nombre: string } | null }[])
    .filter((f) => ES_ACTA_DE_CIERRE.test(f.sst_plantillas?.nombre ?? ""))
    .map((f) => ({ id: f.id, nombre: f.sst_plantillas?.nombre ?? "Acta", fechaFirma: dia.format(new Date(f.sellado_en)) }));
}
