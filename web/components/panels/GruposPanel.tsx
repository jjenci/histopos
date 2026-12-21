"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Pestaña GRUPOS. Un grupo es una SELECCIÓN DE UBICACIONES; su ficha agregada se
// inspecciona como la de cualquier otra ubicación, y por eso vive en el Inspector
// (clic en el chip → se fija ahí). Aquí se queda lo que es propio de los grupos:
// cuáles hay, qué ubicaciones tiene cada uno y los controles para manejarlos.
//
// Antes este panel era un segundo Inspector (ficha agregada a mano + tabla
// comparativa entre grupos); la ficha se ha unificado con `InspectorView` y la
// comparación N×N se ha retirado, como ya se retiró el overlay A⇄B del mapa.
//
// Bajo la barra de grupos, lo que el dominio que se mira pone en su hueco
// (`huecos.grupos`): con una elección, cómo se reparten los escaños de un grupo.
//
// Al final, el bloque «Unidades del escenario»: fusionar y reasignar ubicaciones, que
// fueron la sección «Funcionalidades» hasta el rail de cinco secciones (§3.4). Son
// operaciones sobre ubicaciones, como los grupos, pero no se confunden con ellos: un
// grupo se superpone a sus ubicaciones y una fusión las sustituye.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState, useRef, useEffect, useId } from "react";
import { Trash2 } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { useHuecoDominio } from "@/lib/hooks/useHuecoDominio";
import { useColumnasLista } from "@/lib/hooks/useColumnasLista";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useTerritoryInteraction } from "@/lib/store/useTerritoryInteraction";
import { useSavedAmbitos } from "@/lib/query/useSavedAmbitos";
import { ambitoPayloadFromGroup } from "@/lib/core/ambito";
import { codigosDelNivel, nombresDelNivel, selectGroupMembers } from "@/lib/store/selectors";
import ListaUbicaciones from "@/components/panels/ListaUbicaciones";
import type { Miembro, SelectionGroup } from "@/lib/types";
import type { Fila } from "@/lib/core/fila";
import { MAX_GROUPS } from "@/lib/store/selectionSlice";
import { MAX_FUSIONES, etiquetaPorDefecto } from "@/lib/store/fusionSlice";
import { fusionCode } from "@/lib/core/ambito";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { conMarcas } from "./textosPaneles";
import { Spinner } from "@/components/ui/Spinner";
import { TarjetaFusionar, TarjetaReasignar } from "./FuncionalidadesPanel";
import { useNombresDeUbicaciones } from "@/lib/query/territorio/nombresUbicacion";
import { filaSinNombre, nombreVisibleDeMiembro } from "@/lib/core/nombreMiembro";

const SIN_MIEMBROS: readonly Miembro[] = [];

// ── Clases ────────────────────────────────────────────────────────────────────

// Como en Consultas (PR 24): lo pulsado (el grupo que se inspecciona, el modo libre) va
// en acento lleno, igual que el rail y el `Button` activo; lo demás, sobre superficie con
// el borde de control. Las acciones, como la variante `default` de `Button`. El color de
// cada grupo es un dato y va por `style`.
const CHIP_PULSADO = "border-accent bg-accent text-accent-fg";
const CHIP_SUELTO = "border-control bg-surface-1 text-fg-muted hover:bg-surface-2 hover:text-fg";
const CHIP_ACCION =
  "px-2 py-1 rounded-full text-xs border transition-colors bg-surface-2 text-fg border-border enabled:hover:bg-surface-1 enabled:hover:border-border-strong disabled:opacity-40 disabled:cursor-not-allowed";
/** Una tecla en el texto de ayuda («Ctrl + clic derecho»). */
const TECLA = "px-1 py-0.5 rounded border border-border bg-surface-2 text-xs font-mono text-fg";

// ── Chip de grupo editable ────────────────────────────────────────────────────

function GroupChip({
  group,
  isActive,
  onSelect,
  onDelete,
  onRename,
}: {
  group: SelectionGroup;
  isActive: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onRename: (label: string) => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(group.label);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);
  // Sincroniza el borrador con la etiqueta de la prop al cambiar de grupo (intencional).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(group.label);
  }, [group.label]);

  function commit() {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== group.label) onRename(trimmed);
    setEditing(false);
  }

  return (
    <div
      className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium cursor-pointer select-none border transition-colors ${
        isActive
          ? CHIP_PULSADO
          : CHIP_SUELTO
      }`}
      onClick={onSelect}
      title={isActive ? t("paneles.grupos.inspeccionando") : t("paneles.grupos.verFicha")}
    >
      <span className="block w-2.5 h-2.5 rounded-full shrink-0" style={{ background: group.color }} />
      {editing ? (
        <input
          ref={inputRef}
          className="bg-transparent outline-none w-24 min-w-0"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") { setDraft(group.label); setEditing(false); }
            e.stopPropagation();
          }}
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <span
          className="max-w-[80px] truncate"
          onDoubleClick={(e) => { e.stopPropagation(); setDraft(group.label); setEditing(true); }}
          title={t("paneles.grupos.renombrar", { nombre: group.label })}
        >
          {group.label}
        </span>
      )}
      <button
        className="ml-0.5 inline-flex items-center opacity-60 hover:opacity-100 transition-opacity"
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
        title={t("paneles.grupos.eliminar")}
        aria-label={t("paneles.grupos.eliminar")}
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

/**
 * Lleva la vista al bloque «Unidades del escenario» y le da el foco, para que el lector
 * de pantalla diga dónde ha caído. Sin desplazamiento suave: es la respuesta a un clic,
 * y así tampoco hay que mirar `prefers-reduced-motion`.
 */
function llevarA(el: HTMLElement | null) {
  if (!el) return;
  el.scrollIntoView?.({ block: "start" });
  el.focus({ preventScroll: true });
}

// ── Panel ─────────────────────────────────────────────────────────────────────

export default function GruposPanel() {
  const t = useT();
  const locale = useLocale();
  /** Las marcas de los textos de ayuda: una tecla y un nombre en negrita. */
  const marcas = {
    kbd: (s: string) => <kbd className={TECLA}>{s}</kbd>,
    b: (s: string) => <strong>{s}</strong>,
  };
  const selectionGroups = useAppStore((s) => s.selectionGroups);
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  const createGroup = useAppStore((s) => s.createGroup);
  const deleteGroup = useAppStore((s) => s.deleteGroup);
  const renameGroup = useAppStore((s) => s.renameGroup);
  const setActiveGroup = useAppStore((s) => s.setActiveGroup);
  const restoreGroup = useAppStore((s) => s.restoreGroup);
  const quitarMiembroDeGrupo = useAppStore((s) => s.quitarMiembroDeGrupo);
  const modoLibre = useAppStore((s) => s.modoLibre);
  const setModoLibre = useAppStore((s) => s.setModoLibre);
  const nivel = useAppStore((s) => s.nivel);
  const inspectorFocoGrupoId = useAppStore((s) => s.inspectorFocoGrupoId);
  const setInspectorFocoGrupo = useAppStore((s) => s.setInspectorFocoGrupo);
  const setWbPanelTab = useAppStore((s) => s.setWbPanelTab);
  const crearFusion = useAppStore((s) => s.crearFusion);
  const fusiones = useAppStore((s) => s.fusiones);
  const wbAncla = useAppStore((s) => s.wbAncla);
  const soltarWbAncla = useAppStore((s) => s.soltarWbAncla);
  const dbAmbitos = useSavedAmbitos();
  const { hierarchy } = useHierarchy();
  const { confirm, dialog } = useConfirm();
  const { selectTerritory, selectMiembro } = useTerritoryInteraction();

  const [showSavedGroups, setShowSavedGroups] = useState(false);
  const unidadesRef = useRef<HTMLElement>(null);
  const idUnidades = useId();

  // El salto pedido desde fuera: los atajos del mapa (el chip de fusiones y
  // reasignaciones, «fusionar» el grupo activo) abren Grupos con el ancla «unidades».
  // Vale igual si la sección se acaba de montar que si ya estaba abierta.
  useEffect(() => {
    if (wbAncla !== "unidades") return;
    llevarA(unidadesRef.current);
    soltarWbAncla();
  }, [wbAncla, soltarWbAncla]);

  // Base sobre la que se resuelven los miembros: los items del NIVEL ACTIVO combinados con las
  // filas que el punto único conoce del nivel de cada miembro (`filasNivel`, fase 3, C6b: antes, las
  // provincias, «siempre cargadas»; la vista las tiene cuando un grupo las nombra). Así un grupo
  // resuelve por el nivel en el que están sus territorios sin quedarse sin datos al cambiar de
  // nivel. El nivel activo gana ante colisión de código. Enriquecidos con el dato activo ANTES de
  // agregar (el código sintético de un agregado no está en el mapa por ubicación).
  const { items, filasNivel } = useTerritoryData();
  const { metrica: fuenteMetrica, enriquecer } = useDatoActivo();
  // Lo que el dominio que se mira pone bajo la barra de grupos (con una elección, el reparto
  // de escaños de un grupo): un grupo de ubicaciones es general; lo que se hace con él, no.
  const hueco = useHuecoDominio("grupos");
  // Las columnas de la lista de miembros que añade el dominio que se mira (la participación).
  const columnasLista = useColumnasLista();
  const nivelesMiembros = useMemo(
    () => [...new Set(selectionGroups.flatMap((g) => g.miembros.map((m) => m.nivel)))].filter((n) => n !== nivel),
    [selectionGroups, nivel],
  );
  const scenarioItems = useMemo(() => {
    const porCodigo = new Map<string, Fila>();
    for (const n of nivelesMiembros) for (const it of filasNivel(n)) porCodigo.set(it.clave, it);
    for (const it of items) porCodigo.set(it.clave, it); // nivel activo gana
    return enriquecer([...porCodigo.values()]);
  }, [items, nivelesMiembros, filasNivel, enriquecer]);

  // El grupo cuyas ubicaciones se listan: el que se está inspeccionando; si no hay
  // ninguno fijado, el destino del Ctrl+clic derecho, y si no, el primero.
  const visibleGroup =
    selectionGroups.find((g) => g.id === inspectorFocoGrupoId) ??
    selectionGroups.find((g) => g.id === activeGroupId) ??
    selectionGroups[0] ??
    null;

  const miembros = useMemo(
    () =>
      visibleGroup
        ? selectGroupMembers(scenarioItems, visibleGroup, { hierarchy, nivel }, locale)
        : [],
    [scenarioItems, visibleGroup, hierarchy, nivel, locale],
  );

  // El nombre de cada miembro, nunca su clave interna (R39): un miembro de otro nivel cuya fila no
  // está cargada salía como `id:283101`. Se pide por su clave solo el de los que no lo traen.
  const miembrosSinNombre = useMemo(
    () => (visibleGroup ? visibleGroup.miembros.filter((m, i) => miembros[i] && filaSinNombre(miembros[i], m)) : SIN_MIEMBROS),
    [visibleGroup, miembros],
  );
  const nombrePorClave = useNombresDeUbicaciones(miembrosSinNombre);
  const filasMiembros = miembros.map((f, i) => {
    const m = visibleGroup?.miembros[i];
    if (!filaSinNombre(f, m)) return f;
    const nombre = nombreVisibleDeMiembro(f, m, m ? nombrePorClave(m) : null, t("paneles.grupos.miembroSinNombre"));
    return { ...f, nombre };
  });

  const hasData = selectionGroups.some((g) => g.miembros.length > 0);

  /** Clic en el chip: fija (o suelta) el grupo en el Inspector y lo deja como destino. */
  function enfocarGrupo(id: string) {
    const yaFijado = inspectorFocoGrupoId === id;
    setInspectorFocoGrupo(yaFijado ? null : id);
    setActiveGroup(id);
    if (!yaFijado) setWbPanelTab("inspector"); // enseña la ficha en el panel por sí solo
  }

  /**
   * El miembro de la fila `i` de la lista. La fila lleva el código con el que se PINTA,
   * que para un miembro de otro nivel no dice quién es (y puede repetirse: provincia
   * «09» y CCAA «09»); el miembro es el del grupo, que va en el mismo orden
   * (`selectGroupMembers`).
   */
  function miembroDeFila(i: number) {
    return visibleGroup?.miembros[i];
  }

  /**
   * Clic en una ubicación: se pide ver ESA ubicación, así que suelta el grupo. Se
   * selecciona el MIEMBRO, no el código de la fila: Burgos (provincia 09) en un grupo
   * visto desde las CCAA seleccionaba Cataluña (CCAA 09).
   */
  function verMiembro(_codigo: string, i: number) {
    const m = miembroDeFila(i);
    if (!m) return;
    setInspectorFocoGrupo(null);
    selectMiembro(m);
  }

  /**
   * Convierte el grupo en una ubicación FUSIONADA. El grupo se conserva: agrupar y
   * fusionar son cosas distintas y quien fusiona puede querer seguir usando su
   * selección. Las fusiones se gestionan en «Unidades del escenario», al final de este
   * mismo panel; aquí solo está el atajo, porque es donde el usuario acaba de componer
   * la selección, y al usarlo la vista baja a la fusión recién creada.
   */
  function fusionarGrupo(g: SelectionGroup) {
    // Por nivel: `scenarioItems` mezcla las provincias con el nivel activo, y el «09»
    // de una CCAA a secas es Burgos.
    const nombreDe = nombresDelNivel(scenarioItems, nivel);
    const codigos = codigosDelNivel(g, nivel);
    const id = crearFusion({
      nivel,
      codigos,
      // Sin nombre en las filas, el de su clave o el texto neutro: nunca `id:N` (R39).
      label: etiquetaPorDefecto(
        codigos.map((c) => nombreDe.get(c) ?? nombrePorClave({ nivel, codigo: c }) ?? t("paneles.grupos.miembroSinNombre")),
      ),
      color: g.color,
    });
    if (!id) return;
    setInspectorFocoGrupo(null); // la ficha que interesa ahora es la de la fusión
    selectTerritory(fusionCode(id));
    setWbPanelTab("inspector");
    llevarA(unidadesRef.current);
  }

  const onDeleteGroup = async (g: SelectionGroup) => {
    const proceed =
      g.miembros.length === 0 ||
      (await confirm({
        title: t("paneles.grupos.borrarConfirm", { nombre: g.label }),
        message: t("paneles.grupos.borrarMensaje", { count: g.miembros.length }),
        danger: true,
        confirmLabel: t("paneles.comun.borrar"),
      }));
    if (proceed) deleteGroup(g.id);
  };

  return (
    // Sin `overflow-hidden` ni alto fijo: con las unidades del escenario al final, el
    // panel entero se desplaza dentro del sidebar en vez de recortar lo último.
    <div className="flex flex-col min-h-full">
      {dialog}
      {/* Barra de grupos */}
      <div className="shrink-0 px-3 py-2 border-b border-border flex items-center gap-1.5 flex-wrap max-h-40 overflow-y-auto">
        {selectionGroups.map((g) => (
          <GroupChip
            key={g.id}
            group={g}
            isActive={g.id === inspectorFocoGrupoId}
            onSelect={() => enfocarGrupo(g.id)}
            onDelete={() => onDeleteGroup(g)}
            onRename={(label) => renameGroup(g.id, label)}
          />
        ))}

        {selectionGroups.length < MAX_GROUPS && (
          <button
            className="flex items-center gap-1 px-2 py-1 rounded-full text-xs border border-dashed border-control text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors"
            onClick={() => enfocarGrupo(createGroup())}
            title={t("paneles.grupos.nuevoTitle")}
          >
            {t("paneles.grupos.nuevo")}
          </button>
        )}

        {/* Modo libre (paso 4): aislar los grupos en el mapa (yuxtaposición, huecos
            permitidos). Solo útil si hay algún grupo con territorios. */}
        {hasData && (
          <button
            className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs border transition-colors ${
              modoLibre ? CHIP_PULSADO : CHIP_SUELTO
            }`}
            aria-pressed={modoLibre}
            onClick={() => setModoLibre(!modoLibre)}
            title={t("paneles.grupos.aislarTitle")}
          >
            ⊞ {modoLibre ? t("paneles.grupos.aislado") : t("paneles.grupos.aislar")}
          </button>
        )}

        {/* Fusionar: el grupo pasa a ser UNA ubicación (ver «Unidades del escenario», al final). */}
        {/* Solo con dos ubicaciones del nivel que se mira: es lo que `fusionarGrupo` puede fusionar. */}
        {visibleGroup && codigosDelNivel(visibleGroup, nivel).length >= 2 && (
          <button
            className={`flex items-center gap-1 ${CHIP_ACCION}`}
            disabled={fusiones.length >= MAX_FUSIONES}
            onClick={() => fusionarGrupo(visibleGroup)}
            title={
              fusiones.length >= MAX_FUSIONES
                ? t("paneles.grupos.maxFusiones", { max: MAX_FUSIONES })
                : t("paneles.grupos.fusionarTitle", { n: visibleGroup.miembros.length, nombre: visibleGroup.label })
            }
          >
            {t("paneles.grupos.fusionar")}
          </button>
        )}

        <div className="ml-auto flex items-center gap-1">
          {visibleGroup && visibleGroup.miembros.length > 0 && (
            <button
              className={CHIP_ACCION}
              disabled={dbAmbitos.saving}
              onClick={() => dbAmbitos.create(visibleGroup.label, ambitoPayloadFromGroup(visibleGroup))}
              title={t("paneles.grupos.guardarTitle")}
            >
              {dbAmbitos.saving ? "💾…" : t("paneles.grupos.guardarBd")}
            </button>
          )}
          {selectionGroups.length < MAX_GROUPS && (
            <button
              className={CHIP_ACCION}
              aria-expanded={showSavedGroups}
              onClick={() => setShowSavedGroups((v) => !v)}
              title={t("paneles.grupos.ambitosTitle")}
            >
              {t("paneles.grupos.bd")} {dbAmbitos.ambitos.length > 0 && <span className="num text-fg-subtle">({dbAmbitos.ambitos.length})</span>}
            </button>
          )}
        </div>
      </div>

      {/* Lo del dominio que se mira, solo si hay algún grupo con ubicaciones (con una
          elección, el modo de reparto del ámbito, §10.3: suma o distrito único). */}
      {hasData && hueco && <hueco.Componente />}

      {/* Desplegable: ámbitos guardados en BD (grupos virtuales + CCAA canónicas) */}
      {showSavedGroups && (
        <div className="shrink-0 px-3 py-2 border-b border-border bg-surface-1">
          <div className="text-2xs font-semibold text-fg-muted uppercase tracking-wide mb-1">{t("paneles.grupos.ambitosEnBd")}</div>
          {dbAmbitos.loading && (
            <div className="flex items-center gap-1.5 text-xs text-fg-subtle">
              <Spinner className="h-3 w-3" /> {t("paneles.comun.cargando")}
            </div>
          )}
          {!dbAmbitos.loading && dbAmbitos.ambitos.length === 0 && (
            <div className="text-xs text-fg-subtle">{t("paneles.grupos.sinAmbitos")}</div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {dbAmbitos.ambitos.map((a) => {
              const p = a.ambito;
              return (
                <div key={a.id} className="flex items-center gap-0.5 rounded-full border border-control bg-surface-1 pl-2 pr-1 py-0.5">
                  <button
                    className="flex items-center gap-1 text-xs text-fg enabled:hover:underline disabled:opacity-40"
                    disabled={selectionGroups.length >= MAX_GROUPS}
                    onClick={() => {
                      // `miembros` lleva el nivel de cada ubicación; `readAmbitoPayload`
                      // los deriva del nivel del ámbito para lo guardado antes.
                      enfocarGrupo(
                        restoreGroup({
                          label: a.label,
                          color: p.color ?? "",
                          codigos: p.codigos,
                          miembros: p.miembros,
                          nivel: p.nivel,
                        }),
                      );
                      setShowSavedGroups(false);
                    }}
                    title={selectionGroups.length >= MAX_GROUPS ? t("paneles.grupos.maxGrupos") : t("paneles.grupos.cargarAmbito")}
                  >
                    <span className="inline-block w-2 h-2 rounded-full" style={{ background: p.color || "var(--fg-subtle)" }} />
                    {p.tipo === "canonico" && <span className="text-fg-subtle" title={t("paneles.grupos.canonico")}>▣</span>}
                    {a.label}
                    <span className="num text-fg-subtle">({(p.miembros ?? p.codigos).length})</span>
                  </button>
                  <button
                    className="inline-flex items-center justify-center h-5 w-5 rounded text-fg-subtle enabled:hover:text-danger enabled:hover:bg-danger-soft disabled:opacity-40"
                    disabled={dbAmbitos.removing}
                    onClick={async () => {
                      if (await confirm({ title: t("paneles.grupos.borrarAmbito", { nombre: a.label }), danger: true, confirmLabel: t("paneles.comun.borrar") })) {
                        dbAmbitos.remove(a.id);
                      }
                    }}
                    title={t("paneles.comun.borrarDeBd")}
                    aria-label={t("paneles.comun.borrarDeBd")}
                  ><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Estado vacío: sin grupos */}
      {selectionGroups.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
          <div className="text-3xl opacity-30">🗺</div>
          <p className="text-sm text-fg-muted max-w-[200px]">
            {conMarcas(t("paneles.grupos.vacio"), marcas)}
          </p>
          <button
            className="mt-1 px-3 py-1.5 rounded-md text-xs font-medium border border-accent bg-accent text-accent-fg hover:bg-accent-hover hover:border-accent-hover transition-colors"
            onClick={() => enfocarGrupo(createGroup())}
          >
            {t("paneles.grupos.crearPrimero")}
          </button>
        </div>
      )}

      {/* Grupo sin ubicaciones */}
      {visibleGroup && visibleGroup.miembros.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 p-6 text-center">
          <div className="w-5 h-5 rounded-full mx-auto" style={{ background: visibleGroup.color }} />
          <p className="text-sm text-fg-muted max-w-[200px]">
            {conMarcas(t("paneles.grupos.sinUbicaciones", { nombre: visibleGroup.label }), marcas)}
          </p>
        </div>
      )}

      {/* Ubicaciones del grupo. La ficha AGREGADA no se pinta aquí: se inspecciona
          en el Inspector, igual que la de cualquier otra ubicación. */}
      {visibleGroup && visibleGroup.miembros.length > 0 && (
        <>
          <ListaUbicaciones
            filas={filasMiembros}
            titulo={t("paneles.grupos.ubicacionesDe", { nombre: visibleGroup.label, n: miembros.length })}
            metrica={fuenteMetrica}
            columnas={columnasLista}
            onVer={verMiembro}
            onQuitar={(_codigo, i) => {
              const m = miembroDeFila(i);
              if (m) quitarMiembroDeGrupo(visibleGroup.id, m);
            }}
            quitarTitulo={(nombre) => t("paneles.grupos.quitar", { nombre })}
          />
          {inspectorFocoGrupoId !== visibleGroup.id && (
            <button
              className="shrink-0 px-3 py-2 text-xs text-accent hover:underline underline-offset-2 border-t border-border text-left"
              onClick={() => enfocarGrupo(visibleGroup.id)}
            >
              {t("paneles.grupos.verAgregados", { nombre: visibleGroup.label })}
            </button>
          )}
        </>
      )}

      {/* Unidades del escenario: fusionar y reasignar ubicaciones (la antigua sección
          «Funcionalidades»). Fusionar va primero: es lo que se hace a partir de un grupo
          («⧉ Fusionar» baja hasta aquí). Enfocable para recibir el foco del salto. */}
      <section
        ref={unidadesRef}
        tabIndex={-1}
        aria-labelledby={idUnidades}
        className="shrink-0 border-t border-border-strong focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        <header className="px-3 pt-3 pb-1">
          <h2 id={idUnidades} className="text-xs font-semibold uppercase tracking-wide text-fg">
            {t("secciones.unidades.titulo")}
          </h2>
          <p className="mt-0.5 text-2xs leading-snug text-fg-muted">{t("secciones.unidades.ayuda")}</p>
        </header>
        <TarjetaFusionar />
        <div className="border-t border-border">
          <TarjetaReasignar />
        </div>
      </section>
    </div>
  );
}
