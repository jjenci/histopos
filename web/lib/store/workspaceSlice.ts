import type { StateCreator } from "zustand";
import type {
  AppState,
  DrillStep,
  WorkspaceSlice,
  QueryDef,
  VersionEscenario,
  VersionId,
  WorkspacePayload,
} from "./types";
import type { Miembro, SelectionGroup } from "@/lib/types";
import { idVirtualDe } from "@/lib/core/ambito";
import { esClaveNivel } from "@/lib/core/clave";
import type { Clasificacion } from "@/lib/clasificacion";
import { clasificacionPorDefecto } from "@/lib/clasificacion";
import { sanearVersion } from "@/lib/core/escenario";
import { catalogo, medidasAGuardar } from "@/lib/core/medida";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { sanearComparacion } from "./workspaceSchema";
import { comparacionAGuardar } from "@/lib/core/compare";
import { sanearFusiones } from "./fusionSlice";
import { periodoDeConsulta } from "./querySlice";
import { esUbicacionReasignada, esUbicacionVirtual } from "./reasignacionSlice";
import { sanearDato, sanearLente } from "./workspaceSchema";
import { avisar } from "./toastSlice";
import { vistaParaCartografia } from "@/lib/core/datoActivo";
import { esRepresentacion } from "@/lib/core/puntos";
import { sanearClasificacionesDato } from "@/lib/core/clasesDato";
import { encajarDato, sanearSeleccion } from "@/lib/core/seleccionDatos";
import {
  MEDIDA_RESULTADO,
  parcheResultado,
  resultadoDeGuardado,
  tierDeResultado,
  vueltaDeResultado,
} from "@/lib/dominios/electoral/resultado";
import { tiempoDeVista } from "./tiempo";
import { segundaOpinionDe } from "./viewSlice";
import { sanearVista } from "@/lib/core/vistas";
import { vistaAterrizaje } from "@/lib/core/vistasSistema";
import { MAX_FORMULAS, sanearFormulas, type Formula } from "@/lib/core/formula";
import { localeDelDocumento, t } from "@/lib/i18n";

// Escenario-workspace: un escenario de BD es un snapshot de TODO
// el análisis. Este slice serializa (capturar) e hidrata (aplicar) ese snapshot
// leyendo/escribiendo los demás slices; la persistencia vive en /api/escenarios.

function esMiembro(m: unknown): m is Miembro {
  if (!m || typeof m !== "object") return false;
  const r = m as Partial<Miembro>;
  return typeof r.nivel === "string" && typeof r.codigo === "string";
}

/** Un grupo del payload (JSON de la BD), normalizado; `null` sin id, nombre, color o miembros. */
function leerSelectionGroup(g: unknown): SelectionGroup | null {
  if (!g || typeof g !== "object") return null;
  const r = g as { id?: unknown; label?: unknown; color?: unknown; miembros?: unknown };
  if (typeof r.id !== "string" || typeof r.label !== "string" || typeof r.color !== "string") {
    return null;
  }
  const miembros = Array.isArray(r.miembros) ? r.miembros.filter(esMiembro) : [];
  return miembros.length > 0 ? { id: r.id, label: r.label, color: r.color, miembros } : null;
}

function isClasificacion(c: unknown): c is Clasificacion {
  if (!c || typeof c !== "object") return false;
  const r = c as Partial<Clasificacion>;
  return typeof r.id === "string" && typeof r.label === "string" && Array.isArray(r.grupos);
}

function isQueryDef(q: unknown): q is QueryDef {
  if (!q || typeof q !== "object") return false;
  const r = q as Partial<QueryDef>;
  return typeof r.id === "string" && typeof r.label === "string" && !!r.root;
}

/**
 * Una consulta guardada, en la forma de hoy, o `null` sin id, nombre o árbol. La de antes se TRADUCE:
 * su `eleccionId` pasa a `periodo` y no queda suelto (nada lo leía: `null` era siempre «la activa»).
 */
export function leerQueryDef(q: unknown): QueryDef | null {
  if (!isQueryDef(q)) return null;
  const def: QueryDef & { eleccionId?: unknown } = { ...q, periodo: periodoDeConsulta(q as { periodo?: unknown; eleccionId?: unknown }) };
  delete def.eleccionId;
  return def;
}

function esDrillStep(d: unknown): d is DrillStep {
  if (!d || typeof d !== "object") return false;
  const x = d as Record<string, unknown>;
  return typeof x.nivel === "string" && x.nivel !== "" && typeof x.codigo === "string" && x.codigo !== "";
}

const strings = (xs: unknown): string[] =>
  Array.isArray(xs) ? xs.filter((x): x is string => typeof x === "string") : [];

/**
 * Versión del payload, la que se escribe (generalización, fase 3, C2a). Quien construya un
 * payload parcial (la URL, que aplica solo `vista`) usa esta constante y no un literal.
 *
 * 20 (fase 2, E19) = las simulaciones van en la forma del núcleo (`VersionEscenario`: lo general
 * en la versión y lo de cada dominio en `ops`, con una elección `ops.electoral`), y
 * `metrica: null` es «sin dato» (antes, el resultado electoral).
 * 21 (fase 3, C2a) = los niveles son claves de dato (`Nivel`), no una lista cerrada.
 * El tiempo único (fase 4, D8) no la cambia: el cursor se guarda en `vista.anioEje`, como antes, para
 * que lo guardado con D8 lo siga abriendo el build anterior (vuelta atrás segura).
 */
// 22 (fase 5, P8a2) = el resultado que se mira es una medida completa (`vista.resultado`, con su
// jurisdicción, su vuelta y su tier) y las consultas se anclan a un periodo (`gruposDatos[].periodo`).
// Se sigue escribiendo `vista.vuelta`/`vista.tier` (copia de la medida): lo que guarda la 22 es la forma
// de la 21 más campos que la 21 ignora, para que una vuelta atrás solo tenga que admitir el número.
export const SCHEMA_WORKSPACE = 22;

/**
 * Los schemas que este build aplica: el actual, el 21 y el 20. La 20 tiene la forma de la 21 (sus
 * niveles son los nombres de siempre, que la 21 sigue entendiendo mientras ninguno se migre a su clave
 * nueva; cuando se migre, lo guardado con la vieja lo descarta `reconciliarVista` con un aviso: plan de
 * la fase 3, decisión 6). La 20 y la 21 se TRADUCEN a la 22 al leerlas, sin aviso y sin perder nada
 * (fase 5, P8a2): la medida del resultado sale de `vista.vuelta`/`vista.tier` (`resultadoDeGuardado`) y
 * el periodo de cada consulta de su `eleccionId` (`leerQueryDef`). Lo anterior a la 20 no se traduce:
 * se rechaza con un aviso (decisión del dueño del 2026-11-08: los escenarios de antes se borran).
 */
const SCHEMAS_APLICABLES: readonly unknown[] = [20, 21, SCHEMA_WORKSPACE];

/** ¿Es un payload que este build aplica (un objeto con el schema actual o el 20)? */
export function esWorkspaceVigente(p: unknown): p is WorkspacePayload {
  return !!p && typeof p === "object" && SCHEMAS_APLICABLES.includes((p as { schema?: unknown }).schema);
}

export const createWorkspaceSlice: StateCreator<AppState, [], [], WorkspaceSlice> = (
  set,
  get,
) => ({
  escenarioActivo: null,
  setEscenarioActivo: (e) => set({ escenarioActivo: e }),

  capturarWorkspace: () => {
    const s = get();
    // Las medidas, en su forma guardada de siempre (las cruzadas con `eleccionId`; fase 5, P8c1).
    return medidasAGuardar({
      // Qué lleva cada campo, en `WorkspacePayload` (`./types.ts`).
      schema: SCHEMA_WORKSPACE,
      vista: {
        eleccionId: s.eleccionId,
        nivel: s.nivel,
        lens: s.lens,
        dato: s.dato,
        datosSeleccion: s.datosSeleccion,
        datoEnMapa: s.datoEnMapa,
        autocompletar: s.autocompletar,
        // El ámbito en el que se estaba: sin él, cargar un escenario devolvía
        // siempre a la vista de toda España aunque se hubiera guardado dentro de
        // una CCAA.
        drillPath: s.drillPath,
        expandidas: s.expandidas,
        colapsadas: s.colapsadas,
        modoLibre: s.modoLibre,
        // Cambia qué territorios dibuja el mapa, no solo cómo se ven: sin esto, dos
        // personas abrirían el mismo escenario con fronteras distintas.
        fuenteFronteras: s.fuenteFronteras,
        // Los contornos punteados de otra fuente: dos personas tienen que ver lo mismo.
        segundaOpinion: s.segundaOpinion,
        // El año del mapa. Junto con `fuenteFronteras` es lo que decide QUÉ
        // territorios existen en el escenario guardado, así que va con ellos.
        asOf: s.asOf,
        // Por áreas o por puntos: el mismo escenario dibujado de las dos formas son
        // dos mapas distintos.
        representacion: s.representacion,
        fronterasVisibles: s.fronterasVisibles,
        // Es pregunta (qué se compara con qué), no mueble: viaja con la vista. En su forma guardada de
        // siempre (la B de otra elección, `{ eleccionId, vuelta?, tier? }`; fase 5, P8c1).
        comparacion: comparacionAGuardar(s.comparacion),
        // El resultado que se mira, con su vuelta y su tier: son tan pregunta como la elección (la 1.ª
        // y la 2.ª vuelta francesas son dos mapas). Un store de prueba sin el slice, el de hoy.
        resultado: s.resultado ?? MEDIDA_RESULTADO,
        // Copia de la medida en la forma de la 21 (vuelta atrás: ver `SCHEMA_WORKSPACE`).
        vuelta: vueltaDeResultado(s.resultado),
        tier: tierDeResultado(s.resultado),
        // Dónde estaba la cinta del tiempo (opcional: un build anterior lo ignora). Es `tiempo.anio`:
        // el JSON es el de antes de D8, y lo abre igual el build anterior (vuelta atrás).
        anioEje: s.anioEje ?? null,
      },
      gruposUbicaciones: s.selectionGroups,
      activeGroupId: s.activeGroupId,
      grupoReparto: s.grupoReparto,
      fusiones: s.fusiones,
      reasignaciones: s.reasignaciones,
      virtuales: s.virtuales,
      gruposDatos: s.savedQueries,
      activeQueryId: s.activeQueryId,
      // La del sistema se re-siembra al cargar la app; solo viajan las propias.
      clasificaciones: s.clasificaciones.filter((c) => c.fuente !== "sistema"),
      activeClasificacionId: s.activeClasificacionId,
      clasificacionesDato: s.clasificacionesDato,
      clasificacionDatoActivaId: s.clasificacionDatoActivaId,
      formulas: s.formulas ?? [],
      // En la forma del núcleo, como en memoria: lo de cada dominio en `ops` (`sanearVersion`).
      simulaciones: s.simVersions,
      activeVersionId: s.activeVersionId,
      activeGlobalVersionId: s.activeGlobalVersionId,
    });
  },

  aplicarWorkspace: (p, opciones = {}) => {
    // Solo el schema actual, el 21 y el 20 (`SCHEMAS_APLICABLES`, los dos últimos traducidos): lo
    // guardado antes no se traduce (su `metrica: null` era el resultado electoral y sus simulaciones
    // iban planas). Se rechaza sin tocar nada y se dice por qué.
    if (!esWorkspaceVigente(p)) {
      avisar({
        id: "escenario-anterior",
        tono: "error",
        mensaje: t("escenarios.versionAnterior", undefined, localeDelDocumento()),
      });
      return false;
    }
    // Una vista guardada que viene sola, sin análisis, NO es un escenario: se aplica como
    // vista, que conserva las fusiones y reasignaciones del usuario en vez de vaciarlas como
    // hace un escenario sin ellas.
    if (p.vistaGuardada !== undefined && p.vista === undefined) {
      const paquete = sanearVista(p.vistaGuardada, localeDelDocumento());
      if (paquete) get().aplicarVista(paquete, { origen: "guardada" });
      return true;
    }
    const s = get();
    const patch: Partial<AppState> = {};

    // ── Vista ─────────────────────────────────────────────────────────────
    const v = p.vista;
    if (v && typeof v === "object") {
      // Un nivel es una clave de dato (`Nivel`): lo que no tiene su forma no se aplica y se queda
      // el que había. Que la jerarquía lo conozca se confirma después (`nivelPorConfirmar`, abajo).
      if (esClaveNivel(v.nivel)) patch.nivel = v.nivel;
      // Una lente que este build no sabe pintar se ignora: la vista conserva la suya. La de un
      // dominio apagado llega ya como el mapa político (`sanearLente`).
      const lente = sanearLente(v.lens);
      if (lente) patch.lens = lente;
      // Sin dato (o uno que este build no sabe medir), el mapa político.
      const dato = sanearDato(v.dato) ?? { ...DATO_INICIAL };
      patch.dato = dato;
      // La selección del escenario si la trae; si no —un enlace, que solo nombra el dato del
      // mapa— la que hay en pantalla, con el dato encajado en ella.
      Object.assign(
        patch,
        Array.isArray(v.datosSeleccion)
          ? sanearSeleccion(v.datosSeleccion, v.datoEnMapa, dato, sanearDato)
          : encajarDato(s.datosSeleccion ?? [], s.datoEnMapa ?? null, dato),
      );
      if (typeof v.autocompletar === "boolean") patch.autocompletar = v.autocompletar;
      patch.expandidas = strings(v.expandidas);
      patch.colapsadas = strings(v.colapsadas);
      patch.modoLibre = v.modoLibre === true;
      // Una frontera de detalle guardada es una frontera hecha A MANO, y expandir a
      // mano apaga la navegación por zoom. Si se queda encendida (es el valor de una
      // sesión nueva), el primer evento de viewport reescribe la frontera entera y
      // el escenario abre sin el detalle que se guardó.
      if (patch.expandidas.length > 0 || patch.colapsadas.length > 0) patch.navegacionZoom = false;
      // Se escribe SIEMPRE (ausente ⇒ `null` = fuente por defecto): si no, cargar un
      // escenario conservaría las fronteras que hubiera en pantalla y enseñaría un mapa
      // que ese escenario nunca tuvo.
      patch.fuenteFronteras =
        typeof v.fuenteFronteras === "string" && v.fuenteFronteras ? v.fuenteFronteras : null;
      // El dato y la lente casan entre sí y con las fronteras (`vistaParaCartografia`): con
      // unas históricas no hay nada electoral (cae a «sin dato») ni lente electoral, y sin dato
      // no hay lente que pinte una medida. Si la medida que cae estaba en la selección, la
      // entrada se queda en la lista y el mapa no pinta ninguna.
      const vista = vistaParaCartografia(dato.metrica, patch.lens ?? s.lens, patch.fuenteFronteras);
      patch.lens = vista.lens;
      if (vista.metrica !== dato.metrica) {
        patch.dato = { ...dato, metrica: vista.metrica };
        patch.datoEnMapa = null;
      }
      // Igual que la fuente (ausente ⇒ ninguna), y pasada por la misma regla que el store:
      // una fuente moderna no admite segunda opinión.
      patch.segundaOpinion = segundaOpinionDe(
        typeof v.segundaOpinion === "string" ? v.segundaOpinion : null,
        patch.fuenteFronteras,
      );
      // El tiempo que trae la vista: la elección (si la trae), la fecha del mapa (siempre: sin
      // ella, hoy, o el año por defecto de una fuente histórica) y el cursor de la cinta (si lo
      // dice). Lo calcula el slice del tiempo, el único que lo escribe (`tiempoDeVista`).
      Object.assign(patch, tiempoDeVista(v, patch.fuenteFronteras));
      // Igual: sin representación es de áreas, aunque en pantalla hubiera puntos.
      patch.representacion = esRepresentacion(v.representacion) ? v.representacion : "areas";
      patch.fronterasVisibles = v.fronterasVisibles !== false;
      // Igual que la fuente: la medida del resultado se escribe SIEMPRE (sin ella ni vuelta ni tier, la
      // de hoy). Dejar la 2.ª vuelta que hubiera en pantalla enseñaría un mapa que el escenario no tenía.
      // Lo guardado con la 20 y la 21 (y la URL) la trae suelta, en `vuelta` y `tier`: se traduce.
      Object.assign(patch, parcheResultado(resultadoDeGuardado(v)));
      // Hover y selección son efímeros y no viajan; el camino de drill sí.
      // Un paso mal formado tira el camino ENTERO: los selectores leen `d.nivel` sin
      // mirar, y un camino al que le falta un eslabón apunta a otro ámbito.
      patch.drillPath = Array.isArray(v.drillPath) && v.drillPath.every(esDrillStep) ? v.drillPath : [];
      // El ámbito no cambia el nivel: un escenario guardado por secciones de toda España se abre
      // así, por padres (el tope del servidor, fase 3, C8; antes se abría por municipios).
      if (patch.nivel) {
        // De fuera solo se ha mirado la forma: que la jerarquía cargada conozca el nivel lo
        // confirma `ConfirmarNivel` (en cuanto la hay, o al fallar su carga). Si no lo conoce, la
        // vista se abre en el nivel de aterrizaje, como se sanea una vista guardada, salvo que
        // quien aplica diga otro (un enlace: el de los enlaces sin `n=`).
        patch.nivelPorConfirmar = {
          nivel: patch.nivel,
          siNoExiste: opciones.nivelSiNoExiste ?? vistaAterrizaje().nivel,
        };
      }
      patch.hoveredCodigo = null;
      patch.seleccion = null;
      patch.selectedCodigo = null;
      patch.viewportBbox = null;
      // La memoria de navegación por niveles es de ESTA sesión, no del escenario: si no
      // se vacía, volver a un nivel resucitaría la frontera de la vista anterior.
      patch.fronteraPorNivel = {};
      // El foco de grupo del Inspector es efímero como el hover/selección: un id de
      // OTRO workspace no identifica ningún grupo de este.
      patch.inspectorFocoGrupoId = null;
    }
    // La comparación se escribe SIEMPRE que llegue vista (ausente ⇒ `null`): cargar un
    // escenario sin comparación tiene que quitar la que hubiera en pantalla. Si la B es una
    // simulación, se valida contra las que trae el payload (o, si no trae, las que ya hay),
    // más abajo, cuando se sabe cuáles son.
    let comparacionCruda: unknown = v && typeof v === "object" ? v.comparacion : null;

    // ── Grupos de ubicaciones ─────────────────────────────────────────────
    if (Array.isArray(p.gruposUbicaciones)) {
      const grupos = p.gruposUbicaciones
        .map(leerSelectionGroup)
        .filter((g): g is SelectionGroup => g !== null);
      patch.selectionGroups = grupos;
      patch.activeGroupId = grupos.some((g) => g.id === p.activeGroupId)
        ? (p.activeGroupId as string)
        : null;
    }

    if (p.grupoReparto === "suma" || p.grupoReparto === "distrito_unico") {
      patch.grupoReparto = p.grupoReparto;
    }

    // ── Ubicaciones fusionadas ────────────────────────────────────────────
    // Se escribe SIEMPRE, también vacío: cargar un escenario sin fusiones tiene que
    // borrar las que hubiera en pantalla, o se quedarían pegadas cambiando el mapa de
    // un análisis que no las tenía.
    patch.fusiones = Array.isArray(p.fusiones)
      ? sanearFusiones(p.fusiones)
      : [];

    // ── Ubicaciones reasignadas y unidades virtuales ──────────────────────
    // También SIEMPRE y también vacías, por lo mismo que las fusiones: un escenario sin
    // ellas (o un enlace) no trae ninguna, y las de la pantalla no pueden quedarse
    // cambiando la jerarquía de un análisis que no las tenía.
    const virtuales = Array.isArray(p.virtuales) ? p.virtuales.filter(esUbicacionVirtual) : [];
    const idsVirtuales = new Set(virtuales.map((v) => v.id));
    // Una reasignación o una virtual cuyo padre es una `VIR:` que no viaja en el
    // payload quedaría colgando de una unidad que no existe: se descarta antes de
    // que el núcleo tenga que adivinar qué hacer con ella. La virtual huérfana
    // arrastra a las que cuelgan de ella (punto fijo, por si hay cadenas).
    // Sin padre (`null`: una virtual del nivel más alto) no cuelga de nada que pueda faltar.
    // `idVirtualDe` también reconoce el espejo del mapa (`AGG:<nivel>:VIR:x`).
    const colgadaDeVirtualViva = (m: Miembro | null, vivas: Set<string>) => {
      const id = m ? idVirtualDe(m.codigo) : null;
      return id === null || vivas.has(id);
    };
    for (let cambia = true; cambia; ) {
      cambia = false;
      for (const v of virtuales) {
        if (idsVirtuales.has(v.id) && !colgadaDeVirtualViva(v.padre, idsVirtuales)) {
          idsVirtuales.delete(v.id);
          cambia = true;
        }
      }
    }
    patch.virtuales = virtuales.filter((v) => idsVirtuales.has(v.id));
    patch.reasignaciones = Array.isArray(p.reasignaciones)
      ? p.reasignaciones
          .filter(esUbicacionReasignada)
          .filter((r) => colgadaDeVirtualViva(r.padre, idsVirtuales))
      : [];

    // ── Grupos de datos (consultas del motor) ─────────────────────────────
    if (Array.isArray(p.gruposDatos)) {
      const defs = p.gruposDatos.map(leerQueryDef).filter((q): q is QueryDef => q !== null);
      patch.savedQueries = defs;
      patch.activeQueryId = defs.some((q) => q.id === p.activeQueryId)
        ? (p.activeQueryId as string)
        : null;
    }

    // ── Clasificaciones: conserva la del sistema, reemplaza las propias ───
    if (Array.isArray(p.clasificaciones)) {
      const sistema = s.clasificaciones.filter((c) => c.fuente === "sistema");
      const propias = p.clasificaciones.filter(isClasificacion);
      const todas = [...sistema, ...propias];
      patch.clasificaciones = todas;
      patch.activeClasificacionId = todas.some((c) => c.id === p.activeClasificacionId)
        ? (p.activeClasificacionId as string)
        : clasificacionPorDefecto(todas);
    }

    // ── Clases de valor de indicadores: reemplazo en bloque ───────────────
    if (Array.isArray(p.clasificacionesDato)) {
      const clases = sanearClasificacionesDato(p.clasificacionesDato);
      patch.clasificacionesDato = clases;
      patch.clasificacionDatoActivaId = clases.some((c) => c.id === p.clasificacionDatoActivaId)
        ? (p.clasificacionDatoActivaId as string)
        : null;
    }

    // ── Fórmulas: reemplazo en bloque ─────────────────────────────────────
    // Sin `formulas` (una vista, un enlace) se conserva el
    // catálogo de la pantalla: es la biblioteca del usuario, no un mueble del mapa.
    // Una fórmula que el dato o la selección pintan y que el catálogo no trae se
    // añade, para que se pueda abrir y editar.
    {
      const base = Array.isArray(p.formulas) ? sanearFormulas(p.formulas) : (s.formulas ?? []);
      const enUso = [patch.dato ?? s.dato, ...(patch.datosSeleccion ?? s.datosSeleccion ?? [])]
        .map((d) => (d?.metrica?.kind === "formula" ? d.metrica.formula : null))
        .filter((f): f is Formula => f !== null && !base.some((x) => x.id === f.id));
      const unicas = enUso.filter((f, i) => enUso.findIndex((x) => x.id === f.id) === i);
      if (Array.isArray(p.formulas) || unicas.length > 0) {
        patch.formulas = [...base, ...unicas].slice(0, MAX_FORMULAS);
      }
    }

    // ── Simulaciones (reemplazo en bloque, ids conservados) ───────────────
    // Lo de cada dominio lo sanea su dominio; el de uno apagado no se lee.
    if (Array.isArray(p.simulaciones)) {
      const operaciones = catalogo().operacionesEscenario();
      const sims = p.simulaciones
        .map((r) => sanearVersion(r, operaciones))
        .filter((x): x is VersionEscenario => x !== null);
      patch.simVersions = sims;
      patch.activeVersionId = sims.some((sv) => sv.id === p.activeVersionId)
        ? (p.activeVersionId as VersionId)
        : "real";
      patch.activeGlobalVersionId = sims.some((sv) => sv.id === p.activeGlobalVersionId)
        ? (p.activeGlobalVersionId as string)
        : null;
    }

    if (v && typeof v === "object") {
      const sims = patch.simVersions ?? s.simVersions;
      // «real» no es una simulación guardada pero SÍ es una B válida (comparar la
      // simulación activa contra el dato real): sin admitirla aquí, esa comparación se
      // perdía al cargar el escenario que la guardaba.
      patch.comparacion = sanearComparacion(
        comparacionCruda,
        (id) => id === "real" || sims.some((sv) => sv.id === id),
      );
      comparacionCruda = null;
    }

    set(patch);
    return true;
  },
});
