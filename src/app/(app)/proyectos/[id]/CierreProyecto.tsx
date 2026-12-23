"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cerrarProyecto, reabrirProyecto } from "../actions";

/**
 * Cerrar el proyecto cuando la obra quedó hecha, facturada y con actas firmadas. Antes solo se
 * podía desde el desplegable «Estado» dentro de «Editar datos», y nadie lo encontraba.
 * Cerrar no borra nada y se puede reabrir: no pide contraseña.
 */
export function CierreProyecto({
  proyectoId,
  estado,
  fechaCierre,
  hoy,
  puedeCerrar,
  pendientes,
}: {
  proyectoId: string;
  estado: string;
  fechaCierre: string | null;
  hoy: string;
  puedeCerrar: boolean;
  /** Avisos (no bloquean): visitas sin cerrar, actas sin firmar. */
  pendientes: string[];
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState(hoy);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  function correr(accion: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    iniciar(async () => {
      const r = await accion();
      if (!r.ok) return setError(r.error);
      setAbierto(false);
      router.refresh();
    });
  }

  if (estado === "CERRADO") {
    return (
      <div className="mt-3 rounded-lg border border-green-300 bg-green-50 p-3">
        <p className="text-sm font-semibold text-green-900">
          Proyecto cerrado{fechaCierre ? ` el ${fechaCierre}` : ""}
        </p>
        <p className="mt-0.5 text-xs text-green-800">Ya no le aparece al técnico para cargar gastos.</p>
        {puedeCerrar ? (
          abierto ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-700">¿Reabrir? Vuelve a «En ejecución» y se borra la fecha de cierre.</span>
              <button type="button" disabled={pendiente} onClick={() => correr(() => reabrirProyecto(proyectoId))} className="min-h-11 rounded-md bg-slate-900 px-3 text-xs font-semibold text-white disabled:bg-slate-400">
                {pendiente ? "Reabriendo…" : "Sí, reabrir"}
              </button>
              <button type="button" onClick={() => setAbierto(false)} className="min-h-11 px-2 text-xs font-semibold text-slate-600 underline">
                No
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setAbierto(true)} className="mt-2 min-h-11 text-xs font-semibold text-slate-700 underline">
              Reabrir proyecto
            </button>
          )
        ) : (
          <p className="mt-1 text-xs text-slate-500">Reabrir requiere el módulo Proyectos en nivel “trabajar”.</p>
        )}
        {error && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
      </div>
    );
  }

  if (!puedeCerrar) {
    return <p className="mt-3 text-xs text-slate-500">Cerrar el proyecto requiere el módulo Proyectos en nivel “trabajar”.</p>;
  }

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-md border border-green-700 bg-white px-3 text-sm font-semibold text-green-800"
      >
        Cerrar proyecto (obra terminada)
      </button>
    );
  }

  return (
    <div className="mt-3 space-y-2 rounded-lg border border-green-300 bg-white p-3">
      <p className="text-sm font-semibold text-slate-900">Cerrar proyecto</p>
      <p className="text-xs text-slate-600">
        Queda como terminado y deja de aparecerle al técnico para cargar gastos. No se borra nada y se puede reabrir.
      </p>
      {pendientes.length > 0 && (
        <div className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="font-semibold">Revisa antes de cerrar (no impide cerrar):</p>
          <ul className="mt-1 list-disc pl-4">
            {pendientes.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <label className="text-xs text-slate-600">Fecha de cierre</label>
        <input type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pendiente || !fecha}
          onClick={() => correr(() => cerrarProyecto(proyectoId, fecha))}
          className="min-h-11 flex-1 rounded-md bg-green-700 px-3 text-sm font-semibold text-white disabled:bg-slate-400"
        >
          {pendiente ? "Cerrando…" : "Cerrar proyecto"}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className="min-h-11 px-3 text-sm font-semibold text-slate-600 underline">
          Cancelar
        </button>
      </div>
      {!fecha && <p className="text-xs text-slate-500">Antes escribe la fecha de cierre.</p>}
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
    </div>
  );
}
