/**
 * LO QUE EL DOMINIO ELECTORAL APORTA A `/api/catalogo` (fase 5, P3a; servidor), leído de la BD (181):
 *
 *  - `periodos`: las elecciones como PERIODOS POR JURISDICCIÓN (`elections.v_eleccion_periodo`). Cada
 *    jurisdicción con su orden en el selector, el rótulo de su cámara, su país, su sistema, los rótulos
 *    de sus tiers y su regla de color de partido; y sus elecciones (id, fecha, denominación, vueltas,
 *    escaños, tiers, regla de reparto vigente en su fecha, fuente). Es la parte ligera: la del selector.
 *  - `niveles`: por elección (su id), los niveles con resultados (`v_eleccion_niveles`): nivel, esquema,
 *    tier, si es el de las circunscripciones, tabla de origen y si se agrega. Va aparte de `periodos`
 *    porque cuesta: ~30 ms de BD frente a ~5 sin ella, y el selector no lo necesita.
 *  - `vocabulario`: sistemas, métodos de reparto (con `motor`: si el motor de la app lo implementa) y
 *    ámbitos de barrera (`elections.vocabulario`), cada tipo en su orden.
 *  - `partidos`: por jurisdicción, cada partido canónico con su sigla, nombre y el color con que se
 *    pinta hoy (`elections.v_partido`; `null` = el determinista que calcula el cliente) y de dónde
 *    sale ese color.
 *  - `familias` (fase 5, P10b): las reglas con que una sigla se reduce a la familia de su partido
 *    (`elections.familia_sigla`, 183): por jurisdicción (`null` = las de todas), las equivalencias
 *    exactas y los prefijos, cada tipo en su orden. Las pide la app al cargar, en la misma petición
 *    que `periodos` y `vocabulario` (`normalizeSigla`, `lib/clasificacion/normalize.ts`).
 * Cada jurisdicción de `periodos` lleva además los valores por defecto de sus plantillas de consulta
 * (`consulta_defecto`, de `elections.v_consulta_defecto`: la sigla, las coaliciones y la elección de
 * referencia, y si esa elección está cargada) y (fase 5, P9b) los NIVELES con resultado de sus
 * elecciones, con cuál es el de sus circunscripciones (`niveles`: los de `v_eleccion_niveles`, de todas
 * sus elecciones y tiers, en el orden de su prioridad). Con ellos el cliente decide en qué nivel se
 * mira una elección al elegirla (`comoSeMiraEleccion`, `../catalogo.ts`). Es la misma vista que la parte
 * `niveles`, pero agrupada por jurisdicción y MEMORIZADA (`leerNivelesJurisdicciones`): la parte ligera
 * la espera el arranque y no paga esa lectura en cada petición.
 * Sin `partes=` salen todas menos `partidos` y `familias`. El selector pide `partes=periodos`. Filtro:
 * `jurisdiccion=<id>` acota periodos, niveles y partidos a una, y las familias a las de todas más las
 * suyas.
 *
 * Los textos van en español, como en la BD. El inglés es el de `meta.traduccion` y lo pone quien
 * pinta, con `etiquetaCatalogo` (`/api/i18n/catalogo`): ámbito `jurisdiccion` (campo `rotulo_camara`,
 * clave el id), `jurisdiccion_tier` (`rotulo`, `<jurisdicción>/<tier>`), `vocabulario` (`rotulo`,
 * `<tipo>/<clave>`; los de `umbral_ambito` llevan `{pct}`) y `eleccion` (`denominacion`, el id). Las
 * jurisdicciones sin `orden` van detrás de las que lo tienen y, entre ellas, por su rótulo en el idioma
 * de la página: ese orden lo pone el cliente (aquí salen por id).
 *
 * La LISTA DE ELECCIONES de siempre (la de `useElecciones` y la cinta) sale de `periodos` (fase 5, P11):
 * cada jurisdicción lleva las columnas de la fila de una elección que son suyas (`eleccion`) y cada
 * periodo su puesto en la lectura (`posicion`: de la más reciente a la más antigua y por id), con los
 * que el cliente rehace la lista con sus filas, sus claves y su orden (`eleccionesDeCatalogo`).
 *
 * Cada periodo lleva su `veredicto` (¿reproduce su regla los escaños publicados?) y sus `capacidades`
 * (si se simula y, si no, por qué): los calcula y memoriza `veredicto.ts` (P5). Por eso `periodos` lee
 * también el vocabulario (qué métodos tiene el motor), aunque solo salga si se pide.
 */
import { sql } from "@/lib/db";
import { memoria } from "@/lib/datos/memoria";
import type { AporteCatalogo, PedidoCatalogo } from "@/lib/catalogo/servirCatalogo";
import type { ReglaEleccion } from "@/lib/types";
import type {
  CapacidadesPeriodo,
  ConsultaDefecto,
  EleccionDeJurisdiccion,
  EntradaVocabulario,
  FamiliasCatalogo,
  JurisdiccionCatalogo,
  NivelCatalogo,
  PeriodoCatalogo,
  VeredictoPeriodo,
} from "../catalogo";
import { veredictosYCapacidades } from "./veredicto";

export type { ConsultaDefecto, EntradaVocabulario, FamiliasCatalogo, JurisdiccionCatalogo, NivelCatalogo, PeriodoCatalogo, ReglaPeriodo } from "../catalogo";

/** Un nivel con resultados de una elección (`elections.v_eleccion_niveles`). */
export interface NivelPeriodo {
  nivel: string;
  esquema: string | null;
  tier: number;
  circunscripcion: boolean;
  origen: string;
  agregada: boolean;
}

/** Una fila de `elections.v_eleccion_periodo`, como la lee la app. */
export interface FilaPeriodo {
  id: string;
  tipo: string;
  fecha: string;
  denominacion: string;
  jurisdiccion_id: string | null;
  pais: string | null;
  pais_iso3: string | null;
  pais_clave: string | null;
  vueltas: number;
  escanos_totales: number | null;
  /** Los tiers de sus circunscripciones; `null` sin ninguna (un tier). */
  tiers: number[] | null;
  sistema: string | null;
  camara: string | null;
  /** El rótulo de la cámara (sin el propio, `nombre_camara`). */
  rotulo_camara: string | null;
  orden: number | null;
  /** `tier → rótulo` de su jurisdicción; `null` = los genéricos de la app. */
  tiers_rotulo: Record<string, string> | null;
  /** La regla con la forma de `/api/elections` (`jsonb`); `null` si la jurisdicción no declara. */
  regla: ReglaEleccion | null;
  regla_umbral_base: string | null;
  regla_vigente_desde: string | null;
  color_partido: string | null;
  fuente: string | null;
  fuente_indice: string | null;
  /** Solo si se leyó con `niveles`. */
  niveles?: NivelPeriodo[] | null;
}

/** Un partido canónico de una jurisdicción con su color. */
export interface PartidoCatalogo {
  jurisdiccion: string;
  id: number;
  sigla: string;
  nombre: string | null;
  /** El color con que se pinta hoy; `null` = el determinista del cliente. */
  color: string | null;
  /** `bd`, `propio`, `curado` o `determinista`. */
  origen_color: string;
}

/**
 * Las elecciones no borradas, de la más reciente a la más antigua (y por id), como las listaba
 * `getElecciones`. `niveles` añade la columna cara; `jurisdiccion` acota.
 *
 * Las de la jurisdicción se copian con su nombre de columna a la fila de cada elección que rehace el
 * cliente (`eleccionDeLaJurisdiccion`).
 */
export async function leerPeriodos(
  o: { niveles?: boolean; jurisdiccion?: string | null } = {},
): Promise<FilaPeriodo[]> {
  return sql<FilaPeriodo[]>`
    SELECT p.id, p.tipo, p.fecha::text AS fecha, p.denominacion, p.jurisdiccion_id, p.pais,
           p.vueltas, p.escanos_totales, p.tiers, p.pais_iso3, p.pais_clave, p.sistema, p.camara,
           p.regla,
           p.rotulo_camara, p.orden::int AS orden, p.tiers_rotulo, p.regla_umbral_base,
           p.regla_vigente_desde::text AS regla_vigente_desde, p.color_partido, p.fuente, p.fuente_indice
           ${o.niveles ? sql`, p.niveles` : sql``}
      FROM elections.v_eleccion_periodo p
     ${o.jurisdiccion ? sql`WHERE p.jurisdiccion_id = ${o.jurisdiccion}` : sql``}
     ORDER BY p.fecha DESC, p.id
  `;
}

/** La regla con la forma de la fila de una elección (`Eleccion`): sus cuatro campos, en su orden. */
const reglaDeSiempre = (r: ReglaEleccion | null): ReglaEleccion | null =>
  r === null
    ? null
    : { metodo: r.metodo, umbral_pct: r.umbral_pct, umbral_ambito: r.umbral_ambito, magnitud_origen: r.magnitud_origen };

/**
 * Las columnas de la fila de una elección (`Eleccion`) que son de su jurisdicción, como las lleva su fila
 * de elección y en el orden de la lectura (`leerPeriodos`): con ellas el cliente rehace la fila de cada
 * una de sus elecciones. Pura.
 */
export function eleccionDeLaJurisdiccion(f: FilaPeriodo): EleccionDeJurisdiccion {
  // Campo a campo, en este orden (el de la fila): el del país ISO-2 se llama como un nivel territorial.
  const e = {} as EleccionDeJurisdiccion;
  e.jurisdiccion_id = f.jurisdiccion_id ?? null;
  e.pais = f.pais ?? null;
  e.pais_iso3 = f.pais_iso3 ?? null;
  e.pais_clave = f.pais_clave ?? null;
  e.sistema = f.sistema ?? null;
  e.camara = f.camara ?? null;
  return e;
}

/** Veredicto y capacidades de cada periodo, por id (`veredicto.ts`). */
export type VeredictosPeriodos = ReadonlyMap<string, { veredicto: VeredictoPeriodo; capacidades: CapacidadesPeriodo }>;

/** Sin veredicto calculado: no simulable, sin motivo que dar (solo si quien llama no lo pasa). */
const SIN_VEREDICTO = {
  veredicto: { veredicto: "sin_resultados", motivo: null, comparadas: 0, diferencias: 0, fijas: 0 },
  capacidades: { simulable: false, motivo: "sin_resultados" },
} as const satisfies { veredicto: VeredictoPeriodo; capacidades: CapacidadesPeriodo };

function periodoDeFila(f: FilaPeriodo, veredictos: VeredictosPeriodos, posicion: number): PeriodoCatalogo {
  const v = veredictos.get(f.id) ?? SIN_VEREDICTO;
  return {
    id: f.id,
    tipo: f.tipo,
    fecha: f.fecha,
    denominacion: f.denominacion,
    vueltas: f.vueltas,
    escanos_totales: f.escanos_totales,
    tiers: f.tiers,
    regla:
      f.regla === null
        ? null
        : { ...reglaDeSiempre(f.regla)!, umbral_base: f.regla_umbral_base, vigente_desde: f.regla_vigente_desde },
    fuente: f.fuente,
    fuente_indice: f.fuente_indice,
    veredicto: v.veredicto,
    capacidades: v.capacidades,
    posicion,
  };
}

const porOrden = (a: JurisdiccionCatalogo, b: JurisdiccionCatalogo): number => {
  if (a.orden !== b.orden) return a.orden === null ? 1 : b.orden === null ? -1 : a.orden - b.orden;
  const x = a.id ?? "";
  const y = b.id ?? "";
  return x < y ? -1 : x > y ? 1 : 0;
};

/**
 * Las jurisdicciones con sus periodos, de las filas de `leerPeriodos` (en su orden: cada periodo lleva su
 * puesto en ellas, `posicion`). Lo que es de la jurisdicción sale de su primera fila: la vista lo repite
 * igual en todas.
 */
export function jurisdiccionesDePeriodos(
  filas: readonly FilaPeriodo[],
  veredictos: VeredictosPeriodos = new Map(),
  defectos: ReadonlyMap<string, ConsultaDefecto> = new Map(),
  niveles: NivelesJurisdicciones = new Map(),
): JurisdiccionCatalogo[] {
  const por = new Map<string | null, JurisdiccionCatalogo>();
  for (const [posicion, f] of filas.entries()) {
    let j = por.get(f.jurisdiccion_id);
    if (!j) {
      j = {
        id: f.jurisdiccion_id,
        orden: f.orden,
        rotulo: f.rotulo_camara,
        camara: f.camara,
        pais_iso2: f.pais,
        pais_iso3: f.pais_iso3,
        pais_clave: f.pais_clave,
        sistema: f.sistema,
        color_partido: f.color_partido,
        consulta_defecto: f.jurisdiccion_id === null ? null : (defectos.get(f.jurisdiccion_id) ?? null),
        tiers: Object.entries(f.tiers_rotulo ?? {})
          .map(([tier, rotulo]) => ({ tier: Number(tier), rotulo }))
          .sort((a, b) => a.tier - b.tier),
        niveles: niveles.get(f.jurisdiccion_id) ?? [],
        eleccion: eleccionDeLaJurisdiccion(f),
        periodos: [],
      };
      por.set(f.jurisdiccion_id, j);
    }
    j.periodos.push(periodoDeFila(f, veredictos, posicion));
  }
  return [...por.values()].sort(porOrden);
}

/** Los niveles con resultado de cada jurisdicción, por su id (`null`: las elecciones sin jurisdicción). */
export type NivelesJurisdicciones = ReadonlyMap<string | null, NivelCatalogo[]>;

/** Una fila de `leerNivelesJurisdicciones`. */
export interface FilaNivelJurisdiccion {
  jurisdiccion_id: string | null;
  nivel: string;
  es_circunscripcion: boolean;
}

/** Agrupa por jurisdicción, en el orden de las filas. Pura. */
export function nivelesDeJurisdicciones(filas: readonly FilaNivelJurisdiccion[]): NivelesJurisdicciones {
  const out = new Map<string | null, NivelCatalogo[]>();
  for (const f of filas) {
    const lista = out.get(f.jurisdiccion_id) ?? [];
    lista.push({ nivel: f.nivel, esCircunscripcion: f.es_circunscripcion });
    out.set(f.jurisdiccion_id, lista);
  }
  return out;
}

/** Los niveles por jurisdicción, memorizados (`VIGENCIA_DATOS_MS`): una carga nueva se ve a los 5 min. */
const memoriaNiveles = memoria<NivelesJurisdicciones>(16);

/**
 * Los niveles con resultado de las elecciones de cada jurisdicción (`v_eleccion_niveles`, de todas sus
 * elecciones y tiers) y si es el de sus circunscripciones, en el orden de su prioridad. La vista recorre
 * las tablas de resultado: se memoriza, y la parte ligera del catálogo no la paga en cada petición.
 */
export function leerNivelesJurisdicciones(jurisdiccion?: string | null): Promise<NivelesJurisdicciones> {
  return memoriaNiveles.leer(jurisdiccion ?? "", async () =>
    nivelesDeJurisdicciones(await sql<FilaNivelJurisdiccion[]>`
      SELECT e.jurisdiccion_id, n.nivel, bool_or(n.circunscripcion) AS es_circunscripcion
        FROM elections.v_eleccion_niveles n
        JOIN elections.eleccion e ON e.id = n.eleccion_id AND e.deleted_at IS NULL
       ${jurisdiccion ? sql`WHERE e.jurisdiccion_id = ${jurisdiccion}` : sql``}
       GROUP BY e.jurisdiccion_id, n.nivel
       ORDER BY e.jurisdiccion_id NULLS FIRST, min(n.prioridad), n.nivel`),
  );
}

/** Los niveles de cada elección, por su id (de filas leídas con `niveles`). */
export function nivelesDePeriodos(filas: readonly FilaPeriodo[]): Record<string, NivelPeriodo[]> {
  return Object.fromEntries(filas.map((f) => [f.id, f.niveles ?? []]));
}

/** El vocabulario por tipo, cada uno en su orden. */
export async function leerVocabulario(): Promise<Record<string, EntradaVocabulario[]>> {
  const filas = await sql<{ tipo: string; clave: string; rotulo: string; motor: boolean }[]>`
    SELECT v.tipo, v.clave, v.rotulo, v.motor
      FROM elections.vocabulario v
     ORDER BY v.tipo, v.orden
  `;
  return vocabularioDeFilas(filas);
}

/** Agrupa por tipo; `motor` solo donde puede valer algo (los métodos lo declaran con alguno a `true`). */
export function vocabularioDeFilas(
  filas: readonly { tipo: string; clave: string; rotulo: string; motor: boolean }[],
): Record<string, EntradaVocabulario[]> {
  const conMotor = new Set(filas.filter((f) => f.motor).map((f) => f.tipo));
  const out: Record<string, EntradaVocabulario[]> = {};
  for (const f of filas) {
    (out[f.tipo] ??= []).push(conMotor.has(f.tipo) ? { clave: f.clave, rotulo: f.rotulo, motor: f.motor } : { clave: f.clave, rotulo: f.rotulo });
  }
  return out;
}

/** Los partidos canónicos de cada jurisdicción con su color (`v_partido`), por jurisdicción y sigla. */
export async function leerPartidos(jurisdiccion?: string | null): Promise<PartidoCatalogo[]> {
  return sql<PartidoCatalogo[]>`
    SELECT p.jurisdiccion_id AS jurisdiccion, p.partido_id AS id, p.sigla, p.nombre, p.color, p.origen_color
      FROM elections.v_partido p
     ${jurisdiccion ? sql`WHERE p.jurisdiccion_id = ${jurisdiccion}` : sql``}
     ORDER BY p.jurisdiccion_id, p.sigla, p.partido_id
  `;
}

/**
 * Los valores por defecto de las plantillas de consulta de cada jurisdicción (`v_consulta_defecto`:
 * los suyos o, sin ellos, los de por defecto), por su id.
 */
export async function leerConsultasDefecto(jurisdiccion?: string | null): Promise<Map<string, ConsultaDefecto>> {
  const filas = await sql<({ jurisdiccion_id: string } & ConsultaDefecto)[]>`
    SELECT c.jurisdiccion_id, c.sigla, c.coaliciones, c.eleccion_referencia, c.eleccion_referencia_cargada
      FROM elections.v_consulta_defecto c
     ${jurisdiccion ? sql`WHERE c.jurisdiccion_id = ${jurisdiccion}` : sql``}
  `;
  return new Map(
    filas.map((f) => [
      f.jurisdiccion_id,
      {
        sigla: f.sigla,
        coaliciones: f.coaliciones,
        eleccion_referencia: f.eleccion_referencia,
        eleccion_referencia_cargada: f.eleccion_referencia_cargada,
      },
    ]),
  );
}

/** Una fila de `elections.familia_sigla`. */
export interface FilaFamilia {
  jurisdiccion_id: string | null;
  tipo: string;
  clave: string;
  familia: string;
}

/** Las reglas de familia: las de todas (`jurisdiccion_id` NULL) y, con `jurisdiccion`, las suyas. */
export async function leerFamilias(jurisdiccion?: string | null): Promise<FamiliasCatalogo[]> {
  const filas = await sql<FilaFamilia[]>`
    SELECT f.jurisdiccion_id, f.tipo, f.clave, f.familia
      FROM elections.familia_sigla f
     ${jurisdiccion ? sql`WHERE f.jurisdiccion_id IS NULL OR f.jurisdiccion_id = ${jurisdiccion}` : sql``}
     ORDER BY f.jurisdiccion_id NULLS FIRST, f.tipo, f.orden
  `;
  return familiasDeFilas(filas);
}

/** Agrupa las reglas por jurisdicción (en el orden de las filas), con las exactas y los prefijos aparte. */
export function familiasDeFilas(filas: readonly FilaFamilia[]): FamiliasCatalogo[] {
  const por = new Map<string | null, FamiliasCatalogo>();
  for (const f of filas) {
    let g = por.get(f.jurisdiccion_id);
    if (!g) {
      g = { jurisdiccion: f.jurisdiccion_id, exactas: [], prefijos: [] };
      por.set(f.jurisdiccion_id, g);
    }
    (f.tipo === "prefijo" ? g.prefijos : g.exactas).push([f.clave, f.familia]);
  }
  return [...por.values()];
}

/** Las partes del electoral, en el orden en que salen. */
const PARTES = ["periodos", "niveles", "vocabulario", "partidos", "familias"] as const;
const FILTRO_JURISDICCION = "jurisdiccion";

/** Lee lo pedido: una sola lectura de las elecciones para `periodos` y `niveles`. */
async function leer({ partes, filtros }: PedidoCatalogo): Promise<Record<string, unknown>> {
  const jurisdiccion = filtros[FILTRO_JURISDICCION] ?? null;
  const conNiveles = partes.has("niveles");
  const conPeriodos = partes.has("periodos");
  const [filas, vocabulario, partidos, defectos, familias, niveles] = await Promise.all([
    conPeriodos || conNiveles ? leerPeriodos({ niveles: conNiveles, jurisdiccion }) : null,
    // Los periodos necesitan saber qué métodos tiene el motor (el veredicto).
    conPeriodos || partes.has("vocabulario") ? leerVocabulario() : null,
    partes.has("partidos") ? leerPartidos(jurisdiccion) : null,
    conPeriodos ? leerConsultasDefecto(jurisdiccion) : null,
    partes.has("familias") ? leerFamilias(jurisdiccion) : null,
    conPeriodos ? leerNivelesJurisdicciones(jurisdiccion) : null,
  ]);
  const out: Record<string, unknown> = {};
  if (filas && conPeriodos) {
    out.periodos = jurisdiccionesDePeriodos(
      filas,
      await veredictosYCapacidades(filas, vocabulario ?? {}),
      defectos ?? undefined,
      niveles ?? undefined,
    );
  }
  if (filas && conNiveles) out.niveles = nivelesDePeriodos(filas);
  if (vocabulario && partes.has("vocabulario")) out.vocabulario = vocabulario;
  if (partidos) out.partidos = partidos;
  if (familias) out.familias = familias;
  return out;
}

export const catalogoElectoral: AporteCatalogo = {
  partes: PARTES,
  porDefecto: ["periodos", "niveles", "vocabulario"],
  filtros: [FILTRO_JURISDICCION],
  leer,
};
