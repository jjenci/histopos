// ─────────────────────────────────────────────────────────────────────────────
// LA RECONSTRUCCIÓN de abajo arriba de `/api/datos` (`completar=1`; generalización, fase 4, D2): las
// ubicaciones de un nivel sin dato propio lo reciben de las de debajo. El SQL ACUMULA por (padre,
// periodo) subiendo por `geo.ubicacion_nivel` (Σ v·w y Σ w de las hijas con peso, Σ v y cuántas) y
// el servidor CIERRA con `cerrar` de `lib/core/agregacion.ts`, la regla única. Es la de
// `getObservacionesRollup` de hoy, generalizada:
//
//   · CUALQUIER NIVEL con niveles del dato por debajo en su cartografía (`contexto.ts`): las
//     comunidades desde provincias y municipios, un país desde su primer nivel, las subregiones y
//     las regiones desde los países. La cadena son las profundidades contiguas por debajo del nivel
//     con nivel del dato; arranca en la MÁS HONDA donde la edición tiene dato en esos periodos (con
//     la población provincial, las secciones y los municipios no entran).
//   · EL DATO DIRECTO GANA en cada piso: solo se reconstruye la entidad que no tiene observación
//     propia a ese nivel y en ese periodo (nunca un padre más sus hijas).
//   · VARIOS PERIODOS a la vez (una ventana o un rango): todo va por (entidad, periodo).
//   · Las aristas por la canónica (171): la unidad de la cartografía es la de `ubicacion_nivel` y el
//     dato es de su canónica. Una unidad del primer peldaño bajo el ámbito que declara la escalera
//     sin hijas en el segundo no cuenta como hija (los territorios no asociados del IGN).
//   · LICENCIA: una serie que no deja hacer obras derivadas sirve su valor observado en el nivel
//     pedido pero no alimenta a ningún padre. El peso, de la misma edición (mezclar proveedores
//     mezclaría unidades).
//   · ORDEN de las sumas: lo observado y luego lo reconstruido, cada parte por código (el de antes
//     de S7): otro orden cambia el último dígito de un `float8` y la ETag.
//
// Lo observado del nivel pedido también sale con sus acumuladores y el servidor lo cierra igual:
// con peso es v·w/w, que hoy no siempre es exactamente v (paridad: se reproduce lo de hoy). Sin
// ningún peso, la media de una reconstrucción es la de las HOJAS (la media simple de los municipios
// para la renta de una comunidad), como hoy; corregirlo es decisión del dueño.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { cerrar, type Acumulador } from "@/lib/core/agregacion";
import type { IndicadorAgg } from "@/lib/core/metaDato";
import { reconstruido, type Procedencia } from "@/lib/core/procedencia";
import { condExpresion, condUbicaciones, type FiltroUbicaciones } from "./leer";
import { condServible } from "./licencia";
import { casaExpresion, type FichaIndicador, type PlanLectura } from "./resolver";
import { contiene } from "@/lib/core/claveIndicador";

type Fragmento = ReturnType<typeof sql>;
type Textos = Record<string, string>;

/** Un piso por debajo del nivel pedido: su nivel del dato, su profundidad y el esquema de sus códigos. */
export interface Peldano {
  nivel: string;
  profundidad: number;
  esquema: string | null;
  /** Es el primer peldaño bajo el ámbito que declara la escalera: solo cuentan sus unidades con hijas. */
  conMiembros: boolean;
}

export interface EntradaRollup {
  indicador: string;
  dimensiones: Textos | undefined;
  plan: PlanLectura;
  /** El nivel pedido, su profundidad y el esquema de su código. */
  nivel: { nivel: string; profundidad: number; esquema: string | null };
  /** Los pisos de debajo, contiguos, del más cercano al más hondo. */
  escalera: readonly Peldano[];
  /** Los niveles de la escalera donde la edición tiene dato en los periodos del plan (del catálogo). */
  conDato: ReadonlySet<string>;
  cartografia: string;
  /** La cartografía tiene unidades que no son la entidad del dato (171): las aristas van por la canónica. */
  canonicas: boolean;
  /** Dónde: todo, o lo que cuelga de unas unidades (y esas entidades). */
  filtro: FiltroUbicaciones;
  /** Solo estas entidades en la salida (las de `u=`), o todas. */
  salida: readonly number[] | null;
  /** El indicador de peso de una media ponderada, con su expresión. */
  peso: { codigo: string; dimensiones?: Textos } | null;
}

/**
 * Una fila de la reconstrucción en el orden de sus columnas: entidad, periodo, código, serie (de lo
 * observado), reconstruida, acumuladores, nivel de origen, hijas con dato, hijas, cobertura del peso.
 */
export type FilaRollup = [
  entidad: number,
  periodo: string,
  codigo: string | null,
  serie: number | null,
  reconstruida: boolean,
  wnum: number,
  wden: number,
  snum: number,
  scnt: number,
  nivelOrigen: string | null,
  nHijos: number,
  nHijosTotal: number,
  coberturaPeso: number | null,
];

/** Que `h` (una fila de `geo.ubicacion_nivel`) sea una unidad de un piso, hoy y dentro del filtro. */
function unidadDelPiso(cartografia: string, profundidad: number, filtro: FiltroUbicaciones, conMiembros: boolean): Fragmento {
  const dentro = filtro.tipo === "anclas" ? sql`AND h.camino && ${filtro.anclas as number[]}::bigint[]` : sql``;
  const miembros = conMiembros
    ? sql`AND EXISTS (SELECT 1 FROM geo.ubicacion_nivel m
                       WHERE m.cartografia_id = ${cartografia} AND m.padre_id = h.entidad_id
                         AND m.vigencia @> current_date)`
    : sql``;
  return sql`h.cartografia_id = ${cartografia} AND h.profundidad = ${profundidad}::int
       AND h.vigencia @> current_date ${dentro} ${miembros}`;
}

/**
 * Las aristas (hija, padre) de un piso: las unidades de la cartografía a `profundidad` con su padre a
 * la de encima, dentro del filtro. Una subconsulta (no un CTE) sin agregados: el planificador la
 * cruza fila a fila por los índices de `ubicacion_nivel` (por entidad o por padre), como la de hoy.
 * Con `canonicas` (una cartografía con unidades que no son la entidad del dato, 171), la hija y el
 * padre van por su canónica; sin ellas, la unidad tal cual (y la consulta usa el índice de entidad).
 */
function aristas(cartografia: string, profundidad: number, filtro: FiltroUbicaciones, conMiembros: boolean, canonicas: boolean): Fragmento {
  const columnas = canonicas
    ? sql`coalesce(eh.canonica_id, h.entidad_id) AS hijo, coalesce(ep.canonica_id, h.padre_id) AS padre`
    : sql`h.entidad_id AS hijo, h.padre_id AS padre`;
  const canon = canonicas
    ? sql`LEFT JOIN geo.entidad eh ON eh.id = h.entidad_id LEFT JOIN geo.entidad ep ON ep.id = h.padre_id`
    : sql``;
  return sql`
    SELECT ${columnas}, h.padre_id AS padre_unidad
      FROM geo.ubicacion_nivel h
      JOIN geo.ubicacion_nivel q
        ON q.cartografia_id = h.cartografia_id AND q.entidad_id = h.padre_id
       AND q.profundidad = ${profundidad - 1}::int AND q.vigencia @> current_date
      ${canon}
     WHERE ${unidadDelPiso(cartografia, profundidad, filtro, conMiembros)}`;
}

/** El dato directo de un nivel como piso. */
const pisoDirecto = (nivel: string) => sql`
  SELECT entidad, periodo, codigo, serie, false AS reconstruida, wnum, wden, snum, scnt,
         NULL::text AS nivel_origen, 0 AS n_hijos, 0 AS n_hijos_total, NULL::float8 AS cobertura_peso
    FROM directo WHERE nivel = ${nivel}`;

const COLUMNAS = sql`entidad, periodo, codigo, serie, reconstruida, wnum, wden, snum, scnt,
  nivel_origen, n_hijos, n_hijos_total, cobertura_peso`;

/**
 * La consulta de la reconstrucción, o `null` si no hay de dónde (ningún piso con dato). Una sola
 * consulta: los CTE de los pisos desde el más hondo con dato hasta el pedido.
 */
export function consultaRollup(e: EntradaRollup): Fragmento | null {
  const { plan } = e;
  // El piso más hondo con dato: de ahí arranca la cadena.
  let origen = 0;
  for (let k = e.escalera.length; k >= 1; k--) {
    if (e.conDato.has(e.escalera[k - 1]!.nivel)) {
      origen = k;
      break;
    }
  }
  const nivelDe = (k: number) => (k === 0 ? e.nivel.nivel : e.escalera[k - 1]!.nivel);
  const niveles = [...new Set(Array.from({ length: origen + 1 }, (_, k) => nivelDe(k)))];
  const periodos = plan.periodos;
  const pesoCod = e.peso?.codigo ?? "";
  const pesoDims = e.peso?.dimensiones ?? {};
  const dentro = condUbicaciones(sql`o.entidad_id`, e.filtro);

  const v = (k: number) => sql(`v${k}`);
  const r = (k: number) => sql(`r${k}`);
  const orden = sql`ORDER BY s.reconstruida, s.codigo, s.hijo`;
  let ctes = origen > 0 ? sql`, ${v(origen)} AS (${pisoDirecto(nivelDe(origen))})` : sql``;
  for (let k = origen - 1; k >= 0; k--) {
    const hijo = e.escalera[k]!;
    const esquema = k === 0 ? e.nivel.esquema : e.escalera[k - 1]!.esquema;
    const a = aristas(e.cartografia, hijo.profundidad, e.filtro, hijo.conMiembros, e.canonicas);
    ctes = sql`${ctes},
    ${r(k)} AS (
      SELECT g.entidad, g.periodo, cg.codigo, NULL::float8 AS serie, true AS reconstruida,
             g.wnum, g.wden, g.snum, g.scnt, g.nivel_origen, g.n_hijos,
             (SELECT count(*)::int FROM geo.ubicacion_nivel h
               WHERE h.padre_id = g.padre_unidad AND ${unidadDelPiso(e.cartografia, hijo.profundidad, e.filtro, hijo.conMiembros)}) AS n_hijos_total,
             g.cobertura_peso
        FROM (
          SELECT s.padre AS entidad, s.periodo,
                 sum(s.wnum ${orden})::float8 AS wnum,
                 sum(s.wden ${orden})::float8 AS wden,
                 sum(s.snum ${orden})::float8 AS snum,
                 sum(s.scnt)::int AS scnt,
                 ${hijo.nivel}::text AS nivel_origen,
                 count(s.scnt)::int AS n_hijos,
                 max(s.padre_unidad) AS padre_unidad,
                 CASE WHEN sum(s.peso) > 0
                      THEN least(sum(s.wden ${orden}) / sum(s.peso ORDER BY s.codigo, s.hijo), 1)::float8
                 END AS cobertura_peso
            FROM (
              SELECT a.padre, a.padre_unidad, a.hijo, x.periodo, x.codigo, x.reconstruida,
                     x.wnum, x.wden, x.snum, x.scnt, NULL::float8 AS peso
                FROM ${v(k + 1)} x
                JOIN (${a}) a ON a.hijo = x.entidad
              UNION ALL
              SELECT a.padre, a.padre_unidad, a.hijo, w.periodo, w.codigo, NULL, NULL, NULL, NULL, NULL, w.valor
                FROM obs_peso w
                JOIN (${a}) a ON a.hijo = w.entidad
               WHERE w.nivel = ${hijo.nivel}
            ) s
           GROUP BY s.padre, s.periodo
          HAVING count(s.scnt) > 0
        ) g
        LEFT JOIN LATERAL (
          SELECT c.codigo
            FROM geo.entidad_codigo c
           WHERE c.entidad_id = g.entidad AND c.esquema = ${esquema} AND c.vigencia @> current_date
           ORDER BY c.primario DESC, c.codigo
           LIMIT 1) cg ON true
    )`;
    if (k > 0) {
      const nivel = nivelDe(k);
      ctes = sql`${ctes},
    ${v(k)} AS (${pisoDirecto(nivel)}
      UNION ALL
      SELECT ${COLUMNAS} FROM ${r(k)} y
       WHERE (y.entidad, y.periodo) NOT IN (SELECT d.entidad, d.periodo FROM directo d WHERE d.nivel = ${nivel})
    )`;
    }
  }
  const reconstruidas = origen > 0
    ? sql`
      UNION ALL
      SELECT ${COLUMNAS} FROM ${r(0)} y
       WHERE (y.entidad, y.periodo) NOT IN (SELECT d.entidad, d.periodo FROM directo d WHERE d.nivel = ${e.nivel.nivel})`
    : sql``;
  const soloEstas = e.salida ? sql`AND s.entidad = ANY(${e.salida as number[]}::bigint[])` : sql``;
  // La edición y la frecuencia del plan; con `todas` (herencia `datasetQueNoAplicaSinFiltro`, D3), ninguna:
  // la reconstrucción de hoy sin fuente (el peso, también sin fuente).
  const deLaEdicion = plan.todas
    ? sql``
    : sql`AND fs.source_id = ${plan.sourceId}
         AND fs.frecuencia = ${plan.frecuencia}`;
  const deLaEdicionPeso = plan.todas ? sql`` : sql`AND fs.source_id = ${plan.sourceId}`;

  return sql`
    WITH obs_ind AS (
      SELECT DISTINCT ON (o.nivel, o.entidad_id, o.periodo)
             o.nivel, o.entidad_id AS entidad, o.periodo, trim(o.codigo_ine) AS codigo,
             fs.id::float8 AS serie, o.valor::float8 AS valor
        FROM indicadores.observacion o
        JOIN indicadores.fuente_serie fs ON fs.id = o.serie_id
        LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
       WHERE fs.indicador = ${e.indicador} ${deLaEdicion}
         AND o.periodo = ANY(${periodos}::text[]) AND o.nivel IN ${sql(niveles)}
         AND o.entidad_id IS NOT NULL AND o.valor IS NOT NULL
         AND fs.metadata @> ${sql.json(plan.variante as never)}
         AND ${condExpresion(sql`fs.dimensiones`, e.dimensiones, e.indicador)}
         AND ${dentro}
         ${condServible()}
         AND (o.nivel = ${e.nivel.nivel} OR COALESCE(fs.derivable, rs.derivable) IS TRUE)
       ORDER BY o.nivel, o.entidad_id, o.periodo, (fs.metadata = ${sql.json(plan.variante as never)}) DESC, fs.id
    ),
    obs_peso AS (
      SELECT DISTINCT ON (o.nivel, o.entidad_id, o.periodo)
             o.nivel, o.entidad_id AS entidad, o.periodo, trim(o.codigo_ine) AS codigo, o.valor::float8 AS valor
        FROM indicadores.observacion o
        JOIN indicadores.fuente_serie fs ON fs.id = o.serie_id
        LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
       WHERE fs.indicador = ${pesoCod} ${deLaEdicionPeso}
         AND o.periodo = ANY(${periodos}::text[]) AND o.nivel IN ${sql(niveles)}
         AND o.entidad_id IS NOT NULL AND o.valor IS NOT NULL
         AND ${condExpresion(sql`fs.dimensiones`, pesoDims, pesoCod)}
         AND ${dentro}
         ${condServible()}
         AND (o.nivel = ${e.nivel.nivel} OR COALESCE(fs.derivable, rs.derivable) IS TRUE)
       ORDER BY o.nivel, o.entidad_id, o.periodo, fs.id
    ),
    directo AS (
      SELECT x.nivel, x.entidad, x.periodo, x.codigo, x.serie,
             CASE WHEN x.peso > 0 THEN x.valor * x.peso ELSE 0 END AS wnum,
             CASE WHEN x.peso > 0 THEN x.peso ELSE 0 END AS wden,
             x.valor AS snum,
             1::int AS scnt
        FROM (
          SELECT u.nivel, u.entidad, u.periodo, max(u.codigo) AS codigo, max(u.serie) AS serie,
                 max(u.valor) FILTER (WHERE u.es_dato) AS valor,
                 max(u.valor) FILTER (WHERE NOT u.es_dato) AS peso
            FROM (SELECT nivel, entidad, periodo, codigo, serie, valor, true AS es_dato FROM obs_ind
                  UNION ALL
                  SELECT nivel, entidad, periodo, NULL, NULL, valor, false FROM obs_peso) u
           GROUP BY u.nivel, u.entidad, u.periodo
          HAVING bool_or(u.es_dato)
        ) x
    )${ctes},
    salida AS (${pisoDirecto(e.nivel.nivel)}${reconstruidas}
    )
    SELECT s.entidad::float8, s.periodo, s.codigo, s.serie, s.reconstruida, s.wnum, s.wden, s.snum, s.scnt,
           s.nivel_origen, s.n_hijos, s.n_hijos_total, s.cobertura_peso
      FROM salida s
     WHERE s.codigo IS NOT NULL ${soloEstas}
     ORDER BY s.reconstruida, s.codigo, s.entidad, s.periodo`;
}

/**
 * El valor de una fila de la reconstrucción con la regla de la medida (`cerrar`), y su procedencia
 * si es reconstruida. `null` si no hay cifra.
 */
export function cerrarFila(f: FilaRollup, regla: Pick<IndicadorAgg, "modo">): { valor: number; procedencia: Procedencia | null } | null {
  const acc: Acumulador = { wnum: f[5], wden: f[6], snum: f[7], scnt: f[8], npeso: 0 };
  const valor = cerrar(acc, regla);
  if (valor === null) return null;
  return {
    valor,
    procedencia: f[4]
      ? reconstruido({
          nivelOrigen: f[9]!,
          nHijos: f[10],
          nHijosTotal: f[11],
          ...(f[12] != null ? { coberturaPeso: f[12] } : {}),
        })
      : null,
  };
}

// ─── La misma reconstrucción para una medida de un proveedor de dominio ──────

/** Una celda de un proveedor (`CeldaProveedor`, `proveedores.ts`), lo que lee esta reconstrucción. */
interface CeldaLeida {
  entidad: number;
  periodo: string;
  valor: number;
  dimensiones?: Textos;
}

export interface EntradaRollupProveedor {
  nivel: { nivel: string; profundidad: number; esquema: string | null };
  escalera: readonly Peldano[];
  /** Los niveles de la escalera en los que el proveedor tiene dato. */
  conDato: ReadonlySet<string>;
  cartografia: string;
  canonicas: boolean;
  filtro: FiltroUbicaciones;
  salida: readonly number[] | null;
  /** Las entidades del nivel pedido (su dato directo). */
  entidadesNivel: readonly number[];
  /** El dato de unas entidades de un nivel (del proveedor, en la edición y los periodos del plan). */
  leer: (nivel: string, entidades: readonly number[]) => Promise<readonly CeldaLeida[]>;
  /** El peso de una media ponderada, igual; `null` = sin peso. */
  leerPeso: ((nivel: string, entidades: readonly number[]) => Promise<readonly CeldaLeida[]>) | null;
}

/** Una fila de `reconstruirConProveedor`: la de la consulta de `consultaRollup`, con los valores del desglose. */
export interface FilaRollupProveedor {
  fila: FilaRollup;
  dimensiones?: Textos;
}

/** Una fila de un piso en construcción: la entidad, el periodo, los valores del desglose y sus sumas. */
interface FilaPiso {
  entidad: number;
  periodo: string;
  codigo: string | null;
  dims: Textos | undefined;
  claveDims: string;
  reconstruida: boolean;
  wnum: number;
  wden: number;
  snum: number;
  scnt: number;
  nivelOrigen: string | null;
  nHijos: number;
  nHijosTotal: number;
  coberturaPeso: number | null;
}

const claveDe = (d: Textos | undefined) => (d ? JSON.stringify(Object.entries(d).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : "");
const porTexto = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);

/** Los códigos de unas entidades en un esquema (el primario y, a igualdad, el menor). */
export async function codigosDe(entidades: readonly number[], esquema: string | null): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (!esquema || entidades.length === 0) return out;
  const filas = await sql<{ entidad: number; codigo: string }[]>`
    SELECT DISTINCT ON (c.entidad_id) c.entidad_id::float8 AS entidad, c.codigo
      FROM geo.entidad_codigo c
     WHERE c.entidad_id = ANY(${entidades as number[]}::bigint[]) AND c.esquema = ${esquema}
       AND c.vigencia @> current_date
     ORDER BY c.entidad_id, c.primario DESC, c.codigo`;
  for (const f of filas) out.set(Number(f.entidad), f.codigo);
  return out;
}

/**
 * LA RECONSTRUCCIÓN DE ABAJO ARRIBA de una medida que no vive en `observacion` (fase 5, P1): la misma
 * receta que `consultaRollup`, con el dato y el peso del proveedor y las aristas de
 * `geo.ubicacion_nivel` (`aristas`, la misma subconsulta): arranca en el piso más hondo con dato, el
 * dato directo gana en cada piso (por entidad y periodo, nunca un padre más sus hijas), cada padre
 * acumula Σ v·w, Σ w, Σ v y cuántas de sus hijas por (periodo, valores del desglose), con su
 * cobertura del peso, y quien llama cierra cada fila con la regla de la medida (`cerrarFila`). Las
 * sumas, en el orden de la consulta (lo observado y luego lo reconstruido, por código y entidad).
 * Lo que no hace aquí: la licencia de cada serie (un proveedor da una por edición y la decide el
 * resolvedor antes: sin `derivable`, el plan no se reconstruye).
 */
export async function reconstruirConProveedor(e: EntradaRollupProveedor): Promise<FilaRollupProveedor[]> {
  let origen = 0;
  for (let k = e.escalera.length; k >= 1; k--) {
    if (e.conDato.has(e.escalera[k - 1]!.nivel)) {
      origen = k;
      break;
    }
  }
  const nivelDe = (k: number) => (k === 0 ? e.nivel.nivel : e.escalera[k - 1]!.nivel);
  const esquemaDe = (k: number) => (k === 0 ? e.nivel.esquema : e.escalera[k - 1]!.esquema);

  // Las aristas de cada piso k ≥ 1 (sus unidades con su padre en el piso k − 1).
  const aristasDe = new Map<number, { hijo: number; padre: number; padreUnidad: number }[]>();
  for (let k = 1; k <= origen; k++) {
    const p = e.escalera[k - 1]!;
    const filas = await sql<{ hijo: number; padre: number; padre_unidad: number }[]>`
      SELECT a.hijo::float8 AS hijo, a.padre::float8 AS padre, a.padre_unidad::float8 AS padre_unidad
        FROM (${aristas(e.cartografia, p.profundidad, e.filtro, p.conMiembros, e.canonicas)}) a`;
    aristasDe.set(k, filas.map((f) => ({ hijo: Number(f.hijo), padre: Number(f.padre), padreUnidad: Number(f.padre_unidad) })));
  }

  /** El dato directo de un piso: sus filas, con el peso de cada (entidad, periodo). */
  const directo = async (k: number, entidades: readonly number[]) => {
    const nivel = nivelDe(k);
    const [celdas, pesos, codigos] = await Promise.all([
      e.leer(nivel, entidades),
      e.leerPeso ? e.leerPeso(nivel, entidades) : Promise.resolve([] as CeldaLeida[]),
      codigosDe(entidades, esquemaDe(k)),
    ]);
    const peso = new Map<string, number>();
    for (const w of pesos) if (!peso.has(`${w.entidad} ${w.periodo}`)) peso.set(`${w.entidad} ${w.periodo}`, w.valor);
    const vistas = new Set<string>();
    const filas: FilaPiso[] = [];
    for (const c of celdas) {
      const claveDims = claveDe(c.dimensiones);
      const k2 = `${c.entidad} ${c.periodo} ${claveDims}`;
      if (vistas.has(k2)) continue;
      vistas.add(k2);
      const w = peso.get(`${c.entidad} ${c.periodo}`);
      const conPeso = w !== undefined && w > 0;
      filas.push({
        entidad: c.entidad, periodo: c.periodo, codigo: codigos.get(c.entidad) ?? null, dims: c.dimensiones, claveDims,
        reconstruida: false, wnum: conPeso ? c.valor * w : 0, wden: conPeso ? w : 0, snum: c.valor, scnt: 1,
        nivelOrigen: null, nHijos: 0, nHijosTotal: 0, coberturaPeso: null,
      });
    }
    return { filas, pesos, conDato: new Set(filas.map((f) => `${f.entidad} ${f.periodo}`)) };
  };

  // v(origen): el dato directo del piso más hondo con dato.
  const hijosDe = (k: number) => [...new Set((aristasDe.get(k) ?? []).map((a) => a.hijo))];
  let v: FilaPiso[] = origen > 0 ? (await directo(origen, hijosDe(origen))).filas : [];
  let reconstruidasEn0: FilaPiso[] = [];
  for (let k = origen - 1; k >= 0; k--) {
    const as = aristasDe.get(k + 1)!;
    const padresDe = new Map<number, { padre: number; padreUnidad: number }[]>();
    for (const a of as) padresDe.set(a.hijo, [...(padresDe.get(a.hijo) ?? []), a]);
    const totalPorUnidad = new Map<number, number>();
    for (const a of as) totalPorUnidad.set(a.padreUnidad, (totalPorUnidad.get(a.padreUnidad) ?? 0) + 1);
    const nivelHijo = nivelDe(k + 1);
    // El peso de las hijas (con valor o sin él), para la cobertura del peso de cada padre.
    const pesosHijas = e.leerPeso ? await e.leerPeso(nivelHijo, hijosDe(k + 1)) : [];
    const pesoPadre = new Map<string, number>();
    const vistasPeso = new Set<string>();
    for (const w of pesosHijas) {
      if (vistasPeso.has(`${w.entidad} ${w.periodo}`)) continue;
      vistasPeso.add(`${w.entidad} ${w.periodo}`);
      for (const a of padresDe.get(w.entidad) ?? []) {
        const kp = `${a.padre} ${w.periodo}`;
        pesoPadre.set(kp, (pesoPadre.get(kp) ?? 0) + w.valor);
      }
    }
    // Las hijas en el orden de las sumas de la consulta: lo observado, luego lo reconstruido, por código.
    const ordenadas = [...v].sort((a, b) => Number(a.reconstruida) - Number(b.reconstruida) || porTexto(a.codigo, b.codigo) || a.entidad - b.entidad);
    const grupos = new Map<string, FilaPiso & { padreUnidad: number }>();
    for (const x of ordenadas) {
      for (const a of padresDe.get(x.entidad) ?? []) {
        const kg = `${a.padre} ${x.periodo} ${x.claveDims}`;
        let g = grupos.get(kg);
        if (!g) {
          g = {
            entidad: a.padre, periodo: x.periodo, codigo: null, dims: x.dims, claveDims: x.claveDims, reconstruida: true,
            wnum: 0, wden: 0, snum: 0, scnt: 0, nivelOrigen: nivelHijo, nHijos: 0, nHijosTotal: 0, coberturaPeso: null, padreUnidad: a.padreUnidad,
          };
          grupos.set(kg, g);
        }
        g.wnum += x.wnum;
        g.wden += x.wden;
        g.snum += x.snum;
        g.scnt += x.scnt;
        g.nHijos += 1;
        if (a.padreUnidad > g.padreUnidad) g.padreUnidad = a.padreUnidad;
      }
    }
    const codigos = await codigosDe([...new Set([...grupos.values()].map((g) => g.entidad))], esquemaDe(k));
    const r: FilaPiso[] = [];
    for (const g of grupos.values()) {
      const sp = pesoPadre.get(`${g.entidad} ${g.periodo}`);
      r.push({
        ...g,
        codigo: codigos.get(g.entidad) ?? null,
        nHijosTotal: totalPorUnidad.get(g.padreUnidad) ?? 0,
        coberturaPeso: sp !== undefined && sp > 0 ? Math.min(g.wden / sp, 1) : null,
      });
    }
    if (k > 0) {
      const d = await directo(k, hijosDe(k));
      v = [...d.filas, ...r.filter((y) => !d.conDato.has(`${y.entidad} ${y.periodo}`))];
    } else {
      reconstruidasEn0 = r;
    }
  }
  // La salida: el dato directo del nivel pedido y lo reconstruido donde no lo hay.
  const d0 = await directo(0, e.entidadesNivel);
  const salida = new Set(e.salida ?? []);
  const todas = [...d0.filas, ...reconstruidasEn0.filter((y) => !d0.conDato.has(`${y.entidad} ${y.periodo}`))]
    .filter((s) => s.codigo !== null && (!e.salida || salida.has(s.entidad)));
  todas.sort((a, b) => Number(a.reconstruida) - Number(b.reconstruida) || porTexto(a.codigo, b.codigo)
    || a.entidad - b.entidad || (a.periodo < b.periodo ? -1 : a.periodo > b.periodo ? 1 : 0)
    || (a.claveDims < b.claveDims ? -1 : a.claveDims > b.claveDims ? 1 : 0));
  return todas.map((s) => ({
    fila: [s.entidad, s.periodo, s.codigo, null, s.reconstruida, s.wnum, s.wden, s.snum, s.scnt, s.nivelOrigen, s.nHijos, s.nHijosTotal, s.coberturaPeso],
    ...(s.dims ? { dimensiones: s.dims } : {}),
  }));
}

/** Los niveles de una escalera donde la edición de un plan tiene dato en sus periodos (del catálogo). */
export function nivelesConDato(
  ficha: FichaIndicador,
  plan: PlanLectura,
  dims: Textos,
  indicador: string,
  niveles: readonly string[],
): Set<string> {
  const periodos = new Set(plan.periodos);
  const out = new Set<string>();
  for (const c of ficha.catalogo) {
    if ((!plan.todas && c.sourceId !== plan.sourceId) || !niveles.includes(c.nivel) || out.has(c.nivel)) continue;
    if (!contiene(c.metadata, plan.variante) || !casaExpresion(indicador, c.dimensiones, dims)) continue;
    if (c.periodos.some((x) => periodos.has(x))) out.add(c.nivel);
  }
  return out;
}
