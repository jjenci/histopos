"use client";

import { useMemo, useState } from "react";
import { useAppStore } from "@/lib/store";
import { MotivoApagado, useCapacidadesEleccion } from "./EleccionSoloLectura";
import { useBaseDeEdicion } from "../useSimulacion";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useAmbito } from "@/lib/query/useAmbito";
import { esAgregado, codigoOficial } from "@/lib/core/ambito";
import { nacionalCirc } from "@/lib/core/nacional";
import { apportion } from "../motor/apportion";
import { applyEdits, hasEdits } from "../motor/edits";
import { opsEfectivas } from "../motor/ops";
import type { OpsElectorales } from "../opsEscenario";
import type { CircunscripcionBase } from "@/lib/types";
import { FlaskConical } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingRow } from "@/components/ui/Spinner";
import { Select } from "@/components/ui/Select";
import { cn } from "@/components/ui/cn";
import { colorCategoria, colorOtros, useTokens } from "@/lib/ui/tokens";
import { formatearNumero, formatearPorcentaje } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { conMarcas } from "@/components/panels/textosPaneles";

const toInt = (s: string | number): number => {
  const n = typeof s === "number" ? s : parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const inputCls =
  "rounded border border-control bg-surface-1 text-fg placeholder:text-fg-subtle px-1.5 py-0.5 text-xs num focus-visible:ring-2 focus-visible:ring-accent/60 focus:outline-none";

type Tab = "unidad" | "partidos" | "operaciones";

/**
 * Editor "what-if" reworkeado: capa reversible sobre la versión de simulación activa.
 * CRUD de votos, escaños y participación de la unidad enfocada (a cualquier nivel,
 * resuelto a su circunscripción), CRUD de partidos (sigla/nombre/color, alta/baja),
 * fusión/separación y mover votos (por unidad y trasvases globales). No toca el dato
 * canónico de BD.
 */
export default function EditorPanel() {
  const t = useT();
  // Sin regla de reparto modelada (una elección de fuera) no hay simulación que editar.
  const cap = useCapacidadesEleccion();
  if (!cap.simulable) return <MotivoApagado titulo={t("paneles.registro.editar.titulo")} motivo={cap.motivo} />;
  return <EditorSimulacion />;
}

function EditorSimulacion() {
  const t = useT();
  const locale = useLocale();
  const base = useBaseDeEdicion();
  const nivel = useAppStore((s) => s.nivel);
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  // El editor de votos habla de CIRCUNSCRIPCIONES, que en estas elecciones son las
  // provincias: pide el ancestro por su nivel en vez de por un rol que lo escondía.
  const { ancestroDe } = useAmbito();
  const ccaaDrill = ancestroDe("ccaa");
  const provinciaDrill = ancestroDe("provincia");
  const { hierarchy } = useHierarchy();
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const activeVersion = useAppStore((s) =>
    activeVersionId === "real" ? null : (s.simVersions.find((v) => v.id === activeVersionId) ?? null),
  );

  const createVersion = useAppStore((s) => s.createVersion);
  const setActiveVersion = useAppStore((s) => s.setActiveVersion);
  const setVersionVoto = useAppStore((s) => s.setVersionVoto);
  const deleteVersionVotoUnidad = useAppStore((s) => s.deleteVersionVotoUnidad);
  const setVersionEscanos = useAppStore((s) => s.setVersionEscanos);
  const setVersionParticipacion = useAppStore((s) => s.setVersionParticipacion);
  const resetVersionParticipacion = useAppStore((s) => s.resetVersionParticipacion);
  const addVersionPartido = useAppStore((s) => s.addVersionPartido);
  const editVersionPartidoColor = useAppStore((s) => s.editVersionPartidoColor);
  const renameVersionPartido = useAppStore((s) => s.renameVersionPartido);
  const setVersionPartidoNombre = useAppStore((s) => s.setVersionPartidoNombre);
  const removeVersionPartido = useAppStore((s) => s.removeVersionPartido);
  const restoreVersionPartido = useAppStore((s) => s.restoreVersionPartido);
  const fusionarVersion = useAppStore((s) => s.fusionarVersion);
  const deshacerFusionVersion = useAppStore((s) => s.deshacerFusionVersion);
  const addVersionTransferencia = useAppStore((s) => s.addVersionTransferencia);
  const setVersionTransferenciaPct = useAppStore((s) => s.setVersionTransferenciaPct);
  const removeVersionTransferencia = useAppStore((s) => s.removeVersionTransferencia);
  const resetVersionUnidad = useAppStore((s) => s.resetVersionUnidad);
  const resetVersionEdits = useAppStore((s) => s.resetVersionEdits);

  const [tab, setTab] = useState<Tab>("unidad");
  // Provincia elegida cuando se enfoca una CCAA (no hay una sola circunscripción).
  const [provSel, setProvSel] = useState<string | null>(null);

  const colorBy = useMemo(() => new Map(base.partidos.map((p) => [p.sigla, p.color])), [base.partidos]);
  const nombreBy = useMemo(() => new Map(base.partidos.map((p) => [p.sigla, p.nombre])), [base.partidos]);

  // ── Resolución del objetivo (circunscripción) desde el foco a cualquier nivel ──
  // La comunidad seleccionada: una unidad de la vista por comunidades (por su clave, fase 3, C5a) es
  // la que tiene provincias en la jerarquía; una provincia desplegada dentro de ella, no.
  const ccaaSeleccionada = useMemo(() => {
    if (nivel !== "ccaa" || !selectedCodigo) return null;
    const cod = codigoOficial(selectedCodigo);
    return hierarchy.childrenOf(cod, nivel).length > 0 ? cod : null;
  }, [nivel, selectedCodigo, hierarchy]);
  const provinciasCCAA = useMemo(() => {
    if (nivel !== "ccaa") return [];
    const cod = ccaaSeleccionada ?? ccaaDrill;
    return cod ? hierarchy.childrenOf(cod, nivel) : [];
  }, [nivel, ccaaSeleccionada, ccaaDrill, hierarchy]);
  // Lo seleccionado es una circunscripción (una provincia), no la comunidad ni un agregado.
  const provinciaSeleccionada =
    selectedCodigo && !esAgregado(selectedCodigo) && ccaaSeleccionada === null ? selectedCodigo : null;

  // Objetivo de edición. Si no hay nada seleccionado se cae a la ubicación de mayor
  // jerarquía del mapa: la raíz (España, por su clave de la jerarquía: fase 3, C9a), que se edita
  // como distrito único. Sus ediciones van con esa misma clave (hasta C9a, con la de la escalera, `ES`:
  // las de una simulación guardada así ya no casan con nada y no se aplican).
  const claveRaiz = hierarchy.raiz?.codigo.trim() ?? "";
  const target = useMemo<string>(() => {
    if (nivel === "municipio") return provinciaDrill ?? claveRaiz;
    if (nivel === "provincia")
      return (
        (selectedCodigo && !esAgregado(selectedCodigo) ? selectedCodigo : provinciaDrill) ??
        claveRaiz
      );
    // ccaa/nación: una provincia expandida seleccionada, o la elegida en el selector.
    if (provinciaSeleccionada) return provinciaSeleccionada;
    // La elegida en el selector solo vale si es de ESTA comunidad: al cambiar de CCAA
    // el selector enseñaba su primera provincia y las ediciones seguían yendo a la
    // de la comunidad anterior.
    const elegida = provSel && provinciasCCAA.includes(provSel) ? provSel : null;
    return elegida ?? provinciasCCAA[0] ?? claveRaiz;
  }, [nivel, selectedCodigo, provinciaDrill, provSel, provinciasCCAA, provinciaSeleccionada, claveRaiz]);

  const esNacional = claveRaiz !== "" && target === claveRaiz;

  const circ = useMemo<CircunscripcionBase | null>(() => {
    if (esNacional) {
      // La raíz como distrito único: suma nacional + capacidad total de escaños, con los
      // edits de la versión activa (los de su clave) aplicados encima. Clave y nombre vienen de la
      // jerarquía (data-driven), no de un literal.
      const raw = nacionalCirc(base.baseCircunscripciones, { codigo: claveRaiz, nombre: hierarchy.raiz?.nombre });
      if (!raw) return null;
      return activeVersion ? (applyEdits([raw], opsEfectivas(activeVersion).edits)[0] ?? raw) : raw;
    }
    return base.circunscripciones.find((c) => c.clave === target) ?? null;
  }, [esNacional, target, claveRaiz, base.baseCircunscripciones, base.circunscripciones, activeVersion, hierarchy.raiz?.nombre]);

  // Reparto distrito único (350) para la vista de España: feedback inmediato del editor.
  const escanosNacional = useMemo<Record<string, number> | null>(() => {
    if (!esNacional || !circ) return null;
    const { method, umbralPct: umbral } = opsEfectivas(activeVersion);
    return apportion(circ.votos_por_partido, circ.escanos, circ.votos_validos, method, umbral);
  }, [esNacional, circ, activeVersion]);

  if (base.isLoading) return <LoadingRow />;

  // Editar ES simular: sobre «Real» no hay dónde escribir. Antes esto era un
  // callejón sin salida de texto plano que mandaba al usuario a OTRO panel a hacer
  // un paso que la app sabe hacer sola. Se ofrece la acción aquí mismo, replicando
  // el patrón que `setCampo`/`toggleFijado` (`lib/store/versionsSlice.ts`) ya aplican
  // en las relaciones entre campos: entrar a editar crea la simulación al vuelo.
  if (activeVersionId === "real" || !activeVersion) {
    return (
      <EmptyState
        icon={FlaskConical}
        title={t("paneles.editor.editarEsSimular")}
        hint={<>{conMarcas(t("paneles.editor.editarEsSimularAyuda"), { b: (s) => <b>{s}</b> })}</>}
        action={
          <button
            onClick={() => setActiveVersion(createVersion())}
            className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-fg hover:opacity-90 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {t("paneles.editor.crearSimulacion")}
          </button>
        }
      />
    );
  }

  const { edits, transferencias } = opsEfectivas(activeVersion);

  return (
    <div className="flex flex-col h-full overflow-hidden text-sm">
      {/* ── Cabecera ─────────────────────────────────────────────────────────── */}
      <div className="shrink-0 border-b border-border px-3 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-2xs font-semibold uppercase tracking-wide text-accent truncate">
            {t("paneles.editor.editando", { nombre: rotuloGuardado(activeVersion.label, locale) })}
          </span>
          {hasEdits(edits) && (
            <button
              onClick={() => resetVersionEdits(activeVersionId)}
              className="text-2xs text-fg-subtle hover:text-danger underline underline-offset-2 shrink-0"
            >
              {t("paneles.editor.descartar")}
            </button>
          )}
        </div>

        {/* Objetivo de edición (circunscripción) */}
        <div className="flex items-center gap-2 text-xs text-fg-muted">
          <span className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.editor.unidad")}</span>
          {nivel === "ccaa" && provinciasCCAA.length > 0 && !provinciaSeleccionada ? (
            <Select
              value={target ?? ""}
              onChange={(e) => setProvSel(e.target.value)}
              className="max-w-[12rem]"
            >
              {provinciasCCAA.map((cod) => {
                const c = base.circunscripciones.find((x) => x.clave === cod);
                return (
                  <option key={cod} value={cod}>
                    {c?.nombre ?? cod}
                  </option>
                );
              })}
            </Select>
          ) : (
            <span className="font-medium text-fg truncate">{circ?.nombre ?? "—"}</span>
          )}
        </div>
        {nivel === "municipio" && !esNacional && (
          <p className="text-2xs text-fg-subtle">
            {t("paneles.editor.porProvincia")}
          </p>
        )}
        {esNacional && (
          <p className="text-2xs text-fg-subtle">
            {conMarcas(t("paneles.editor.sinSeleccion"), { b: (s) => <b>{s}</b> })}
          </p>
        )}
      </div>

      {/* ── Pestañas ─────────────────────────────────────────────────────────── */}
      <div className="shrink-0 flex gap-1 px-3 pt-2">
        {([
          ["unidad", t("paneles.editor.unidad")],
          ["partidos", t("paneles.editor.partidos")],
          ["operaciones", t("paneles.editor.operaciones")],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              "rounded-md px-2.5 py-1 text-xs transition-colors",
              tab === id
                ? "bg-surface-2 text-fg font-medium"
                : "text-fg-muted hover:text-fg hover:bg-surface-2/60",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {tab === "unidad" && (
          <UnidadTab
            circ={circ}
            target={target}
            escanosPreview={escanosNacional}
            versionId={activeVersionId}
            colorBy={colorBy}
            nombreBy={nombreBy}
            partidos={base.partidos.map((p) => p.sigla)}
            edits={edits}
            setVersionVoto={setVersionVoto}
            deleteVersionVotoUnidad={deleteVersionVotoUnidad}
            setVersionEscanos={setVersionEscanos}
            setVersionParticipacion={setVersionParticipacion}
            resetVersionParticipacion={resetVersionParticipacion}
            addVersionPartido={addVersionPartido}
            resetVersionUnidad={resetVersionUnidad}
          />
        )}

        {tab === "partidos" && (
          <PartidosTab
            versionId={activeVersionId}
            partidos={base.partidos}
            edits={edits}
            editVersionPartidoColor={editVersionPartidoColor}
            renameVersionPartido={renameVersionPartido}
            setVersionPartidoNombre={setVersionPartidoNombre}
            removeVersionPartido={removeVersionPartido}
            restoreVersionPartido={restoreVersionPartido}
            addVersionPartido={addVersionPartido}
          />
        )}

        {tab === "operaciones" && (
          <OperacionesTab
            versionId={activeVersionId}
            partidos={base.partidos}
            edits={edits}
            transferencias={transferencias}
            fusionarVersion={fusionarVersion}
            deshacerFusionVersion={deshacerFusionVersion}
            addVersionTransferencia={addVersionTransferencia}
            setVersionTransferenciaPct={setVersionTransferenciaPct}
            removeVersionTransferencia={removeVersionTransferencia}
          />
        )}
      </div>
    </div>
  );
}

// ─── Pestaña Unidad: votos + participación + escaños + mover votos ──────────────
type Acc = ReturnType<typeof useAppStore.getState>;
function UnidadTab(props: {
  circ: CircunscripcionBase | null;
  target: string | null;
  /** Reparto distrito único (solo en la vista de España): party → escaños. */
  escanosPreview?: Record<string, number> | null;
  versionId: string;
  colorBy: Map<string, string>;
  nombreBy: Map<string, string | undefined>;
  partidos: string[];
  edits: OpsElectorales["edits"];
  setVersionVoto: Acc["setVersionVoto"];
  deleteVersionVotoUnidad: Acc["deleteVersionVotoUnidad"];
  setVersionEscanos: Acc["setVersionEscanos"];
  setVersionParticipacion: Acc["setVersionParticipacion"];
  resetVersionParticipacion: Acc["resetVersionParticipacion"];
  addVersionPartido: Acc["addVersionPartido"];
  resetVersionUnidad: Acc["resetVersionUnidad"];
}) {
  const {
    circ, target, escanosPreview, versionId, colorBy, nombreBy, partidos,
    setVersionVoto, deleteVersionVotoUnidad, setVersionEscanos,
    setVersionParticipacion, resetVersionParticipacion, addVersionPartido, resetVersionUnidad,
  } = props;
  const t = useT();
  const locale = useLocale();
  const fmt = (n: number) => formatearNumero(Math.round(n), undefined, locale);

  const [nuevoSigla, setNuevoSigla] = useState("");
  const [nuevoVotos, setNuevoVotos] = useState("");
  // Sin elegir, el color de un partido nuevo es el neutro de «Otros» (`--fg-subtle`), como
  // el de un partido sin color en la BD; los selectores de color piden un hex ya resuelto.
  const tokens = useTokens();
  const sinColor = colorOtros(tokens);
  const [nuevoColorElegido, setNuevoColor] = useState<string | null>(null);
  const nuevoColor = nuevoColorElegido ?? sinColor;
  const [movDesde, setMovDesde] = useState("");
  const [movHacia, setMovHacia] = useState("");
  const [movVotos, setMovVotos] = useState("");

  if (!circ || !target) {
    return (
      <p className="text-xs text-fg-subtle leading-relaxed">
        {t("paneles.editor.cargandoBaseline")}
      </p>
    );
  }

  const filas = Object.entries(circ.votos_por_partido).sort((a, b) => b[1] - a[1]);
  const sumaVotos = filas.reduce((s, [, v]) => s + v, 0);
  const blancos = circ.blancos ?? Math.max(0, circ.votos_validos - sumaVotos);

  const addAUnidad = () => {
    const sigla = nuevoSigla.trim();
    if (!sigla) return;
    if (!colorBy.has(sigla)) addVersionPartido(versionId, sigla, nuevoColor);
    setVersionVoto(versionId, target, sigla, toInt(nuevoVotos));
    setNuevoSigla("");
    setNuevoVotos("");
  };

  const mover = () => {
    if (!movDesde || !movHacia || movDesde === movHacia) return;
    const cur = circ.votos_por_partido;
    const amt = Math.min(toInt(movVotos), cur[movDesde] ?? 0);
    if (amt <= 0) return;
    setVersionVoto(versionId, target, movDesde, (cur[movDesde] ?? 0) - amt);
    setVersionVoto(versionId, target, movHacia, (cur[movHacia] ?? 0) + amt);
    setMovVotos("");
  };

  const partField = (
    label: string,
    campo: "censo" | "votantes" | "validos" | "blancos" | "nulos",
    value: number,
  ) => (
    <label className="flex items-center justify-between gap-2">
      <span className="text-2xs text-fg-muted">{label}</span>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => setVersionParticipacion(versionId, target, campo, toInt(e.target.value))}
        className={cn(inputCls, "w-24 text-right")}
      />
    </label>
  );

  const censo = circ.censo ?? 0;
  const votantes = circ.votantes ?? 0;

  return (
    <div className="space-y-4">
      {/* Votos por partido */}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.editor.votosPorPartido")}</h3>
          <button
            onClick={() => resetVersionUnidad(versionId, target)}
            className="text-2xs text-fg-subtle hover:text-fg underline underline-offset-2"
          >
            {t("paneles.editor.resetUnidad")}
          </button>
        </div>
        <ul className="space-y-1">
          {filas.map(([sigla, votos]) => (
            <li key={sigla} className="grid grid-cols-[12px_1fr_80px_46px_20px] items-center gap-1.5">
              <span className="block w-3 h-3 rounded-xs" style={{ background: colorBy.get(sigla) ?? sinColor }} />
              <span className="text-xs font-medium truncate" title={nombreBy.get(sigla) ?? sigla}>
                {sigla}
              </span>
              <input
                type="number"
                min={0}
                value={votos}
                onChange={(e) => setVersionVoto(versionId, target, sigla, toInt(e.target.value))}
                className={cn(inputCls, "w-full text-right")}
              />
              <span className="text-2xs text-fg-subtle num text-right">
                {circ.votos_validos > 0 ? formatearPorcentaje(votos / circ.votos_validos, locale) : "—"}
              </span>
              <button
                onClick={() => deleteVersionVotoUnidad(versionId, target, sigla)}
                title={t("paneles.editor.ponerACero")}
                className="text-fg-subtle hover:text-danger text-sm leading-none"
              >
                ×
              </button>
            </li>
          ))}
        </ul>

        {/* Alta de partido en la unidad */}
        <div className="flex items-center gap-1.5 pt-1">
          <input
            value={nuevoSigla}
            onChange={(e) => setNuevoSigla(e.target.value)}
            placeholder={t("paneles.editor.sigla")}
            list="siglas-existentes"
            className={cn(inputCls, "w-16")}
          />
          <input
            type="number"
            min={0}
            value={nuevoVotos}
            onChange={(e) => setNuevoVotos(e.target.value)}
            placeholder={t("paneles.editor.votos")}
            className={cn(inputCls, "w-20")}
          />
          <input
            type="color"
            value={nuevoColor}
            onChange={(e) => setNuevoColor(e.target.value)}
            title={t("paneles.editor.colorNuevo")}
            className="w-6 h-6 rounded border border-control bg-transparent"
          />
          <button onClick={addAUnidad} className="rounded bg-accent text-accent-fg px-2 py-1 text-xs">+</button>
        </div>
        <datalist id="siglas-existentes">
          {partidos.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>

        {/* Totales / validación */}
        <div className="rounded-md bg-surface-2 px-2 py-1.5 text-2xs text-fg-muted space-y-0.5">
          <div className="flex justify-between"><span>{t("paneles.editor.sumaVotos")}</span><span className="num">{fmt(sumaVotos)}</span></div>
          <div className="flex justify-between"><span>{t("paneles.editor.blancos")}</span><span className="num">{fmt(blancos)}</span></div>
          <div className="flex justify-between font-medium text-fg"><span>{t("paneles.editor.validos")}</span><span className="num">{fmt(circ.votos_validos)}</span></div>
        </div>

        {/* Reparto distrito único (solo España): feedback inmediato de la edición. */}
        {escanosPreview && (
          <div className="rounded-md border border-border px-2 py-1.5 text-2xs space-y-1">
            <div className="flex items-baseline justify-between">
              <span className="uppercase tracking-wide text-fg-subtle">{t("paneles.editor.repartoDistrito")}</span>
              <span className="text-fg-subtle num">{t("paneles.editor.escanos", { n: circ.escanos })}</span>
            </div>
            <ul className="space-y-0.5">
              {Object.entries(escanosPreview)
                .filter(([, e]) => e > 0)
                .sort((a, b) => b[1] - a[1])
                .map(([sigla, e]) => (
                  <li key={sigla} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 truncate">
                      <span className="block w-2.5 h-2.5 rounded-xs" style={{ background: colorBy.get(sigla) ?? sinColor }} />
                      <span className="truncate" title={nombreBy.get(sigla) ?? sigla}>{sigla}</span>
                    </span>
                    <span className="num font-medium">{e}</span>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </section>

      {/* Mover votos en la unidad */}
      <section className="space-y-1.5 border-t border-border pt-3">
        <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.editor.moverEnUnidad")}</h3>
        <div className="flex items-center gap-1.5">
          <Select value={movDesde} onChange={(e) => setMovDesde(e.target.value)} className="flex-1 min-w-0">
            <option value="">{t("paneles.editor.de")}</option>
            {filas.map(([s]) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <span className="text-fg-subtle">→</span>
          <Select value={movHacia} onChange={(e) => setMovHacia(e.target.value)} className="flex-1 min-w-0">
            <option value="">{t("paneles.editor.a")}</option>
            {partidos.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <input
            type="number"
            min={0}
            value={movVotos}
            onChange={(e) => setMovVotos(e.target.value)}
            placeholder={t("paneles.editor.votos")}
            className={cn(inputCls, "w-20")}
          />
          <button onClick={mover} className="rounded bg-surface-2 border border-border px-2 py-1 text-xs hover:border-border-strong">
            {t("paneles.editor.mover")}
          </button>
        </div>
      </section>

      {/* Escaños + participación */}
      <section className="space-y-2 border-t border-border pt-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.editor.circParticipacion")}</h3>
          <button
            onClick={() => resetVersionParticipacion(versionId, target)}
            className="text-2xs text-fg-subtle hover:text-fg underline underline-offset-2"
          >
            {t("paneles.editor.resetParticipacion")}
          </button>
        </div>
        <label className="flex items-center justify-between gap-2">
          <span className="text-2xs text-fg-muted">{t("paneles.editor.escanosCirc")}</span>
          <input
            type="number"
            min={0}
            value={circ.escanos}
            onChange={(e) => setVersionEscanos(versionId, target, toInt(e.target.value))}
            className={cn(inputCls, "w-24 text-right")}
          />
        </label>
        {partField(t("paneles.editor.censo"), "censo", censo)}
        {partField(t("paneles.editor.votantes"), "votantes", votantes)}
        {partField(t("paneles.editor.validos"), "validos", circ.votos_validos)}
        {partField(t("paneles.editor.blancos"), "blancos", blancos)}
        {partField(t("paneles.editor.nulos"), "nulos", circ.nulos ?? 0)}
        <div className="text-2xs text-fg-muted flex justify-between pt-0.5">
          <span>{t("paneles.editor.participacion")}</span>
          <span className="num">{censo > 0 ? formatearPorcentaje(votantes / censo, locale) : "—"}</span>
        </div>
      </section>
    </div>
  );
}

// ─── Pestaña Partidos (global): sigla, nombre, color, ocultar/restaurar, alta ───
function PartidosTab(props: {
  versionId: string;
  partidos: { sigla: string; color: string; nombre?: string }[];
  edits: OpsElectorales["edits"];
  editVersionPartidoColor: Acc["editVersionPartidoColor"];
  renameVersionPartido: Acc["renameVersionPartido"];
  setVersionPartidoNombre: Acc["setVersionPartidoNombre"];
  removeVersionPartido: Acc["removeVersionPartido"];
  restoreVersionPartido: Acc["restoreVersionPartido"];
  addVersionPartido: Acc["addVersionPartido"];
}) {
  const {
    versionId, partidos, edits, editVersionPartidoColor, renameVersionPartido,
    setVersionPartidoNombre, removeVersionPartido, restoreVersionPartido, addVersionPartido,
  } = props;
  const t = useT();
  const [gSigla, setGSigla] = useState("");
  // Sin elegir, el primer color de la paleta categórica (§4.2); antes, un azul suelto.
  const tokens = useTokens();
  const [gColorElegido, setGColor] = useState<string | null>(null);
  const gColor = gColorElegido ?? colorCategoria(0, tokens);

  const addGlobal = () => {
    const sigla = gSigla.trim();
    if (!sigla) return;
    addVersionPartido(versionId, sigla, gColor);
    setGSigla("");
  };

  return (
    <div className="space-y-3">
      <ul className="space-y-1.5">
        {partidos.map((p) => (
          <li key={p.sigla} className="flex items-center gap-1.5">
            <input
              type="color"
              value={p.color}
              onChange={(e) => editVersionPartidoColor(versionId, p.sigla, e.target.value)}
              className="w-6 h-6 rounded border border-control bg-transparent shrink-0"
            />
            <input
              defaultValue={p.sigla}
              key={`sigla-${p.sigla}`}
              onBlur={(e) => {
                const nv = e.target.value.trim();
                if (nv && nv !== p.sigla) renameVersionPartido(versionId, p.sigla, nv);
              }}
              title={t("paneles.editor.renombrarSigla")}
              className={cn(inputCls, "w-16 font-medium")}
            />
            <input
              defaultValue={p.nombre ?? ""}
              key={`nombre-${p.sigla}-${p.nombre ?? ""}`}
              onBlur={(e) => setVersionPartidoNombre(versionId, p.sigla, e.target.value.trim())}
              placeholder={t("paneles.editor.nombreLargo")}
              className={cn(inputCls, "flex-1 min-w-0")}
            />
            <button
              onClick={() => removeVersionPartido(versionId, p.sigla)}
              title={t("paneles.editor.ocultar")}
              className="text-fg-subtle hover:text-danger text-sm leading-none shrink-0"
            >
              ×
            </button>
          </li>
        ))}
      </ul>

      {edits.removed.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {edits.removed.map((sigla) => (
            <button
              key={sigla}
              onClick={() => restoreVersionPartido(versionId, sigla)}
              className="text-2xs rounded border border-border px-1.5 py-0.5 text-fg-subtle hover:text-fg line-through"
              title={t("paneles.editor.restaurar")}
            >
              {sigla}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 border-t border-border pt-3">
        <input
          value={gSigla}
          onChange={(e) => setGSigla(e.target.value)}
          placeholder={t("paneles.editor.nuevaSigla")}
          className={cn(inputCls, "flex-1")}
        />
        <input
          type="color"
          value={gColor}
          onChange={(e) => setGColor(e.target.value)}
          className="w-6 h-6 rounded border border-control bg-transparent"
        />
        <button onClick={addGlobal} className="rounded bg-accent text-accent-fg px-2 py-1 text-xs">+</button>
      </div>
    </div>
  );
}

// ─── Pestaña Operaciones: fusionar/separar + trasvases globales ─────────────────
function OperacionesTab(props: {
  versionId: string;
  partidos: { sigla: string; color: string }[];
  edits: OpsElectorales["edits"];
  transferencias: OpsElectorales["transferencias"];
  fusionarVersion: Acc["fusionarVersion"];
  deshacerFusionVersion: Acc["deshacerFusionVersion"];
  addVersionTransferencia: Acc["addVersionTransferencia"];
  setVersionTransferenciaPct: Acc["setVersionTransferenciaPct"];
  removeVersionTransferencia: Acc["removeVersionTransferencia"];
}) {
  const {
    versionId, partidos, edits, transferencias, fusionarVersion, deshacerFusionVersion,
    addVersionTransferencia, setVersionTransferenciaPct, removeVersionTransferencia,
  } = props;
  const t = useT();
  const [fusMiembros, setFusMiembros] = useState<string[]>([]);
  const [fusSigla, setFusSigla] = useState("");
  // Sin elegir, el violeta de la paleta categórica (`--cat-7`, §4.2); antes, uno suelto.
  const tokens = useTokens();
  const [fusColorElegido, setFusColor] = useState<string | null>(null);
  const fusColor = fusColorElegido ?? colorCategoria(6, tokens);
  const [tDesde, setTDesde] = useState("");
  const [tHacia, setTHacia] = useState("");
  const [tPct, setTPct] = useState("50");

  const toggleMiembro = (sigla: string) =>
    setFusMiembros((prev) => (prev.includes(sigla) ? prev.filter((s) => s !== sigla) : [...prev, sigla]));

  const aplicarFusion = () => {
    if (fusMiembros.length < 2) return;
    const sigla = (fusSigla.trim() || fusMiembros.join("+")).trim();
    fusionarVersion(versionId, sigla, fusColor, fusMiembros);
    setFusMiembros([]);
    setFusSigla("");
  };

  const addTransfer = () => {
    if (!tDesde || !tHacia || tDesde === tHacia) return;
    addVersionTransferencia(versionId, tDesde, tHacia, Math.max(0, Math.min(100, toInt(tPct))));
    setTDesde("");
    setTHacia("");
  };

  return (
    <div className="space-y-4">
      {/* Fusionar / separar */}
      <section className="space-y-1.5">
        <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.editor.fusionarSeparar")}</h3>
        {edits.fusiones.length > 0 && (
          <ul className="space-y-1">
            {edits.fusiones.map((f) => (
              <li key={f.sigla} className="flex items-center gap-2 text-xs">
                <span className="block w-3 h-3 rounded-xs shrink-0" style={{ background: f.color }} />
                <span className="flex-1 truncate">
                  <strong>{f.sigla}</strong>
                  <span className="text-fg-subtle"> ← {f.miembros.join(" + ")}</span>
                </span>
                <button
                  onClick={() => deshacerFusionVersion(versionId, f.sigla)}
                  className="text-2xs text-fg-subtle hover:text-fg underline underline-offset-2 shrink-0"
                  title={t("paneles.editor.separarTitle")}
                >
                  {t("paneles.editor.separar")}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-2xs text-fg-subtle">{t("paneles.editor.elegirPartidos")}</p>
        <div className="flex flex-wrap gap-1">
          {partidos.map((p) => {
            const on = fusMiembros.includes(p.sigla);
            return (
              <button
                key={p.sigla}
                onClick={() => toggleMiembro(p.sigla)}
                className={cn(
                  "flex items-center gap-1 rounded border px-1.5 py-0.5 text-2xs transition-colors",
                  on ? "border-border-strong bg-surface-2" : "border-border hover:bg-surface-2/60",
                )}
              >
                <span className={cn("block w-2.5 h-2.5 rounded-xs", on ? "" : "opacity-40")} style={{ background: p.color }} />
                {p.sigla}
              </button>
            );
          })}
        </div>
        {fusMiembros.length >= 2 && (
          <div className="flex items-center gap-1.5 pt-1">
            <input
              value={fusSigla}
              onChange={(e) => setFusSigla(e.target.value)}
              placeholder={fusMiembros.join("+")}
              className={cn(inputCls, "flex-1")}
            />
            <input
              type="color"
              value={fusColor}
              onChange={(e) => setFusColor(e.target.value)}
              className="w-6 h-6 rounded border border-control bg-transparent"
            />
            <button onClick={aplicarFusion} className="rounded bg-accent text-accent-fg px-2 py-1 text-xs">{t("paneles.editor.fusionar")}</button>
          </div>
        )}
      </section>

      {/* Trasvases globales de voto */}
      <section className="space-y-1.5 border-t border-border pt-3">
        <h3 className="text-2xs uppercase tracking-wide text-fg-subtle">{t("paneles.editor.trasvaseGlobal")}</h3>
        {transferencias.length > 0 && (
          <ul className="space-y-1.5">
            {transferencias.map((tr, i) => (
              <li key={i} className="flex items-center gap-2 text-xs">
                <span className="truncate w-24 shrink-0">{tr.desde} → {tr.hacia}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={tr.pct}
                  onChange={(e) => setVersionTransferenciaPct(versionId, i, toInt(e.target.value))}
                  className="flex-1 accent-accent"
                />
                <span className="w-10 text-right num">{Math.round(tr.pct)}%</span>
                <button
                  onClick={() => removeVersionTransferencia(versionId, i)}
                  className="text-fg-subtle hover:text-danger text-sm leading-none"
                  title={t("paneles.comun.eliminarTrasvase")}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-1.5">
          <Select value={tDesde} onChange={(e) => setTDesde(e.target.value)} className="flex-1 min-w-0">
            <option value="">{t("paneles.editor.de")}</option>
            {partidos.map((p) => <option key={p.sigla} value={p.sigla}>{p.sigla}</option>)}
          </Select>
          <span className="text-fg-subtle">→</span>
          <Select value={tHacia} onChange={(e) => setTHacia(e.target.value)} className="flex-1 min-w-0">
            <option value="">{t("paneles.editor.a")}</option>
            {partidos.map((p) => <option key={p.sigla} value={p.sigla}>{p.sigla}</option>)}
          </Select>
          <input
            type="number"
            min={0}
            max={100}
            value={tPct}
            onChange={(e) => setTPct(e.target.value)}
            className={cn(inputCls, "w-14")}
          />
          <button onClick={addTransfer} className="rounded bg-surface-2 border border-border px-2 py-1 text-xs hover:border-border-strong">+</button>
        </div>
        <p className="text-2xs text-fg-subtle">
          {t("paneles.editor.ayudaTrasvase")}
        </p>
      </section>
    </div>
  );
}
