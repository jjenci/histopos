"use client";

import { useCallback, useMemo, useState } from "react";
import { useAppStore } from "@/lib/store";
import { useHistorico } from "@/lib/query/useHistorico";
import { asOfEfectivo } from "@/lib/core/asOf";
import { tieneInterpretacion } from "@/lib/core/cartografia";
import { useCartografia } from "@/lib/query/useCartografias";
import { useFronterasHist } from "@/lib/query/useFronterasHist";
import { textoAnio } from "@/lib/core/historico";
import { useInspectorVista } from "@/lib/hooks/useInspectorVista";
import type { PintadoGrupo } from "@/lib/store/selectors";
import {
  grupoQuePinta,
  pintarPorGrupo,
  resolverAmbitoDefectoConNivel,
  resolverFocoInspector,
  selectGroupAggregate,
  selectGroupMembers,
} from "@/lib/store/selectors";
import {
  accionVerInferior,
  etiquetaDeHijas,
  focoInferioresDe,
  nivelAlEntrar,
  nivelAlVolver,
  ordenarInferiores,
} from "@/lib/core/inferiores";
import { useUbicacionDe, useUbicacionesInferiores } from "@/lib/query/useUbicacionesInferiores";
import ListaUbicaciones from "@/components/panels/ListaUbicaciones";
import { useRepartoGrupo } from "@/lib/store/useRepartoGrupo";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useVersionesResueltas } from "@/lib/query/useVersionesResueltas";
import { colorDelDato, useDatoActivo } from "@/lib/query/useDatoActivo";
import { useFuentesNombradas } from "@/lib/query/useFuentesNombradas";
import { fuentesDeItem, patronDe } from "@/lib/core/fuentes";
import { textoAlternativa } from "@/lib/core/tooltip";
import { esBloqueado } from "@/lib/core/procedencia";
import { pasoEnRampa, puestoDe } from "@/lib/core/franjaCifra";
import { colorDePaso, pasosDeClases, rampaDeColor } from "@/lib/map/rampas";
import { useTokensMapa } from "@/lib/map/useTokensMapa";
import { useComparacionResuelta } from "@/lib/map/comparacionActiva";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { etiquetaCatalogo, etiquetaUnidad } from "@/lib/i18n/catalogo";
import { formatearFijo, formatearNumero, formatearPorcentaje } from "@/lib/i18n/formato";
import type { Locale } from "@/lib/i18n";
import { listaNiveles, textoDeConflictos, useIndicadoresPintados } from "@/components/panels/pintadoDatos";
import type { FranjaCifraProps } from "@/components/panels/inspector/FranjaCifra";
import { useColumnasLista } from "@/lib/hooks/useColumnasLista";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { etiquetaDeNivel } from "@/lib/core/hierarchy";
import { CARTOGRAFIA_ELECTORAL } from "@/lib/dominios/electoral/cartografia";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";
import { useNombreDeAmbito, useNombreDeMiembro } from "@/lib/query/useReasignacion";
import { codigoDeFila, rutaDeUbicacion } from "@/lib/core/identidadUbicacion";
import { nivelDeFeature, padresDeclaradosDeFeature } from "@/lib/core/menuUbicacion";
import { notasReasignacion as notasDeReasignacion } from "@/lib/core/reasignacion";
import { useUnidadesDeLaRaiz } from "@/lib/query/territorio/useUnidadesDeLaRaiz";
import { enLaRamaDeLaRaiz, nivelBaseDeLaRaiz, nivelesDeLaRama } from "@/lib/core/raiz";
import { enMinuscula, etiquetaCuradaPlural, unidadConArticulo } from "@/lib/core/unidadDeNivel";
import { agregarEnSusPadres } from "@/lib/core/padres";
import {
  codigoOficial,
  esFusion,
  fusionCode,
} from "@/lib/core/ambito";
import type { Miembro } from "@/lib/types";
import { fusionarUbicaciones, miembrosDeFusion } from "@/lib/core/fusion";
import { origenDeCampo as origenDeCampoPuro, origenEnCadena, rotuloDeOrigen } from "@/lib/core/origen";
import { BadgeProcedencia } from "@/components/procedencia/BadgeProcedencia";
import type { ProcedenciaProps } from "@/components/procedencia/LinajePopover";
import { metricLabel, getDescriptor, reglaDeAgregacion, escalaDe } from "@/lib/core/metrics";
import { nombreMetrica } from "@/lib/core/nombreMetrica";
import { useTrazaFormula } from "@/lib/query/useTrazaFormula";
import TrazaFormula from "@/components/procedencia/TrazaFormula";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { aggregateNacional } from "@/lib/query/aggregateNacional";
import { metricasDeItems, RELACION_INFERIORES } from "@/lib/core/inspectorFields";
import { dominioDeMedida } from "@/lib/core/dominioActivo";
import {
  camposDelCatalogo,
  claveCampo,
  claveIndicador,
  codigoIndicador,
  formulaDe,
  metricaDeClave,
  RELACIONES,
  relacionesDe,
  tieneRelacion,
} from "@/lib/core/relaciones";
import type { CampoKey, Conflicto } from "@/lib/core/relaciones";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { puedeDerivar } from "@/lib/core/licencias";
import InspectorView, { ChipFijado } from "@/components/panels/inspector/InspectorView";
import FuenteCircunscripcion from "@/components/panels/inspector/FuenteCircunscripcion";
import InspectorSelector from "@/components/panels/inspector/InspectorSelector";
import { ORIGEN_DOT } from "@/components/ui/CeldaEditable";
import { Aviso } from "@/components/ui/Aviso";
import { celdaDe, celdasDeFila, claveDeRanura, ranuraDeClave, tieneValores, type Fila } from "@/lib/core/fila";
import { conAgregadoDeFondo } from "@/lib/core/agregado";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { REGISTRO } from "@/lib/dominios/registro";
import type { ContextoInspector } from "@/lib/dominios/tipos";
import { partidosDeVista } from "@/lib/dominios/electoral/vista";
import type { Origen } from "@/lib/core/types";
import { esBDeDominio } from "@/lib/core/compare";
import type { Nivel, QueryMetric } from "@/lib/store/types";
import { useMiembrosExternos } from "@/lib/query/useMiembrosExternos";
import { filasDeFuera, useMiembrosDeFuera } from "@/lib/query/territorio/miembrosDeFuera";

/** Sin filas de la base (identidad estable). */
const SIN_FILAS: readonly Fila[] = [];

/** Formato compacto del valor de una métrica (campos de la vista). */
function fmtvalor(m: Parameters<typeof metricLabel>[0], v: number | string | null, locale: Locale): string {
  if (v === null) return "—";
  if (typeof v === "string") return v;
  const tipo = getDescriptor(m).tipo;
  if (tipo === "porcentaje") return formatearPorcentaje(v, locale);
  return formatearNumero(v, undefined, locale);
}

/**
 * La cifra principal partida en número y unidad (§4.3: la unidad va aparte, apagada y tras
 * un espacio fino). El «%» de un porcentaje es su unidad; la de un indicador, la del catálogo.
 */
function cifraDe(
  m: Parameters<typeof metricLabel>[0],
  v: number | string,
  unidadCatalogo: string | null,
  locale: Locale,
): { valor: string; unidad: string | null } {
  if (typeof v === "string") return { valor: v, unidad: null };
  if (getDescriptor(m).tipo === "porcentaje") return { valor: formatearFijo(v * 100, 1, locale), unidad: "%" };
  return {
    valor: formatearNumero(v, undefined, locale),
    unidad: unidadCatalogo ? etiquetaUnidad(unidadCatalogo, locale) : unidadCatalogo,
  };
}

/** Cuántos pasos lleva la mini-rampa del puesto (los de cinco clases, §4.2). */
const PASOS_MINI_RAMPA = pasosDeClases(5);

/**
 * Panel inspector autónomo: gestiona su propio foco (hover → selección → drill) y pinta
 * la SELECCIÓN de campos y relaciones que el usuario haya compuesto (presets y tipos en
 * `lib/core/inspectorFields.ts`; edición en `InspectorSelector`). Cuando la versión activa
 * no es "real", muestra los datos simulados de esa versión (swing + ediciones + reparto)
 * a nivel provincia.
 *
 * Lo que es de un dominio lo aportan los dominios encendidos (`INTERFAZ`) y aquí solo se
 * compone: sus secciones (las pinta `InspectorView` con el contexto del foco), lo que enseñan
 * siempre encima de los campos (`fichas`), sus notas sobre la fila, las columnas de las listas
 * de ubicaciones y por qué un campo suyo no se edita en esta ubicación (`Dominio.bloqueoEdicion`).
 */
export default function InspectorPanel() {
  const t = useT();
  const locale = useLocale();
  const hoveredCodigo = useAppStore((s) => s.hoveredCodigo);
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const nivel = useAppStore((s) => s.nivel);
  const drillPath = useAppStore((s) => s.drillPath);
  const modoLibre = useAppStore((s) => s.modoLibre);
  const gruposVisibles = useAppStore((s) => s.gruposVisibles);
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  const selectionGroups = useAppStore((s) => s.selectionGroups);
  const drillUp = useAppStore((s) => s.drillUp);
  const drillDown = useAppStore((s) => s.drillDown);
  const verNivel = useAppStore((s) => s.verNivel);
  const select = useAppStore((s) => s.select);
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  // Las columnas que el dominio que se mira añade a los desgloses (mirando una elección, la
  // participación de cada ubicación).
  const columnasLista = useColumnasLista();
  // La selección efectiva del Inspector sigue al dominio del dato activo mientras el
  // usuario no la fije ni la edite (ver `useInspectorVista`).
  const { items: inspectorItems } = useInspectorVista();
  const removeInspectorItem = useAppStore((s) => s.removeInspectorItem);
  const inspectorFocoGrupoId = useAppStore((s) => s.inspectorFocoGrupoId);
  const setInspectorFocoGrupo = useAppStore((s) => s.setInspectorFocoGrupo);
  // Escenario activo y cadena completa: punto único (incluye el global como raíz).
  const { activeVersion, versionsById } = useVersionesResueltas();

  // `items` y las filas de la base de composición (`filasNivel`, fase 3, C6b; antes
  // `scenProvAjustado`) ya vienen resueltos bajo el escenario activo (punto único
  // useTerritoryData; las de la base, por el resolvedor del módulo electoral mirando una
  // elección), así que el foco —hover/selección, provincia del drill o agregado de España—
  // refleja la simulación sin recalcular nada aquí. Llevan el delta del dato observado de las
  // reasignaciones, así el Inspector suma la CCAA/nación igual que el mapa.
  const territorio = useTerritoryData();
  const { itemsBase, filasNivel, geom: geomMapa } = territorio;
  // Los partidos de la elección (el color de una coropleta por partido), de la extensión
  // electoral de la vista.
  const partidos = partidosDeVista(territorio);
  const { hierarchy, afectados } = useHierarchy();
  // La base de composición de la raíz (las provincias de España, por la jerarquía: `nivelBaseDeLaRaiz`)
  // y sus filas, si la vista las tiene. Con ellas se compone la raíz por defecto y el ámbito del drill.
  const nivelBase = nivelBaseDeLaRaiz(hierarchy);
  const filasBaseVista = nivelBase ? filasNivel(nivelBase) : SIN_FILAS;
  // La raíz es la ubicación por defecto en los niveles de su rama (las comunidades y lo de debajo):
  // por la jerarquía, no por el nombre del nivel (NIV-69). En el mapa mundial (los países, las
  // subregiones) y en las divisiones de otro país no hay una «de por defecto».
  const conRaizPorDefecto = enLaRamaDeLaRaiz(nivel, hierarchy);
  // Las comunidades (el primer nivel bajo la raíz) y su nombre, de `/api/ubicaciones` de la raíz; su
  // pertenencia, de las aristas efectivas (fase 3, C5b: ya no hay `/api/ccaa`).
  const { nivel: nivelBajoRaiz, nombreDe: nombreBajoRaiz } = useUnidadesDeLaRaiz();
  const nombreDeMiembro = useNombreDeMiembro();
  const { indicadores: catalogo } = useIndicadoresPintados();
  const eleccionId = useEleccionVista();
  const fusiones = useAppStore((s) => s.fusiones);
  const fusionesVisibles = useAppStore((s) => s.fusionesVisibles);

  // Se cargan los indicadores que pide la VISTA (los campos elegidos) además del de la
  // fuente activa, y se ENRIQUECEN los items ANTES de agregar, de modo que los agregados
  // (España, CCAA, grupo) lleven el indicador agregado según su regla —extensivos suman,
  // intensivos media ponderada por población (`agregar()`)—. Enriquecer el agregado ya
  // construido no sirve: el de un grupo o un ámbito lleva una `clave` sintética, que no está en
  // el mapa por ubicación; y el de la raíz, desde la fase 3 (C9a), su clave, con la que enriquecerlo
  // tomaría el dato PROPIO de la raíz (el de su nivel) en vez de componerlo de la base.
  // Los miembros de todos los grupos y los pasos del camino de drill: las unidades sueltas que el
  // Inspector nombra aparte si viven fuera de lo que la vista carga (`useMiembrosExternos`, abajo: dos
  // municipios de un grupo mientras se miran provincias, el municipio cuyas secciones se ven). Su DATO
  // viene del punto único desde la fase 4 (D6b): entran en la petición del nivel de la vista como
  // ubicaciones sueltas (`useMiembrosDeFuera`) y aquí se les pega con `enriquecerFuera`, como en el
  // mapa, la Tabla y la exportación (antes, el nivel entero de cada uno, `useDatoEnNiveles`).
  const miembrosDeGrupos = useMemo(
    () => selectionGroups.flatMap((g) => g.miembros),
    [selectionGroups],
  );
  const unidadesSueltas = useMemo<Miembro[]>(
    () => [...miembrosDeGrupos, ...drillPath.map((d) => ({ nivel: d.nivel, codigo: d.codigo }))],
    [miembrosDeGrupos, drillPath],
  );

  const metricasVista = useMemo(() => metricasDeItems(inspectorItems), [inspectorItems]);
  const autocompletarInsp = useAppStore((s) => s.autocompletar);
  const {
    metrica: fuenteMetrica,
    reqs: reqIndicadores,
    enriquecer: enriquecerNivel,
    enriquecerPiezas: enriquecerBase,
    enriquecerFuera,
    periodoDe,
    periodoByCodigo: periodoDatoActivo,
    fuenteResueltaByCodigo,
    loading: cargandoDato,
    periodoActivo,
  } = useDatoActivo({
    extra: metricasVista,
    relacionados: true,
    // Los agregados (España por defecto, el ámbito del drill, una CCAA, los grupos) se construyen
    // sobre las filas de la BASE, que solo traen el indicador si se pide a su nivel (`nivelPiezas`,
    // el de la base por la jerarquía: fase 3, C6b; antes `conNivelProvincia`, con el nivel escrito).
    // Donde no hay raíz por defecto (el mapa mundial, las divisiones de otro país) no se pide salvo
    // que un grupo tenga miembros de la base. Es autocompletado de abajo a arriba, así que lo
    // gobierna el mismo interruptor que el resto.
    nivelPiezas:
      autocompletarInsp && (conRaizPorDefecto || miembrosDeGrupos.some((m) => m.nivel === nivelBase)) ? nivelBase : null,
  });
  const filasBase = useMemo(
    () => enriquecerBase(filasBaseVista),
    [filasBaseVista, enriquecerBase],
  );
  // Una CCAA no tiene dato propio de la mayoría de indicadores (la BD los publica por
  // provincia): se agrega desde sus provincias ya enriquecidas, con la regla de cada
  // indicador (extensivos suman, intensivos media ponderada), por la jerarquía efectiva (el
  // adaptador de la base provincial del módulo electoral, fase 3, C5b). El dato DIRECTO de la
  // CCAA —si el indicador se publica a ese nivel, como la tasa de paro EPA— manda sobre él.
  const indPorCCAA = useMemo(
    () =>
      nivelBajoRaiz !== null && nivel === nivelBajoRaiz
        ? agregarEnSusPadres(filasBase, hierarchy, { nivelPadre: nivelBajoRaiz, nombreDe: nombreBajoRaiz })
        : null,
    [nivel, nivelBajoRaiz, filasBase, hierarchy, nombreBajoRaiz],
  );
  // Se parte de los items SIN fusionar, se enriquecen con los campos que pide ESTA vista
  // y sólo DESPUÉS se fusiona — la misma secuencia que `useAmbitoSlice` para
  // Tabla/Series/Dispersión, y la misma función pura, no una segunda implementación.
  // `useTerritoryData` fusiona con el dato activo a secas, así que su `items` trae la
  // ficha de la fusión congelada en ese único campo: `FUS:` no casa con ningún
  // `clave` de la BD (a propósito), de modo que la pasada posterior de
  // `enriquecerConIndicadores` no le añade nada y cambiar de campo no movía la cifra.
  // Los items del nivel, sin fusionar y ya enriquecidos. Se memoiza aparte porque lo
  // comparten la composición de abajo y el desglose de una fusión en sus miembros.
  const baseEnriquecida = useMemo(
    () => enriquecerNivel(itemsBase),
    [itemsBase, enriquecerNivel],
  );
  const items = useMemo(() => {
    const base = baseEnriquecida;
    const conCCAA = !indPorCCAA
      ? base
      : base.map((it) => {
          const ccaa = indPorCCAA.get(it.clave);
          if (!ccaa || !tieneValores(ccaa)) return it;
          // El dato propio de la CCAA (y su marca de observado) pisa al agregado.
          return conAgregadoDeFondo(it, ccaa);
        });
    if (!fusionesVisibles || fusiones.length === 0) return conCCAA;
    // Sin geometría: el Inspector no pinta, y componer el polígono aquí sería trabajo tirado.
    return fusionarUbicaciones({ features: [], items: conCCAA }, fusiones).items;
  }, [baseEnriquecida, indPorCCAA, fusiones, fusionesVisibles]);

  // Las unidades sueltas que viven FUERA del nivel activo (dos municipios mientras se miran
  // provincias, el municipio cuyas secciones se ven): su identidad (o sus resultados, mirando una
  // elección) de `useMiembrosExternos`; su dato, de la misma petición del nivel de la vista (D6b).
  const externos = useMiembrosExternos(unidadesSueltas);
  const externosPorNivel = useMemo(
    () => new Map([...externos.porNivel].map(([n, filas]) => [n, enriquecerFuera(filas)] as const)),
    [externos.porNivel, enriquecerFuera],
  );
  // Los miembros de otro nivel que `useMiembrosExternos` no nombra (los de un nivel que no se pide por
  // padre: una provincia en un grupo mientras se miran comunidades), con su dato y su nombre.
  const { miembros: deFuera } = useMiembrosDeFuera();
  // También mientras su identidad viaja: el municipio cuyas secciones se ven tiene su fila (y su dato)
  // desde que llega la petición de la vista, y el ámbito no cae entretanto en su provincia (que pediría
  // el desglose de los municipios: el nivel entero).
  // Solo con un dato que pinta una coropleta (el que viene en esa petición): con lo que pinta una lente
  // (el resultado electoral) sus filas son las de sus resultados, como siempre.
  const restoPorNivel = useMemo(() => {
    const out = new Map<string, Fila[]>();
    if (!fuenteMetrica) return out;
    const ya = new Set([...externosPorNivel.values()].flat().map((f) => f.clave));
    deFuera.forEach((m) => {
      if (ya.has(m.codigo)) return;
      const [fila] = enriquecerFuera(filasDeFuera([m], nombreDeMiembro));
      out.set(m.nivel, [...(out.get(m.nivel) ?? []), fila!]);
    });
    return out;
  }, [fuenteMetrica, externosPorNivel, deFuera, enriquecerFuera, nombreDeMiembro]);
  const externosEnriquecidos = useMemo(
    () => [...[...externosPorNivel.values()].flat(), ...[...restoPorNivel.values()].flat()],
    [externosPorNivel, restoPorNivel],
  );
  // Sus nombres, para la ruta de la cabecera: el municipio de una sección no lo nombra nadie más.
  const nombreDeAmbitoVisto = useNombreDeAmbito();
  const nombreDeAmbito = useCallback(
    (m: { nivel: string; codigo: string } | null) => {
      const visto = nombreDeAmbitoVisto(m);
      if (visto || !m) return visto;
      const codigo = codigoOficial(m.codigo).trim();
      return externosPorNivel.get(m.nivel)?.find((f) => codigoOficial(f.clave).trim() === codigo)?.nombre ?? null;
    },
    [nombreDeAmbitoVisto, externosPorNivel],
  );

  // Base sobre la que agrega un grupo: nivel activo + la base de composición (si la vista la tiene) +
  // los niveles de sus miembros que no estén en ninguno de los dos, de modo que un
  // grupo resuelve por el nivel de sus territorios sin quedarse sin datos al cambiar de
  // nivel. El nivel activo gana ante colisión de código.
  const baseAgrupable = useMemo<Fila[]>(() => {
    const porCodigo = new Map<string, Fila>();
    for (const it of externosEnriquecidos) porCodigo.set(it.clave, it);
    for (const it of filasBase) porCodigo.set(it.clave, it);
    for (const it of items) porCodigo.set(it.clave, it);
    return [...porCodigo.values()];
  }, [items, filasBase, externosEnriquecidos]);

  // ── Foco: qué ubicación (o grupo) se está inspeccionando ───────────────────
  //
  // Un grupo es una SELECCIÓN DE UBICACIONES y se inspecciona como una más: su ficha
  // es la de su agregado. El usuario lo FIJA desde la pestaña Grupos (clic en el chip)
  // y, mientras dure, ni el hover ni la selección del mapa lo pisan — antes el grupo
  // era el último recurso y cualquier hover lo tapaba, así que sus datos no había
  // manera de verlos. El modo de reparto (suma / distrito único) es el mismo que
  // muestra la pestaña Grupos, resuelto en un solo sitio.
  const repartoGrupo = useRepartoGrupo();

  const grupoEnfocado = useMemo(
    () => selectionGroups.find((g) => g.id === inspectorFocoGrupoId) ?? null,
    [selectionGroups, inspectorFocoGrupoId],
  );

  const grupoFijado = useMemo<Fila | null>(
    () =>
      grupoEnfocado
        ? selectGroupAggregate(baseAgrupable, grupoEnfocado, repartoGrupo, { hierarchy, nivel })
        : null,
    [grupoEnfocado, baseAgrupable, repartoGrupo, hierarchy, nivel],
  );

  // Grupo implícito: solo en MODO LIBRE, donde el mapa no enseña más que los grupos y
  // caer al agregado de la raíz mentiría sobre lo que se está viendo. (Ya no basta con
  // que haya un grupo activo: `activeGroupId` es el destino del Ctrl+clic derecho, y
  // usarlo aquí hacía que el primer territorio añadido secuestrara el Inspector.)
  const grupoImplicito = useMemo<PintadoGrupo | null>(() => {
    if (!modoLibre || grupoEnfocado) return null;
    const activo = selectionGroups.find((g) => g.id === activeGroupId);
    const grupo =
      activo && activo.miembros.length > 0
        ? activo
        : selectionGroups.find((g) => g.miembros.length > 0);
    if (!grupo) return null;
    const agregado = selectGroupAggregate(baseAgrupable, grupo, repartoGrupo, { hierarchy, nivel });
    return agregado ? { grupo, agregado } : null;
  }, [modoLibre, grupoEnfocado, activeGroupId, selectionGroups, baseAgrupable, repartoGrupo, hierarchy, nivel]);

  // ── El grupo que ya pinta la ubicación enfocada (criterio: clicar un miembro de un
  // grupo enseña la ficha del grupo) ────────────────────────────────────────────
  //
  // Es EL MISMO cálculo que colorea el mapa (`pintarPorGrupo`, la misma función pura
  // sobre los mismos grupos), de modo que la promoción del foco no puede decir que se
  // está viendo un grupo donde el mapa pinta la ubicación por su propio valor. Sólo
  // cuenta cuando los grupos están visibles: ocultos, el mapa vuelve a pintar cada
  // ubicación con su dato y la ficha tiene que acompañarlo.
  const pintadoPorGrupo = useMemo(
    () =>
      gruposVisibles && selectionGroups.length > 0
        ? pintarPorGrupo(baseAgrupable, selectionGroups, {
            reparto: repartoGrupo,
            fallback: { hierarchy, nivel },
          })
        : null,
    [gruposVisibles, selectionGroups, baseAgrupable, repartoGrupo, hierarchy, nivel],
  );

  // Territorio concreto bajo el cursor/selección.
  const codigoFoco = hoveredCodigo ?? selectedCodigo;
  const hoverSelFocus = useMemo<Fila | null>(
    () => (codigoFoco ? (items.find((it) => it.clave === codigoFoco) ?? null) : null),
    [codigoFoco, items],
  );

  /**
   * El año en el que la ubicación enfocada NO EXISTÍA, o `null`.
   *
   * Se pronuncia solo en el mapa histórico y solo cuando hay un código enfocado que no
   * está entre las ubicaciones del año: fuera de ahí, una ausencia es una ausencia y no
   * hay nada que explicar.
   */
  const { activo: historicoActivo, cobertura: coberturaHist, anioActivo: anioHist } = useHistorico();
  const historicoAusente =
    historicoActivo && codigoFoco && !hoverSelFocus ? (coberturaHist?.anio ?? anioHist) : null;
  // Con una interpretación el mapa no es de «lo que existía», sino de lo que ESA fuente dice:
  // las unidades son suyas, y un código de otra fuente no estará aunque el sitio existiera.
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const asOf = useAppStore((s) => s.asOf);
  // La vista de los países del mapa mundial: el nivel de la raíz de la jerarquía (un país más).
  const enNivelDePaises = hierarchy.raiz !== null && nivel === hierarchy.raiz.nivel;
  // La cartografía de la vista, por sus capacidades: con fecha y con interpretación propia.
  const cartografiaVista = useCartografia(fuenteFronteras);
  const interpretacionActiva = enNivelDePaises && cartografiaVista?.conFecha === true && tieneInterpretacion(cartografiaVista);
  const { principal: fuenteHistActiva } = useFronterasHist();

  const grupoDeUbicacion = useMemo(
    () => grupoQuePinta(codigoFoco, pintadoPorGrupo),
    [codigoFoco, pintadoPorGrupo],
  );

  // Ubicación por defecto del nivel de ubicación MAYOR que se está observando: el
  // ancestro del drill (la CCAA en la que se ha entrado, la provincia cuyos municipios se
  // ven…). Antes solo se contemplaba la provincia (`fetchScope`), así que entrar en una
  // CCAA y mirar sus provincias enseñaba el agregado de España, no el de la comunidad. Se
  // prueba de dentro a fuera y se agrega DESDE ABAJO cuando no hay dato directo (una CCAA
  // no tiene fila propia: es la suma de sus provincias); si un ancestro no resuelve —las
  // secciones no cuelgan de aristas, luego el municipio no agrega— se cae al siguiente.
  // El lookup es POR NIVEL a propósito: los códigos de niveles distintos pueden coincidir
  // (antes de la fase 3, C5a, la CCAA «09», Cataluña, y la provincia «09», Burgos; hoy la
  // comunidad va por su clave `id:N`). Cada item se indexa bajo su propio nivel y por su
  // código OFICIAL (los agregados llegan como `AGG:<nivel>:<codigo>`).
  // El nombre de un ámbito sin fila propia que se agrega desde abajo: la comunidad, por el de
  // `/api/ubicaciones` de la raíz (C5b); el resto (una subregión M49 por su clave, fase 3, C4), por el
  // buscador de nombres (`nombreDeAmbito`, arriba).
  // Un paso del drill de un nivel que la vista no carga (el municipio cuyas secciones se ven) tiene
  // su fila entre las sueltas (`externosPorNivel`, fase 3, C12b): es él, y no su provincia, el ámbito.
  const ambitoConNivel = useMemo<{ item: Fila; nivel: string } | null>(() => {
    const porNivel = new Map<string, Map<string, Fila>>();
    const indexar = (nivelItems: string, lista: readonly Fila[]) => {
      const m = porNivel.get(nivelItems) ?? new Map<string, Fila>();
      for (const it of lista) m.set(codigoOficial(it.clave), it);
      porNivel.set(nivelItems, m);
    };
    if (nivelBase) indexar(nivelBase, filasBase);
    for (const [n, filas] of restoPorNivel) if (n !== nivel && n !== nivelBase) indexar(n, filas);
    for (const [n, filas] of externosPorNivel) if (n !== nivel && n !== nivelBase) indexar(n, filas);
    indexar(nivel, items);
    const lookup = (n: string, codigo: string): Fila | undefined => porNivel.get(n)?.get(codigo);
    return resolverAmbitoDefectoConNivel({ drillPath }, hierarchy, lookup, (n, codigo) =>
      (n === nivelBajoRaiz ? nombreBajoRaiz(codigo) : undefined) ?? nombreDeAmbito({ nivel: n, codigo }) ?? undefined,
    );
  }, [items, nivel, nivelBase, filasBase, externosPorNivel, restoPorNivel, nivelBajoRaiz, nombreBajoRaiz, drillPath, hierarchy, nombreDeAmbito]);
  // Un ámbito que se agrega desde abajo no trae su código para mostrar (el M49 de una subregión, el
  // INE de una comunidad): el de su `/api/ubicaciones` (la consulta con que el cargador la nombra).
  const refAmbitoSinCodigo =
    ambitoConNivel && !ambitoConNivel.item.codigoMostrar
      ? { nivel: ambitoConNivel.nivel, codigo: codigoOficial(ambitoConNivel.item.clave) }
      : null;
  const ubicacionAmbito = useUbicacionDe(refAmbitoSinCodigo);
  const ambitoFoco = useMemo(() => {
    const it = ambitoConNivel?.item ?? null;
    const a = ubicacionAmbito.data?.ambito;
    return it && !it.codigoMostrar && a?.codigo && a.esquema ? { ...it, codigoMostrar: { esquema: a.esquema, codigo: a.codigo } } : it;
  }, [ambitoConNivel, ubicacionAmbito.data]);

  const { item: focus, fuente: focoFuente, grupo: grupoDelFoco } = useMemo(() => {
    // Un grupo fijado que aún no tiene ubicaciones (o cuyas ubicaciones no tienen datos
    // en el nivel activo) SE QUEDA con el panel y explica por qué está vacío: caer a la
    // ubicación bajo el cursor con el «× soltar» puesto confundiría sobre qué se ve.
    if (grupoEnfocado && !grupoFijado)
      return { item: null, fuente: "grupo" as const, grupo: grupoEnfocado };
    const r = resolverFocoInspector({
        grupoFijado,
        grupoDeUbicacion: grupoDeUbicacion?.agregado ?? null,
        ubicacion: hoverSelFocus,
        grupoImplicito: grupoImplicito?.agregado ?? null,
        ambito: ambitoFoco,
        // Sin hover/selección, el agregado de la raíz (reparto total, votos y
        // participación; compuesto de la base) por defecto en los niveles de su rama (CCAA,
        // provincia, municipio o sección); en el mapa mundial, donde hay muchos países, y en
        // las divisiones de otro país se pide un clic explícito. El nombre viene de la
        // jerarquía (data-driven), no de un literal "España".
        raiz: conRaizPorDefecto ? aggregateNacional(filasBase, hierarchy.raiz, locale) : null,
      });
    // Cuál de los tres grupos ha ganado, si ha ganado alguno: es lo que identifica la
    // ficha (su color, su cuenta de miembros y su lista) mientras el foco dure.
    const grupo =
      r.fuente !== "grupo"
        ? null
        : r.item === grupoFijado
          ? grupoEnfocado
          : r.item === grupoDeUbicacion?.agregado
            ? (grupoDeUbicacion?.grupo ?? null)
            : (grupoImplicito?.grupo ?? null);
    return { ...r, grupo };
  }, [
    grupoEnfocado,
    grupoFijado,
    grupoDeUbicacion,
    hoverSelFocus,
    grupoImplicito,
    ambitoFoco,
    filasBase,
    conRaizPorDefecto,
    hierarchy.raiz,
    locale,
  ]);

  // Los miembros del grupo enfocado, sea cual sea la vía por la que llegó al foco.
  const miembrosGrupo = useMemo(
    () =>
      grupoDelFoco ? selectGroupMembers(baseAgrupable, grupoDelFoco, { hierarchy, nivel }, locale) : [],
    [grupoDelFoco, baseAgrupable, hierarchy, nivel, locale],
  );

  // Cuando el foco es un grupo, el drill/volver territorial no aplica (no es una unidad
  // de la jerarquía oficial) y tampoco la edición.
  const isGroupFocus = focoFuente === "grupo";

  // Una ubicación FUSIONADA llega por la rama normal («ubicacion»): está en `items` con
  // su propio código, así que el hover y el clic del mapa la enfocan sin que la
  // precedencia del Inspector tenga que saber nada de ella. Lo único propio es que no
  // se drillea (no es una unidad de la jerarquía), no se edita (su valor es
  // reconstruido) y su desglose son sus MIEMBROS, no sus hijas.
  const borrarFusion = useAppStore((s) => s.borrarFusion);
  const fusionEnfocada = useMemo(
    () =>
      focus && esFusion(focus.clave)
        ? (fusiones.find((f) => fusionCode(f.id) === focus.clave) ?? null)
        : null,
    [focus, fusiones],
  );
  const isFusionFocus = fusionEnfocada !== null;
  // Los miembros se resuelven sobre los items SIN fusionar: ya no están en `items`.
  const miembrosFusion = useMemo(
    () => (fusionEnfocada ? miembrosDeFusion(fusionEnfocada, baseEnriquecida) : []),
    [fusionEnfocada, baseEnriquecida],
  );

  // ── Cabecera: dónde está la ubicación y de qué nivel es (§6.4) ──────────────
  //
  // El nivel de la unidad enfocada no es siempre el de la vista: el ámbito es el del
  // drill, la raíz es el país, y con niveles mixtos una feature dice el suyo en sus
  // propiedades (`nivelDeFeature`, lo mismo que rotula el menú del mapa). De él salen la
  // ruta y el esquema del código; un grupo o una fusión no tienen ni una cosa ni otra.
  // Indexadas una vez por geometría: el foco cambia con cada hover.
  const propsPorCodigo = useMemo(
    () => new Map((geomMapa?.features ?? []).map((f) => [f.properties.clave, f.properties] as const)),
    [geomMapa],
  );
  const cabecera = useMemo(() => {
    if (!focus || isGroupFocus || fusionEnfocada) return { nivel: null, ruta: null };
    const codigo = focus.clave;
    const props = focoFuente === "ubicacion" ? (propsPorCodigo.get(codigo) ?? null) : null;
    const nivelUnidad =
      focoFuente === "raiz"
        ? (hierarchy.raiz?.nivel ?? null)
        : focoFuente === "ambito"
          ? (ambitoConNivel?.nivel ?? null)
          : nivelDeFeature(codigo, props, nivel, hierarchy);
    const ruta = rutaDeUbicacion({
      codigo,
      nivel: nivelUnidad,
      hierarchy,
      nombreDe: nombreDeAmbito,
      padresDeclarados:
        focoFuente === "raiz"
          ? undefined
          : padresDeclaradosDeFeature(codigo, nivelUnidad, props, hierarchy, drillPath),
    });
    return { nivel: nivelUnidad, ruta };
  }, [focus, isGroupFocus, fusionEnfocada, focoFuente, propsPorCodigo, hierarchy, ambitoConNivel, nivel, nombreDeAmbito, drillPath]);

  // Los Bloques ya NO son una lente: se aplican como transformación global (fusión de
  // partidos), así que el foco (la base/agregados) ya viene fusionado y el
  // inspector muestra los bloques sin tratamiento especial.
  const displayFocus = focus;

  // Fuente activa = dato concreto (eje 2): valor de la métrica en el foco. Como el foco ya
  // viene de items enriquecidos (territorio) o de un agregado que SUMÓ el indicador (España/
  // CCAA/grupo), se lee directo. Mismo camino que el mapa → inspector y mapa muestran lo mismo.
  const fuenteValor = useMemo(
    () => (fuenteMetrica && focus ? getMetricValue(focus, fuenteMetrica) : null),
    [fuenteMetrica, focus],
  );

  // Una fórmula: la traza en el foco, con los valores y la fuente de cada operando.
  const trazar = useTrazaFormula(periodoDatoActivo, fuenteResueltaByCodigo);
  const trazaFoco = useMemo(
    () => (fuenteMetrica?.kind === "formula" && focus ? trazar(focus, fuenteMetrica.formula) : null),
    [fuenteMetrica, focus, trazar],
  );

  // Procedencia del valor de la fuente activa en el foco (para la franja superior).
  const fuenteProcedencia = useMemo(
    () =>
      fuenteMetrica?.kind === "indicador"
        ? ((focus && celdaDe(focus, claveDeRanura(claveEfectiva(fuenteMetrica.codigo, fuenteMetrica.dimensiones)))?.origen) ?? null)
        : null,
    [fuenteMetrica, focus],
  );

  // Con varias fuentes: cuál aportó el valor del foco y qué publican las demás, con la
  // misma Δ que la ficha del mapa (`textoAlternativa`).
  const fuentesNombradas = useFuentesNombradas();
  const fuentesFoco = useMemo(
    () =>
      fuenteMetrica?.kind === "indicador" && focus
        ? fuentesDeItem(focus, claveEfectiva(fuenteMetrica.codigo, fuenteMetrica.dimensiones), fuentesNombradas, locale)
        : {},
    [fuenteMetrica, focus, fuentesNombradas, locale],
  );
  // La trama de la fuente que sirvió el valor del foco: la misma que lo marca en el mapa y
  // en la Tabla. Un agregado de varias fuentes no lleva trama («varias fuentes»).
  const tramaFoco = useMemo(() => {
    if (fuenteMetrica?.kind !== "indicador" || !focus || fuentesNombradas.length < 2) return undefined;
    const id = celdaDe(focus, claveDeRanura(claveEfectiva(fuenteMetrica.codigo, fuenteMetrica.dimensiones)))?.fuente;
    const pos = fuentesNombradas.findIndex((f) => f.id === id);
    return pos >= 0 ? patronDe(pos) : undefined;
  }, [fuenteMetrica, focus, fuentesNombradas]);

  // ── Desglose por ubicaciones inferiores ────────────────────────────────────
  //
  // La ficha responde «cuánto vale este dato AQUÍ»; el desglose, «cómo se reparte por
  // debajo». Es el mismo gesto que la pestaña Grupos hace con los miembros de un grupo
  // —y por eso lo pinta la MISMA lista—, solo que aquí el conjunto de ubicaciones lo da
  // la jerarquía en vez de la selección del usuario. Un grupo no tiene inferiores: no
  // es una unidad de la jerarquía, y sus miembros ya se listan en su pestaña.
  const focoInferiores = useMemo(
    () =>
      focoInferioresDe({
        fuente: focoFuente,
        codigo: focus?.clave ?? null,
        nivelActivo: nivel,
        nivelAmbito: ambitoConNivel?.nivel ?? null,
        nivelRaiz: hierarchy.raiz?.nivel ?? null,
      }),
    [focoFuente, focus, nivel, ambitoConNivel, hierarchy.raiz],
  );
  // Lo que las reasignaciones del escenario le han hecho al foco: sin esta nota, la cifra
  // de La Rioja con Burgos dentro parecería la de la fuente. `focoInferiores` ya es el
  // (nivel, código) del foco y es null para grupos y fusiones, que no son unidades de la
  // jerarquía.
  const notasReasignacion = useMemo(
    () =>
      focoInferiores
        ? notasDeReasignacion(
            { nivel: focoInferiores.nivel, codigo: codigoOficial(focoInferiores.codigo) },
            afectados,
            nombreDeMiembro,
            locale,
          )
        : [],
    [focoInferiores, afectados, nombreDeMiembro, locale],
  );
  // Solo se pide (y se paga) si la vista incluye el bloque.
  const quiereInferiores = inspectorItems.some(
    (it) => it.tipo === "relacion" && it.relacion === RELACION_INFERIORES,
  );
  const inferiores = useUbicacionesInferiores(quiereInferiores ? focoInferiores : null);

  /** Clic en una ubicación inferior: pasar a inspeccionarla, entrando en su nivel. */
  const verInferior = useCallback(
    (codigo: string) => {
      if (!focoInferiores || !inferiores.nivelHijos) return;
      const accion = accionVerInferior({
        nivelActivo: nivel,
        nivelFoco: focoInferiores.nivel,
        nivelHijos: inferiores.nivelHijos,
        codigoFoco: focoInferiores.codigo,
      });
      if (accion.tipo === "entrar") drillDown(accion.codigo);
      else if (accion.tipo === "verNivel") verNivel(accion.nivel as Nivel);
      select(codigo);
    },
    [focoInferiores, inferiores.nivelHijos, nivel, drillDown, verNivel, select],
  );

  // ── Resolución de la selección de campos ───────────────────────────────────
  const catalogoPorCodigo = useMemo(() => new Map(catalogo.map((i) => [i.codigo, i])), [catalogo]);

  /** Etiqueta del campo; el indicador se nombra con el catálogo y su expresión (no "Indicador pib"). */
  const labelDe = useCallback(
    (m: QueryMetric): string =>
      m.kind === "indicador" && !catalogoPorCodigo.has(m.codigo) ? m.codigo : nombreMetrica(m, catalogo, locale),
    [catalogoPorCodigo, catalogo, locale],
  );

  // Pista del campo: unidad y niveles a los que se publica el dato. Explica el «—» de un
  // indicador que existe pero no cubre el nivel activo (p. ej. renta, solo municipal).
  const hintDe = useCallback(
    (m: QueryMetric): string | undefined => {
      // En un grupo, TODO campo es un agregado: la pista dice con qué regla se compuso
      // (los intensivos —per-cápita, tasas— no se suman, se promedian ponderando).
      const agg = isGroupFocus ? t("panelesDatos.inspector.pista.enGrupo", { regla: reglaDeAgregacion(m, locale) }) : null;
      if (m.kind !== "indicador") return agg ?? undefined;
      const ind = catalogoPorCodigo.get(m.codigo);
      if (!ind) return t("panelesDatos.inspector.pista.fueraDeCatalogo", { codigo: m.codigo });
      const niveles = [...new Set(ind.fuentes.flatMap((f) => f.niveles))];
      const partes = [ind.nombre];
      if (ind.unidad) partes.push(t("panelesDatos.inspector.pista.unidad", { unidad: etiquetaUnidad(ind.unidad, locale) }));
      // Solo los niveles con nombre declarado (los de la jerarquía cargada; D14): sin ninguno, sin pista.
      const nombrados = listaNiveles(niveles, locale, hierarchy);
      if (nombrados) partes.push(t("panelesDatos.inspector.pista.disponibleEn", { niveles: nombrados }));
      if (agg) partes.push(agg);
      return partes.join(" · ");
    },
    [catalogoPorCodigo, isGroupFocus, t, locale, hierarchy],
  );

  /** Procedencia TERRITORIAL del valor (observado / reconstruido de abajo a arriba / repartido). */
  const procedenciaTerritorialDe = useCallback(
    (m: QueryMetric) =>
      // Por clave EFECTIVA, como se guarda: con el código pelado, una expresión que no
      // es la de defecto (PIB per cápita) nunca encontraba su procedencia.
      m.kind === "indicador"
        ? ((focus && celdaDe(focus, claveDeRanura(claveEfectiva(m.codigo, m.dimensiones)))?.origen) ?? null)
        : null,
    [focus],
  );

  // El «≈ Reconstruido» y el «sin dato · licencia» ya no van pegados a la cifra: los
  // pone el `BadgeProcedencia` del campo (`procedenciaDe`), que además abre su ficha.
  const valorDe = useCallback(
    (m: QueryMetric) => {
      const v = focus ? getMetricValue(focus, m) : null;
      const unidad = m.kind === "indicador" ? catalogoPorCodigo.get(m.codigo)?.unidad : null;
      return (
        <>
          {fmtvalor(m, v, locale)}
          {v !== null && unidad && <span className="ml-1 text-fg-subtle">{etiquetaUnidad(unidad, locale)}</span>}
        </>
      );
    },
    [focus, catalogoPorCodigo, locale],
  );

  // ── Relaciones entre campos ────────────────────────────────────────────────
  // Se edita sobre la ubicación CONCRETA que el usuario señala (hover o selección): su
  // `clave` es el que llevan los overrides. Los agregados sintéticos (el de España
  // por defecto, el de un grupo) no son editables porque no son una ubicación de la BD.
  const setCampo = useAppStore((s) => s.setCampo);
  const toggleFijado = useAppStore((s) => s.toggleFijado);
  const [conflictos, setConflictos] = useState<Conflicto[]>([]);
  // Se edita la ubicación que se está VIENDO. Con un grupo fijado, el cursor puede
  // seguir sobre el mapa (`hoverSelFocus` no es nulo) mientras se pinta el agregado:
  // dar por editable esa ubicación escribiría los cambios en un sitio distinto del
  // que muestra la rejilla.
  const focoEditable =
    focus !== null && !isFusionFocus && focus === hoverSelFocus ? hoverSelFocus : null;
  const fijadosActivos = useMemo<CampoKey[]>(() => activeVersion?.fijados ?? [], [activeVersion]);

  const relacionable = useCallback((m: QueryMetric): boolean => {
    const k = claveCampo(m);
    return k !== null && tieneRelacion(k);
  }, []);

  const fijado = useCallback(
    (m: QueryMetric): boolean => {
      const k = claveCampo(m);
      return k !== null && fijadosActivos.includes(k);
    },
    [fijadosActivos],
  );

  const onFijar = useCallback(
    (m: QueryMetric) => {
      const k = claveCampo(m);
      if (k) toggleFijado(k);
    },
    [toggleFijado],
  );

  const valorCrudo = useCallback(
    (m: QueryMetric): number | null => {
      if (!focoEditable) return null;
      const v = getMetricValue(focoEditable, m);
      return typeof v === "number" ? v : null;
    },
    [focoEditable],
  );

  const onEditar = useCallback(
    (m: QueryMetric, valor: number) => {
      const campo = claveCampo(m);
      if (!campo || !focoEditable) return;
      // Valores observados de todos los campos del catálogo presentes en la ubicación:
      // con ellos el solver calibra cada identidad y puede encadenar unas con otras.
      const valores: Record<CampoKey, number> = {};
      for (const k of camposDelCatalogo()) {
        const metrica = metricaDeClave(k);
        if (!metrica) continue;
        const v = getMetricValue(focoEditable, metrica);
        if (typeof v === "number" && Number.isFinite(v)) valores[k] = v;
      }
      // Licencia (Bloque 5): los campos cuya serie no permite obras derivadas no
      // pueden ser operandos de una identidad; el solver los rechaza y lo dice.
      const noDerivables = new Set<CampoKey>();
      for (const [clave, celda] of celdasDeFila(focoEditable)) {
        const ranura = ranuraDeClave(clave);
        if (celda.licencia && ranura !== null && !puedeDerivar(celda.licencia)) noDerivables.add(claveIndicador(ranura));
      }
      // La edición de un indicador vale para el periodo que se está MIRANDO de él.
      const cod = codigoIndicador(campo);
      const periodo = cod !== null ? periodoDe(cod) : null;
      setConflictos(setCampo(focoEditable.clave, campo, valor, valores, noDerivables, periodo));
    },
    [focoEditable, setCampo, periodoDe],
  );

  // Un campo de un dominio que no se edita en esta ubicación lo dice en vez de aceptar un
  // número que no movería ninguna cifra: lo decide su dominio (`Dominio.bloqueoEdicion`; las
  // cifras electorales de una CCAA o del total son la suma de sus circunscripciones).
  const bloqueoDe = useCallback(
    (m: QueryMetric): string | undefined => {
      const campo = claveCampo(m);
      if (!campo || !focoEditable) return undefined;
      const id = dominioDeMedida(m);
      const clave = REGISTRO.dominios.find((d) => d.id === id)?.bloqueoEdicion?.(focoEditable.clave, campo);
      return clave ? t(clave) : undefined;
    },
    [focoEditable, t],
  );

  // Procedencia de UN campo bajo el escenario, por periodo (`lib/core/origen.ts`):
  // una edición hecha en 2015 no tiñe la celda de 2016.
  const origenDeCampo = useCallback(
    (m: QueryMetric): Origen => {
      const campo = claveCampo(m);
      if (!campo || !activeVersion || !focoEditable) return "real";
      const cod = codigoIndicador(campo);
      const periodo = cod !== null ? periodoDe(cod) : null;
      return origenDeCampoPuro(activeVersion, focoEditable.clave, campo, periodo, versionsById);
    },
    [activeVersion, focoEditable, versionsById, periodoDe],
  );

  /**
   * Identidad que ata el campo a los demás, para el tooltip. Si el solver movió el
   * campo, se usa LA relación que lo movió; solo cuando no hay derivación se cae al
   * catálogo, y entonces se dice que es la identidad en la que participa, no la que
   * produjo el número (`votantes` está en dos y el catálogo no sabe cuál fue).
   */
  const relacionDe = useCallback(
    (m: QueryMetric): string | undefined => {
      const campo = claveCampo(m);
      if (!campo) return undefined;
      const codigo = focoEditable?.clave;
      const derivado = codigo
        ? activeVersion?.derivados[codigo]?.find((d) => d.campo === campo)
        : undefined;
      if (derivado?.relacion) {
        const rel = RELACIONES.find((r) => r.id === derivado.relacion);
        if (rel) return formulaDe(rel, campo, locale);
      }
      const rels = relacionesDe(campo);
      return rels.length > 0 ? formulaDe(rels[0], campo, locale) : undefined;
    },
    [activeVersion, focoEditable, locale],
  );

  /**
   * Lo que la ficha de linaje necesita de un campo en el foco. Se ata a la ubicación
   * ENFOCADA (no a la editable): la ficha describe el número que se está viendo, que en
   * un agregado es el de España o el de la CCAA, no el de una provincia.
   */
  const fichaValorDe = useCallback(
    (m: QueryMetric): ProcedenciaProps | null => {
      const campo = claveCampo(m);
      if (!campo || !focus) return null;
      const req = reqIndicadores.find(
        (r) => claveEfectiva(r.codigo, r.dimensiones) === codigoIndicador(campo),
      );
      // Alguna métrica (el ganador, p. ej.) devuelve texto: la ficha describe de
      // dónde sale el dato, y para eso el valor numérico solo es contexto.
      const v = getMetricValue(focus, m);
      const cod = codigoIndicador(campo);
      return {
        campo,
        valor: typeof v === "number" ? v : null,
        codigo: focus.clave,
        nivel,
        procedencia: procedenciaTerritorialDe(m),
        variante: req?.variante ?? null,
        periodo: req?.periodo ?? null,
        // El mismo periodo con el que se guardó la edición y se pinta el punto.
        periodoMostrado: cod !== null ? periodoDe(cod) : null,
        fuente: req?.fuente ?? null,
        dataset: req?.dataset ?? null,
        // El dato de un grupo no es una observación: la ficha explica de cuántas
        // ubicaciones y de qué nivel se compuso.
        agregado: isGroupFocus
          ? { nivelMiembros: nivel, nMiembros: miembrosGrupo.filter((m2) => m2.item).length }
          : undefined,
      };
    },
    [focus, nivel, reqIndicadores, periodoDe, procedenciaTerritorialDe, isGroupFocus, miembrosGrupo],
  );

  /**
   * `BadgeProcedencia` de cada campo: el periodo servido, el «≈» de lo reconstruido o
   * repartido, el `Lock` de lo que la licencia no deja componer, y la ficha de linaje.
   */
  const procedenciaDe = useCallback(
    (m: QueryMetric) => {
      const valor = fichaValorDe(m);
      if (!valor) return null;
      return (
        <BadgeProcedencia
          etiqueta={labelDe(m)}
          procedencia={valor.procedencia}
          // Sin cifra, el periodo sería el pedido, no uno servido.
          periodo={valor.valor !== null ? valor.periodoMostrado : null}
          ficha={{ tipo: "valor", valor }}
        />
      );
    },
    [fichaValorDe, labelDe],
  );

  /**
   * El país de la ficha, para las secciones de país de los dominios (gobierno, última elección,
   * pertenencias): la ubicación enfocada cuando se mira por países y es una de ellas; con un
   * grupo o una fusión enfocados, con una interpretación o en otro nivel, no hay país y la
   * sección lo dice.
   */
  // Por su código para mostrar (el ISO-3) si se nombra por su clave (`id:N`, fase 3, C3).
  const codigoPaisFoco =
    enNivelDePaises && !isGroupFocus && !fusionEnfocada && !interpretacionActiva && focus
      ? (codigoDeFila(focus, nivel)?.codigo ?? focus.clave)
      : null;

  // Lo que las secciones y las fichas de los dominios saben del foco (la fila la pone
  // `InspectorView`, y la ficha, aquí abajo).
  const contexto = useMemo<Omit<ContextoInspector, "fila">>(
    () => ({
      foco: fusionEnfocada ? "fusion" : (focoFuente ?? "ubicacion"),
      nivel: cabecera.nivel,
      nivelVista: nivel,
      codigoMapa: codigoFoco,
      seleccionado: selectedCodigo,
      geom: geomMapa ?? null,
      codigoPais: codigoPaisFoco,
      interpretacion: interpretacionActiva,
      claveRaiz: hierarchy.raiz?.codigo ?? null,
    }),
    [fusionEnfocada, focoFuente, cabecera.nivel, nivel, codigoFoco, selectedCodigo, geomMapa, codigoPaisFoco, interpretacionActiva, hierarchy.raiz?.codigo],
  );

  /** Contenido de la relación «ubicaciones inferiores». */
  const renderInferiores = useCallback(() => {
    if (fusionEnfocada) {
      // Las ubicaciones «por debajo» de una fusión son las que la componen. Se lee con
      // la MISMA lista y el MISMO ranking que el desglose jerárquico, para que fusionar
      // no cambie la forma de mirar hacia abajo.
      const filas = ordenarInferiores(
        miembrosFusion.flatMap((m) => (m.item ? [m.item] : [])),
        (it) => (fuenteMetrica ? getMetricValue(it, fuenteMetrica) : null),
        (it) => it.nombre,
        locale,
      ).map((it) => ({ codigo: it.clave, item: it }));
      const sinDato = miembrosFusion.filter((m) => !m.item).map((m) => ({ codigo: m.codigo, item: null }));
      return (
        <div className="max-h-72 flex flex-col">
          <ListaUbicaciones
            filas={[...filas, ...sinDato]}
            titulo={t("panelesDatos.inspector.inferiores.deFusion", {
              nombre: fusionEnfocada.label,
              n: fusionEnfocada.codigos.length,
            })}
            metrica={fuenteMetrica}
            etiqueta={fuenteMetrica ? labelDe(fuenteMetrica) : undefined}
            total={fusionEnfocada.codigos.length}
            columnas={columnasLista}
            onVer={verInferior}
          />
        </div>
      );
    }
    if (isGroupFocus) {
      return (
        <p className="px-4 pb-3 text-xs text-fg-subtle">{t("panelesDatos.inspector.inferiores.grupo")}</p>
      );
    }
    if (!focoInferiores || !inferiores.nivelHijos) {
      return (
        <p className="px-4 pb-3 text-xs text-fg-subtle">
          {focus
            ? t("panelesDatos.inspector.inferiores.sinInferiores", { nombre: focus.nombre })
            : t("panelesDatos.inspector.inferiores.seleccionar")}
        </p>
      );
    }
    if (inferiores.hijos.length === 0) {
      return (
        <p className="px-4 pb-3 text-xs text-fg-subtle">
          {inferiores.loading ? t("panelesDatos.inspector.inferiores.cargando") : t("panelesDatos.inspector.inferiores.sinDatos")}
        </p>
      );
    }
    // La etiqueta de las hijas: la curada de su nivel o, desde el mundo, la de la cartografía de la
    // unidad («Regiones de Francia», no «Divisiones»: `etiquetaDeHijas`).
    const plural = etiquetaCatalogo(
      "nivel",
      inferiores.nivelHijos,
      "label_plur",
      inferiores.etiquetaHijos ?? etiquetaDeNivel(hierarchy, inferiores.nivelHijos, "plur", locale),
      locale,
    );
    // De mayor a menor valor del dato activo: un desglose se lee como un ranking.
    const filas = ordenarInferiores(
      inferiores.hijos,
      (it) => (fuenteMetrica ? getMetricValue(it, fuenteMetrica) : null),
      (it) => it.nombre,
      locale,
    ).map((it) => ({ codigo: it.clave, item: it }));
    return (
      <div className="max-h-72 flex flex-col">
        <ListaUbicaciones
          filas={filas}
          titulo={t("panelesDatos.inspector.inferiores.deNivel", {
            nivel: plural,
            nombre: focus ? focus.nombre : "",
            n: filas.length,
          })}
          metrica={fuenteMetrica}
          etiqueta={fuenteMetrica ? labelDe(fuenteMetrica) : undefined}
          total={inferiores.total}
          columnas={columnasLista}
          onVer={verInferior}
        />
      </div>
    );
  }, [
    isGroupFocus,
    fusionEnfocada,
    miembrosFusion,
    focoInferiores,
    inferiores,
    focus,
    hierarchy,
    fuenteMetrica,
    labelDe,
    verInferior,
    columnasLista,
    t,
    locale,
  ]);

  // Bajo un escenario activo, todo el foco mostrado (provincia, municipio o agregado de
  // España) ya viene simulado desde el punto único. El badge "Vista simulada" se muestra
  // siempre que haya escenario y un territorio/agregado enfocado (no un grupo).
  const isSimulated = activeVersionId !== "real" && !!focus && !isGroupFocus;
  const fichaFranja = useMemo(
    () => (fuenteMetrica ? fichaValorDe(fuenteMetrica) : null),
    [fuenteMetrica, fichaValorDe],
  );

  // ── Franja de la cifra principal (§6.4) ────────────────────────────────────
  const tokensMapa = useTokensMapa();
  const colorDato = useAppStore((s) => s.dato.color);
  const periodoPedido = useAppStore((s) => s.dato.periodo);
  const comparacion = useAppStore((s) => s.comparacion);
  // Lo que el lienzo ya resolvió de la comparación: la Δ no pide nada por su cuenta.
  const comparacionResuelta = useComparacionResuelta();

  // El puesto de la ubicación entre las del mapa y el paso de la rampa en que cae. Solo
  // una ubicación del mapa compite con las demás: la raíz, el ámbito o un grupo no.
  const rangoFranja = useMemo<FranjaCifraProps["rango"]>(() => {
    if (!fuenteMetrica || focoFuente !== "ubicacion" || typeof fuenteValor !== "number") return null;
    const valores: number[] = [];
    for (const it of items) {
      const v = getMetricValue(it, fuenteMetrica);
      if (typeof v === "number" && Number.isFinite(v)) valores.push(v);
    }
    const puesto = puestoDe(fuenteValor, valores);
    if (!puesto) return null;
    // La rampa con la que la pinta el mapa (`MapCanvas`): la divergente en un Δ; si no, la
    // del color del dato o la del tema.
    const escala = escalaDe(fuenteMetrica);
    const rampa =
      escala === "divergente"
        ? tokensMapa.div
        : rampaDeColor(colorDelDato(fuenteMetrica, colorDato, partidos), tokensMapa.tema, tokensMapa.seq);
    const pasos = PASOS_MINI_RAMPA.map((p) => colorDePaso(p, rampa));
    const paso = pasoEnRampa(fuenteValor, valores, escala, pasos.length);
    return paso === null ? null : { ...puesto, pasos, paso };
  }, [fuenteMetrica, focoFuente, fuenteValor, items, tokensMapa, colorDato, partidos]);

  // La Δ frente a otro periodo, cuando la comparación activa es de periodos: su B ya está
  // cargada. Sin ella, la del periodo anterior pediría otra serie, y no se pide.
  const deltaFranja = useMemo<FranjaCifraProps["delta"]>(() => {
    const b = comparacion?.b;
    if (!fuenteMetrica || typeof fuenteValor !== "number" || !b || !("periodo" in b) || esBDeDominio(b)) return null;
    if (comparacionResuelta?.eje !== "tiempo" || comparacionResuelta.nombreB !== b.periodo) return null;
    // La raíz se agrega desde la B igual que la Δ del total de la barra de comparación: en los niveles
    // de su rama con que se componen sus agregados (las comunidades y la base, `nivelesDeLaRama`).
    const itemB =
      focoFuente === "ubicacion"
        ? comparacionResuelta.itemsB.find((it) => it.clave === focus?.clave)
        : focoFuente === "raiz" && nivelesDeLaRama(hierarchy).includes(nivel)
          ? aggregateNacional(comparacionResuelta.itemsB, hierarchy.raiz, locale)
          : null;
    const referencia = itemB ? getMetricValue(itemB, fuenteMetrica) : null;
    if (typeof referencia !== "number") return null;
    return { valor: fuenteValor, referencia, tipo: getDescriptor(fuenteMetrica).tipo, nombre: b.periodo };
  }, [comparacion, comparacionResuelta, fuenteMetrica, fuenteValor, focoFuente, focus, nivel, hierarchy, locale]);

  const franja = useMemo<FranjaCifraProps | null>(() => {
    if (!fuenteMetrica) return null;
    const rotulo = labelDe(fuenteMetrica);
    const unidadCatalogo =
      fuenteMetrica.kind === "indicador" ? (catalogoPorCodigo.get(fuenteMetrica.codigo)?.unidad ?? null) : null;
    const bloqueada = esBloqueado(fuenteProcedencia) || !!trazaFoco?.bloqueada;
    const estado: FranjaCifraProps["estado"] =
      fuenteValor !== null ? "valor" : bloqueada ? "bloqueado" : cargandoDato ? "cargando" : "sinDato";
    const tipo = getDescriptor(fuenteMetrica).tipo;
    return {
      rotulo,
      estado,
      ...(fuenteValor !== null ? cifraDe(fuenteMetrica, fuenteValor, unidadCatalogo, locale) : {}),
      periodo: periodoPedido ?? periodoActivo,
      // La traza de una fórmula bloqueada ya lo explica debajo.
      motivo: esBloqueado(fuenteProcedencia)
        ? fuenteProcedencia.fuente
          ? t("inspector.franja.motivoLicenciaDe", { fuente: fuenteProcedencia.fuente })
          : t("inspector.franja.motivoLicencia")
        : undefined,
      // La procedencia de la cifra principal: fuente (con varias), periodo servido, «≈»,
      // `Lock` y la ficha (linaje del valor o traza de la fórmula).
      procedencia:
        fichaFranja || trazaFoco ? (
          <BadgeProcedencia
            variante="fila"
            etiqueta={rotulo}
            procedencia={fuenteProcedencia}
            fuente={fuentesFoco.fuente}
            trama={tramaFoco}
            periodo={fuenteValor !== null ? (fichaFranja?.periodoMostrado ?? null) : null}
            traza={trazaFoco}
            ficha={fichaFranja ? { tipo: "valor", valor: fichaFranja } : undefined}
          />
        ) : null,
      delta: deltaFranja,
      rango: rangoFranja,
      grupo: isGroupFocus
        ? { ubicaciones: miembrosGrupo.filter((m) => m.item).length, regla: reglaDeAgregacion(fuenteMetrica, locale) }
        : null,
      // El Inspector enseña la traza a la vista (ux-workbench, fórmulas), además de en la ficha.
      detalle: trazaFoco ? <TrazaFormula traza={trazaFoco} className="pt-1" /> : undefined,
      alternativas: fuentesFoco.alternativas?.map((a) => ({
        fuente: a.fuente,
        texto: textoAlternativa(tipo, a.valor, fuenteValor, locale),
      })),
    };
  }, [
    fuenteMetrica, labelDe, catalogoPorCodigo, fuenteProcedencia, trazaFoco, fuenteValor, cargandoDato,
    periodoPedido, periodoActivo, fichaFranja, fuentesFoco, tramaFoco, deltaFranja, rangoFranja,
    isGroupFocus, miembrosGrupo, t, locale,
  ]);

  // Procedencia (real/swing/edit/derivada) del foco, recorriendo la cadena de
  // derivación. Ya NO se limita a las provincias: un municipio, una sección o el
  // agregado de España también los toca el escenario, y ocultarles la insignia
  // hacía pasar por real un dato manipulado.
  const origen =
    activeVersion && focus
      ? origenEnCadena(activeVersion, focus.clave, versionsById)
      : null;

  // Las notas de los dominios encendidos sobre la fila enfocada.
  const notas = displayFocus ? INTERFAZ.notas(displayFocus) : [];

  // ── «Volver» y «ver …» (fase 3, C12b, UI-27 y UI-28) ───────────────────────
  //
  // Por la jerarquía servida, sin ningún nivel por su nombre: «volver» sube a donde sube `drillUp`
  // (`nivelAlVolver`) y «ver …» entra en la ubicación del mapa enfocada si tiene niveles por debajo
  // (`nivelAlEntrar`), cada uno rotulado con la etiqueta de su nivel («volver a países», «ver
  // regiones», «ver departamentos»). Antes, cadenas de `nivel ===` con los rótulos de España («volver
  // a España», «ver comunidades / provincias / municipios / secciones») y, en el nivel de los países,
  // «ver» solo si la unidad traía partidos. Un grupo o una fusión no son una unidad en la que entrar,
  // ni lo es el ámbito o la raíz por defecto (ya se está dentro), ni una hija desplegada de otro nivel
  // (`drillDown` apila el nivel de la vista).
  const pluralDeNivel = (n: string, etiqueta?: string) =>
    enMinuscula(etiquetaCatalogo("nivel", n, "label_plur", etiqueta ?? etiquetaDeNivel(hierarchy, n, "plur", locale), locale));
  const nivelVolver = nivelAlVolver(drillPath, nivel, hierarchy);
  const nivelDeLaJerarquia =
    focoFuente === "ubicacion" && !isGroupFocus && !isFusionFocus && focus && cabecera.nivel === nivel
      ? nivelAlEntrar(nivel, focus.clave, hierarchy, propsPorCodigo.get(focus.clave) ?? null)
      : null;
  // Su `/api/ubicaciones` (la misma petición que su desglose) hace falta si la etiqueta de ese nivel en
  // la vista es la genérica (un país desde el mundo: la de la cartografía de la propia unidad) y en una
  // vista con fecha (el mapa de un año): ahí solo se entra si el servidor da niveles de esa cartografía
  // y esa fecha (`enLaVista`; las comunidades de hoy no existían en 1900). Mientras no se sabe, no.
  const vistaConFecha = asOfEfectivo(fuenteFronteras, asOf) !== null;
  const ubicacionEntrar = useUbicacionDe(
    nivelDeLaJerarquia && focus && (vistaConFecha || !etiquetaCuradaPlural(nivelDeLaJerarquia, hierarchy, locale))
      ? { nivel, codigo: focus.clave }
      : null,
  );
  const nivelEntrar = nivelDeLaJerarquia && (!vistaConFecha || ubicacionEntrar.enLaVista === true) ? nivelDeLaJerarquia : null;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {isSimulated && (
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1 text-2xs font-semibold uppercase tracking-wide bg-accent-soft text-accent border-b border-border">
          <span className="truncate">{t("panelesDatos.inspector.vistaSimulada", { version: activeVersion ? rotuloGuardado(activeVersion.label, locale) : "" })}</span>
          {origen && (
            <span
              className="flex items-center gap-1 shrink-0 normal-case tracking-normal text-fg-muted"
              title={
                origen === "real"
                  ? t("panelesDatos.inspector.origenReal")
                  : t("panelesDatos.inspector.origenManipulada", { origen: rotuloDeOrigen(origen, locale).toLowerCase() })
              }
            >
              <span className={`inline-block w-2 h-2 rounded-full ${ORIGEN_DOT[origen]}`} />
              {rotuloDeOrigen(origen, locale)}
            </span>
          )}
        </div>
      )}
      {conflictos.length > 0 && (
        <div className="shrink-0 flex items-start justify-between gap-2 px-3 py-1.5 text-2xs border-b border-border">
          <Aviso tono="warning" compacto>
            {textoDeConflictos(conflictos, t, locale)}
          </Aviso>
          <button
            onClick={() => setConflictos([])}
            aria-label={t("panelesDatos.comun.descartarAviso")}
            className="shrink-0 leading-none px-1 text-fg-muted hover:text-fg"
          >
            ×
          </button>
        </div>
      )}
      {/* Las notas de los dominios sobre la fila (un agregado del Senado: sus votos no son la
          suma de los de dentro). */}
      {notas.map((n) => (
        <div
          key={n.claveTexto}
          className="shrink-0 px-3 py-1 text-2xs text-fg-muted border-b border-border"
          role="note"
          aria-label={t(n.claveRotulo)}
        >
          {t(n.claveTexto)}
        </div>
      ))}
      <div className="flex-1 overflow-hidden">
        <InspectorView
          item={displayFocus}
          items={inspectorItems}
          onRemoveItem={removeInspectorItem}
          valorDe={valorDe}
          labelDe={labelDe}
          hintDe={hintDe}
          relacionable={relacionable}
          fijado={fijado}
          onFijar={onFijar}
          valorCrudo={valorCrudo}
          onEditar={focoEditable ? onEditar : undefined}
          origenDe={origenDeCampo}
          relacionDe={relacionDe}
          bloqueoDe={bloqueoDe}
          procedenciaDe={procedenciaDe}
          renderInferiores={renderInferiores}
          contexto={contexto}
          notasReasignacion={notasReasignacion}
          franja={franja}
          selector={<InspectorSelector items={inspectorItems} />}
          ruta={cabecera.ruta}
          nivelFoco={cabecera.nivel}
          // Un grupo se identifica por su color, no por un código (el suyo es su id
          // interno), y se suelta explícitamente: el hover del mapa ya no lo hace.
          badgeColor={
            fusionEnfocada
              ? fusionEnfocada.color
              : isGroupFocus
                ? (grupoDelFoco?.color ?? undefined)
                : undefined
          }
          subtitulo={
            fusionEnfocada
              ? t("panelesDatos.inspector.subtituloFusion", {
                  con: miembrosFusion.filter((m) => m.item).length,
                  count: fusionEnfocada.codigos.length,
                })
              : isGroupFocus && focus
                ? t("panelesDatos.inspector.subtituloGrupo", {
                    con: miembrosGrupo.filter((m) => m.item).length,
                    count: grupoDelFoco?.miembros.length ?? miembrosGrupo.length,
                  })
                : nivel === CARTOGRAFIA_ELECTORAL.nivel && displayFocus
                  ? <FuenteCircunscripcion eleccionId={eleccionId} codigo={displayFocus.clave} />
                  : undefined
          }
          accionCabecera={
            fusionEnfocada ? (
              <button
                onClick={() => borrarFusion(fusionEnfocada.id)}
                className="text-xs text-fg-muted hover:text-fg"
                title={t("panelesDatos.inspector.deshacerFusionTitulo")}
              >
                {t("panelesDatos.inspector.deshacerFusion")}
              </button>
            ) : grupoEnfocado ? (
              <ChipFijado onSoltar={() => setInspectorFocoGrupo(null)} />
            ) : undefined
          }
          seccionDominio={
            displayFocus &&
            INTERFAZ.fichas.map((f) => <f.Componente key={f.dominio} ctx={{ ...contexto, fila: displayFocus }} />)
          }
          emptyMessage={
            grupoEnfocado
              ? grupoEnfocado.miembros.length === 0
                ? t("panelesDatos.inspector.vacio.grupoSinUbicaciones", { grupo: grupoEnfocado.label })
                : t("panelesDatos.inspector.vacio.grupoSinDatos", { grupo: grupoEnfocado.label })
            // En el mapa histórico, una ubicación seleccionada que desaparece al mover
            // la cinta NO es una ubicación sin datos: es una que NO EXISTÍA ese año.
            // Decir «sin datos» de un país que aún no se había fundado afirma algo
            // falso, y es justo lo que el esquema `hist` existe para no hacer.
            : historicoAusente !== null
              ? interpretacionActiva
                ? t("fronterasHist.inspector.ausenteEnFuente", {
                    fuente: fuenteHistActiva?.nombre ?? "",
                    anio: textoAnio(historicoAusente, locale),
                  })
                : t("panelesDatos.inspector.vacio.historicoAusente", { anio: textoAnio(historicoAusente, locale) })
            // La unidad de la granularidad de la vista, por la etiqueta de su nivel en la jerarquía
            // («una región», «una comunidad autónoma», «un país»), o una ubicación sin etiqueta
            // curada. Antes, una cadena por nivel con su nombre que caía en «una sección» en
            // cualquier otro (las regiones de Francia, una circunscripción).
            : t("panelesDatos.inspector.vacio.unidad", { unidad: unidadConArticulo(nivel, hierarchy, locale) })
          }
          onBack={nivelVolver ? drillUp : undefined}
          backLabel={nivelVolver ? t("panelesDatos.inspector.volver.aNivel", { nivel: pluralDeNivel(nivelVolver) }) : undefined}
          onDrill={nivelEntrar && focus ? () => drillDown(focus.clave) : undefined}
          drillLabel={
            nivelEntrar
              ? t("panelesDatos.inspector.ver.nivel", {
                  nivel: pluralDeNivel(nivelEntrar, etiquetaDeHijas(nivelEntrar, hierarchy, ubicacionEntrar.data?.niveles, locale)),
                })
              : undefined
          }
        />
      </div>
    </div>
  );
}
