"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { pesos } from "@/lib/rrhh-registros";
import { AbrirArchivo, subirSoporte } from "@/components/rrhh/archivos";

type Ficha = {
  id: string;
  primer_nombre: string;
  primer_apellido: string;
  codigo_interno: string | null;
};
type Pago = {
  id: string;
  empleado_id: string;
  fecha: string;
  monto: number;
  concepto: string;
  quincena: string;
  medio: string;
  referencia: string;
  tercero: boolean;
  soporte: string | null;
  conciliacion: string | null;
  validado: boolean;
  registrado_en: string;
};
const bucket = "rrhh-directos";
const boton = "rounded bg-blue-800 px-3 py-2 text-white disabled:opacity-50";
function nombre(f: Ficha) {
  return [
    f.primer_apellido,
    f.primer_nombre,
    f.codigo_interno || f.id.slice(0, 8),
  ].join(" · ");
}

export function Directos({
  fichas,
  pagos,
  hoy,
  aprueba,
}: {
  fichas: Ficha[];
  pagos: Pago[];
  hoy: string;
  aprueba: boolean;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  async function guardar(form: HTMLFormElement, id?: string) {
    const datos = new FormData(form);
    const db = createClient().from("abonos_directos");
    let creado = false;
    setOcupado(true);
    setAviso("");
    try {
      const archivo = datos.get("archivo");
      datos.delete("archivo");
      if (!id) {
        const { data, error } = await db
          .insert({
            ...Object.fromEntries(datos),
            tercero: datos.has("tercero"),
            quincena: datos.get("mes") + "-" + datos.get("inicio"),
            mes: undefined,
            inicio: undefined,
          })
          .select("id")
          .single();
        if (error)
          throw new Error(
            error.code === "23505"
              ? "Posible duplicado. Revisa referencia, ficha, fecha y monto."
              : error.message,
          );
        id = data.id;
        creado = true;
      }
      if (!creado || (archivo instanceof File && archivo.size)) {
        const cambios =
          archivo instanceof File && archivo.size
            ? {
                soporte: (await subirSoporte(String(id), archivo, bucket)).path,
              }
            : datos.has("conciliacion")
              ? { conciliacion: datos.get("conciliacion") }
              : { validado: true };
        const { error } = await createClient()
          .from("abonos_directos")
          .update(cambios)
          .eq("id", id)
          .select("id")
          .single();
        if (error) throw new Error(error.message);
      }
      form.reset();
      setAviso("Guardado sin descontar de nómina.");
    } catch (e) {
      if (creado) form.reset();
      setAviso(
        (creado
          ? "Pago registrado. Adjunta el soporte desde el historial. "
          : "") + (e instanceof Error ? e.message : "No se pudo guardar."),
      );
    } finally {
      setOcupado(false);
      router.refresh();
    }
  }
  return (
    <details className="mb-6 rounded-lg border bg-white p-4 text-sm [&_input]:rounded [&_input]:border [&_input]:p-2 [&_select]:border [&_select]:p-2 [&_label]:grid [&_label]:gap-1">
      <summary className="cursor-pointer font-semibold text-blue-900">
        Registrar pago ya realizado · Historial directo
      </summary>
      <p className="my-3">
        Solo para pagos sin solicitud. La validación no descuenta
        automáticamente. Para efectivo usa un recibo único.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void guardar(e.currentTarget);
        }}
      >
        <fieldset disabled={ocupado} className="grid gap-3 sm:grid-cols-2">
          <label>
            Ficha del empleado
            <select name="empleado_id" required defaultValue="">
              <option value="">Seleccionar…</option>
              {fichas.map((f) => (
                <option key={f.id} value={f.id}>
                  {nombre(f)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fecha real
            <input required name="fecha" type="date" max={hoy} />
          </label>
          <label>
            Monto COP
            <input
              required
              name="monto"
              type="number"
              min="1"
              max="999999999999"
            />
          </label>
          <label>
            Concepto
            <input required name="concepto" maxLength={300} />
          </label>
          <label>
            Mes de imputación
            <input required type="month" name="mes" />
          </label>
          <label>
            Quincena
            <select required name="inicio" defaultValue="">
              <option value="">Seleccionar…</option>
              <option value="01">Primera</option>
              <option value="16">Segunda</option>
            </select>
          </label>
          <label>
            Medio
            <select required name="medio" defaultValue="">
              <option value="">Seleccionar…</option>
              <option>transferencia</option>
              <option>efectivo</option>
              <option>otro</option>
            </select>
          </label>
          <label>
            Referencia
            <input required name="referencia" maxLength={120} />
          </label>
          <label>
            Transferencia a tercero
            <input type="checkbox" name="tercero" />
          </label>
          <label>
            Soporte opcional (definitivo)
            <input
              type="file"
              name="archivo"
              accept="image/jpeg,image/png,application/pdf"
            />
          </label>
          <button className={boton}>Registrar pago</button>
        </fieldset>
      </form>
      <p role="status" className="my-3 font-medium">
        {aviso}
      </p>
      <h3>Últimos 100 registros directos · Todos los empleados</h3>
      {pagos.map((p) => {
        const ficha = fichas.find((f) => f.id === p.empleado_id);
        return (
          <article key={p.id} className="space-y-2 border-t py-3">
            <Link
              className="underline"
              href={"/rrhh/personal/" + p.empleado_id}
            >
              {ficha ? nombre(ficha) : p.empleado_id}
            </Link>
            <p>
              {p.fecha} · {pesos(p.monto)} · {p.concepto} · Quincena desde{" "}
              {p.quincena}
            </p>
            <p>
              {p.medio} · {p.referencia} · Registro{" "}
              {new Date(p.registrado_en).toLocaleString("es-CO", {
                timeZone: "America/Bogota",
              })}
            </p>
            {p.tercero && (
              <p>
                Tercero ·{" "}
                {p.conciliacion
                  ? "Conciliado: " + p.conciliacion
                  : "Pendiente de conciliación"}
              </p>
            )}
            {p.soporte ? (
              <AbrirArchivo path={p.soporte} bucket={bucket}>
                Ver soporte
              </AbrirArchivo>
            ) : (
              <p>Soporte pendiente</p>
            )}
            <p>{p.validado ? "Validado" : "Validación pendiente"}</p>
            {!p.validado && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void guardar(e.currentTarget, p.id);
                }}
              >
                {!p.soporte ? (
                  <>
                    <input
                      type="file"
                      required
                      name="archivo"
                      accept="image/jpeg,image/png,application/pdf"
                    />
                    <button disabled={ocupado} className={boton}>
                      Adjuntar definitivamente
                    </button>
                  </>
                ) : p.tercero && !p.conciliacion ? (
                  <>
                    <input
                      name="conciliacion"
                      required
                      maxLength={300}
                      placeholder="Constancia de conciliación"
                    />
                    <button disabled={ocupado} className={boton}>
                      Conciliar
                    </button>
                  </>
                ) : (
                  aprueba && (
                    <button disabled={ocupado} className={boton}>
                      Validar pago
                    </button>
                  )
                )}
              </form>
            )}
          </article>
        );
      })}
    </details>
  );
}
