/**
 * EL CATÁLOGO ELECTORAL EN LA APP (fase 5, P5): lo que `/api/catalogo` sirve del dominio electoral
 * (`servidor/catalogo.ts`) —las jurisdicciones con sus periodos (cada elección con su veredicto y sus
 * capacidades) y los valores por defecto de sus plantillas de consulta, el vocabulario (sistemas,
 * métodos de reparto y ámbitos de barrera) y las reglas de familia de siglas (P10b)— y el registro de
 * donde lo leen los rótulos (`rotulos.ts`), las capacidades (`capacidades.ts`), las plantillas
 * (`plantillas.ts`) y `normalizeSigla` (`lib/clasificacion/normalize.ts`).
 *
 * Las familias de siglas se usan síncronas en muchos sitios (consultas, bloques, series, fusiones) y
 * tienen que estar antes de calcular nada con ellas: el lienzo no arranca sin el catálogo
 * (`esperaDeArranqueElectoral`, que espera el `EsperarCartografias` del Workbench por el registro de
 * dominios), y la primera consulta del catálogo reutiliza esa misma petición.
 *
 * Es un registro de módulo, como el de los textos del catálogo en otro idioma (`lib/i18n/catalogo.ts`):
 * son datos de solo lectura e iguales para todos, y quien los lee (el `Dominio`, el store, funciones
 * puras) no tiene React a mano. Lo rellena la consulta (`CONSULTA_CATALOGO_ELECTORAL`) al llegar, antes
 * de entregar los datos: `useElecciones` no da la lista hasta tenerlo, así que lo que se pinta con la
 * lista ya lo encuentra. Sin catálogo (aún no ha llegado o la ruta falló), cada lector dice qué hace.
 *
 * Puro y sin React ni BD (los tipos son los de la respuesta; los usa también el servidor).
 */
import type { Eleccion, ReglaEleccion } from "@/lib/types";
import { registrarReglasFamilia, reglasFamiliaRegistradas, type ReglaFamilia } from "@/lib/clasificacion/normalize";
import { jurisdiccionDe, type NivelesDeEleccion } from "@/lib/core/eleccion";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import { CARTOGRAFIA_ELECTORAL } from "./cartografia";
import { errorHttp } from "@/lib/query/errorHttp";
import type { MotivoNoSoportada } from "./motor/reparto";
import type { Veredicto } from "./motor/verificar";
import { manifiestoElectoral } from "./manifiesto";

/** La regla de reparto vigente en la fecha de la elección (`regla_reparto`), con lo que `/api/elections` no lleva. */
export interface ReglaPeriodo extends ReglaEleccion {
  /** Sobre qué se mide la barrera (`validos`…). */
  umbral_base: string | null;
  /** Desde cuándo rige (ISO). */
  vigente_desde: string | null;
}

/**
 * ¿Reproduce la regla de la elección los escaños publicados? (decisión 9; `verificarRegla` por
 * candidatura con lo publicado). `sin_resultados`: no hay votos por circunscripción con que comprobarlo.
 */
export interface VeredictoPeriodo {
  veredicto: Veredicto | "sin_resultados";
  /** Con `no_soportada`, por qué (sin regla, método sin motor, barrera que el motor no mide…). */
  motivo: MotivoNoSoportada | null;
  /** Circunscripciones comparadas, con diferencias y fijas (fuera de la comparación). */
  comparadas: number;
  diferencias: number;
  fijas: number;
}

/**
 * Por qué una elección no se simula: el motivo de su veredicto (o del de la primera de su jurisdicción
 * que no reproduce), o `como_hoy` si su regla reproduce pero un interruptor de `conservar.ts` mantiene
 * lo de hoy.
 */
export type MotivoCapacidad = MotivoNoSoportada | "no_reproduce" | "sin_resultados" | "como_hoy";

/** Lo que se puede hacer con una elección: lo decide el veredicto de su jurisdicción (enmienda E.2). */
export interface CapacidadesPeriodo {
  simulable: boolean;
  /** `null` si es simulable. */
  motivo: MotivoCapacidad | null;
}

/** Una elección como periodo de su jurisdicción. */
export interface PeriodoCatalogo {
  id: string;
  tipo: string;
  fecha: string;
  denominacion: string;
  vueltas: number;
  escanos_totales: number | null;
  /** Los tiers de sus circunscripciones; `null` sin ninguna (un tier). */
  tiers: number[] | null;
  regla: ReglaPeriodo | null;
  fuente: string | null;
  fuente_indice: string | null;
  veredicto: VeredictoPeriodo;
  capacidades: CapacidadesPeriodo;
  /**
   * Su puesto en la lista de todas las elecciones (de la más reciente a la más antigua y por id, en la
   * intercalación de la BD), para rehacer la lista de siempre (`eleccionesDeCatalogo`, fase 5, P11).
   */
  posicion?: number;
}

/** Las columnas de la fila de una elección (`Eleccion`) que son de su jurisdicción, con su nombre. */
export type EleccionDeJurisdiccion = Pick<Eleccion, "jurisdiccion_id" | "pais_iso3" | "pais_clave" | "sistema" | "camara"> & {
  pais: string | null;
};

/** El rótulo propio de un tier de una jurisdicción (`elections.jurisdiccion_tier`). */
export interface TierCatalogo {
  tier: number;
  rotulo: string;
}

/**
 * Los valores por defecto de las plantillas de consulta de una jurisdicción (`elections.v_consulta_defecto`,
 * 183): la sigla, las coaliciones por plantilla y la elección de referencia de las plantillas cruzadas.
 */
export interface ConsultaDefecto {
  sigla: string;
  /** Las siglas de cada plantilla de coalición, por su id (`bloqueDerecha`…). */
  coaliciones: Record<string, string[]>;
  eleccion_referencia: string | null;
  /** ¿Está cargada (y sin borrar) la elección de referencia? Sin ella no se ofrecen las cruzadas. */
  eleccion_referencia_cargada: boolean;
}

/** Las reglas de familia de siglas de una jurisdicción (`null` = las de todas), cada tipo en su orden. */
export interface FamiliasCatalogo {
  jurisdiccion: string | null;
  exactas: ReglaFamilia[];
  prefijos: ReglaFamilia[];
}

/**
 * Un nivel con resultado de las elecciones de una jurisdicción (`elections.v_eleccion_niveles`, fase 5,
 * P9b): el del árbol en que hay dato y si es el de sus circunscripciones (donde hay escaños). Unas
 * circunscripciones cuyo esquema no es de ningún nivel del árbol (los Wahlkreise, los círculos
 * portugueses) tienen el nivel de la cartografía del módulo (`CARTOGRAFIA_ELECTORAL.nivel`).
 */
export interface NivelCatalogo {
  nivel: string;
  esCircunscripcion: boolean;
}

/** Una jurisdicción con sus elecciones. */
export interface JurisdiccionCatalogo {
  id: string | null;
  /** Puesto en el selector (1 = primero); `null` = detrás, por su rótulo en el idioma de la página. */
  orden: number | null;
  /** Nombre de la cámara que se enseña. */
  rotulo: string | null;
  /** Nombre de la cámara en la BD (`nombre_camara`). */
  camara: string | null;
  /** País de la jurisdicción: ISO-2, ISO-3 y su clave en el mapa (`id:N`). */
  pais_iso2: string | null;
  pais_iso3: string | null;
  pais_clave: string | null;
  sistema: string | null;
  /** Regla de color de partido (`bd`, `curado`; ver `elections.jurisdiccion.color_partido`). */
  color_partido: string | null;
  /** Los valores por defecto de sus plantillas de consulta; `null` sin jurisdicción. */
  consulta_defecto: ConsultaDefecto | null;
  /** Rótulos propios de sus tiers; vacío = los genéricos de la app. */
  tiers: TierCatalogo[];
  /**
   * Los niveles con resultado de sus elecciones (de todas y de todos sus tiers), en el orden de su
   * prioridad, y cuál es el de sus circunscripciones (P9b). Sin ellos (un catálogo que no los trae), la
   * vista no se corrige al elegir una de sus elecciones (`comoSeMiraEleccion`).
   */
  niveles?: NivelCatalogo[];
  /**
   * Las columnas de la fila de cada una de sus elecciones que son de la jurisdicción (fase 5, P11), en el
   * orden de la fila. Sin ellas (un catálogo que no las trae), la fila lleva las de arriba sin el país (ISO-2).
   */
  eleccion?: EleccionDeJurisdiccion;
  /** Sus elecciones, de la más reciente a la más antigua. */
  periodos: PeriodoCatalogo[];
}

/** Una entrada del vocabulario. `motor`, solo en los métodos. */
export interface EntradaVocabulario {
  clave: string;
  rotulo: string;
  motor?: boolean;
}

/** Los tipos del vocabulario electoral (`elections.vocabulario.tipo`). */
export type TipoVocabulario = "sistema" | "metodo" | "umbral_ambito";

/** Lo que la app lee del catálogo electoral: `periodos`, `vocabulario` y `familias` de `/api/catalogo`. */
export interface CatalogoElectoral {
  periodos: JurisdiccionCatalogo[];
  vocabulario: Partial<Record<string, EntradaVocabulario[]>>;
  /** Sin ella (un catálogo que no la trae), las reglas registradas no cambian. */
  familias?: FamiliasCatalogo[];
}

/** Los rótulos de tier que una jurisdicción toma prestados, con la jurisdicción que los declara. */
export interface TiersPrestados {
  jurisdiccion: string;
  tiers: TierCatalogo[];
}

/**
 * LA LISTA DE ELECCIONES (fase 5, P11; antes, `/api/elections`): todas las del catálogo con la fila de
 * siempre (`Eleccion`: las claves en su orden, los tiers `[1]` sin circunscripciones y la regla con sus
 * cuatro campos), de la más reciente a la más antigua y por id (`posicion`; sin ella, en el orden del
 * catálogo). La de `useElecciones`, la cinta y quien busca una elección por su id. Pura.
 */
export function eleccionesDeCatalogo(c: Pick<CatalogoElectoral, "periodos">): Eleccion[] {
  const out: { e: Eleccion; n: number }[] = [];
  for (const j of c.periodos) {
    const deLaJurisdiccion =
      j.eleccion ??
      ({ jurisdiccion_id: j.id, pais_iso3: j.pais_iso3, pais_clave: j.pais_clave, sistema: j.sistema, camara: j.camara } as EleccionDeJurisdiccion);
    // `cabeza`: el id de la jurisdicción y su país (ISO-2), que en la fila van detrás de la denominación.
    const { pais_iso3, pais_clave, sistema, camara, ...cabeza } = deLaJurisdiccion;
    for (const p of j.periodos) {
      const r = p.regla;
      out.push({
        n: p.posicion ?? out.length,
        e: {
          id: p.id,
          tipo: p.tipo,
          fecha: p.fecha,
          denominacion: p.denominacion,
          ...cabeza,
          vueltas: p.vueltas,
          escanos_totales: p.escanos_totales,
          tiers: p.tiers ?? [1],
          pais_iso3,
          pais_clave,
          sistema,
          camara,
          regla: r ? { metodo: r.metodo, umbral_pct: r.umbral_pct, umbral_ambito: r.umbral_ambito, magnitud_origen: r.magnitud_origen } : null,
        },
      });
    }
  }
  return out.sort((a, b) => a.n - b.n).map((x) => x.e);
}

/** El catálogo indexado para leerlo por id. */
export interface IndiceCatalogoElectoral {
  jurisdicciones: ReadonlyMap<string, JurisdiccionCatalogo>;
  /** Por id de elección: su periodo y su jurisdicción. */
  periodos: ReadonlyMap<string, { periodo: PeriodoCatalogo; jurisdiccion: JurisdiccionCatalogo }>;
  vocabulario: ReadonlyMap<string, ReadonlyMap<string, EntradaVocabulario>>;
  /**
   * Por sistema electoral, los rótulos de tier de la primera jurisdicción de ese sistema que los
   * declara: los toma una jurisdicción del mismo sistema sin rótulos propios (el «atajo por sistema»
   * de siempre, ahora con los rótulos de la BD).
   */
  tiersPorSistema: ReadonlyMap<string, TiersPrestados>;
}

/** Indexa un catálogo. Pura. */
export function indexarCatalogoElectoral(c: CatalogoElectoral): IndiceCatalogoElectoral {
  const jurisdicciones = new Map<string, JurisdiccionCatalogo>();
  const periodos = new Map<string, { periodo: PeriodoCatalogo; jurisdiccion: JurisdiccionCatalogo }>();
  const tiersPorSistema = new Map<string, TiersPrestados>();
  for (const j of c.periodos) {
    if (j.id !== null) jurisdicciones.set(j.id, j);
    for (const p of j.periodos) periodos.set(p.id, { periodo: p, jurisdiccion: j });
    if (j.id !== null && j.sistema && j.tiers.length > 0 && !tiersPorSistema.has(j.sistema)) {
      tiersPorSistema.set(j.sistema, { jurisdiccion: j.id, tiers: j.tiers });
    }
  }
  const vocabulario = new Map(
    Object.entries(c.vocabulario).map(([tipo, es]) => [tipo, new Map((es ?? []).map((e) => [e.clave, e]))]),
  );
  return { jurisdicciones, periodos, vocabulario, tiersPorSistema };
}

let indice: IndiceCatalogoElectoral | null = null;
let version = 0;
const oyentes = new Set<() => void>();

/**
 * Las reglas con que `normalizeSigla` reduce una sigla a su familia: las de todas las jurisdicciones
 * (`jurisdiccion` = `null`). Hoy todas son de todas (183); una regla propia de una jurisdicción se
 * sirve pero aún no se aplica (la normalización no sabe de qué elección es la sigla).
 */
function reglasGenerales(familias: readonly FamiliasCatalogo[]): { exactas: ReglaFamilia[]; prefijos: ReglaFamilia[] } {
  const g = familias.find((f) => f.jurisdiccion === null);
  return { exactas: g?.exactas ?? [], prefijos: g?.prefijos ?? [] };
}

/** Pone el catálogo a disposición de los lectores y avisa a quien esté suscrito. */
export function registrarCatalogoElectoral(c: CatalogoElectoral): void {
  if (c.familias) registrarReglasFamilia(reglasGenerales(c.familias));
  indice = indexarCatalogoElectoral(c);
  version += 1;
  oyentes.forEach((o) => o());
}

/** El catálogo registrado, o `null` si aún no ha llegado. */
export function catalogoElectoral(): IndiceCatalogoElectoral | null {
  return indice;
}

/** Para `useSyncExternalStore`. */
export function suscribirCatalogoElectoral(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}
export const versionCatalogoElectoral = () => version;

/** Vacía el registro. Solo para tests. */
export function vaciarCatalogoElectoral(): void {
  indice = null;
  version += 1;
  oyentes.forEach((o) => o());
}

/** Una entrada del vocabulario, o `undefined` si el catálogo no la trae (o no ha llegado). */
export function entradaVocabulario(tipo: TipoVocabulario, clave: string): EntradaVocabulario | undefined {
  return indice?.vocabulario.get(tipo)?.get(clave);
}

/** Las capacidades que el catálogo da a una elección, o `null` si no la trae (o no ha llegado). */
export function capacidadesDelCatalogo(eleccionId: string): CapacidadesPeriodo | null {
  return indice?.periodos.get(eleccionId)?.periodo.capacidades ?? null;
}

/**
 * Los valores por defecto de las plantillas de consulta mirando la elección `eleccionId`: los de su
 * jurisdicción (sin la elección en el catálogo, los de la jurisdicción por defecto, `jurisdiccionDe`).
 * `null` sin catálogo o sin jurisdicción. Misma identidad mientras no cambie el catálogo.
 */
export function consultaDefectoDe(eleccionId: string | null | undefined): ConsultaDefecto | null {
  if (!indice) return null;
  const j = (eleccionId ? indice.periodos.get(eleccionId)?.jurisdiccion : undefined) ?? indice.jurisdicciones.get(jurisdiccionDe(null));
  return j?.consulta_defecto ?? null;
}


/** El periodo de una elección en el catálogo, o `null` si no lo trae (o no ha llegado). */
export function periodoDelCatalogo(eleccionId: string): PeriodoCatalogo | null {
  return indice?.periodos.get(eleccionId)?.periodo ?? null;
}

/**
 * LO DE HOY: SOLO LA JURISDICCIÓN POR DEFECTO SE MIRA EN EL ÁRBOL (fase 5, P9b). Va aquí y no en
 * `conservar.ts` porque ese fichero estaba fuera del encargo de P9b: mudarlo allí.
 *
 * HOY (`true`) una elección se mira en el nivel del árbol de sus circunscripciones solo si es de la
 * jurisdicción por defecto (`jurisdiccionDe(null)`, la de las filas sin jurisdicción: el Congreso, por
 * sus provincias); cualquier otra, en la cartografía del módulo (`CARTOGRAFIA_ELECTORAL`), dentro de su
 * país, aunque sus circunscripciones sean un nivel del árbol. Con `false` lo dice solo el catálogo: una
 * elección cuyas circunscripciones son un nivel del árbol se mira en él.
 * Lo que cambia al apagarlo: nada en el PC (solo hay generales). En el servidor, las MUNICIPALES (sus
 * circunscripciones son los municipios, esquema `ine_municipio`): elegirlas dejaría de llevar la vista a
 * sus circunscripciones dentro de España (`nivel=circunscripcion`, el menú con el nivel de la
 * cartografía electoral) y la llevaría al nivel municipio del árbol (con el menú de siempre). El Senado y
 * las europeas no cambian (sus esquemas, `es_senado_circ` y `es_europeas_circ`, no son de ningún nivel),
 * ni las de fuera.
 * Lo quita una decisión del dueño: si una elección de la raíz que no es la del Congreso (las municipales)
 * se mira por sus circunscripciones o en el árbol.
 */
export const SOLO_LA_JURISDICCION_POR_DEFECTO_EN_EL_ARBOL = true;

/** Cómo se mira una elección, según su catálogo (`comoSeMiraEleccion`). */
export interface ComoSeMira {
  /** El nivel de sus circunscripciones: uno del árbol o el de la cartografía del módulo. */
  nivel: string;
  /** ¿Se mira en la cartografía del módulo, dentro de su país? (sus circunscripciones no son del árbol) */
  enSuCartografia: boolean;
}

/**
 * Cómo se mira una elección (fase 5, P9b; antes, una regla escrita por jurisdicción: ELL-37): en el nivel
 * de sus circunscripciones que declara el catálogo (`NivelCatalogo.esCircunscripcion`). Si es un nivel del
 * árbol (el Congreso: las provincias), en el árbol; si no (el de la cartografía del módulo, o varios
 * distintos), en la cartografía del módulo dentro de su país. `null` si el catálogo no la trae, no ha
 * llegado o no declara circunscripciones: entonces la vista no se corrige.
 */
export function comoSeMiraEleccion(
  eleccionId: string,
  o: { soloLaPorDefecto?: boolean } = {},
): ComoSeMira | null {
  const j = indice?.periodos.get(eleccionId)?.jurisdiccion;
  if (!j?.niveles) return null;
  const circ = [...new Set(j.niveles.filter((n) => n.esCircunscripcion).map((n) => n.nivel))];
  if (circ.length === 0) return null;
  const cartografia = CARTOGRAFIA_ELECTORAL.nivel;
  const nivel = circ.length === 1 ? circ[0]! : cartografia;
  const porDefecto = jurisdiccionDe({ jurisdiccion_id: j.id }) === jurisdiccionDe(null);
  const enSuCartografia =
    nivel === cartografia || ((o.soloLaPorDefecto ?? SOLO_LA_JURISDICCION_POR_DEFECTO_EN_EL_ARBOL) && !porDefecto);
  return { nivel: enSuCartografia ? cartografia : nivel, enSuCartografia };
}

/**
 * Los niveles de una elección para la vista (`vistaParaEleccion`, `lib/core/eleccion.ts`), de su
 * catálogo y de la jerarquía: a qué nivel se va al elegirla y qué niveles NO son suyos (no pintan nada
 * con ella).
 *  · Una que se mira en el árbol: no es suyo el nivel de la cartografía del módulo (las circunscripciones
 *    de otra elección).
 *  · Una que se mira en su cartografía: no lo son los de la rama de la raíz (la raíz como una sola unidad
 *    y lo que cuelga de ella por su rama: los niveles del árbol de la elección por defecto). El mundo y
 *    las divisiones de cualquier país, sí (mirarlos con ella sigue siendo legítimo).
 * `null` como `comoSeMiraEleccion`.
 */
export function nivelesDeEleccion(eleccionId: string, hierarchy: Hierarchy): NivelesDeEleccion | null {
  const como = comoSeMiraEleccion(eleccionId);
  if (!como) return null;
  const cartografia = CARTOGRAFIA_ELECTORAL.nivel;
  return {
    defecto: como.nivel,
    enSuPais: como.enSuCartografia,
    ajeno: como.enSuCartografia
      ? (n) => n === hierarchy.raiz?.nivelComoUnidad || enLaRamaDeLaRaiz(n, hierarchy)
      : (n) => n === cartografia,
  };
}

/** La URL de lo que la app lee del catálogo electoral: la parte ligera, sin niveles ni partidos. */
export const URL_CATALOGO_ELECTORAL = `/api/catalogo?dominio=${manifiestoElectoral.id}&partes=periodos,vocabulario,familias`;

/** Pide el catálogo electoral y lo registra antes de devolverlo. */
async function pedirCatalogoElectoral(): Promise<CatalogoElectoral> {
  const r = await fetch(URL_CATALOGO_ELECTORAL);
  if (!r.ok) throw errorHttp(r.status);
  const cuerpo = (await r.json()) as { dominios: Record<string, Partial<CatalogoElectoral> | undefined> };
  const bloque = cuerpo.dominios[manifiestoElectoral.id] ?? {};
  const c: CatalogoElectoral = {
    periodos: bloque.periodos ?? [],
    vocabulario: bloque.vocabulario ?? {},
    familias: bloque.familias ?? [],
  };
  registrarCatalogoElectoral(c);
  return c;
}

/** La petición que lanzó la espera del arranque, hasta que la recoge la consulta (una sola petición). */
let enArranque: Promise<CatalogoElectoral> | null = null;
/** Lo que espera el arranque; `null` cuando ya no hay nada que esperar. */
let espera: Promise<void> | null = null;
let arranqueResuelto = false;

/**
 * Lo que el lienzo espera antes de arrancar (`Dominio.esperaDeArranque`): el catálogo, que trae las
 * reglas de familia de siglas. `null` si ya están (o si el catálogo ya contestó, bien o mal: sin él
 * se sigue, con cada sigla como su propia familia), y en el servidor. La petición la recoge después
 * la consulta del catálogo (`fetchCatalogoElectoral`): no se pide dos veces.
 */
export function esperaDeArranqueElectoral(): Promise<void> | null {
  if (typeof window === "undefined" || arranqueResuelto || reglasFamiliaRegistradas()) return null;
  if (!espera) {
    enArranque = pedirCatalogoElectoral();
    espera = enArranque.then(
      () => undefined,
      () => undefined,
    ).finally(() => {
      arranqueResuelto = true;
      espera = null;
    });
  }
  return espera;
}

/** Vuelve al estado de una página recién abierta. Solo para tests. */
export function olvidarArranqueElectoral(): void {
  enArranque = null;
  espera = null;
  arranqueResuelto = false;
}

/** Pide el catálogo electoral y lo registra antes de devolverlo: la primera vez, la petición del arranque. */
export function fetchCatalogoElectoral(): Promise<CatalogoElectoral> {
  const p = enArranque;
  enArranque = null;
  return p ?? pedirCatalogoElectoral();
}

/** La consulta del catálogo electoral (la de `useCatalogoElectoral`): la misma vigencia que la lista de elecciones. */
export const CONSULTA_CATALOGO_ELECTORAL = {
  queryKey: ["catalogo", "electoral", "periodos,vocabulario,familias"],
  queryFn: fetchCatalogoElectoral,
  staleTime: 5 * 60 * 1000,
} as const;
