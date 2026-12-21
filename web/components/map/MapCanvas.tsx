"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as MapaLibre } from "maplibre-gl";
import ElectionMap from "@/components/ElectionMap";
import MapControls from "./MapControls";
import AccionesUbicacion from "./AccionesUbicacion";
import MenuUbicacion from "./MenuUbicacion";
import MapLegend from "./MapLegend";
import MapTooltip from "./MapTooltip";
import { LoadingRow } from "@/components/ui/Spinner";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaNivel, etiquetaNivelFeature } from "@/lib/map/nombresMapa";
import { useAppStore } from "@/lib/store";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { MAX_GROUPS } from "@/lib/store/selectionSlice";
import {
  coordenadaDeAmbito,
  useCoordenadaActiva,
  useTerritoryData,
  useTerritoryDataDe,
} from "@/lib/query/useTerritoryData";
import { useQueryClient } from "@tanstack/react-query";
import { Info, RotateCcw, TriangleAlert } from "lucide-react";
import { NivelDemasiadoGrandeError } from "@/lib/query/territorio/nivelServido";
import { useDatoActivo, colorDelDato } from "@/lib/query/useDatoActivo";
import { useFuentesNombradas } from "@/lib/query/useFuentesNombradas";
import { fuentesDeItem, patronDe } from "@/lib/core/fuentes";
import { useTerritoryInteraction } from "@/lib/store/useTerritoryInteraction";
import {
  capasBaseVigentes,
  grupoContiene,
  lensToMapMode,
  type PintadoGrupo,
} from "@/lib/store/selectors";
import { useRepartoGrupo } from "@/lib/store/useRepartoGrupo";
import { useHierarchy } from "@/lib/query/useHierarchy";
import type { Cartografia } from "@/lib/query/territorio/red";
import { cartografiaDelContexto } from "@/lib/map/contextoMundial";
import { useNombreDeAmbito, useReasignacion } from "@/lib/query/useReasignacion";
import { useNuevaVirtual } from "@/lib/query/useNuevaVirtual";
import { codigoOficial, esVirtual, idDeVirtual } from "@/lib/core/ambito";
import { codigosRender } from "@/lib/core/codigoRender";
import { coloreadoPolitico } from "@/lib/core/coloreadoPolitico";
import { estamparRangos } from "@/lib/core/estiloFrontera";
import { etiquetaDeNivel, etiquetaServidaDeNivel } from "@/lib/core/hierarchy";
import { ambitoKey } from "@/lib/core/ambitoPeticion";
import { useFuentesFronteras } from "@/lib/query/useFuentesFronteras";
import { useAmbito } from "@/lib/query/useAmbito";
import {
  anclarAlEncuadre,
  bandaPorZoom,
  bboxDeLaBanda,
  fronteraPorBanda,
  mismosCodigos,
  unidadesVisibles,
  type CadenaVisible,
} from "@/lib/core/zoomNav";
import { codigosDelModoLibre } from "@/lib/core/frontera";
import { sameBbox, type BBox } from "@/lib/core/bbox";
import { usePlanZoom } from "@/lib/query/territorio/usePlanZoom";
import { pintarGruposConFuera, useFilasDeFuera } from "@/lib/query/territorio/miembrosDeFuera";
import {
  evaluateQuery,
  computeGradientColors,
  collectReferencedElecciones,
  dominioGradiente,
  eleccionesDeMetricas,
  getMetricValue,
  lecturaCruzada,
  metricasDeConsulta,
} from "@/lib/query/evaluateQuery";
import { useTokensMapa } from "@/lib/map/tokensMapa";
import { colorDeMuestra, colorDivergente, esDominioDivergente, rampaDeColor } from "@/lib/map/rampas";
import { useCrossEleccionData } from "@/lib/query/useCrossEleccionData";
import { useIndicadores } from "@/lib/query/useIndicadores";
import { useTooltipFijable } from "@/lib/hooks/useTooltipFijable";
import { useHoverDisponible } from "@/lib/hooks/usePuntoCorte";
import { consultaAplicable as esConsultaAplicable } from "@/lib/core/dominioActivo";
import { coherenciaDatoLente, lenteDelDato } from "@/lib/core/datoActivo";
import { coloresDeLente, conValorDeLente, medidaCategoricaDeLente } from "@/lib/core/lens";
import {
  coloresCategoricos,
  coloresDeCategorias,
  esMedidaCategorica,
  leyendaDeCategorias,
  marcaDeCategorias,
  marcaHeredados,
  type CategoriaDeUnidad,
} from "@/lib/core/categoria";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { coloresPorClase } from "@/lib/core/clasesDato";
import { useClasesDelDato } from "@/lib/hooks/useClasesDelDato";
import { construirFicha, trazaParaFicha, type DatoFicha } from "@/lib/core/tooltip";
import { celdaDe, claveDeRanura } from "@/lib/core/fila";
import { useTrazaFormula } from "@/lib/query/useTrazaFormula";
import { useHistorico } from "@/lib/query/useHistorico";
import { useFronterasHist, useSegundaOpinionVigente } from "@/lib/query/useFronterasHist";
import { AvisoFronterasHist } from "@/components/map/LeyendaFronterasHist";
import { useCeldasDeUnidades } from "@/lib/query/useCeldasDeUnidades";
import { catalogo } from "@/lib/core/medida";
import { fechaDeLaLente, unidadesDeGeom } from "@/lib/core/unidadesDeLente";
import { escalaDe, getDescriptor, metricLabel } from "@/lib/core/metrics";
import { nombreDeClave, nombreMetrica } from "@/lib/core/nombreMetrica";
import {
  accionesMenuUbicacion,
  collapseDeAccion,
  enlaceExploradorDeFeature,
  nivelDeFeature,
  padresDeclaradosDeFeature,
} from "@/lib/core/menuUbicacion";
import type { AccionMenuId } from "@/lib/core/menuUbicacion";
import type { Punto, VigenciaFicha } from "@/lib/core/tooltip";
import type { MapMode } from "@/components/ElectionMap";
import type { GeoFeatureCollection } from "@/lib/types";
import BarraComparacion from "./BarraComparacion";
import { useComparacionMapa } from "@/lib/query/useComparacionMapa";
import { partidosDeVista } from "@/lib/dominios/electoral/vista";
import { sincronizarCamaras } from "@/lib/map/sincronia";
import { publicarComparacion } from "@/lib/map/comparacionActiva";
import { comparar } from "@/lib/core/compare";
import { useAsentamientos, type VistaPuntos } from "@/lib/query/useAsentamientos";
import {
  PREFIJO_FICHA_PUNTO,
  bboxDePuntos,
  candidatosDeColor,
  coloresPoblacionPropia,
  esPoblacionTotal,
  esTotalPorTerritorio,
  fichaDePunto,
  zoomDePuntos,
  type PropsPuntoPintado,
} from "@/lib/core/puntos";

/** Sin una lente que pinte por unidad: nada que pedir (identidad estable). */
const SIN_MIEMBROS: ReadonlyMap<string, string> = new Map();

/** Sin grupos que pinten: mapa vacío estable (no re-renderiza por identidad). */
const SIN_PINTADO_GRUPO: ReadonlyMap<string, PintadoGrupo> = new Map();

/** La colección vacía de una fuente histórica fuera del catálogo: un mapa sin lindes y su aviso. */
const GEOM_HIST_VACIA: GeoFeatureCollection = { type: "FeatureCollection", features: [] };
/** El mundo, para un mapa de países que no tiene lindes de las que sacar el encuadre. */
const ENCUADRE_MUNDO: [[number, number], [number, number]] = [[-170, -58], [180, 78]];

/**
 * El lienzo persistente. Vive una sola vez en el shell y nunca se navega.
 *
 * El escenario activo (activeVersionId !== "real") ya viene resuelto en `items`
 * (useTerritoryData es el punto único). Todo lo que se pinta con colores por unidad (el dato,
 * sus clases, la consulta, el Gobierno y las lentes de los dominios) llega al mapa por un solo
 * camino, `coloresOverride`, calculado aquí o por quien aporta la lente (`coloresDeLente`): el
 * mapa solo pinta. Lo único que colorea él mismo es el mapa político, desde la geometría.
 */
export default function MapCanvas() {
  const t = useT();
  const locale = useLocale();
  const territorio = useTerritoryData();
  const { geom: geomDatos, items, loading, error, filasNivel, padresGeom, paisGeomEf, paisAfectado } = territorio;
  // Los partidos de la elección (el color de una coropleta por partido): de la extensión
  // electoral de la vista, que es donde los lleva el contrato.
  const partidos = partidosDeVista(territorio);
  const { estado: estadoFronterasHist, principal: entradaFronterasHist, geomSegunda } = useFronterasHist();
  useSegundaOpinionVigente();
  // Un enlace a una fuente fuera del catálogo (una no comercial con el flag apagado): la API da
  // 400 y no hay geometría, pero tampoco es un fallo que se arregle con «Reintentar».
  const geomBase = estadoFronterasHist === "noDisponible" && !entradaFronterasHist ? GEOM_HIST_VACIA : geomDatos;
  const qc = useQueryClient();
  // La lente que casa con el dato (`coherenciaDatoLente`): el store ya las guarda casadas, y
  // así una rancia (sin dato y con la del ganador) tampoco pinta nada electoral aquí.
  const lens = useAppStore((s) => coherenciaDatoLente(s.dato.metrica, s.lens));
  const dato = useAppStore((s) => s.dato);
  const nivel = useAppStore((s) => s.nivel);
  const navegacionZoom = useAppStore((s) => s.navegacionZoom);
  const modoLibre = useAppStore((s) => s.modoLibre);
  const expandidas = useAppStore((s) => s.expandidas);
  const drillPath = useAppStore((s) => s.drillPath);
  const colapsadas = useAppStore((s) => s.colapsadas);
  const viewportBbox = useAppStore((s) => s.viewportBbox);
  const setFrontera = useAppStore((s) => s.setFrontera);
  const setViewportBbox = useAppStore((s) => s.setViewportBbox);
  const selectedCodigo = useAppStore((s) => s.selectedCodigo);
  const selectionGroups = useAppStore((s) => s.selectionGroups);
  const gruposVisibles = useAppStore((s) => s.gruposVisibles);
  const gruposEstilo = useAppStore((s) => s.gruposEstilo);
  const savedQueries = useAppStore((s) => s.savedQueries);
  const toggleInActiveGroup = useAppStore((s) => s.toggleInActiveGroup);
  const activeGroupId = useAppStore((s) => s.activeGroupId);
  const { ambito } = useAmbito();
  const setHierarchy = useAppStore((s) => s.setHierarchy);
  const fichaHover = useAppStore((s) => s.fichaHover);
  // En táctil no hay hover: un toque llega como `mousemove` y abriría la ficha sobre lo que
  // se acaba de seleccionar (§8). La ficha solo existe donde hay cursor.
  const hoverDisponible = useHoverDisponible();
  const representacion = useAppStore((s) => s.representacion);
  const fronterasVisibles = useAppStore((s) => s.fronterasVisibles);
  // Qué se ve del mapa base (fronteras, ciudades, carreteras de hoy): la selección del
  // presente o la de la cartografía histórica.
  const capasBase = useAppStore(capasBaseVigentes);
  const fronterasSuperiores = useAppStore((s) => s.fronterasSuperiores);
  const asOf = useAppStore((s) => s.asOf);
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const { hoverTerritory, selectTerritory, clearTerritory, gestoDetalle, gestoDetallePosible } =
    useTerritoryInteraction();

  // ── Mapa por asentamientos ──────────────────────────────────────────────────
  // El encuadre que reporta el mapa, guardado SOLO cuando cambia la petición que
  // genera (celda de la rejilla o zoom entero): un paneo dentro de la misma celda no
  // re-renderiza el lienzo.
  const porPuntos = representacion === "puntos";
  const [vistaPuntos, setVistaPuntos] = useState<VistaPuntos | null>(null);
  const handleVistaPuntos = useCallback((zoom: number, bounds: BBox) => {
    setVistaPuntos((prev) => {
      if (
        prev &&
        zoomDePuntos(prev.zoom) === zoomDePuntos(zoom) &&
        sameBbox(bboxDePuntos(prev.bounds, prev.zoom), bboxDePuntos(bounds, zoom))
      ) {
        return prev;
      }
      return { zoom, bounds };
    });
  }, []);
  // El año de los puntos es el del mapa, con cualquier cartografía: un asentamiento
  // tiene fecha propia, no la toma prestada de la fuente de fronteras. Sus contenedores sí
  // salen de la cartografía pintada (la de defecto si no se ha elegido otra).
  const { puntos, truncado: puntosTruncados, cargando: cargandoPuntos } =
    useAsentamientos(vistaPuntos, asOf, porPuntos, fuenteFronteras ?? null);
  const { hierarchy, errorJerarquia } = useHierarchy();
  // Los países del fondo (NIV-86): los de la cartografía de la vista cuando la vista la usa (un nivel
  // cuyas unidades se nombran por su entidad: los países y los niveles servidos) y no tiene fecha;
  // si no (la escalera de España, o un mapa histórico, que no cubre todo el mundo y debe dejar ver
  // los países de hoy en gris donde no dibuja nada), los de defecto de hoy. Mientras la vista del
  // enlace no se ha aplicado o la jerarquía no ha llegado, `undefined`: el fondo espera en vez de
  // pedir el mundo de defecto y luego el de la cartografía (la petición doble).
  const vistaUrlPendiente = useAppStore((s) => s.vistaUrlPendiente);
  const cartografiaContexto = useMemo<Cartografia | null | undefined>(
    () =>
      cartografiaDelContexto({
        vistaPendiente: vistaUrlPendiente,
        jerarquiaLista: hierarchy.levels.length > 0,
        jerarquiaFallida: errorJerarquia,
        nivelPorEntidad: hierarchy.level(nivel)?.porEntidad === true,
        fuente: fuenteFronteras,
        asOf,
      }),
    [vistaUrlPendiente, hierarchy, errorJerarquia, nivel, fuenteFronteras, asOf],
  );
  // La geometría con el rango de borde de cada feature (grosor por nivel). Se pasa ESTA
  // al mapa y al coloreado político, para que su memo por identidad se comparta.
  const geom = useMemo(
    () => (geomBase ? estamparRangos(geomBase, nivel, hierarchy) : geomBase),
    [geomBase, nivel, hierarchy],
  );
  // Un nivel que no cabe ni por padres se pinta por el encuadre (fase 3, C9g): el mapa se queda montado
  // con el contorno del ámbito, para poder acercarse, y el aviso va encima mientras no haya unidades de la
  // pantalla (por debajo del zoom del nivel).
  const porEncuadre = error instanceof NivelDemasiadoGrandeError && (geom?.features.length ?? 0) > 0;
  // Gobierna «ver sus unidades inferiores» en el mapa mundial (ver el núcleo del menú).
  const { hayDivisiones, profundidadDivisiones } = useFuentesFronteras();

  // Inyecta el resolver de jerarquía en el store para que drillDown/drillUp decidan
  // el nivel inferior/superior sin escalera hardcodeada. El mapa siempre está montado.
  useEffect(() => {
    setHierarchy(hierarchy);
  }, [hierarchy, setHierarchy]);

  // Query activa en el mapa (lens === "query") y elecciones cross que referencia.
  const activeMapQuery = useMemo(
    () => (lens.kind === "query" ? savedQueries.find((q) => q.id === lens.queryId) ?? null : null),
    [lens, savedQueries],
  );
  // También las del DATO: un Δ en el mapa (`d=delta_pct_votos:PSOE:<elección>`) lee la otra
  // elección, y sin ella no tendría ningún valor que pintar.
  const referencedElecciones = useMemo(
    () => [
      ...new Set([
        ...(activeMapQuery ? collectReferencedElecciones(activeMapQuery) : []),
        ...eleccionesDeMetricas(dato.metrica ? [dato.metrica] : []),
      ]),
    ],
    [activeMapQuery, dato.metrica],
  );
  const { ctx: crossCtx } = useCrossEleccionData(referencedElecciones);
  // Los indicadores que lee la consulta resaltada: se piden con el dato activo para
  // que los items del mapa los lleven y la consulta se pueda evaluar aquí.
  const indicadoresConsulta = useMemo(
    () => (activeMapQuery ? metricasDeConsulta(activeMapQuery).filter((m) => m.kind === "indicador") : []),
    [activeMapQuery],
  );

  // Fuente activa = dato concreto (eje 2): enriquece los items con el indicador
  // pedido (no-op para métricas electorales, que ya viven en el item) y los pinta
  // como coropleta. La métrica viaja en `fuenteActiva`; el lens queda ignorado.
  const {
    metrica: fuenteMetrica, enriquecer, enriquecerFuera, tramasDe, periodoByCodigo,
    fuenteResueltaByCodigo,
  } = useDatoActivo({
    extra: indicadoresConsulta,
  });
  // Una fórmula en el mapa: el hover enseña sus operandos con sus fuentes (tarea 10).
  const trazar = useTrazaFormula(periodoByCodigo, fuenteResueltaByCodigo);
  const itemsFuente = useMemo(() => enriquecer(items), [items, enriquecer]);

  // ── La B del eje UBICACIÓN: otra coordenada por el MISMO pipeline ──────────
  // Se resuelve siempre (los hooks no pueden ser condicionales); sin comparación de
  // ubicación se le pasa la coordenada activa, que React Query ya tiene cacheada y
  // que este mismo componente ya está resolviendo, así que no cuesta una petición.
  const comparacionActiva = useAppStore((s) => s.comparacion);
  const hierarchyStore = useAppStore((s) => s.hierarchy);
  const coordA = useCoordenadaActiva();
  const ambitoB =
    comparacionActiva?.eje === "ubicacion" && "ambito" in comparacionActiva.b
      ? comparacionActiva.b.ambito
      : null;
  const coordB = useMemo(
    () =>
      ambitoB
        ? coordenadaDeAmbito(coordA, ambitoB, (n, c) => hierarchyStore.childLevel(n, c))
        : coordA,
    [ambitoB, coordA, hierarchyStore],
  );
  const territorioB = useTerritoryDataDe(coordB);
  const itemsBUbicacion = useMemo(
    () => (ambitoB ? enriquecer(territorioB.items) : []),
    [ambitoB, territorioB.items, enriquecer],
  );
  const { ambitoDivision } = useTerritoryData();
  // El nombre de un ámbito sale de lo que el escenario sabe nombrar (listas efectivas,
  // virtuales, nombres guardados en las reasignaciones…) y sirve para cualquier nivel, no
  // solo ccaa/provincia/país.
  const nombreDeAmbitoConocido = useNombreDeAmbito();
  const nombreDeAmbito = useCallback(
    (a: { nivel: string; codigo: string } | null): string => {
      const conocido = nombreDeAmbitoConocido(a);
      if (conocido !== null) return conocido;
      // Último recurso: una división del mundo en la que se ha entrado trae su nombre con la
      // colección de sus hijas, porque su propia geometría no se carga en esa vista.
      if (a && ambitoDivision && ambitoDivision.codigo === a.codigo) return ambitoDivision.nombre;
      return a?.codigo ?? "";
    },
    [nombreDeAmbitoConocido, ambitoDivision],
  );
  const { abrir: abrirReasignacion, abrirMoverVirtual, dialog: dialogoReasignacion } = useReasignacion();
  const { crear: crearVirtual, dialog: dialogoVirtual } = useNuevaVirtual();
  const reasignaciones = useAppStore((s) => s.reasignaciones);

  // ── Los grupos VISIBLES se COLOREAN como una sola ubicación ────────────────
  // Un grupo es una selección de ubicaciones que se mira como si fuese una: el color
  // de sus miembros sale del valor del GRUPO (si uno tiene un PIB de 10 y otro de 20,
  // los dos se pintan con el color que le toca a 30), no del valor de cada uno.
  //
  // ESTO SOLO ALIMENTA EL COLOR DEL MAPA. Las tramas de fuente, y la primera línea de la ficha
  // de hover, siguen leyendo el dato PROPIO de cada ubicación: agrupar cambia lo que el mapa
  // representa, no lo que vale cada sitio. La ficha añade el valor del grupo en una segunda línea.
  //
  // Un miembro de OTRO nivel (el municipio de un grupo mientras se miran provincias) cuenta con su
  // dato, que viene en la misma petición del nivel de la vista (fase 4, D6b: `useFilasDeFuera`,
  // `enriquecerFuera`): el grupo vale lo mismo aquí que en el Inspector, la Tabla y la exportación.
  // Sus filas solo entran en el agregado; no se pintan (no tienen geometría).
  const repartoGrupo = useRepartoGrupo();
  const filasFuera = useFilasDeFuera();
  const fueraConDato = useMemo(() => enriquecerFuera(filasFuera), [enriquecerFuera, filasFuera]);
  const colorPorGrupo = useMemo(
    () =>
      gruposVisibles
        ? pintarGruposConFuera(itemsFuente, fueraConDato, selectionGroups, {
            reparto: repartoGrupo,
            fallback: { hierarchy, nivel },
          })
        : { items: itemsFuente, porCodigo: SIN_PINTADO_GRUPO },
    [gruposVisibles, itemsFuente, fueraConDato, selectionGroups, repartoGrupo, hierarchy, nivel],
  );
  /** Items SOLO para decidir el color: los miembros llevan el valor de su grupo. */
  const itemsColor = colorPorGrupo.items;

  // El mapa es presentacional: filtra y contornea por `clave` y no sabe nada de
  // niveles. Los miembros se traducen aquí, una sola vez, a los códigos con los que se
  // dibujan en ESTE nivel — un miembro de un nivel superior se nombra como el agregado
  // que la frontera de detalle usa al colapsarlo, y uno de un nivel inferior no aparece.
  const gruposDibujados = useMemo(
    () =>
      selectionGroups.map((g) => ({
        ...g,
        codigos: codigosRender(g.miembros, nivel, hierarchy),
      })),
    [selectionGroups, nivel, hierarchy],
  );

  // Lo reconstruido, repartido o aproximado NO lleva trama en el mapa (se retiró a
  // petición del usuario): lo dicen el «≈» y el `BadgeProcedencia` de la ficha, el
  // Inspector, la Tabla y la lista de ubicaciones.
  //
  // Con varias fuentes, la trama de cada territorio dice de cuál salió su valor (la
  // primaria va lisa). Se decide con el dato propio de cada ubicación.
  const tramasFuente = useMemo(() => tramasDe(itemsFuente), [tramasDe, itemsFuente]);
  // Lo mismo, contado para la leyenda: cuántos territorios PINTADOS aporta cada fuente
  // y cuántos se quedan sin dato.
  const fuentesNombradas = useFuentesNombradas();
  const fuentesLeyenda = useMemo(() => {
    if (fuentesNombradas.length < 2 || fuenteMetrica?.kind !== "indicador") return null;
    const clave = claveDeRanura(claveEfectiva(fuenteMetrica.codigo, fuenteMetrica.dimensiones));
    const n = new Map<string, number>();
    let sinDato = 0;
    for (const it of itemsFuente) {
      const celda = celdaDe(it, clave);
      if (celda?.v == null) sinDato++;
      const id = celda?.fuente;
      if (id) n.set(id, (n.get(id) ?? 0) + 1);
    }
    return {
      fuentes: fuentesNombradas.map((f, i) => ({ ...f, patron: patronDe(i), n: n.get(f.id) ?? 0 })),
      sinDato,
    };
  }, [fuentesNombradas, fuenteMetrica, itemsFuente]);

  // El color propio del dato (el suyo o el de su partido), o `null`: la rampa por defecto
  // del tema. La rampa con que se pinta la sacan de él el mapa, la leyenda y los puntos.
  const tokens = useTokensMapa();
  const fuenteColor = useMemo(
    () => colorDelDato(fuenteMetrica, dato.color, partidos),
    [fuenteMetrica, dato.color, partidos],
  );
  // Un Δ (escala divergente) va siempre en `--div-*`: un tono solo no dice «sube» y «baja».
  const datoDivergente = escalaDe(fuenteMetrica) === "divergente";
  const pasosDato = useMemo(
    () => (datoDivergente ? tokens.div : rampaDeColor(fuenteColor, tokens.tema, tokens.seq)),
    [datoDivergente, fuenteColor, tokens.tema, tokens.seq, tokens.div],
  );

  // ── Qué dato puede llevar un punto ──────────────────────────────────────────
  // Un TOTAL (población, PIB, votos) no se hereda: el de España no es el de Madrid.
  // La población es el único total que el asentamiento tiene como propio, y con ella
  // cada punto lleva el suyo, en escala logarítmica sobre los del encuadre.
  const datoEsTotal = esTotalPorTerritorio(fuenteMetrica);
  const puntosConPoblacion = porPuntos && esPoblacionTotal(fuenteMetrica);
  const coloresPuntos = useMemo(
    () => (puntosConPoblacion && puntos ? coloresPoblacionPropia(puntos, pasosDato) : null),
    [puntosConPoblacion, puntos, pasosDato],
  );

  // ── El eje de comparación (Bloque 3) ────────────────────────────────────────
  // Con una comparación activa el lienzo se parte en dos: la A (todo lo de siempre)
  // y un ESPEJO pasivo que pinta la B con la MISMA geometría y la MISMA escala. Lo que
  // el lienzo necesita saber de la B sale de un solo hook.
  const cmpMapa = useComparacionMapa({
    itemsA: itemsColor,
    metrica: fuenteMetrica,
    crossCtx,
    color: fuenteColor,
    ubicacion: ambitoB
      ? {
          items: itemsBUbicacion,
          loading: territorioB.loading,
          nombreA: nombreDeAmbito(ambito),
          nombreB: nombreDeAmbito(ambitoB),
        }
      : null,
  });
  const quitarComparacion = useAppStore((s) => s.quitarComparacion);
  // Lo resuelto de la comparación se publica para el export (CSV con la B, PNG con
  // el rótulo), que vive en la cabecera y no tiene por qué volver a resolverlo.
  useEffect(() => {
    publicarComparacion(
      cmpMapa.comparando && cmpMapa.comparacion
        ? {
            eje: cmpMapa.comparacion.eje,
            itemsB: cmpMapa.itemsB,
            nombreA: cmpMapa.nombres.a,
            nombreB: cmpMapa.nombres.b,
            tipo: cmpMapa.tipo,
            rotulo: cmpMapa.rotulo,
          }
        : null,
    );
  }, [cmpMapa.comparando, cmpMapa.comparacion, cmpMapa.itemsB, cmpMapa.nombres, cmpMapa.tipo, cmpMapa.rotulo]);
  useEffect(() => () => publicarComparacion(null), []);

  // La consulta resaltada se puede evaluar sobre lo que se está mirando: una que lea
  // votos no sabe nada de los items de un indicador ni de un mapa sin dato (ningún
  // «ganador» que comparar) y pintaría el mapa entero en gris. Entonces se ignora y se ve
  // la coropleta. El dominio es el ACTIVO (`lib/core/dominioActivo.ts`): el de la medida, o
  // el de la lente sin medida; sin dato, ninguno.
  const dominioActivo = useDominioActivo();
  const idDominio = dominioActivo?.id ?? null;
  const consultaAplicable =
    activeMapQuery !== null && esConsultaAplicable(metricasDeConsulta(activeMapQuery), idDominio);

  // Clases de valor del dato activo («Clasificar» en el dominio de datos): si hay una
  // aplicada para ESTE indicador, el mapa pinta por clase en vez de en gradiente.
  const clasesDelDato = useClasesDelDato(fuenteMetrica);

  // ── Una lente que pinta por unidad (la de Gobierno; fase 6, H7) ────────────
  // Pinta una medida CATEGÓRICA que no viaja en las filas: quién gobierna cada unidad en el
  // año de la cinta. Cada feature se traduce a una unidad (su `entidad_id`, o su nivel y su
  // código oficial), se pide por `/api/datos` y se pinta por el camino general de las
  // categóricas (`coloresOverride`, la marca de lo heredado y la leyenda categórica).
  // Con un dato activo manda la coropleta, como con cualquier lente.
  const lenteUnidades = !fuenteMetrica ? (catalogo().lente(lens.kind)?.deUnidades ?? null) : null;
  const pintaPorUnidad = lenteUnidades !== null;
  const anioEje = useAppStore((s) => s.anioEje);
  const { activo: historicoActivo } = useHistorico();
  const miembrosLente = useMemo(() => {
    if (!pintaPorUnidad || !geom) return SIN_MIEMBROS;
    const d = catalogo().lente(lens.kind);
    return unidadesDeGeom(geom, nivel, (c) => d?.admiteCartografia(c) ?? true);
  }, [pintaPorUnidad, geom, nivel, lens.kind]);
  const tokensLente = useMemo(() => [...new Set(miembrosLente.values())], [miembrosLente]);
  const fechaLente = fechaDeLaLente({
    asOf,
    mapaConTiempo: historicoActivo || porPuntos,
    anioEje,
  });
  const celdasLente = useCeldasDeUnidades(lenteUnidades, tokensLente, fechaLente);
  // Lo que vale cada unidad pintada (por su clave), en el orden de la geometría; sin celda, `null`.
  const unidadesLente = useMemo((): CategoriaDeUnidad[] => {
    if (!pintaPorUnidad) return [];
    const out: CategoriaDeUnidad[] = [];
    const vistas = new Set<string>();
    for (const f of geom?.features ?? []) {
      const c = (f.properties as { clave?: unknown } | null)?.clave;
      if (typeof c !== "string" || !c || vistas.has(c)) continue;
      vistas.add(c);
      const tok = miembrosLente.get(c);
      out.push([c, (tok ? celdasLente.porToken.get(tok) : undefined) ?? null]);
    }
    return out;
  }, [pintaPorUnidad, geom, miembrosLente, celdasLente.porToken]);
  const leyendaLenteUnidades = useMemo(() => {
    if (!lenteUnidades) return null;
    const detalles = unidadesLente.flatMap(([, c]) => (c && "detalle" in c ? [c.detalle] : []));
    return {
      textos: lenteUnidades.leyenda,
      datos: leyendaDeCategorias(unidadesLente, { sinCategoria: lenteUnidades.sinCategoria }),
      atribucion: lenteUnidades.atribucion?.(detalles, locale) ?? [],
      cargando: celdasLente.cargando,
    };
  }, [lenteUnidades, unidadesLente, celdasLente.cargando, locale]);

  // La consulta resaltada que el mapa pinta, y lo que cumple (lo leen el color y la leyenda).
  const consultaPintada = lens.kind === "query" && consultaAplicable ? activeMapQuery : null;
  const matchesConsulta = useMemo(
    () => (consultaPintada ? evaluateQuery(itemsFuente, consultaPintada, crossCtx) : null),
    [consultaPintada, itemsFuente, crossCtx],
  );

  // La medida CATEGÓRICA que se pinta (fase 6, H5), si lo es: la del dato o, sin dato, la de la
  // lente. Da el color de cada unidad (el de su categoría) y la marca de lo heredado. Hoy ninguna
  // medida registrada lo es: `null`.
  const categoricaPintada = useMemo(
    () =>
      consultaPintada || pintaPorUnidad
        ? null
        : fuenteMetrica
          ? (esMedidaCategorica(fuenteMetrica) ? fuenteMetrica : null)
          : medidaCategoricaDeLente(lens),
    [consultaPintada, pintaPorUnidad, fuenteMetrica, lens],
  );

  const coloresOverride = useMemo(() => {
    // La consulta resaltada manda sobre la coropleta del dato, a CUALQUIER nivel: el
    // usuario la encendió a propósito desde «Consultas», y apagarla devuelve el
    // gradiente. Los items ya llevan los indicadores que lea (`indicadoresConsulta`).
    if (consultaPintada && matchesConsulta) {
      if (consultaPintada.mode === "gradient" && consultaPintada.gradientMetric) {
        return computeGradientColors(matchesConsulta, consultaPintada.gradientMetric, consultaPintada.highlightColor, crossCtx, {
          pasos: tokens.seq,
          div: tokens.div,
          tema: tokens.tema,
        });
      }
      return matchesConsulta.map((m) => ({ clave: m.clave, color: consultaPintada.highlightColor }));
    }

    // Una lente que pinta por unidad (Gobierno): el color de la categoría de cada una (su tinte si la hereda).
    if (pintaPorUnidad) return coloresDeCategorias(unidadesLente);

    // Un dato categórico: el color de la categoría de cada unidad (su tinte si la hereda), no
    // un gradiente. (Una lente categórica llega por `coloresDeLente`, abajo.)
    if (fuenteMetrica && categoricaPintada) return coloresCategoricos(itemsColor, categoricaPintada);

    // Clases del dato: color discreto por tramo, antes que el gradiente.
    if (fuenteMetrica && clasesDelDato) {
      return coloresPorClase(itemsColor, (it) => getMetricValue(it, fuenteMetrica, crossCtx), clasesDelDato.clases, tokens.seq);
    }

    // Fuente activa = dato concreto: coropleta (gradiente) del valor de la métrica
    // a CUALQUIER nivel (provincia, municipio, ccaa…). Ignora el lens base y precede
    // a las demás capas: la métrica ES lo que se representa. Los items ya vienen al
    // nivel activo (useTerritoryData) y enriquecidos con el indicador si aplica.
    if (fuenteMetrica) {
      // Con comparación, la escala es la COMÚN a los dos mapas: sin ella cada uno
      // normalizaría por su cuenta y el mismo valor saldría de dos colores.
      return computeGradientColors(itemsColor, fuenteMetrica, fuenteColor, crossCtx, {
        dominio: cmpMapa.dominio,
        pasos: tokens.seq,
        div: tokens.div,
        tema: tokens.tema,
      });
    }

    // Sin dato que pintar, los colores de la lente, si los da ella (fase 5, P6b): las de un dominio
    // (las electorales: ganador, ventaja, podio, participación) los calculan fuera del mapa con las
    // filas de la vista, que ya vienen simuladas y con los bloques fusionados. Las demás (el mapa
    // político, una consulta que no se puede evaluar), ninguno: `null`.
    return coloresDeLente(lens, itemsColor, tokens);
  }, [consultaPintada, matchesConsulta, pintaPorUnidad, unidadesLente, categoricaPintada, clasesDelDato, fuenteMetrica, fuenteColor, itemsColor, crossCtx, cmpMapa.dominio, tokens, lens]);

  // Los colores del espejo B de una comparación, por el mismo camino: los del dato con la escala
  // común (`coloresOverrideB`) o, si lo pinta la lente, los de la lente con las filas de la B.
  const pintaLaLente = !consultaPintada && !pintaPorUnidad && !fuenteMetrica;
  const coloresOverrideB = useMemo(
    () => cmpMapa.coloresOverrideB ?? (cmpMapa.comparando && pintaLaLente ? coloresDeLente(lens, cmpMapa.itemsB, tokens) : null),
    [cmpMapa.coloresOverrideB, cmpMapa.comparando, cmpMapa.itemsB, pintaLaLente, lens, tokens],
  );

  // La escala del dato en gradiente (la común de la comparación, o la suya): la de su color,
  // su leyenda y, con un Δ, la muestra de la ficha.
  const escalaDato = useMemo(
    () =>
      fuenteMetrica && !clasesDelDato
        ? (cmpMapa.escala ?? dominioGradiente(itemsColor, fuenteMetrica, crossCtx))
        : null,
    [fuenteMetrica, clasesDelDato, cmpMapa.escala, itemsColor, crossCtx],
  );
  // La rampa que la leyenda enseña: la de la consulta en gradiente o la del dato, con la
  // MISMA escala que el color (robusta p2–p98, o la común de la comparación; con un Δ, la
  // divergente). Sin gradiente (clases, gobierno, lentes electorales) va sin escala: la
  // leyenda solo toma de aquí el color de muestra de los puntos.
  const rampaLeyenda = useMemo(() => {
    if (consultaPintada && matchesConsulta) {
      const m = consultaPintada.gradientMetric;
      if (consultaPintada.mode !== "gradient" || !m) return null;
      return {
        pasos:
          escalaDe(m) === "divergente"
            ? tokens.div
            : rampaDeColor(consultaPintada.highlightColor, tokens.tema, tokens.seq),
        escala: dominioGradiente(matchesConsulta, m, crossCtx),
      };
    }
    return { pasos: pasosDato, escala: escalaDato };
  }, [consultaPintada, matchesConsulta, pasosDato, escalaDato, crossCtx, tokens.tema, tokens.seq, tokens.div]);

  // Lo que viene del nivel superior (la provincia que toma el gobierno de su comunidad) no
  // lleva trama —los «puntos» son la 2.ª fuente—: el tinte de su color (`coloresDeCategorias`)
  // y un contorno discontinuo, que el mapa pinta con la marca de lo heredado (§4.2.4). Una lente
  // que pinta por unidad lleva solo esa marca; una medida categórica de las filas, la MISMA marca
  // (`marcaHeredados`) además de las tramas de fuente; sin ellas, las tramas de siempre (la misma
  // referencia).
  const tramasMapa = useMemo(
    () =>
      pintaPorUnidad
        ? [marcaDeCategorias(unidadesLente)]
        : categoricaPintada
          ? [...tramasFuente, marcaHeredados(itemsColor, categoricaPintada)]
          : tramasFuente,
    [pintaPorUnidad, unidadesLente, categoricaPintada, itemsColor, tramasFuente],
  );

  // Grupos cuyo VALOR ya se está viendo (sus miembros llevan el color del grupo). Para
  // esos, el relleno de identidad translúcido sobra y además mentiría: teñiría el color
  // de la coropleta y dos grupos con el mismo valor se leerían distintos. La identidad
  // la sigue llevando el borde del grupo (y su chip en la pestaña Grupos). Un grupo que
  // no llega a tener valor —sin dato en ninguno de sus miembros— conserva su relleno.
  //
  // Si lo pinta una lente que dice qué filas tienen valor (`conValor`: las electorales, un ganador o
  // una participación), manda ella; si no, tener color. Sin colores (una consulta que no se puede
  // evaluar sobre el resultado), lo que diga la lente del dato.
  const datoMetrica = dato.metrica;
  const gruposPorValor = useMemo(() => {
    if (colorPorGrupo.porCodigo.size === 0) return [];
    const conColor = coloresOverride ? new Set(coloresOverride.map((c) => c.clave)) : null;
    const conValor = coloresOverride
      ? pintaLaLente ? conValorDeLente(lens) : null
      : conValorDeLente(lenteDelDato(datoMetrica));
    const ids = new Set<string>();
    for (const [codigo, { grupo, agregado }] of colorPorGrupo.porCodigo) {
      const hayValor = conValor ? conValor(agregado) : conColor ? conColor.has(codigo) : false;
      if (hayValor) ids.add(grupo.id);
    }
    return [...ids];
  }, [colorPorGrupo, coloresOverride, pintaLaLente, lens, datoMetrica]);

  // Clave de encuadre: la cámara solo se reencuadra al NAVEGAR (cambio de nivel o
  // de ámbito activo), no al expandir/colapsar unidades ni al tocar grupos.
  const fitKey = `${nivel}:${ambitoKey(ambito)}`;

  // ── Navegación por zoom (LOD por viewport, como un mapa normal): al acercarse, las unidades visibles
  // se despliegan en sus hijas (y en sus nietas); al alejarse se agrupan en su padre. Se materializa
  // fijando la "frontera de detalle" (expandidas/colapsadas) y el bbox de la capa del encuadre. En
  // cualquier vista de un país o de algo dentro de él con un nivel por debajo (fase 3, C11: antes, solo
  // las provincias de toda España), con los zooms de sus niveles (`usePlanZoom`, `lib/core/zoomNav.ts`).
  // Con el modo libre (la vista recortada a los grupos) no hay frontera que fijar.
  const libreActivo = modoLibre && codigosDelModoLibre(selectionGroups, nivel).length > 0;
  const planVista = usePlanZoom();
  const planZoom = navegacionZoom && !libreActivo ? planVista : null;
  // Las unidades de la vista en el escenario (las reales y las virtuales vivas): las filas de su nivel
  // que conoce el punto único (`filasNivel`, fase 3, C6b).
  const unidadesEscenario = useMemo(
    () => new Set(filasNivel(nivel, { real: true }).map((p) => p.clave)),
    [filasNivel, nivel],
  );
  const handleViewportChange = useCallback(
    (zoom: number, cadenas: readonly CadenaVisible[], bounds: BBox, zoomEncuadre: number | null) => {
      if (!planZoom) return;
      // Los umbrales, corridos para que el encuadre del ámbito enseñe el nivel de la vista.
      const plan = anclarAlEncuadre(planZoom, zoomEncuadre);
      const banda = bandaPorZoom(zoom, plan);
      // Las unidades del padre en la jerarquía EFECTIVA (fase 3, C5b: ya no hay lista propia).
      const padres = plan.padre ? hierarchy.unidadesDe(plan.padre) : [];
      // Las unidades visibles por su clave (la de una unidad desplegada llega por su cadena de
      // antepasados); las VIRTUALES, solo si son de la vista (`unidadesVisibles`).
      const visibles = unidadesVisibles(cadenas, plan.hijas, (c) => hierarchy.claveDeCodigo(c, nivel), unidadesEscenario);
      const deseada = fronteraPorBanda(banda, plan, visibles, padres);
      // Solo actualiza el store si algo cambió (evita renders redundantes en cada moveend).
      if (
        !mismosCodigos(deseada.expandidas, expandidas) ||
        !mismosCodigos(deseada.colapsadas, colapsadas)
      ) {
        setFrontera(deseada.expandidas, deseada.colapsadas);
      }
      // La banda que carga un nivel por bbox: el encuadre recortado y redondeado a su rejilla (carga solo
      // lo visible). Fuera de ella → null (no se carga nada por bbox).
      const nuevoBbox = bboxDeLaBanda(banda, plan, bounds);
      if (!sameBbox(nuevoBbox, viewportBbox)) setViewportBbox(nuevoBbox);
    },
    [planZoom, hierarchy, nivel, unidadesEscenario, expandidas, colapsadas, viewportBbox, setFrontera, setViewportBbox],
  );

  // ── Ficha de información al pasar el cursor (hover) ─────────────────────────
  // La mecánica (seguir al cursor / fijarse al mantenerse quieto) vive en el hook;
  // el contenido, en `lib/core/tooltip.ts`. Aquí solo se juntan: este componente es
  // el único que sabe a la vez QUÉ está pintado y QUÉ dato lo pinta, así que la
  // ficha no puede contar algo distinto del color del territorio.
  const {
    estado: ficha,
    alHover,
    alEntrarEnFicha,
    alSalirDeFicha,
    cerrar: cerrarFicha,
  } = useTooltipFijable({ activo: fichaHover && hoverDisponible });

  const handleHover = useCallback(
    (codigo: string | null, punto?: Punto) => {
      hoverTerritory(codigo);
      alHover(codigo, punto);
    },
    [hoverTerritory, alHover],
  );

  // Hover sobre un punto. La ficha se identifica con un prefijo (`punto:…`) para no
  // confundirla con la de un territorio, y el último punto se recuerda aunque el cursor
  // salga: la ficha fijada tiene que seguir teniendo contenido mientras se va hacia ella.
  // El Inspector sigue al territorio del que el punto toma el color.
  const [puntoHover, setPuntoHover] = useState<PropsPuntoPintado | null>(null);
  const handleHoverPunto = useCallback(
    (p: PropsPuntoPintado | null, punto?: Punto) => {
      if (p) setPuntoHover(p);
      hoverTerritory(p?.heredado ? p.origen : null);
      alHover(p ? `${PREFIJO_FICHA_PUNTO}${p.clave}` : null, punto);
    },
    [hoverTerritory, alHover],
  );

  // Clic en un punto: se selecciona el territorio que lo contiene al nivel pintado
  // (el asentamiento todavía no es un sujeto del Inspector por sí mismo).
  const codigosPintados = useMemo(() => new Set(itemsFuente.map((i) => i.clave)), [itemsFuente]);
  const handleClickPunto = useCallback(
    (p: PropsPuntoPintado) => {
      const contenedor = candidatosDeColor(p).slice(1).find((c) => codigosPintados.has(c));
      if (contenedor) selectTerritory(contenedor);
    },
    [codigosPintados, selectTerritory],
  );

  // El espejo emite el hover en SUS coordenadas; la ficha se coloca respecto al lienzo
  // entero, así que se le suma dónde está la celda del espejo.
  const celdaBRef = useRef<HTMLDivElement | null>(null);
  const handleHoverB = useCallback(
    (codigo: string | null, punto?: Punto) => {
      const celda = celdaBRef.current;
      handleHover(
        codigo,
        punto && celda ? { x: punto.x + celda.offsetLeft, y: punto.y + celda.offsetTop } : punto,
      );
    },
    [handleHover],
  );

  // Las dos instancias de MapLibre, para sincronizar sus cámaras. Estado y no refs:
  // el efecto tiene que volver a correr cuando el espejo se monta o se desmonta.
  const [mapas, setMapas] = useState<{ a: MapaLibre | null; b: MapaLibre | null }>({ a: null, b: null });
  const onMapaA = useCallback((m: MapaLibre | null) => setMapas((s) => ({ ...s, a: m })), []);
  const onMapaB = useCallback((m: MapaLibre | null) => setMapas((s) => ({ ...s, b: m })), []);
  const ejeCmp = cmpMapa.comparacion?.eje ?? null;
  useEffect(() => {
    // En el eje ubicación son dos sitios distintos: cada mapa encuadra el suyo.
    if (!mapas.a || !mapas.b || ejeCmp === "ubicacion") return;
    return sincronizarCamaras(mapas.a, mapas.b);
  }, [mapas, ejeCmp]);

  // Clic en el fondo (mar/zona sin ubicación): cierra la ficha que hubiera fijada y
  // suelta el foco. La vista NO se toca; el Inspector cae en la ubicación por defecto
  // del ámbito que se observa (o conserva la última clicada si no la hay).
  const handleBackgroundClick = useCallback(() => {
    cerrarFicha();
    clearTerritory();
  }, [cerrarFicha, clearTerritory]);

  // ── Menú contextual de la ubicación (clic derecho) ──────────────────────────
  // Estado LOCAL y efímero, como la ficha de hover: dónde está abierto un menú no es
  // parte de la vista, no se comparte por URL ni se persiste. Guarda las `props` de
  // la feature porque son las que distinguen una unidad base de un hijo desplegado.
  // Lleva dentro la clave de encuadre con la que se abrió: navegar (cambiar de nivel
  // o de ámbito) deja el menú apuntando a una ubicación que ya no está pintada. Se
  // DERIVA en el render en vez de limpiarse con un efecto — un efecto que llama a
  // setState encadena un render de más y, sobre todo, deja ver el menú viejo un
  // fotograma sobre el mapa nuevo.
  const [menuAbierto, setMenu] = useState<
    { codigo: string; punto: Punto; props: Record<string, unknown>; fitKey: string } | null
  >(null);
  const menu = menuAbierto?.fitKey === fitKey ? menuAbierto : null;

  const cerrarMenu = useCallback(() => setMenu(null), []);

  const abrirMenu = useCallback(
    (codigo: string, punto: Punto, props: Record<string, unknown>) => {
      // La ficha de hover ocupa ese mismo hueco y se quedaría debajo del menú.
      cerrarFicha();
      setMenu({ codigo, punto, props, fitKey });
    },
    [cerrarFicha, fitKey],
  );

  const accionesMenu = useMemo(() => {
    if (!menu) return [];
    const grupoActivo = selectionGroups.find((g) => g.id === activeGroupId) ?? null;
    return accionesMenuUbicacion({
      codigo: menu.codigo,
      props: menu.props,
      nivel,
      hierarchy,
      gestoDetallePosible,
      expandidas,
      enGrupoActivo: grupoContiene(grupoActivo, menu.codigo, nivel),
      // Sin grupo activo y con el cupo lleno, `toggleInActiveGroup` no tiene dónde
      // meterla y se queda en nada: mejor decirlo que fingir que se hizo.
      topeGruposAlcanzado: grupoActivo == null && selectionGroups.length >= MAX_GROUPS,
      hayDivisiones,
      profundidadDivisiones,
      // Independizar crea una virtual que choca con CUALQUIER reasignación del hijo, fechada o no.
      tieneReasignacion: (m) => reasignaciones.some((r) => r.hijo.nivel === m.nivel && r.hijo.codigo === m.codigo),
      drillPath,
    }, locale);
  }, [menu, nivel, hierarchy, gestoDetallePosible, expandidas, selectionGroups, activeGroupId, hayDivisiones, profundidadDivisiones, reasignaciones, drillPath, locale]);

  // Las acciones del menú son LAS MISMAS que ejecutan el teclado y la barra: se
  // despachan por `useTerritoryInteraction` / el store, nunca tocando la frontera a
  // mano (ver la cabecera de `useTerritoryInteraction.ts`).
  // `switch` exhaustivo, no `if/else`: mientras esto fue
  // `if (id === "grupo") … else gestoDetalle(…)`, cualquier acción nueva caía en el
  // `else` y desplegaba la ubicación en vez de hacer lo suyo, sin error ni test en rojo.
  const ejecutarAccionMenu = useCallback(
    (id: AccionMenuId) => {
      if (!menu) return;
      switch (id) {
        case "grupo":
          toggleInActiveGroup(menu.codigo);
          break;
        case "reasignar": {
          // Estado de la vista, no la BD. Una unidad virtual se mueve reescribiendo su padre
          // (no tiene reasignación propia); el resto abre el diálogo con el nivel REAL de la
          // feature (un hijo desplegado no es del nivel de la vista).
          const oficial = codigoOficial(menu.codigo);
          if (esVirtual(oficial)) {
            const idVirtual = idDeVirtual(oficial);
            if (idVirtual === null) return;
            abrirMoverVirtual(idVirtual);
            break;
          }
          const n = nivelDeFeature(menu.codigo, menu.props, nivel, hierarchy);
          if (n == null) return;
          abrirReasignacion(menu.codigo, menu.props, n);
          break;
        }
        case "independizar": {
          // También estado de la vista: crea la unidad virtual intermedia con este único
          // hijo, después de pedir su nombre.
          const n = nivelDeFeature(menu.codigo, menu.props, nivel, hierarchy);
          if (n == null) return;
          // Las divisiones del mundo, los municipios y las secciones no tienen la arista a su
          // padre en la jerarquía: la feature es quien la trae.
          void crearVirtual([{ nivel: n, codigo: codigoOficial(menu.codigo) }], {
            padresDeclarados: padresDeclaradosDeFeature(menu.codigo, n, menu.props, hierarchy, drillPath),
          });
          break;
        }
        case "inferiores":
        case "superior":
          gestoDetalle(menu.codigo, { collapse: collapseDeAccion(id), props: menu.props });
          break;
      }
      setMenu(null);
    },
    [menu, gestoDetalle, toggleInActiveGroup, abrirReasignacion, abrirMoverVirtual, crearVirtual, nivel, hierarchy, drillPath],
  );

  const { indicadores } = useIndicadores();
  // El dato que pinta el mapa, con su expresión: «PIB PPA per cápita». Antes se
  // buscaba el nombre por clave EFECTIVA en un índice por código y, con cualquier
  // expresión que no fuera la de defecto, caía a «Indicador pib».
  const nombreDato = fuenteMetrica ? nombreMetrica(fuenteMetrica, indicadores, locale) : null;
  // Los demás indicadores del item van por clave efectiva: misma regla.
  const rotularClave = useCallback((clave: string) => nombreDeClave(clave, indicadores, locale), [indicadores, locale]);
  // Cómo se llama el total que los puntos no heredan, para decirlo en su ficha.
  const etiquetaDatoTotal = datoEsTotal ? nombreDato : null;

  // La vigencia de cada linde histórica, indexada por código. Sale de las `properties`
  // de la propia geometría —que es quien sabe QUÉ versión de la linde se está pintando—
  // y no de una consulta aparte: preguntar por separado podría contestar sobre otra
  // versión de la misma entidad y la ficha contaría una fecha que el mapa no dibuja.
  // El año que el menú lleva al explorador: solo el del mapa histórico.
  const asOfMapa = useAppStore((s) => s.asOf);
  const asOfExplorador = historicoActivo ? asOfMapa : null;
  const vigencias = useMemo(() => {
    if (!historicoActivo || !geom) return null;
    const m = new Map<string, VigenciaFicha>();
    // Nombre de cada unidad, para decir «Dependencia de X» con el soberano que se ve.
    const nombres = new Map<string, string>();
    for (const f of geom.features) {
      const q = f.properties as { clave?: string; nombre?: string };
      if (q?.clave && typeof q.nombre === "string") nombres.set(q.clave, q.nombre);
    }
    for (const f of geom.features) {
      const p = f.properties as {
        clave?: string;
        vigencia_desde?: string | null;
        vigencia_hasta?: string | null;
        precision?: string | null;
        tipo?: string | null;
        tipo_etiqueta?: string | null;
        principal?: string | null;
      };
      if (!p?.clave) continue;
      if (p.vigencia_desde === undefined && p.vigencia_hasta === undefined) continue;
      m.set(p.clave, {
        desde: p.vigencia_desde ?? null,
        hasta: p.vigencia_hasta ?? null,
        precision: p.precision ?? null,
        tipo: p.tipo ?? null,
        tipoEtiqueta: p.tipo_etiqueta ?? null,
        dependenciaDe:
          typeof p.principal === "string" && p.principal !== p.clave
            ? (nombres.get(p.principal) ?? null)
            : null,
      });
    }
    return m;
  }, [historicoActivo, geom]);

  const contenidoFicha = useMemo(() => {
    if (!ficha) return null;
    // Un punto: su ficha envuelve la del territorio del que toma el color, ya
    // construida aquí abajo, para que no pueda contar un valor distinto del que pinta.
    if (ficha.codigo.startsWith(PREFIJO_FICHA_PUNTO)) {
      const p = puntoHover;
      if (!p || `${PREFIJO_FICHA_PUNTO}${p.clave}` !== ficha.codigo) return null;
      return fichaDePunto(p, p.origen && p.heredado ? fichaDeCodigo(p.origen) : null, {
        datoTotal: etiquetaDatoTotal,
        poblacionPropia: puntosConPoblacion,
      }, locale);
    }
    return fichaDeCodigo(ficha.codigo);

    function fichaDeCodigo(codigo: string) {
      // En el eje ubicación el espejo pinta OTRO sitio: sus ubicaciones no están en A.
      const enA = itemsFuente.find((i) => i.clave === codigo);
      const item = enA ?? (ambitoB ? cmpMapa.itemsB.find((i) => i.clave === codigo) : undefined);
      if (!item) return null;
      const codigoIndicador =
        fuenteMetrica?.kind === "indicador"
          ? claveEfectiva(fuenteMetrica.codigo, fuenteMetrica.dimensiones)
          : undefined;
      // Con comparación, la ficha enseña la misma ubicación en la B y la Δ.
      const valorB = cmpMapa.comparando ? cmpMapa.valorBDe(codigo) : null;
      // Celda a celda solo tiene sentido con la misma geometría (tiempo, escenario).
      const comparacionFicha = cmpMapa.comparando && !ambitoB
        ? {
            etiquetaB: cmpMapa.nombres.b,
            valorB,
            delta: comparar(cmpMapa.valorDe(item), valorB, cmpMapa.tipo),
            tipo: cmpMapa.tipo,
          }
        : null;
      const valorDato = fuenteMetrica ? getMetricValue(item, fuenteMetrica, crossCtx) : null;
      const datoFicha: DatoFicha | null = fuenteMetrica
        ? {
            // El catálogo nombra mejor un indicador que su etiqueta genérica.
            label: nombreDato ?? metricLabel(fuenteMetrica, locale),
            valor: valorDato,
            tipo: getDescriptor(fuenteMetrica, locale).tipo,
            // Con un Δ, el color de ESTA ubicación en la rampa divergente: el de la muestra
            // no diría si sube o baja.
            color: datoDivergente
              ? typeof valorDato === "number" && esDominioDivergente(escalaDato)
                ? colorDivergente(valorDato, escalaDato, pasosDato)
                : undefined
              : (fuenteColor ?? colorDeMuestra(pasosDato)),
            // La de su celda: la de un indicador aunque no tenga valor (bloqueado por su
            // licencia); la de una medida de dominio, la que diga su descriptor.
            procedencia: celdaDe(item, fuenteMetrica, lecturaCruzada(fuenteMetrica, crossCtx))?.origen,
            // Con varias fuentes: cuál aportó el valor y qué dicen las otras.
            ...(codigoIndicador ? fuentesDeItem(item, codigoIndicador, fuentesNombradas) : {}),
            ...(fuenteMetrica.kind === "formula"
              ? { traza: trazaParaFicha(trazar(item, fuenteMetrica.formula), locale) }
              : {}),
          }
        : null;
      // Si la pinta un grupo, la segunda línea: el valor del GRUPO, el que explica su color (el mismo
      // que el Inspector, la Tabla y la exportación). La primera sigue siendo el dato propio.
      const pintadoPor = fuenteMetrica && enA ? colorPorGrupo.porCodigo.get(codigo) : undefined;
      const grupoFicha = pintadoPor && fuenteMetrica
        ? {
            label: pintadoPor.grupo.label,
            valor: getMetricValue(pintadoPor.agregado, fuenteMetrica, crossCtx),
            tipo: getDescriptor(fuenteMetrica, locale).tipo,
            procedencia: celdaDe(pintadoPor.agregado, fuenteMetrica, lecturaCruzada(fuenteMetrica, crossCtx))?.origen,
          }
        : null;
      // El título es el nombre de la unidad, que llega ya en el idioma de la página (fase 3, C4).
      return construirFicha(item, {
        comparacion: comparacionFicha,
        vigencia: vigencias?.get(codigo) ?? null,
        nivelLabel: etiquetaNivel(nivel, etiquetaDeNivel(hierarchy, nivel, "sing", locale), "sing", locale),
        // Aquí y no en un memo aparte: el catálogo puede llegar después que los indicadores.
        nombresIndicadores: Object.fromEntries(
          indicadores.map((i) => [i.codigo, etiquetaCatalogo("indicador", i.codigo, "nombre", i.nombre, locale)]),
        ),
        rotularClave,
        etiquetaPlural: (n) => etiquetaServidaDeNivel(hierarchy, n, "plur"),
        codigoDatoActivo: codigoIndicador,
        // Lo que cuenta el dominio de lo que se pinta (el activo): así la ficha no puede contar
        // un resultado electoral bajo una coropleta de población, ni sin dato.
        aportacion: INTERFAZ.ficha(idDominio, item, { dato: datoFicha, comparacion: comparacionFicha, locale }),
        // Con una lente que pinta por unidad (Gobierno), lo que dice ella de su celda: quién gobierna,
        // que es lo que explica el color.
        gobierno: lenteUnidades?.ficha
          ? lenteUnidades.ficha(celdasLente.porToken.get(miembrosLente.get(codigo) ?? ""), celdasLente.cargando, locale)
          : null,
        dato: datoFicha,
        grupo: grupoFicha,
      }, locale);
    }
  }, [
    ficha, puntoHover, itemsFuente, colorPorGrupo, fuenteMetrica, idDominio, fuenteColor, pasosDato, datoDivergente, escalaDato,
    crossCtx, hierarchy, nivel, indicadores, rotularClave, nombreDato, cmpMapa, ambitoB, vigencias, fuentesNombradas, etiquetaDatoTotal,
    puntosConPoblacion, trazar, lenteUnidades, celdasLente, miembrosLente, locale,
  ]);

  // Con la consulta resaltada, lo que no casa SÍ tiene dato y no cumple: «gris = no cumple
  // la consulta», como dice su leyenda, y no el «sin dato» (sin relleno) del resto de modos.
  const restoMapa = lens.kind === "query" && consultaAplicable && activeMapQuery ? "no-cumple" : "sin-dato";

  const mapMode = useMemo<MapMode>(() => {
    // Fuente = dato concreto o consulta resaltada: el override manda y precede a la
    // lens base. Con una consulta sin coincidencias el override es la lista vacía
    // (todo gris), que es exactamente lo que significa «nada cumple la consulta». Las
    // lentes que dan sus colores declaran el modo de colores propios (`simulado`).
    if (coloresOverride && (fuenteMetrica || lens.kind === "query" || pintaPorUnidad)) {
      return { kind: "simulado" };
    }
    return lensToMapMode(lens);
  }, [lens, fuenteMetrica, coloresOverride, pintaPorUnidad]);

  // Mismo cálculo que hace `ElectionMap` (la vecindad se recuerda por identidad de `geom`):
  // aquí solo se lee si tuvo que renunciar a separar vecinas, si hay dependencias con un
  // color de la familia del de su metrópoli y cuántas unidades llevan color de atlas (las
  // que son un país de hoy), para decirlo en la leyenda. Nada de eso depende del tema.
  const { politicoDegradado, politicoDependencias, politicoAtlas } = useMemo(() => {
    const p = mapMode.kind === "politico" && geom ? coloreadoPolitico(geom) : null;
    const atlas: "ninguno" | "todos" | "parte" =
      !p || p.conAtlas === 0 ? "ninguno" : p.conAtlas === p.colores.length ? "todos" : "parte";
    return {
      politicoDegradado: p?.degradado ?? false,
      politicoDependencias: p?.dependencias.length ?? 0,
      politicoAtlas: atlas,
    };
  }, [mapMode.kind, geom]);

  return (
    <div className="relative w-full h-full bg-surface-2">
      {/* Una fuente histórica que no dice nada de esa fecha sigue siendo un mapa: con el «Sin
          datos.» de abajo desaparecía todo, también la cinta para irse a otro año, el selector
          para elegir otra fuente y el aviso que explica por qué está vacío. */}
      {geom && (items.length > 0 || porEncuadre || (estadoFronterasHist !== "ok" && geom.features.length === 0)) ? (
        <>
          {/* Con la comparación activa, dos celdas: A a la izquierda (arriba por debajo
              de `lg`, como el panel, §8) y el espejo B a la derecha (abajo). Los overlays
              del lienzo siguen anclados al lienzo ENTERO, no a una celda: no se mueven de
              donde estaban. */}
          <div
            className={
              cmpMapa.comparando
                ? "absolute inset-0 grid grid-rows-2 lg:grid-rows-1 lg:grid-cols-2"
                : "absolute inset-0"
            }
          >
            {/* `h-full w-full` explícitos: fuera del grid nada da alto a la celda, y un
                contenedor de MapLibre sin alto es un canvas de 0 px que no pinta ni
                responde al ratón. Pasó, y no se vio porque se verificaba comparando. */}
            <div className="relative min-h-0 min-w-0 h-full w-full">
              <ElectionMap
                geom={geom}
                results={itemsColor}
                mode={mapMode}
                coloresOverride={coloresOverride}
                tramas={tramasMapa}
                selectedCodigo={selectedCodigo}
                selectionGroups={gruposDibujados}
                gruposVisibles={gruposVisibles}
                gruposEstilo={gruposEstilo}
                gruposPorValor={gruposPorValor}
                onClickFeature={selectTerritory}
                onHoverFeature={handleHover}
                onGroupToggle={toggleInActiveGroup}
                onLodGesture={gestoDetalle}
                onContextMenuFeature={abrirMenu}
                onCerrarMenu={cerrarMenu}
                onBackgroundClick={handleBackgroundClick}
                fitKey={fitKey}
                encuadreVacio={estadoFronterasHist === "ok" ? undefined : ENCUADRE_MUNDO}
                zoomNavEnabled={planZoom !== null}
                onViewportChange={handleViewportChange}
                onMapa={onMapaA}
                puntos={puntos}
                soloPuntos={porPuntos}
                fronterasVisibles={fronterasVisibles}
                capasBase={capasBase}
                // Fronteras del nivel superior con la jerarquía del escenario (el
                // interruptor las vacía: así el mapa no sostiene geometría que no pinta).
                fronterasSuperiores={fronterasSuperiores ? padresGeom : null}
                fronterasSuperioresVisibles={fronterasSuperiores}
                contextoMundial={paisAfectado ? paisGeomEf : null}
                cartografiaContexto={cartografiaContexto ?? null}
                contextoEnEspera={cartografiaContexto === undefined}
                onHoverPunto={handleHoverPunto}
                onClickPunto={handleClickPunto}
                onVistaPuntos={handleVistaPuntos}
                heredarColor={!datoEsTotal}
                coloresPuntos={coloresPuntos}
                resto={restoMapa}
                segundaOpinion={geomSegunda}
              />
            </div>
            {cmpMapa.comparando && (
              <div
                ref={celdaBRef}
                className="relative min-h-0 min-w-0 h-full w-full border-t lg:border-t-0 lg:border-l border-border-strong"
              >
                {/* El espejo: misma geometría, los items de la B, la escala común, la misma
                    selección resaltada. Pasivo: solo emite hover.
                    En el eje ubicación NO se monta hasta tener SU geometría: montarlo con la
                    de A encuadraba la cámara en el sitio de A y ya no la movía. */}
                {ambitoB && !territorioB.geom ? (
                  <div className="absolute inset-0 grid place-items-center">
                    <LoadingRow label={t("mapa.lienzo.cargandoOtroAmbito")} />
                  </div>
                ) : (
                <ElectionMap
                  geom={ambitoB ? estamparRangos(territorioB.geom!, coordB.nivel, hierarchy) : geom}
                  results={cmpMapa.itemsB}
                  mode={mapMode}
                  coloresOverride={coloresOverrideB}
                  selectedCodigo={selectedCodigo}
                  selectionGroups={gruposDibujados}
                  gruposVisibles={gruposVisibles}
                  gruposEstilo={gruposEstilo}
                  gruposPorValor={gruposPorValor}
                  onHoverFeature={handleHoverB}
                  fitKey={ambitoB ? `${coordB.nivel}:${ambitoKey(ambitoB)}` : fitKey}
                  zoomNavEnabled={false}
                  principal={false}
                  interactivo={false}
                  onMapa={onMapaB}
                  // Los mismos puntos que la A, coloreados con los items de la B. En el
                  // eje ubicación la B mira otro sitio y no tiene puntos pedidos.
                  puntos={ambitoB ? null : puntos}
                  soloPuntos={porPuntos}
                  fronterasVisibles={fronterasVisibles}
                  capasBase={capasBase}
                  // Las del ámbito que dibuja la B: el suyo si lo tiene, si no las de A.
                  fronterasSuperiores={
                    fronterasSuperiores
                      ? ambitoB
                        ? territorioB.padresGeom
                        : padresGeom
                      : null
                  }
                  fronterasSuperioresVisibles={fronterasSuperiores}
                  contextoMundial={
                    ambitoB
                      ? territorioB.paisAfectado ? territorioB.paisGeomEf : null
                      : paisAfectado ? paisGeomEf : null
                  }
                  cartografiaContexto={cartografiaContexto ?? null}
                  contextoEnEspera={cartografiaContexto === undefined}
                  heredarColor={!datoEsTotal}
                  coloresPuntos={coloresPuntos}
                />
                )}
              </div>
            )}
          </div>
          <MapControls />
          {cmpMapa.comparando && (
            <BarraComparacion
              rotulo={cmpMapa.rotulo}
              loading={cmpMapa.loading}
              sinDato={cmpMapa.sinDato}
              motivo={cmpMapa.motivoSinDato}
              nombreB={cmpMapa.nombres.b}
              onQuitar={quitarComparacion}
            />
          )}
          <AccionesUbicacion />
          <AvisoFronterasHist />
          {porEncuadre && items.length === 0 && (
            <div
              role="status"
              className="pointer-events-none absolute left-1/2 top-4 z-10 flex max-w-sm -translate-x-1/2 flex-col items-center gap-1 rounded-lg border border-border-strong bg-surface-1/97 px-3 py-2 text-center shadow-xl backdrop-blur"
            >
              {loading ? (
                <LoadingRow label={t("mapa.lienzo.cargando")} />
              ) : (
                <>
                  <span className="text-sm text-fg">{error?.message}</span>
                  <span className="text-xs text-fg-muted">{t("mapa.lienzo.demasiadasUnidadesAcercate")}</span>
                </>
              )}
            </div>
          )}
          {menu && (
            <MenuUbicacion
              titulo={
                typeof menu.props.nombre === "string" ? menu.props.nombre : menu.codigo
              }
              subtitulo={etiquetaNivelFeature(menu.codigo, menu.props, nivel, hierarchy, locale)}
              acciones={accionesMenu}
              punto={menu.punto}
              onAccion={ejecutarAccionMenu}
              onCerrar={cerrarMenu}
              enlaceExplorador={enlaceExploradorDeFeature(menu.codigo, menu.props, nivel, hierarchy, asOfExplorador)}
            />
          )}
          {dialogoReasignacion}
          {dialogoVirtual}
          <MapLegend
            fuentes={fuentesLeyenda}
            politicoDegradado={politicoDegradado}
            politicoDependencias={politicoDependencias > 0}
            politicoAtlas={politicoAtlas}
            comparacion={cmpMapa.comparando ? cmpMapa.nombres : null}
            deUnidades={leyendaLenteUnidades}
            rampa={rampaLeyenda}
            puntos={
              porPuntos
                ? {
                    n: puntos?.features.length ?? 0,
                    truncado: puntosTruncados,
                    cargando: cargandoPuntos,
                    regla: puntosConPoblacion ? "propia" : datoEsTotal ? "total" : "hereda",
                  }
                : null
            }
          />
          {ficha && contenidoFicha && (
            <MapTooltip
              contenido={contenidoFicha}
              punto={ficha.punto}
              fijada={ficha.fijada}
              onEnter={alEntrarEnFicha}
              onLeave={alSalirDeFicha}
              onClose={cerrarFicha}
            />
          )}
        </>
      ) : (
        <div className="absolute inset-0 grid place-items-center p-6">
          {/* El error va ANTES que la espera: `loading` se deriva de `!data`, así que
              una consulta fallida lo deja en `true` y esta vista decía «cargando»
              indefinidamente. */}
          {error instanceof NivelDemasiadoGrandeError ? (
            // Un nivel que no se dibuja ni por padres: un aviso, sin reintentar (no es un fallo).
            <div role="status" className="flex max-w-sm flex-col items-center gap-2 text-center">
              <Info className="h-6 w-6 text-fg-muted" aria-hidden />
              <span className="text-sm text-fg">{error.message}</span>
              <span className="text-xs text-fg-muted">{t("mapa.lienzo.demasiadasUnidadesAyuda")}</span>
            </div>
          ) : error ? (
            <div role="alert" className="flex max-w-sm flex-col items-center gap-2 text-center">
              <TriangleAlert className="h-6 w-6 text-danger" aria-hidden />
              <span className="text-sm text-fg">{t("mapa.lienzo.errorDatos")}</span>
              <span className="text-xs text-fg-muted">{error.message}</span>
              <button
                className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs text-fg-muted hover:border-border-strong hover:text-fg"
                onClick={() => void qc.invalidateQueries()}
              >
                <RotateCcw className="h-3 w-3" aria-hidden />
                {t("toast.reintentar")}
              </button>
            </div>
          ) : loading ? (
            <LoadingRow label={t("mapa.lienzo.cargando")} />
          ) : (
            <span className="text-sm text-fg-subtle">{t("mapa.lienzo.sinDatos")}</span>
          )}
        </div>
      )}
    </div>
  );
}
