"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Las tarjetas de lo que se puede HACER con las ubicaciones del escenario: reasignarlas
// de padre (o crear una unidad virtual con ellas) y fusionarlas. Ninguna escribe la base
// de datos: administrar territorios vive en /admin/territorios.
//
// Fueron la sección «Funcionalidades» del rail. Con el rail de cinco secciones (§3.4 de
// `docs/diseno-producto.md`) se enseñan al final de Grupos, en el bloque «Unidades del
// escenario» (`GruposPanel`), que importa las dos tarjetas de aquí. El panel por defecto
// (las dos tarjetas solas) se conserva para probarlas sin montar Grupos.
//
// Fusionar ≠ agrupar. Un grupo se superpone a N ubicaciones y las lee juntas; una
// fusión las SUSTITUYE por una ubicación nueva, con su código, su ficha, su desglose
// y su fila en Tabla/Series/Consultas. Por eso es un bloque aparte dentro de Grupos y
// no una opción más de cada grupo.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRightLeft, Combine, Eye, EyeOff, Split, Trash2 } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useColumnasLista } from "@/lib/hooks/useColumnasLista";
import { useTerritoryInteraction } from "@/lib/store/useTerritoryInteraction";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import ListaUbicaciones from "@/components/panels/ListaUbicaciones";
import { fusionCode, virtualCode } from "@/lib/core/ambito";
import { miembrosDeFusion } from "@/lib/core/fusion";
import { MAX_FUSIONES, etiquetaPorDefecto } from "@/lib/store/fusionSlice";
import type { UbicacionFusionada } from "@/lib/types";
import { codigosDelNivel } from "@/lib/store/selectors";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { etiquetaDeNivel } from "@/lib/core/hierarchy";
import { etiquetaReasignacion, vigenteEn } from "@/lib/core/reasignacion";
import { useNombreDeMiembro, useReasignacion } from "@/lib/query/useReasignacion";
import { textoMotivoNuevaVirtual, useNuevaVirtual } from "@/lib/query/useNuevaVirtual";
import type { UbicacionReasignada, UbicacionVirtual } from "@/lib/types";
import type { EstadoMovido } from "@/lib/query/useMovidos";
import { useLocale, useT, type TFn } from "@/lib/i18n/navegacion";
import { nombreDeNivel } from "./textosPaneles";

// ── Clases ────────────────────────────────────────────────────────────────────

// Las mismas decisiones que en Consultas y Grupos (PR 24/25). Un chip de la lista
// (fusión, reasignación, unidad virtual) va sobre superficie con el borde de control; la
// fusión que se desglosa debajo, en el fondo de seleccionado (`accent-soft`). Las
// acciones, como la variante `default` de `Button`. El color de cada unidad es un dato
// y va por `style`.
const CHIP = "border-control bg-surface-1 text-fg hover:bg-surface-2";
const CHIP_SELECCIONADO = "border-accent bg-accent-soft text-fg";
/** Lo que no se aplica en esta vista: tachado, no solo más tenue. */
const TACHADO = "text-fg-subtle line-through";
const BORRAR = "text-fg-subtle hover:text-danger";
const BOTON_CREAR =
  "w-full text-left text-xs px-2 py-1.5 rounded-md border border-dashed border-control text-fg enabled:hover:bg-surface-2 disabled:opacity-40 disabled:cursor-not-allowed";
const CABECERA_ICONO = "h-4 w-4 text-fg-muted";
const CABECERA_TITULO = "text-xs font-semibold uppercase tracking-wide text-fg-muted";
const CABECERA_AYUDA = "mt-1 text-2xs leading-snug text-fg-muted";

// ── Chip de fusión (nombre editable a doble clic, como los grupos) ────────────

function FusionChip({
  fusion,
  activa,
  aplicada,
  onSelect,
  onDelete,
  onRename,
}: {
  fusion: UbicacionFusionada;
  activa: boolean;
  aplicada: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onRename: (label: string) => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(fusion.label);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);
  // Sincroniza el borrador con la etiqueta al cambiar de fusión (intencional).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(fusion.label);
  }, [fusion.label]);

  function commit() {
    const limpio = draft.trim();
    if (limpio && limpio !== fusion.label) onRename(limpio);
    setEditing(false);
  }

  return (
    <div
      className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs border transition-colors ${
        activa ? CHIP_SELECCIONADO : CHIP
      }`}
    >
      <span
        className="h-2.5 w-2.5 rounded-full shrink-0"
        style={{ backgroundColor: fusion.color }}
        aria-hidden
      />
      {editing ? (
        <input
          ref={inputRef}
          className="bg-transparent outline-none w-24 text-xs"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") {
              setDraft(fusion.label);
              setEditing(false);
            }
          }}
        />
      ) : (
        <button
          onClick={onSelect}
          onDoubleClick={() => setEditing(true)}
          aria-current={activa || undefined}
          title={
            aplicada
              ? t("paneles.funcionalidades.fusionar.verFicha", { nombre: fusion.label })
              : t("paneles.funcionalidades.fusionar.noAplicada", { nombre: fusion.label })
          }
          className={aplicada ? "" : TACHADO}
        >
          {fusion.label}
        </button>
      )}
      <span className="text-2xs text-fg-muted num">{fusion.codigos.length}</span>
      <button
        onClick={onDelete}
        className={BORRAR}
        title={t("paneles.funcionalidades.fusionar.deshacerTitle", { nombre: fusion.label })}
        aria-label={t("paneles.funcionalidades.fusionar.deshacerAria", { nombre: fusion.label })}
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

// ── Tarjeta: Fusionar ubicaciones ─────────────────────────────────────────────

export function TarjetaFusionar() {
  const t = useT();
  const locale = useLocale();
  const fusiones = useAppStore((s) => s.fusiones);
  const crearFusion = useAppStore((s) => s.crearFusion);
  const borrarFusion = useAppStore((s) => s.borrarFusion);
  const renombrarFusion = useAppStore((s) => s.renombrarFusion);
  const quitarDeFusion = useAppStore((s) => s.quitarDeFusion);
  const fusionesVisibles = useAppStore((s) => s.fusionesVisibles);
  const setFusionesVisibles = useAppStore((s) => s.setFusionesVisibles);

  const selectionGroups = useAppStore((s) => s.selectionGroups);
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  const nivel = useAppStore((s) => s.nivel);
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const setWbPanelTab = useAppStore((s) => s.setWbPanelTab);

  const { itemsBase, fusionesAplicadas } = useTerritoryData();
  const { metrica, enriquecer } = useDatoActivo();
  // Las columnas del desglose que añade el dominio que se mira (ver `ListaUbicaciones`).
  const columnasLista = useColumnasLista();
  const { selectTerritory } = useTerritoryInteraction();
  const { confirm, dialog } = useConfirm();

  const aplicadas = useMemo(() => new Set(fusionesAplicadas), [fusionesAplicadas]);

  // La fusión que se está desglosando: la seleccionada en el mapa, si lo está; si no,
  // la primera. Así clicar la pieza del mapa y abrir esta sección cuentan lo mismo.
  const visible =
    fusiones.find((f) => fusionCode(f.id) === selectedCodigo) ?? fusiones[0] ?? null;

  const itemsEnriquecidos = useMemo(() => enriquecer(itemsBase), [itemsBase, enriquecer]);
  const miembros = useMemo(
    () => (visible ? miembrosDeFusion(visible, itemsEnriquecidos) : []),
    [visible, itemsEnriquecidos],
  );

  // Las ubicaciones seleccionadas hoy = las del grupo activo (Ctrl + clic derecho en el
  // mapa). No se inventa una segunda multiselección: es el gesto que el usuario ya usa.
  const grupoActivo =
    selectionGroups.find((g) => g.id === activeGroupId) ??
    selectionGroups.find((g) => g.miembros.length > 0) ??
    null;

  const nombreDe = useMemo(() => {
    const m = new Map(itemsBase.map((it) => [it.clave, it.nombre]));
    return (codigo: string) => m.get(codigo) ?? codigo;
  }, [itemsBase]);

  function fusionar(codigos: string[]) {
    if (codigos.length < 2) return;
    const id = crearFusion({
      nivel,
      codigos,
      label: etiquetaPorDefecto(codigos.map(nombreDe)),
    });
    if (id) {
      selectTerritory(fusionCode(id));
      setWbPanelTab("inspector");
    }
  }

  async function deshacer(f: UbicacionFusionada) {
    const ok = await confirm({
      title: t("paneles.funcionalidades.fusionar.deshacerConfirm", { nombre: f.label }),
      message: t("paneles.funcionalidades.fusionar.deshacerMensaje", { n: f.codigos.length }),
      danger: true,
      confirmLabel: t("paneles.comun.deshacer"),
    });
    if (ok) borrarFusion(f.id);
  }

  const cabe = fusiones.length < MAX_FUSIONES;
  const gruposFusionables = selectionGroups.filter((g) => codigosDelNivel(g, nivel).length >= 2);

  return (
    <section className="flex flex-col min-h-0">
      {dialog}
      <header className="px-3 py-2 border-b border-border">
        <div className="flex items-center gap-2">
          <Combine className={CABECERA_ICONO} aria-hidden />
          <h3 className={CABECERA_TITULO}>
            {t("paneles.funcionalidades.fusionar.titulo")}
          </h3>
          {fusiones.length > 0 && (
            <button
              className="ml-auto text-fg-subtle hover:text-fg"
              onClick={() => setFusionesVisibles(!fusionesVisibles)}
              title={
                fusionesVisibles
                  ? t("paneles.funcionalidades.fusionar.verSeparadas")
                  : t("paneles.funcionalidades.fusionar.reaplicar")
              }
              aria-label={t("paneles.funcionalidades.fusionar.aplicarAria")}
              aria-pressed={fusionesVisibles}
            >
              {fusionesVisibles ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
        <p className={CABECERA_AYUDA}>
          {t("paneles.funcionalidades.fusionar.ayuda")}
        </p>
      </header>

      {/* Crear */}
      <div className="px-3 py-2 border-b border-border flex flex-col gap-1.5">
        <button
          className={BOTON_CREAR}
          disabled={!cabe || !grupoActivo || grupoActivo.miembros.length < 2}
          onClick={() => grupoActivo && fusionar(codigosDelNivel(grupoActivo, nivel))}
          title={t("paneles.funcionalidades.fusionar.crearTitle")}
        >
          {grupoActivo && grupoActivo.miembros.length > 0
            ? t("paneles.funcionalidades.fusionar.crearN", { count: grupoActivo.miembros.length })
            : t("paneles.funcionalidades.fusionar.crear")}
        </button>
        {gruposFusionables.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-2xs text-fg-muted">{t("paneles.funcionalidades.fusionar.oFusiona")}</span>
            {gruposFusionables.map((g) => (
              <button
                key={g.id}
                className="px-2 py-0.5 rounded-full text-2xs border transition-colors bg-surface-2 text-fg border-border enabled:hover:bg-surface-1 enabled:hover:border-border-strong disabled:opacity-40"
                disabled={!cabe}
                onClick={() => fusionar(codigosDelNivel(g, nivel))}
                title={t("paneles.funcionalidades.fusionar.fusionarGrupoTitle", { n: g.miembros.length, nombre: g.label })}
              >
                <span
                  className="inline-block h-2 w-2 rounded-full mr-1 align-middle"
                  style={{ backgroundColor: g.color }}
                  aria-hidden
                />
                {g.label}
              </button>
            ))}
          </div>
        )}
        {!cabe && (
          <Aviso tono="warning" compacto>
            {t("paneles.funcionalidades.fusionar.maximo", { max: MAX_FUSIONES })}
          </Aviso>
        )}
      </div>

      {/* Fusiones existentes */}
      {fusiones.length === 0 ? (
        <div className="p-3">
          <EmptyState
            icon={Combine}
            title={t("paneles.funcionalidades.fusionar.vacioTitulo")}
            hint={t("paneles.funcionalidades.fusionar.vacioAyuda")}
            compact
          />
        </div>
      ) : (
        <>
          <div className="px-3 py-2 flex items-center gap-1.5 flex-wrap border-b border-border">
            {fusiones.map((f) => (
              <FusionChip
                key={f.id}
                fusion={f}
                activa={visible?.id === f.id}
                aplicada={aplicadas.has(f.id)}
                onSelect={() => {
                  selectTerritory(fusionCode(f.id));
                  setWbPanelTab("inspector");
                }}
                onDelete={() => deshacer(f)}
                onRename={(label) => renombrarFusion(f.id, label)}
              />
            ))}
          </div>

          {visible && !aplicadas.has(visible.id) && (
            <Aviso tono="warning" compacto className="px-3 py-1.5 border-b border-border">
              {fusionesVisibles
                ? t("paneles.funcionalidades.fusionar.noSeAplica", {
                    n: visible.codigos.length,
                    nivel: nombreDeNivel(visible.nivel, visible.nivel, locale),
                  })
                : t("paneles.funcionalidades.fusionar.desactivadas")}
            </Aviso>
          )}

          {visible && (
            <ListaUbicaciones
              filas={miembros}
              titulo={t("paneles.funcionalidades.fusionar.ubicacionesDe", { nombre: visible.label })}
              metrica={metrica}
              columnas={columnasLista}
              onVer={(codigo) => selectTerritory(codigo)}
              onQuitar={(codigo) => quitarDeFusion(visible.id, codigo)}
              quitarTitulo={(nombre) => t("paneles.funcionalidades.fusionar.sacar", { nombre })}
              vacio={t("paneles.funcionalidades.fusionar.sinUbicaciones")}
            />
          )}
        </>
      )}
    </section>
  );
}

// ── Tarjeta: Reasignar ubicaciones ────────────────────────────────────────────

/**
 * Por qué un movimiento no se está aplicando, dicho para el `title` del chip tachado.
 * Dos causas, y distinguirlas importa porque tienen remedios distintos: mover el cursor
 * del tiempo (fechas) o cargar la vista donde están el hijo y el destino (carga).
 */
function motivoNoAplicada(
  r: UbicacionReasignada,
  anio: number | null,
  vigente: boolean,
  estado: EstadoMovido | undefined,
  t: TFn,
): string {
  const conFechas = (r.desde ?? null) !== null || (r.hasta ?? null) !== null;
  if (conFechas && !vigenteEn(r, anio)) {
    return anio === null
      ? t("paneles.funcionalidades.reasignar.fueraSinAnio")
      : t("paneles.funcionalidades.reasignar.fueraAnio", { anio });
  }
  // La jerarquía del escenario ya la aplica, pero la pieza (un municipio, una sección,
  // una división) se pide a su unidad de origen y esa respuesta aún no ha llegado (o ha
  // fallado): hasta entonces no está en ningún sitio del mapa. Solo «cargando» se arregla
  // esperando; el resto es permanente y esperar no sirve de nada.
  if (vigente) {
    switch (estado) {
      case "error":
        return t("paneles.funcionalidades.reasignar.vigenteError");
      case "dependiente":
        return t("paneles.funcionalidades.reasignar.vigenteDependiente");
      case "sin_cartografia":
        return t("paneles.funcionalidades.reasignar.vigenteSinCartografia");
      default:
        return t("paneles.funcionalidades.reasignar.vigenteCargando");
    }
  }
  // Lo que `aplicarReasignaciones` ignora en silencio no se distingue desde aquí (el
  // destino no está cargado, la BD ya la tiene así, cerraría un ciclo, una virtual
  // huérfana…): se dice lo que es verdad en todos esos casos, no un motivo inventado.
  return t("paneles.funcionalidades.reasignar.noAplica");
}

function ReasignacionChip({
  etiqueta,
  aplicada,
  motivo,
  onSelect,
  onDelete,
}: {
  etiqueta: string;
  aplicada: boolean;
  motivo: string;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  return (
    <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs border transition-colors ${CHIP}`}>
      <button
        onClick={onSelect}
        title={aplicada ? t("paneles.funcionalidades.reasignar.verFicha", { nombre: etiqueta }) : motivo}
        className={aplicada ? "" : TACHADO}
      >
        {etiqueta}
      </button>
      <button
        onClick={onDelete}
        className={BORRAR}
        title={t("paneles.funcionalidades.reasignar.deshacerTitle", { nombre: etiqueta })}
        aria-label={t("paneles.funcionalidades.reasignar.deshacerAria", { nombre: etiqueta })}
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

/**
 * Chip de una unidad VIRTUAL: su color de identidad, el nombre (doble clic para
 * renombrar, como fusiones y grupos), de qué nivel es, cuántas ubicaciones contiene, el
 * botón que la mueve a otra unidad superior y la × que la borra en cascada. Tachado si no está viva —sin hijos vigentes en el año de la vista—: no
 * existe ahora mismo, y el chip lo dice en vez de llevar a una ficha vacía.
 */
function VirtualChip({
  virtual,
  nivelEtiqueta,
  nHijos,
  viva,
  motivo,
  onSelect,
  onDelete,
  onRename,
  onMover,
}: {
  virtual: UbicacionVirtual;
  /** El nombre del nivel de la unidad («comunidad autónoma», «provincia»…). */
  nivelEtiqueta: string;
  nHijos: number;
  viva: boolean;
  motivo: string;
  onSelect: () => void;
  onDelete: () => void;
  onRename: (label: string) => void;
  /** Ausente si el nivel de la virtual no tiene unidad superior a la que moverla. */
  onMover?: () => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(virtual.label);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);
  // Sincroniza el borrador con la etiqueta al renombrarla desde otro sitio (intencional).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(virtual.label);
  }, [virtual.label]);

  function commit() {
    const limpio = draft.trim();
    if (limpio && limpio !== virtual.label) onRename(limpio);
    setEditing(false);
  }

  return (
    <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs border border-dashed transition-colors ${CHIP}`}>
      <span
        className="h-2.5 w-2.5 rounded-full shrink-0"
        style={{ backgroundColor: virtual.color }}
        aria-hidden
      />
      {editing ? (
        <input
          ref={inputRef}
          className="bg-transparent outline-none w-24 text-xs"
          value={draft}
          aria-label={t("paneles.funcionalidades.virtual.nombreAria", { nombre: virtual.label })}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") {
              setDraft(virtual.label);
              setEditing(false);
            }
          }}
        />
      ) : (
        <button
          onClick={onSelect}
          onDoubleClick={() => setEditing(true)}
          title={
            viva
              ? t("paneles.funcionalidades.virtual.verFicha", { nombre: virtual.label })
              : motivo
          }
          className={viva ? "" : TACHADO}
        >
          {virtual.label}
        </button>
      )}
      <span className="text-2xs text-fg-muted">{nivelEtiqueta}</span>
      <span className="text-2xs text-fg-muted num" title={t("paneles.funcionalidades.virtual.contiene")}>
        {nHijos}
      </span>
      {onMover && (
        <button
          onClick={onMover}
          className="text-2xs text-fg-muted underline decoration-dotted underline-offset-2 hover:text-fg"
          title={t("paneles.funcionalidades.virtual.moverTitle", { nombre: virtual.label })}
          aria-label={t("paneles.funcionalidades.virtual.moverAria", { nombre: virtual.label })}
        >
          {t("paneles.funcionalidades.virtual.mover")}
        </button>
      )}
      <button
        onClick={onDelete}
        className={BORRAR}
        title={t("paneles.funcionalidades.virtual.borrarTitle", { nombre: virtual.label })}
        aria-label={t("paneles.funcionalidades.virtual.borrarAria", { nombre: virtual.label })}
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

/**
 * Mover una ubicación de padre SOLO en el escenario: «Burgos → La Rioja». Como «Fusionar»
 * (que sustituye ubicaciones), esto reordena de quién es cada cifra y cada contorno SIN
 * tocar ningún dato, y se deshace con una ×. Vale para cualquier nivel. Se crea desde el
 * clic derecho del mapa: aquí se ven, se enfocan y se deshacen.
 */
export function TarjetaReasignar() {
  const t = useT();
  const locale = useLocale();
  const reasignaciones = useAppStore((s) => s.reasignaciones);
  const virtuales = useAppStore((s) => s.virtuales);
  const borrarReasignacion = useAppStore((s) => s.borrarReasignacion);
  const borrarVirtual = useAppStore((s) => s.borrarVirtual);
  const renombrarVirtual = useAppStore((s) => s.renombrarVirtual);
  const anioVigente = useAppStore((s) => s.anioVigente);
  const setWbPanelTab = useAppStore((s) => s.setWbPanelTab);
  const selectionGroups = useAppStore((s) => s.selectionGroups);
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  const { reasignacionesAplicadas, reasignacionesPendientes } = useTerritoryData();
  const { hierarchy, afectados } = useHierarchy();
  const { selectMiembro } = useTerritoryInteraction();
  const { confirm, dialog } = useConfirm();
  const { crear: crearVirtual, planDe, dialog: dialogoVirtual } = useNuevaVirtual();
  const { abrirMoverVirtual, dialog: dialogoReasignacion } = useReasignacion();
  const nivelVista = useAppStore((s) => s.nivel);
  const nombreDe = useNombreDeMiembro();

  const aplicadas = useMemo(() => new Set(reasignacionesAplicadas), [reasignacionesAplicadas]);
  // Las que la jerarquía del escenario acepta (vigentes y válidas), se hayan podido
  // aplicar ya o no: distingue «su origen aún carga» de «no vale aquí».
  const vigentes = useMemo(() => new Set(afectados.movimientos.map((m) => m.r.id)), [afectados.movimientos]);
  const vivas = useMemo(
    () => new Set(afectados.virtualesVivas.map((v) => v.id)),
    [afectados.virtualesVivas],
  );
  // Cuántas ubicaciones cuelgan de cada virtual (vigentes o no): lo que la × devuelve a casa.
  const hijosPorVirtual = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of reasignaciones) m.set(r.padre.codigo, (m.get(r.padre.codigo) ?? 0) + 1);
    return m;
  }, [reasignaciones]);

  // La selección es la de siempre: el grupo activo (Ctrl + clic derecho en el mapa), como
  // en «Fusionar la selección actual». Una virtual se hace de UN nivel; si el grupo mezcla
  // niveles o ese nivel es la cima, el botón se apaga y dice por qué.
  const grupoActivo =
    selectionGroups.find((g) => g.id === activeGroupId) ??
    selectionGroups.find((g) => g.miembros.length > 0) ??
    null;
  const miembrosSel = grupoActivo?.miembros ?? [];
  const plan = planDe(miembrosSel);
  // El nivel de la unidad nueva: el que da el núcleo y, mientras no haya plan, el de arriba
  // del grupo (si es de un solo nivel) o, en su defecto, el de arriba del nivel de la vista.
  const nivelGrupo =
    miembrosSel.length > 0 && miembrosSel.every((m) => m.nivel === miembrosSel[0].nivel)
      ? miembrosSel[0].nivel
      : null;
  const nivelNueva = plan.ok
    ? plan.nivel
    : ((nivelGrupo ? hierarchy.parentLevel(nivelGrupo) : null) ?? hierarchy.parentLevel(nivelVista) ?? nivelVista);
  const etiquetaNueva = nombreDeNivel(
    nivelNueva,
    hierarchy.level(nivelNueva)?.labelSing ?? t("paneles.funcionalidades.reasignar.unidadSuperior"),
    locale,
  );
  const motivoNueva = plan.ok || plan.motivo === "sin_hijos" ? null : textoMotivoNuevaVirtual(plan.motivo, locale);

  async function borrar(v: UbicacionVirtual) {
    const n = hijosPorVirtual.get(virtualCode(v.id)) ?? 0;
    const ok = await confirm({
      title: t("paneles.funcionalidades.virtual.borrarConfirm", { nombre: v.label }),
      message:
        n === 0
          ? t("paneles.funcionalidades.virtual.borrarVacia")
          : t("paneles.funcionalidades.virtual.borrarMensaje", { count: n }),
      danger: true,
      confirmLabel: t("paneles.comun.borrar"),
    });
    if (ok) borrarVirtual(v.id);
  }

  async function deshacer(r: UbicacionReasignada) {
    const ok = await confirm({
      title: t("paneles.funcionalidades.reasignar.deshacerConfirm", { nombre: etiquetaReasignacion(r, nombreDe, locale) }),
      message: t("paneles.funcionalidades.reasignar.deshacerMensaje"),
      danger: true,
      confirmLabel: t("paneles.comun.deshacer"),
    });
    if (ok) borrarReasignacion(r.id);
  }

  return (
    <section className="flex flex-col border-b border-border">
      {dialog}
      {dialogoVirtual}
      {dialogoReasignacion}
      <header className="px-3 py-2">
        <div className="flex items-center gap-2">
          <ArrowRightLeft className={CABECERA_ICONO} aria-hidden />
          <h3 className={CABECERA_TITULO}>
            {t("paneles.funcionalidades.reasignar.titulo")}
          </h3>
        </div>
        <p className={CABECERA_AYUDA}>
          {t("paneles.funcionalidades.reasignar.ayuda")}
        </p>
      </header>

      {/* Crear una unidad virtual con la selección */}
      <div className="px-3 pb-2 flex flex-col gap-1.5">
        <button
          className={BOTON_CREAR}
          disabled={!plan.ok}
          onClick={() => void crearVirtual(miembrosSel)}
          title={
            plan.ok
              ? t("paneles.funcionalidades.reasignar.crearTitle", { nivel: etiquetaNueva })
              : (motivoNueva ?? t("paneles.funcionalidades.reasignar.seleccionaTitle"))
          }
        >
          <Split className="inline h-3 w-3 mr-1 align-[-2px]" aria-hidden />
          {miembrosSel.length > 0
            ? t("paneles.funcionalidades.reasignar.crearN", { nivel: etiquetaNueva, count: miembrosSel.length })
            : t("paneles.funcionalidades.reasignar.crear", { nivel: etiquetaNueva })}
        </button>
        {motivoNueva && (
          <Aviso tono="warning" compacto>
            {motivoNueva}
          </Aviso>
        )}
      </div>

      {reasignaciones.length === 0 && virtuales.length === 0 ? (
        <div className="px-3 pb-3">
          <EmptyState
            icon={ArrowRightLeft}
            title={t("paneles.funcionalidades.reasignar.vacioTitulo")}
            hint={t("paneles.funcionalidades.reasignar.vacioAyuda")}
            compact
          />
        </div>
      ) : (
        <div className="px-3 pb-2 flex items-center gap-1.5 flex-wrap">
          {reasignaciones.map((r) => (
            <ReasignacionChip
              key={r.id}
              etiqueta={etiquetaReasignacion(r, nombreDe, locale)}
              aplicada={aplicadas.has(r.id)}
              motivo={motivoNoAplicada(r, anioVigente, vigentes.has(r.id), reasignacionesPendientes.get(r.id), t)}
              onSelect={() => {
                selectMiembro(r.hijo);
                setWbPanelTab("inspector");
              }}
              onDelete={() => deshacer(r)}
            />
          ))}
          {/* Las unidades virtuales, con borde discontinuo: no son entidades de la BD. */}
          {virtuales.map((v) => (
            <VirtualChip
              key={v.id}
              virtual={v}
              nivelEtiqueta={nombreDeNivel(v.nivel, etiquetaDeNivel(hierarchy, v.nivel, "sing", locale), locale)}
              nHijos={hijosPorVirtual.get(virtualCode(v.id)) ?? 0}
              viva={vivas.has(v.id)}
              motivo={
                anioVigente === null
                  ? t("paneles.funcionalidades.reasignar.noDibujaSinAnio", { nombre: v.label })
                  : t("paneles.funcionalidades.reasignar.noDibujaAnio", { nombre: v.label, anio: anioVigente })
              }
              onSelect={() => {
                // La selección resuelve con qué código se pinta aquí (`AGG:<nivel>:VIR:…` entre
                // comunidades); si esta vista no la dibuja, el Inspector la sigue teniendo.
                selectMiembro({ nivel: v.nivel, codigo: virtualCode(v.id) });
                setWbPanelTab("inspector");
              }}
              onDelete={() => borrar(v)}
              onRename={(label) => renombrarVirtual(v.id, label)}
              onMover={hierarchy.parentLevel(v.nivel) != null ? () => abrirMoverVirtual(v.id) : undefined}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default function FuncionalidadesPanel() {
  return (
    <div className="flex flex-col h-full overflow-y-auto">
      <TarjetaReasignar />
      <TarjetaFusionar />
    </div>
  );
}
