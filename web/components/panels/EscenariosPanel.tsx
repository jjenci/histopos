"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Panel "Escenarios" (Fase 3, paso 3) — superficie dedicada de 1ª clase para los
// escenarios (antes "versiones"). Recoge lo que vivía disperso en el LensRail:
//   · CRUD: crear, derivar, duplicar, renombrar, borrar.
//   · Árbol de derivación: Real (identidad) fijo arriba; los derivados cuelgan de
//     su padre (`base = { parentId }`), con sangrado por profundidad.
//   · Selección de escenario ACTIVO (el único: la aplicación tiene UNA versión
//     activa en cada momento). También se cambia desde el gestor «Datos activos».
//   · Diff "qué cambié" vs Real/padre (paso 4): lista estructurada de los ops
//     propios del escenario. La procedencia por celda se ve en el Inspector.
//   · Escenarios-workspace en BD: snapshots versionados de TODO el
//     análisis (analysis.escenario vía useEscenarios + workspaceSlice).
//
// Todo eso es del núcleo y vale para cualquier dato: con un indicador, un escenario
// guarda las ediciones del dato. Lo de un dominio va en su hueco (`huecos.escenarios`,
// generalización fase 2, E14): con una elección, las transformaciones GLOBALES antes del
// árbol y las reglas de reparto del escenario seleccionado tras la leyenda, y los textos
// del árbol hablan de simulaciones. Si se puede crear un escenario lo deciden las
// capacidades del dominio que se mira (`useCapacidadesDominio`).
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useRef, useState } from "react";
import { GitBranch, Copy, Trash2, Save, Link2, TriangleAlert } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { avisar, cerrarAviso } from "@/lib/store/toastSlice";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import type { ClaveI18n } from "@/lib/i18n";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Spinner } from "@/components/ui/Spinner";
import { MAX_DERIVATION_DEPTH } from "@/lib/core/escenario";
import { baseDelDiff, datosEditadosDe } from "@/lib/core/diff";
import { catalogo } from "@/lib/core/medida";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { conMarcas } from "./textosPaneles";
import { Chip, DiffRow, IconBtn, NEGRITA, editsSummary, rowBtn } from "./escenarios/comun";
import { useHuecoDominio } from "@/lib/hooks/useHuecoDominio";
import { useCapacidadesDominio } from "@/lib/hooks/useCapacidadesDominio";
import type { HuecoEscenarios } from "@/lib/dominios/tipos";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { useEscenarios } from "@/lib/query/useEscenarios";
import type { EscenarioResumen } from "@/lib/types";
import type { VersionEscenario, VersionId, WorkspacePayload } from "@/lib/store/types";

/** Los textos del árbol de escenarios del núcleo: un escenario guarda ediciones del dato. */
const TEXTOS_NUCLEO: Pick<HuecoEscenarios, "claveArbol" | "claveAyudaArbol" | "claveNuevo" | "claveSinCambios"> = {
  claveArbol: "paneles.escenarios.datoTitulo",
  claveAyudaArbol: "paneles.escenarios.datoAyuda",
  claveNuevo: "paneles.escenarios.nuevoEscenario",
  claveSinCambios: "paneles.escenarios.cambios.sinCambiosDato",
};

/** Id del padre de un escenario: otro escenario (derivado) o "real" (raíz). */
function parentOf(v: VersionEscenario): VersionId {
  return v.base.kind === "escenario" ? v.base.parentId : "real";
}

interface TreeNode {
  version: VersionEscenario;
  depth: number;
  cycle: boolean; // su cadena de derivación referencia un ancestro (no debería pasar)
}

/**
 * Aplana el bosque de escenarios en orden de árbol (preorden) a partir de Real.
 * Un derivado cuyo padre no existe (borrado) se reengancha a Real para no perderlo.
 * Detecta ciclos para no recursar infinito y los marca.
 */
function buildTree(versions: VersionEscenario[]): TreeNode[] {
  const byId = new Map(versions.map((v) => [v.id, v]));
  const childrenOf = new Map<VersionId, VersionEscenario[]>();
  for (const v of versions) {
    const p = parentOf(v);
    const parentExists = p === "real" || byId.has(p);
    const key = parentExists ? p : "real"; // huérfano → cuelga de Real
    const arr = childrenOf.get(key) ?? [];
    arr.push(v);
    childrenOf.set(key, arr);
  }

  const out: TreeNode[] = [];
  const walk = (parentId: VersionId, depth: number, ancestors: Set<VersionId>) => {
    for (const v of childrenOf.get(parentId) ?? []) {
      const cycle = ancestors.has(v.id);
      out.push({ version: v, depth, cycle });
      if (!cycle && depth < MAX_DERIVATION_DEPTH) {
        walk(v.id, depth + 1, new Set(ancestors).add(v.id));
      }
    }
  };
  walk("real", 0, new Set());
  return out;
}

export default function EscenariosPanel() {
  const t = useT();
  const simVersions = useAppStore((s) => s.simVersions);
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const setActiveVersion = useAppStore((s) => s.setActiveVersion);
  const createVersion = useAppStore((s) => s.createVersion);
  const deleteVersion = useAppStore((s) => s.deleteVersion);
  const duplicateVersion = useAppStore((s) => s.duplicateVersion);
  const deriveVersion = useAppStore((s) => s.deriveVersion);
  // Lo del dominio que se mira: sus partes del panel y los textos del árbol. Sin él (un
  // indicador, sin dato), el árbol habla de «ediciones del dato».
  const hueco = useHuecoDominio("escenarios");
  const textos = hueco ?? TEXTOS_NUCLEO;
  // Si se pueden crear y derivar escenarios lo dice el dominio (una elección sin regla de
  // reparto modelada, no: tarea 12). Los escenarios-workspace, siempre.
  const cap = useCapacidadesDominio();
  const sinSimulacion = !cap.simulable;

  // El árbol de derivación es solo de escenarios LOCALES; los globales viven en su
  // propia sección (son raíces que se aplican a todas las elecciones, no derivan).
  const tree = useMemo(() => buildTree(simVersions.filter((v) => v.ambito !== "global")), [simVersions]);
  const { confirm, dialog } = useConfirm();

  const onCreate = () => setActiveVersion(createVersion());
  const onDerive = (fromId: VersionId) => setActiveVersion(deriveVersion(fromId));
  const onDuplicate = (fromId: VersionId) => setActiveVersion(duplicateVersion(fromId));
  const onDelete = async (v: VersionEscenario) => {
    if (await confirm({ title: t("escenarios.borrarTitulo", { nombre: v.label }), message: t("paneles.escenarios.borrarLocalMensaje"), danger: true, confirmLabel: t("paneles.comun.borrar") })) {
      deleteVersion(v.id);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-auto p-3 gap-3 text-sm">
      {dialog}

      {/* ── Escenarios-workspace en BD (todo el análisis, versionado) ── */}
      <WorkspaceSection />

      {/* ── Lo del dominio, antes del árbol (con una elección, las globales) ── */}
      {hueco && <hueco.Componente posicion="antes" />}

      {/* ── Árbol de escenarios LOCALES (esta elección / este dato) ─── */}
      <div className="flex flex-col gap-1 border-t border-border pt-2">
        <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">
          {t(textos.claveArbol)}
        </span>
        {textos.claveAyudaArbol && (
          <p className="text-2xs text-fg-subtle leading-snug">
            {t(textos.claveAyudaArbol)}
          </p>
        )}

        {/* Real: identidad, raíz fija. */}
        <div className="flex items-center gap-1">
          <button
            className={`${rowBtn(activeVersionId === "real")} flex-1 min-w-0`}
            aria-pressed={activeVersionId === "real"}
            onClick={() => setActiveVersion("real")}
            title={t("paneles.escenarios.realTitle")}
          >
            {t("paneles.escenarios.real")}
          </button>
          {sinSimulacion ? (
            <span className="w-[22px] shrink-0" />
          ) : (
            <IconBtn icon={<GitBranch className="h-3.5 w-3.5" />} title={t("paneles.escenarios.derivarDeReal")} onClick={() => onDerive("real")} />
          )}
          <span className="w-[22px] shrink-0" />
        </div>

        {/* Derivados, en orden de árbol. */}
        {tree.map(({ version, depth, cycle }) => (
          <ScenarioRow
            key={version.id}
            version={version}
            depth={depth}
            cycle={cycle}
            active={activeVersionId === version.id}
            onSelect={() => setActiveVersion(version.id)}
            onDerive={() => onDerive(version.id)}
            onDuplicate={() => onDuplicate(version.id)}
            onDelete={() => onDelete(version)}
          />
        ))}

        <button
          className={`${rowBtn(false)} w-full border-dashed disabled:opacity-50`}
          onClick={onCreate}
          disabled={sinSimulacion}
          title={sinSimulacion ? (cap.motivo ?? undefined) : undefined}
        >
          {t(textos.claveNuevo)}
        </button>
        {sinSimulacion && (
          <p className="text-2xs text-fg-subtle leading-snug" role="note">
            {cap.motivo}
          </p>
        )}
      </div>

      {/* ── Leyenda ─────────────────────────────────────────────────── */}
      {simVersions.length > 0 && (
        <p className="text-2xs text-fg-subtle leading-snug border-t border-border pt-2">
          {conMarcas(t("paneles.escenarios.leyenda"), NEGRITA)}
        </p>
      )}

      {/* ── Lo del dominio, tras el árbol (con una elección, las reglas) ── */}
      {hueco && <hueco.Componente posicion="despues" />}

      {/* ── Diff: qué cambié vs Real/padre ──────────────────────────── */}
      <ChangesView key={`diff-${activeVersionId}`} claveSinCambios={textos.claveSinCambios} />

    </div>
  );
}

// ── Escenarios-workspace en BD ─────────────────────────────────
// Un escenario de BD es un snapshot versionable de TODO el análisis (vista,
// grupos de ubicaciones, grupos de datos, clasificaciones y simulaciones).
// Guardar versión = acto explícito (tipo "commit"); cargar reemplaza el análisis.

function WorkspaceSection() {
  const t = useT();
  const capturarWorkspace = useAppStore((s) => s.capturarWorkspace);
  const aplicarWorkspace = useAppStore((s) => s.aplicarWorkspace);
  const escenarioActivo = useAppStore((s) => s.escenarioActivo);
  const setEscenarioActivo = useAppStore((s) => s.setEscenarioActivo);
  const { escenarios, loading, create, saveVersion, rename, remove, cargar } = useEscenarios();
  const { confirm, dialog } = useConfirm();
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [cargando, setCargando] = useState<string | null>(null);

  // Fallo de una operación contra la BD: un aviso de error que no caduca, con
  // «Reintentar» (§6.8; el estado local no se pierde). Sin esto, un 401 (sesión
  // caducada) o un corte de red era un rechazo de promesa sin atender: el botón volvía
  // a su estado y nada decía que el escenario NO se había guardado. Lo provoca el
  // usuario, así que va con `role="alert"`. Un intento nuevo retira el aviso anterior:
  // si sale bien, el aviso de fallo ya no es verdad.
  const ultimoFallo = useRef<string | null>(null);
  const intentar = async (accion: () => Promise<void>, describirFallo: (detalle: string) => string) => {
    if (ultimoFallo.current) cerrarAviso(ultimoFallo.current);
    ultimoFallo.current = null;
    try {
      await accion();
    } catch (err) {
      const detalle = err instanceof Error ? err.message : t("escenarios.falloDesconocido");
      ultimoFallo.current = avisar({
        tono: "error",
        alerta: true,
        mensaje: describirFallo(detalle),
        accion: { etiqueta: t("toast.reintentar"), alPulsar: () => void intentar(accion, describirFallo) },
      });
    }
  };

  const onCrear = () => {
    const nombre = nombreNuevo.trim();
    if (!nombre || create.isPending) return;
    return intentar(
      async () => {
        const e = await create.mutateAsync({ nombre, payload: capturarWorkspace() });
        setEscenarioActivo({ id: e.id, nombre: e.nombre, version: e.version_actual });
        setNombreNuevo("");
        avisar({ tono: "ok", mensaje: t("escenarios.creado", { nombre: e.nombre, version: e.version_actual }) });
      },
      (detalle) => t("escenarios.falloCrear", { nombre, detalle }),
    );
  };

  const onGuardarVersion = () => {
    if (!escenarioActivo || saveVersion.isPending) return;
    return intentar(
      async () => {
        const { numero } = await saveVersion.mutateAsync({
          id: escenarioActivo.id,
          payload: capturarWorkspace(),
        });
        setEscenarioActivo({ ...escenarioActivo, version: numero });
        avisar({ tono: "ok", mensaje: t("escenarios.guardadoComoVersion", { version: numero }) });
      },
      (detalle) => t("escenarios.falloGuardarVersion", { version: escenarioActivo.version + 1, detalle }),
    );
  };

  const onCargar = (e: EscenarioResumen) => {
    if (cargando) return;
    return intentar(
      async () => {
        setCargando(e.id);
        try {
          const full = await cargar(e.id);
          // Uno de una versión anterior de la aplicación no se aplica (lo dice su aviso) ni pasa a
          // ser el activo: en pantalla sigue lo de antes, que no es ese escenario.
          if (aplicarWorkspace(full.payload as WorkspacePayload)) {
            setEscenarioActivo({ id: full.id, nombre: full.nombre, version: full.numero });
          }
        } finally {
          setCargando(null);
        }
      },
      (detalle) => t("escenarios.falloCargar", { nombre: e.nombre, detalle }),
    );
  };

  const onRenombrar = (e: EscenarioResumen) => {
    const nombre = window.prompt(t("paneles.escenarios.workspace.renombrarPrompt"), e.nombre)?.trim();
    if (!nombre || nombre === e.nombre) return;
    return intentar(
      async () => {
        await rename.mutateAsync({ id: e.id, nombre });
        if (escenarioActivo?.id === e.id) setEscenarioActivo({ ...escenarioActivo, nombre });
      },
      (detalle) => t("escenarios.falloRenombrar", { nombre: e.nombre, detalle }),
    );
  };

  /**
   * El enlace apunta a la VERSIÓN, no al escenario: una versión numerada es
   * inmutable (`analysis.escenario_version` se inserta, no se actualiza), así que
   * quien lo abra verá exactamente esto aunque después se guarde una v+1.
   */
  const onCopiarEnlace = async (e: EscenarioResumen) => {
    const url = `${window.location.origin}${window.location.pathname}?e=${e.id}&v=${e.version_actual}`;
    try {
      await navigator.clipboard.writeText(url);
      avisar({ id: "escenario-enlace-copiado", tono: "ok", mensaje: t("escenarios.enlaceCopiado", { version: e.version_actual }) });
    } catch {
      window.prompt(t("paneles.escenarios.workspace.copiarPrompt"), url);
    }
  };

  // La confirmación va FUERA de `intentar`: «Reintentar» repite el borrado ya
  // confirmado, no vuelve a preguntar.
  const onBorrar = async (e: EscenarioResumen) => {
    const ok = await confirm({
      title: t("escenarios.borrarTitulo", { nombre: e.nombre }),
      message: t("escenarios.borrarMensaje"),
      danger: true,
      confirmLabel: t("escenarios.borrarConfirmar"),
    });
    if (!ok) return;
    return intentar(
      async () => {
        await remove.mutateAsync(e.id);
        if (escenarioActivo?.id === e.id) setEscenarioActivo(null);
      },
      (detalle) => t("escenarios.falloBorrar", { nombre: e.nombre, detalle }),
    );
  };

  return (
    <div className="flex flex-col gap-1.5">
      {dialog}
      <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">
        {t("paneles.escenarios.workspace.titulo")} {escenarios.length > 0 && `(${escenarios.length})`}
      </span>
      <p className="text-2xs text-fg-subtle leading-snug">
        {conMarcas(t("paneles.escenarios.workspace.ayuda"), NEGRITA)}
      </p>

      {escenarioActivo && (
        <div className="flex items-center gap-1.5 rounded border border-accent/40 bg-accent-soft/40 px-2 py-1 text-xs">
          <span className="flex-1 min-w-0 truncate text-fg" title={escenarioActivo.nombre}>
            {escenarioActivo.nombre}
            <span className="ml-1 text-2xs text-fg-muted">{t("paneles.escenarios.workspace.cargado", { version: escenarioActivo.version })}</span>
          </span>
          <button
            className="shrink-0 inline-flex items-center gap-1 text-2xs rounded-md border border-border px-1.5 py-0.5 text-fg-muted hover:border-border-strong hover:text-fg disabled:opacity-40"
            onClick={onGuardarVersion}
            disabled={saveVersion.isPending}
            title={t("paneles.escenarios.workspace.guardarVersionTitle", { version: escenarioActivo.version + 1 })}
          >
            {saveVersion.isPending ? <Spinner className="h-3 w-3" /> : <Save className="h-3 w-3" />}
            {t("paneles.escenarios.workspace.guardarVersion", { version: escenarioActivo.version + 1 })}
          </button>
        </div>
      )}

      {loading && <span className="flex items-center gap-1.5 text-2xs text-fg-subtle"><Spinner className="h-3 w-3" /> {t("paneles.escenarios.workspace.cargando")}</span>}
      {!loading && escenarios.length === 0 && (
        <span className="text-2xs text-fg-subtle">{t("paneles.escenarios.workspace.vacio")}</span>
      )}

      {escenarios.map((e) => (
        <div
          key={e.id}
          className="flex items-center gap-1.5 rounded border border-border bg-surface-2 px-2 py-1 text-xs"
        >
          <button
            className="flex-1 min-w-0 text-left truncate font-medium text-fg hover:underline disabled:opacity-50"
            onClick={() => onCargar(e)}
            disabled={cargando !== null}
            title={t("paneles.escenarios.workspace.cargarTitle")}
          >
            {cargando === e.id ? <Spinner className="inline h-3 w-3 mr-1" /> : null}
            {e.nombre}
            <span className="ml-1 text-2xs text-fg-subtle font-normal">{t("paneles.escenarios.workspace.version", { version: e.version_actual })}</span>
          </button>
          <button
            className="shrink-0 inline-flex items-center justify-center h-5 w-5 rounded text-fg-subtle hover:text-fg hover:bg-surface-2"
            onClick={() => void onCopiarEnlace(e)}
            title={t("paneles.escenarios.workspace.copiarTitle", { version: e.version_actual })}
            aria-label={t("paneles.escenarios.workspace.copiarAria", { version: e.version_actual, nombre: e.nombre })}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            className="shrink-0 inline-flex items-center justify-center h-5 w-5 rounded text-fg-subtle hover:text-fg hover:bg-surface-2"
            onClick={() => onRenombrar(e)}
            title={t("paneles.escenarios.workspace.renombrar")}
            aria-label={t("paneles.escenarios.workspace.renombrar")}
          >
            ✎
          </button>
          <button
            className="shrink-0 inline-flex items-center justify-center h-5 w-5 rounded text-fg-subtle hover:text-danger hover:bg-danger-soft"
            onClick={() => onBorrar(e)}
            title={t("paneles.comun.borrarDeBd")}
            aria-label={t("paneles.comun.borrarDeBd")}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      <div className="flex items-center gap-1">
        <input
          className="flex-1 min-w-0 rounded border border-control bg-surface-1 px-1.5 py-1 text-2xs text-fg placeholder:text-fg-subtle"
          placeholder={t("paneles.escenarios.workspace.placeholder")}
          value={nombreNuevo}
          onChange={(ev) => setNombreNuevo(ev.target.value)}
          onKeyDown={(ev) => { if (ev.key === "Enter") void onCrear(); }}
        />
        <button
          className="shrink-0 inline-flex items-center gap-1 text-2xs rounded-md border border-border px-1.5 py-0.5 text-fg-muted hover:border-border-strong hover:text-fg disabled:opacity-40"
          onClick={onCrear}
          disabled={!nombreNuevo.trim() || create.isPending}
          title={t("paneles.escenarios.workspace.guardarNuevoTitle")}
        >
          {create.isPending ? <Spinner className="h-3 w-3" /> : <Save className="h-3 w-3" />} {t("paneles.escenarios.workspace.guardar")}
        </button>
      </div>
    </div>
  );
}

// ── Diff del escenario activo vs su base (Real o padre) ──────────────────────

/** Diff del escenario ACTIVO LOCAL vs su base. Envoltorio fino de `ScenarioChanges`. */
function ChangesView({ claveSinCambios }: { claveSinCambios: ClaveI18n }) {
  const version = useAppStore((s) =>
    s.activeVersionId === "real" ? null : s.simVersions.find((v) => v.id === s.activeVersionId) ?? null,
  );
  return <ScenarioChanges version={version} claveSinCambios={claveSinCambios} />;
}

/**
 * Lista estructurada de "qué cambié" de un escenario (local o global) vs su base: las ediciones
 * de indicadores y, debajo, lo que cambian las operaciones de cada dominio encendido (sus filas,
 * `InterfazDominio.cambiosEscenario`; con una elección, swing, votos, escaños y partidos).
 * `claveSinCambios`: qué decir si no cambia nada (dónde se edita lo que se mira).
 */
function ScenarioChanges({ version, claveSinCambios }: { version: VersionEscenario | null; claveSinCambios: ClaveI18n }) {
  const t = useT();
  const locale = useLocale();
  const simVersions = useAppStore((s) => s.simVersions);
  // El catálogo nombra el indicador editado mejor que su código.
  const { indicadores } = useIndicadores();
  const nombreDe = (codigo: string) =>
    etiquetaCatalogo("indicador", codigo, "nombre", indicadores.find((i) => i.codigo === codigo)?.nombre ?? codigo, locale);

  const datosEditados = useMemo(() => (version ? datosEditadosDe(version.indicadores) : []), [version]);

  if (!version) return null; // Real: sin diff (es la identidad).

  const base = baseDelDiff(version);
  const baseLabel =
    base.kind === "real" || base.parentId === "real"
      ? t("paneles.escenarios.real")
      : simVersions.find((v) => v.id === base.parentId)?.label ?? t("paneles.escenarios.cambios.padreEliminado");
  const vacio =
    datosEditados.length === 0 && catalogo().operacionesEscenario().every((o) => o.sinCambios?.(version) ?? true);

  return (
    <div className="border-t border-border pt-2 flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-fg-muted uppercase tracking-wide">
        {t("paneles.escenarios.cambios.titulo", { base: baseLabel })}
      </span>

      {vacio ? (
        <p className="text-2xs text-fg-subtle">
          {t(claveSinCambios, { base: baseLabel })}
        </p>
      ) : (
        <ul className="flex flex-col gap-1 text-2xs text-fg-muted">
          {datosEditados.length > 0 && (
            <DiffRow label={t("paneles.escenarios.cambios.datosEditados")}>
              {datosEditados.map((d) => (
                <Chip key={d.codigo} title={d.codigo}>
                  {t("paneles.escenarios.cambios.datoChip", { nombre: nombreDe(d.codigo), count: d.unidades })}
                </Chip>
              ))}
            </DiffRow>
          )}
          {INTERFAZ.cambiosEscenario.map(({ dominio, Componente }) => (
            <Componente key={dominio} version={version} />
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Fila de un escenario derivado ────────────────────────────────────────────

function ScenarioRow({
  version,
  depth,
  cycle,
  active,
  onSelect,
  onDerive,
  onDuplicate,
  onDelete,
}: {
  version: VersionEscenario;
  depth: number;
  cycle: boolean;
  active: boolean;
  onSelect: () => void;
  onDerive: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(version.label);
  const renameVersion = useAppStore((s) => s.renameVersion);
  const inputRef = useRef<HTMLInputElement>(null);

  const commitRename = () => {
    const label = draft.trim() || version.label;
    renameVersion(version.id, label);
    setDraft(label);
    setEditing(false);
  };

  const derived = version.base.kind === "escenario";

  return (
    <div className="flex items-center gap-1" style={{ paddingLeft: depth * 12 }}>
      {editing ? (
        <input
          ref={inputRef}
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitRename();
            if (e.key === "Escape") { setDraft(version.label); setEditing(false); }
          }}
          className="flex-1 min-w-0 rounded border border-control bg-surface-1 text-fg px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        />
      ) : (
        <button
          className={`${rowBtn(active)} flex-1 min-w-0 truncate`}
          aria-pressed={active}
          onClick={onSelect}
          onDoubleClick={() => { setDraft(version.label); setEditing(true); }}
          title={
            cycle
              ? t("paneles.escenarios.fila.cicloTitle")
              : derived
                ? t("paneles.escenarios.fila.derivadoTitle")
                : t("paneles.escenarios.fila.renombrarTitle")
          }
        >
          {/* Sobre el acento de la fila activa, el icono y el resumen heredan su texto. */}
          {cycle && (
            <TriangleAlert
              className={`inline h-3 w-3 mr-0.5 align-[-1px] ${active ? "" : "text-warning"}`}
              aria-label={t("paneles.escenarios.fila.ciclo")}
            />
          )}
          {derived && <GitBranch className={`inline h-3 w-3 mr-1 align-[-1px] ${active ? "" : "text-fg-subtle"}`} aria-label={t("paneles.escenarios.fila.derivado")} />}
          {rotuloGuardado(version.label, locale)}
          <span className={`ml-1 text-2xs font-normal ${active ? "" : "text-fg-subtle"}`}>· {editsSummary(version, t)}</span>
        </button>
      )}
      <IconBtn icon={<GitBranch className="h-3.5 w-3.5" />} title={t("paneles.escenarios.fila.derivar")} onClick={onDerive} />
      <IconBtn icon={<Copy className="h-3.5 w-3.5" />} title={t("paneles.escenarios.fila.duplicar")} onClick={onDuplicate} />
      <IconBtn icon={<Trash2 className="h-3.5 w-3.5" />} title={t("paneles.escenarios.fila.eliminar")} danger onClick={onDelete} />
    </div>
  );
}
