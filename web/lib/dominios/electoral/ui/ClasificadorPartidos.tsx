"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { usePartidosEleccion } from "@/lib/dominios/electoral/usePartidosEleccion";
import { grupoDeSigla } from "@/lib/clasificacion";
import { Spinner } from "@/components/ui/Spinner";
import { Aviso } from "@/components/ui/Aviso";
import { useT } from "@/lib/i18n/navegacion";

const SIN_GRUPO = "__none__";

// Como en Clases (ClasesDatoEditor) y Consultas: campos sobre superficie con el borde de
// control, acciones como la variante `default` de `Button` y lo destructivo en `danger`. El
// color de cada grupo y el de cada partido son datos: van en `value` y en `style`.
const inputCls = "border border-control rounded px-1.5 py-0.5 bg-surface-1 text-fg text-xs";
const BOTON_ACCION =
  "border rounded px-1.5 py-0.5 text-xs bg-surface-2 text-fg border-border enabled:hover:bg-surface-1 enabled:hover:border-border-strong disabled:opacity-40 disabled:cursor-not-allowed";

/**
 * «Bloques»: el hueco `clasificar` del dominio electoral (`ClassificationEditorPanel` lo pinta
 * mirando una elección). Editor de clasificaciones de partidos: crear/duplicar/borrar
 * clasificaciones, gestionar sus grupos (etiqueta + color) y asignar cada partido a un grupo.
 * La del sistema no es editable: hay que duplicarla primero.
 */
export default function ClasificadorPartidos() {
  const t = useT();
  const partidos = usePartidosEleccion();

  const clasificaciones = useAppStore((s) => s.clasificaciones);
  const activeId = useAppStore((s) => s.activeClasificacionId);
  const setActive = useAppStore((s) => s.setActiveClasificacion);
  const createClasificacion = useAppStore((s) => s.createClasificacion);
  const duplicateClasificacion = useAppStore((s) => s.duplicateClasificacion);
  const deleteClasificacion = useAppStore((s) => s.deleteClasificacion);
  const renameClasificacion = useAppStore((s) => s.renameClasificacion);
  const addGrupo = useAppStore((s) => s.addGrupo);
  const removeGrupo = useAppStore((s) => s.removeGrupo);
  const updateGrupo = useAppStore((s) => s.updateGrupo);
  const asignarSigla = useAppStore((s) => s.asignarSigla);
  const quitarSigla = useAppStore((s) => s.quitarSigla);

  const clasif = useMemo(
    () => clasificaciones.find((c) => c.id === activeId) ?? clasificaciones[0] ?? null,
    [clasificaciones, activeId],
  );

  return (
    <div className="flex flex-col h-full overflow-auto p-3 gap-3 text-sm">
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">{t("paneles.clasificador.titulo")}</span>
        <div className="flex items-center gap-1 flex-wrap text-2xs">
          <select
            className={`${inputCls} max-w-[11rem]`}
            value={activeId ?? ""}
            onChange={(e) => setActive(e.target.value)}
          >
            {clasificaciones.map((c) => (
              <option key={c.id} value={c.id}>{c.editable ? c.label : t("paneles.clasificador.delSistema", { nombre: c.label })}</option>
            ))}
          </select>
          <button
            className={BOTON_ACCION}
            onClick={() => createClasificacion()}
            title={t("paneles.clasificador.crearTitle")}
          >
            {t("paneles.comun.nueva")}
          </button>
          {clasif && (
            <button
              className={BOTON_ACCION}
              onClick={() => duplicateClasificacion(clasif.id)}
              title={t("paneles.clasificador.duplicarTitle")}
            >
              {t("paneles.clasificador.duplicar")}
            </button>
          )}
        </div>
      </div>

      {!clasif ? (
        <div className="flex-1 grid place-items-center text-fg-subtle text-xs">{t("paneles.clasificador.sinClasificacion")}</div>
      ) : !clasif.editable ? (
        // La misma caja de aviso que las de la fuente en Datos activos (sobre superficie, por
        // contraste), con su icono; la salida es la acción primaria.
        <div className="rounded border border-warning/40 bg-surface-1 p-3 space-y-2">
          <Aviso tono="warning">{t("paneles.clasificador.esDelSistema", { nombre: clasif.label })}</Aviso>
          <button
            className="rounded border border-accent bg-accent text-accent-fg px-2 py-1 text-2xs hover:bg-accent-hover hover:border-accent-hover transition-colors"
            onClick={() => duplicateClasificacion(clasif.id)}
          >
            {t("paneles.clasificador.duplicarEditar")}
          </button>
        </div>
      ) : (
        <>
          {/* Nombre + borrar */}
          <div className="flex items-center gap-1.5">
            <input
              className={`${inputCls} flex-1`}
              value={clasif.label}
              onChange={(e) => renameClasificacion(clasif.id, e.target.value)}
            />
            <button
              className="text-2xs text-danger underline underline-offset-2 hover:decoration-2"
              onClick={() => deleteClasificacion(clasif.id)}
            >
              {t("paneles.clasificador.borrar")}
            </button>
          </div>

          {/* Grupos */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.clasificador.grupos")}</h3>
              <button
                className="text-2xs text-fg-muted hover:text-fg underline underline-offset-2"
                onClick={() => addGrupo(clasif.id, t("paneles.clasificador.grupoN", { n: clasif.grupos.length + 1 }), "")}
              >
                {t("paneles.clasificador.anadirGrupo")}
              </button>
            </div>
            {clasif.grupos.length === 0 && (
              <p className="text-2xs text-fg-subtle">{t("paneles.clasificador.vacio")}</p>
            )}
            <ul className="space-y-1">
              {clasif.grupos.map((g) => (
                <li key={g.id} className="flex items-center gap-1.5">
                  <input
                    type="color"
                    className="w-6 h-6 rounded border border-control bg-transparent cursor-pointer"
                    value={g.color}
                    onChange={(e) => updateGrupo(clasif.id, g.id, { color: e.target.value })}
                  />
                  <input
                    className={`${inputCls} flex-1`}
                    value={g.label}
                    onChange={(e) => updateGrupo(clasif.id, g.id, { label: e.target.value })}
                  />
                  <span className="text-2xs text-fg-subtle num w-6 text-right">{g.siglas.length}</span>
                  <button
                    className="text-2xs text-danger hover:bg-danger-soft rounded px-1"
                    onClick={() => removeGrupo(clasif.id, g.id)}
                    title={t("paneles.clasificador.eliminarGrupo")}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {/* Asignación de partidos */}
          <section className="space-y-1.5">
            <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">
              {t("paneles.clasificador.partidos")}
            </h3>
            {partidos.length === 0 ? (
              <p className="flex items-center gap-1.5 text-2xs text-fg-muted"><Spinner className="h-3 w-3" /> {t("paneles.clasificador.cargandoPartidos")}</p>
            ) : (
              <ul className="space-y-1">
                {partidos.map((p) => {
                  const actual = grupoDeSigla(clasif, p.sigla);
                  return (
                    <li key={p.sigla} className="flex items-center gap-2">
                      <span className="block w-3 h-3 rounded-xs shrink-0" style={{ background: p.color }} />
                      <span className="text-xs font-medium flex-1 truncate" title={p.sigla}>{p.sigla}</span>
                      <select
                        className={inputCls}
                        value={actual?.id ?? SIN_GRUPO}
                        disabled={clasif.grupos.length === 0}
                        onChange={(e) => {
                          if (e.target.value === SIN_GRUPO) quitarSigla(clasif.id, p.sigla);
                          else asignarSigla(clasif.id, e.target.value, p.sigla);
                        }}
                      >
                        <option value={SIN_GRUPO}>{t("paneles.clasificador.sinGrupo")}</option>
                        {clasif.grupos.map((g) => (
                          <option key={g.id} value={g.id}>{g.label}</option>
                        ))}
                      </select>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
