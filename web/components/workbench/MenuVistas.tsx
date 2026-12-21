"use client";

// Menú de VISTAS de la cabecera (tarea 15): las seis por defecto (Política, Militar,
// Económica, Demografía, Otros, General), las que el usuario ha guardado con nombre, y
// «Guardar la vista actual». Una vista es el paquete dato + lente + ámbito + ficha del
// Inspector + pestaña del panel (`lib/core/vistas.ts`); aplicarla sustituye la PREGUNTA y
// deja el análisis (grupos, fusiones, simulaciones…) como estaba. El nombre se llama
// «menú de vistas» y no «selector de vista» porque `SelectorVista` ya es la disposición
// del lienzo (mapa / dividida / datos).

import { useState } from "react";
import { LayoutGrid, Pencil, RefreshCw, Save, Trash2, TriangleAlert, Undo2 } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { Popover } from "@/components/ui/Popover";
import { Spinner } from "@/components/ui/Spinner";
import { Tooltip } from "@/components/ui/Tooltip";
import { OBJETIVO_TACTIL } from "@/components/ui/objetivoTactil";
import { vistasSistema } from "@/lib/core/vistasSistema";
import { paqueteDeEstado, type VistaPaquete } from "@/lib/core/vistas";
import { huecosInspector } from "@/lib/core/inspectorFields";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { TextoMarcado } from "@/components/ui/TextoMarcado";
import { useVistasGuardadas } from "@/lib/query/useVistasGuardadas";
import { useReconciliarVista } from "@/lib/query/useReconciliarVista";
import { resolverVista, VISTA_ANTERIOR } from "@/lib/vista/resolverVista";
import { firmaPreguntaDe } from "@/lib/vista/urlVista";
import type { AppState } from "@/lib/store/types";
import { tierDeResultado, vueltaDeResultado } from "@/lib/dominios/electoral/resultado";
import type { EscenarioResumen } from "@/lib/types";

/** El paquete de lo que se mira ahora, con el id y el nombre que se le den. */
function paqueteActual(s: AppState, meta: { id: string; nombre: string }): VistaPaquete {
  return paqueteDeEstado(
    {
      dato: s.dato,
      lens: s.lens,
      nivel: s.nivel,
      drillPath: s.drillPath,
      fuenteFronteras: s.fuenteFronteras,
      segundaOpinion: s.segundaOpinion,
      asOf: s.asOf,
      representacion: s.representacion,
      comparacion: s.comparacion,
      eleccionId: s.eleccionId,
      // La vuelta y el tier del resultado que se mira: los de su medida (fase 5, P8a2).
      vuelta: vueltaDeResultado(s.resultado),
      tier: tierDeResultado(s.resultado),
      fronterasVisibles: s.fronterasVisibles,
      autocompletar: s.autocompletar,
      inspectorPresetId: s.inspectorPresetId,
      inspectorPresetManual: s.inspectorPresetManual,
      inspectorItems: s.inspectorItems,
      wbPanelTab: s.wbPanelTab,
      wbVista: s.wbVista,
    },
    meta,
  );
}

function Contenido({ cerrar }: { cerrar: () => void }) {
  const t = useT();
  const locale = useLocale();
  const aplicarVista = useAppStore((s) => s.aplicarVista);
  const activa = useAppStore((s) => s.vistaActiva);
  const modificada = useAppStore((s) => s.vistaActiva !== null && firmaPreguntaDe(s) !== s.vistaActiva.firma);
  const { vistas, cargando, error, guardar, actualizar, renombrar, borrar } = useVistasGuardadas();
  // El borrado se confirma EN LÍNEA: un diálogo modal saldría del popover, cuyo cierre por
  // clic fuera desmontaría el menú (y con él el diálogo) antes de poder contestar.
  const [confirmandoBorrado, setConfirmandoBorrado] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [renombrando, setRenombrando] = useState<{ id: string; nombre: string } | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState<string | null>(null);

  const intentar = async (accion: () => Promise<void>) => {
    setFallo(null);
    try {
      await accion();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : t("workbench.vistas.falloOperacion"));
    }
  };

  const aplicarDefecto = (v: VistaPaquete) => {
    aplicarVista(v, { origen: "defecto" });
    cerrar();
  };

  const abrirGuardada = (id: string) =>
    intentar(async () => {
      setAbriendo(id);
      try {
        const r = await resolverVista(id);
        if (r === VISTA_ANTERIOR) throw new Error(t("datos.vista.vistaAnterior"));
        if (!r) throw new Error(t("workbench.vistas.noExiste"));
        aplicarVista(r.paquete, { origen: "guardada" });
        cerrar();
      } finally {
        setAbriendo(null);
      }
    });

  /** La vista guardada pasa a ser la activa, con la pregunta tal y como está ahora. */
  const marcarActiva = (fila: Pick<EscenarioResumen, "id" | "nombre">, paquete: VistaPaquete) => {
    const st = useAppStore.getState();
    useAppStore.setState({
      vistaActiva: {
        origen: "guardada",
        id: fila.id,
        nombre: fila.nombre,
        firma: firmaPreguntaDe(st),
        paquete: { ...paquete, id: fila.id, nombre: fila.nombre },
        reconciliada: true,
      },
    });
  };

  const onGuardar = () => {
    const n = nombre.trim();
    if (!n || guardar.isPending) return;
    return intentar(async () => {
      const paquete = paqueteActual(useAppStore.getState(), { id: "", nombre: n });
      const fila = await guardar.mutateAsync({ nombre: n, paquete });
      marcarActiva(fila, paquete);
      setNombre("");
    });
  };

  const onActualizar = (fila: EscenarioResumen) =>
    intentar(async () => {
      const paquete = paqueteActual(useAppStore.getState(), { id: fila.id, nombre: fila.nombre });
      await actualizar.mutateAsync({ id: fila.id, paquete });
      marcarActiva(fila, paquete);
    });

  const onBorrar = (fila: EscenarioResumen) =>
    intentar(async () => {
      await borrar.mutateAsync(fila.id);
      setConfirmandoBorrado(null);
    });

  const onRenombrar = () => {
    const r = renombrando;
    if (!r || !r.nombre.trim()) return;
    return intentar(async () => {
      await renombrar.mutateAsync({ id: r.id, nombre: r.nombre.trim() });
      setRenombrando(null);
    });
  };

  const fila = "flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left hover:bg-surface-2";
  return (
    <div className="w-[22rem] max-w-[92vw] p-2 text-xs" data-testid="menu-vistas-contenido">
      <div className="px-2 pb-1 pt-1 text-2xs font-semibold uppercase tracking-wide text-fg-subtle">
        {t("workbench.vistas.porDefecto")}
      </div>
      <ul>
        {vistasSistema(locale).map((v) => (
          <li key={v.id}>
            <button
              onClick={() => aplicarDefecto(v)}
              aria-pressed={activa?.id === v.id}
              className={`${fila} w-full ${activa?.id === v.id ? "bg-accent-soft/40" : ""}`}
              title={
                v.huecos.length > 0
                  ? t("workbench.vistas.conHuecos", {
                      descripcion: v.descripcion,
                      huecos: v.huecos.map((h) => huecosInspector(locale)[h].label.toLowerCase()).join(", "),
                    })
                  : v.descripcion
              }
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-fg">{v.nombre}</span>
                <span className="block truncate text-fg-subtle">{v.descripcion}</span>
              </span>
              {v.huecos.length > 0 && (
                <span
                  className="shrink-0 text-2xs text-fg-subtle"
                  aria-label={t("workbench.vistas.nDatosSinFuente", { n: v.huecos.length })}
                >
                  {t("workbench.vistas.nSinFuente", { n: v.huecos.length })}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-2 border-t border-border px-2 pb-1 pt-2 text-2xs font-semibold uppercase tracking-wide text-fg-subtle">
        {t("workbench.vistas.mias")}
      </div>
      {cargando && (
        <div className="flex items-center gap-2 px-2 py-1.5 text-fg-subtle" role="status">
          <Spinner className="h-3 w-3" /> {t("workbench.cargando")}
        </div>
      )}
      {error && <p className="px-2 py-1.5 text-danger">{t("workbench.vistas.errorCarga")}</p>}
      {!cargando && !error && vistas.length === 0 && (
        <p className="px-2 py-1.5 text-fg-subtle">{t("workbench.vistas.ninguna")}</p>
      )}
      <ul>
        {vistas.map((v) => (
          <li key={v.id} className={`${fila} ${activa?.id === v.id ? "bg-accent-soft/40" : ""}`}>
            {renombrando?.id === v.id ? (
              <input
                autoFocus
                value={renombrando.nombre}
                onChange={(e) => setRenombrando({ id: v.id, nombre: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void onRenombrar();
                  if (e.key === "Escape") setRenombrando(null);
                }}
                aria-label={t("workbench.vistas.nuevoNombre", { nombre: v.nombre })}
                className="min-w-0 flex-1 rounded-md border border-border bg-surface-0 px-2 py-1 text-fg"
              />
            ) : (
              <button
                onClick={() => void abrirGuardada(v.id)}
                className="min-w-0 flex-1 truncate text-left font-medium text-fg"
                title={t("workbench.vistas.abrir", { nombre: v.nombre })}
              >
                {abriendo === v.id ? <Spinner className="mr-1 inline h-3 w-3" /> : null}
                {v.nombre}
              </button>
            )}
            {activa?.id === v.id && modificada && (
              <Tooltip content={t("workbench.vistas.actualizarAyuda")}>
                <button
                  onClick={() => void onActualizar(v)}
                  aria-label={t("workbench.vistas.actualizar", { nombre: v.nombre })}
                  className="shrink-0 text-fg-muted hover:text-fg"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                </button>
              </Tooltip>
            )}
            <button
              onClick={() => setRenombrando({ id: v.id, nombre: v.nombre })}
              aria-label={t("workbench.vistas.renombrar", { nombre: v.nombre })}
              className="shrink-0 text-fg-muted hover:text-fg"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
            </button>
            {confirmandoBorrado === v.id ? (
              <span className="inline-flex shrink-0 items-center gap-1.5">
                <span className="text-danger">{t("workbench.vistas.borrarPregunta")}</span>
                <button
                  onClick={() => void onBorrar(v)}
                  aria-label={t("workbench.vistas.confirmarBorrado", { nombre: v.nombre })}
                  className="text-danger underline underline-offset-2"
                >
                  {t("workbench.vistas.si")}
                </button>
                <button onClick={() => setConfirmandoBorrado(null)} className="text-fg-muted hover:text-fg">
                  {t("workbench.vistas.no")}
                </button>
              </span>
            ) : (
              <button
                onClick={() => setConfirmandoBorrado(v.id)}
                aria-label={t("workbench.vistas.borrar", { nombre: v.nombre })}
                className="shrink-0 text-fg-muted hover:text-danger"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-2 border-t border-border px-2 pt-2">
        <div className="flex items-center gap-1.5">
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void onGuardar();
            }}
            placeholder={t("workbench.vistas.nombrePlaceholder")}
            aria-label={t("workbench.vistas.nombreEtiqueta")}
            className="min-w-0 flex-1 rounded-md border border-border bg-surface-0 px-2 py-1 text-fg"
          />
          <button
            onClick={() => void onGuardar()}
            disabled={!nombre.trim() || guardar.isPending}
            className="shrink-0 inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent-soft/40 px-2 py-1 text-fg hover:border-accent disabled:opacity-40"
          >
            {guardar.isPending ? <Spinner className="h-3 w-3" /> : <Save className="h-3 w-3" aria-hidden />}
            {t("workbench.vistas.guardarComo")}
          </button>
        </div>
        <p className="mt-1.5 text-2xs leading-snug text-fg-subtle">
          <TextoMarcado texto={t("workbench.vistas.ayuda")} />
        </p>
        {fallo && <p className="mt-1.5 text-danger" role="alert">{fallo}</p>}
      </div>
    </div>
  );
}

export default function MenuVistas() {
  const t = useT();
  const activa = useAppStore((s) => s.vistaActiva);
  const modificada = useAppStore((s) => s.vistaActiva !== null && firmaPreguntaDe(s) !== s.vistaActiva.firma);
  const hayAnterior = useAppStore((s) => s.vistaAnterior !== null);
  const avisos = useAppStore((s) => s.avisosVista);
  const deshacer = useAppStore((s) => s.deshacerVista);
  const descartar = useAppStore((s) => s.descartarAvisoVista);
  useReconciliarVista();

  const rotulo = activa
    ? modificada
      ? t("workbench.vistas.modificada", { nombre: activa.nombre })
      : activa.nombre
    : t("workbench.vistas.boton");
  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <Popover content={(cerrar) => <Contenido cerrar={cerrar} />}>
        <button
          aria-label={activa ? t("workbench.vistas.botonCon", { rotulo }) : t("workbench.vistas.boton")}
          data-testid="menu-vistas"
          className={`inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md border border-border px-2 text-xs text-fg-muted hover:border-border-strong hover:text-fg ${OBJETIVO_TACTIL}`}
        >
          <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="max-w-[9rem] truncate">{rotulo}</span>
        </button>
      </Popover>
      {hayAnterior && (
        <Tooltip content={t("workbench.vistas.deshacerAyuda")}>
          <button
            onClick={deshacer}
            aria-label={t("workbench.vistas.deshacerEtiqueta")}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border px-1.5 text-2xs text-fg-muted hover:border-border-strong hover:text-fg"
          >
            <Undo2 className="h-3 w-3" aria-hidden /> {t("workbench.vistas.deshacer")}
          </button>
        </Tooltip>
      )}
      {hayAnterior && (
        <button
          onClick={descartar}
          aria-label={t("workbench.vistas.cerrarAviso")}
          className="shrink-0 text-xs leading-none text-fg-subtle hover:text-fg"
        >
          ×
        </button>
      )}
      {avisos.length > 0 && (
        <Tooltip content={avisos.join(" ")}>
          <span
            role="status"
            className="inline-flex shrink-0 items-center gap-1 text-2xs text-warning"
            data-testid="avisos-vista"
          >
            <TriangleAlert className="h-3.5 w-3.5" aria-hidden /> {t("workbench.vistas.ajustes", { count: avisos.length })}
          </span>
        </Tooltip>
      )}
    </div>
  );
}
