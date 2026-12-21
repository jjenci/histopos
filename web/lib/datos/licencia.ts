// ─────────────────────────────────────────────────────────────────────────────
// LA LICENCIA de `/api/datos` (generalización, fase 4, decisión 4): el ÚNICO sitio que construye un
// 451. Decide por (medida, nivel, año) sobre los flags de las series que SE SIRVEN (las de la edición
// que elige `elegirFuente` para ese año, con su variante, su expresión y su frecuencia), no sobre
// todas las series del indicador en la fuente como hacía `getLicenciaDeConsulta`:
//
//   · un año cuya edición no deja redistribuir (o, si el sitio monetiza, uso comercial) está
//     BLOQUEADO: no se lee y se dice (`MedidaEnNivel.bloqueados[anio]` con el flag, estado `bloqueada`
//     si no queda nada de esa medida en el nivel);
//   · 451 SOLO si TODO lo pedido que tiene dato está bloqueado; si algo se puede servir, 200 con lo
//     servible y los bloqueos dichos. Con una medida y un año es lo de hoy (salvo la diferencia
//     aprobada: se mira lo que se sirve, no las series ajenas a la expresión);
//   · la reconstrucción (`completar`) además pide poder hacer obras derivadas.
//
// La preferida gana aunque esté cerrada (`elegirFuente`): negar es mejor que cambiar de proveedor a
// escondidas. Sin caché en el 451: depende de la configuración del servidor, no del dato.
//
// Desde D4 es el único sitio también para lo demás que decide si un dato se sirve: la faceta de
// valores de UNA serie del explorador (`serie.ts`, 451 `SerieBloqueada`), los destacados de las
// fichas y el SEO (`bloqueoDe`) y el predicado SQL de la reconstrucción (`condServible`). El proxy
// ya no corta nada por licencia. `unSitio451.test.ts` impide que aparezca otro sitio.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { combinarFlagsDe, decidirServicio, FLAGS_DESCONOCIDOS, type ClasificacionLicencia, type FlagsLicencia } from "@/lib/core/licencias";
import { monetiza } from "@/lib/licencias";

/** El flag que niega servir algo con estos flags, o `null` si se puede servir. */
export function bloqueoDe(flags: FlagsLicencia | null): string | null {
  const d = decidirServicio(flags, monetiza());
  return d.servir ? null : d.flag;
}

/** ¿Se pueden servir y además reconstruir (obras derivadas)? */
export function puedeReconstruir(flags: FlagsLicencia | null): boolean {
  const d = decidirServicio(flags, monetiza());
  return d.servir && d.derivar;
}

/** Un (medida, nivel, año) con dato: servido o bloqueado. */
export interface AnioDecidido {
  medida: string;
  nivel: string;
  anio: number;
  sourceId: string | null;
  flags: FlagsLicencia | null;
  /** El flag que lo niega, o `null` si se sirve. */
  bloqueo: string | null;
}

/** Lo pedido entero está bloqueado: hay algo con dato y nada de ello se puede servir. */
export class LicenciaDenegada extends Error {
  constructor(readonly bloqueos: readonly AnioDecidido[]) {
    super(`licencia: ${bloqueos.map((b) => `${b.medida}@${b.nivel}:${b.anio}=${b.bloqueo}`).join(", ")}`);
    this.name = "LicenciaDenegada";
  }
}

/** Lanza `LicenciaDenegada` si todo lo que tiene dato está bloqueado. Vacío no es bloqueado. */
export function comprobarLicencia(decididos: readonly AnioDecidido[]): void {
  if (decididos.length > 0 && decididos.every((d) => d.bloqueo !== null)) throw new LicenciaDenegada(decididos);
}

/**
 * EL 451. La forma es la de `/api/indicadores` (`error`, `flag`, `fuente`, `licencia`: los del primer
 * bloqueo) más `bloqueados`, cada (medida, nivel, año) con su fuente y su flag. Con
 * `sinBloqueados`, el cuerpo de `/api/indicadores` tal cual, sin `bloqueados` (su adaptador, D3: una
 * medida en un año, el primer bloqueo es el único que hay).
 */
export function respuestaLicencia(e: LicenciaDenegada, { sinBloqueados = false }: { sinBloqueados?: boolean } = {}): Response {
  const primero = e.bloqueos[0]!;
  return Response.json(
    {
      error: "licencia",
      flag: primero.bloqueo,
      fuente: primero.sourceId,
      licencia: primero.flags ? { fuente: primero.sourceId, ...primero.flags } : null,
      ...(sinBloqueados
        ? {}
        : { bloqueados: e.bloqueos.map((b) => ({ medida: b.medida, nivel: b.nivel, anio: b.anio, fuente: b.sourceId, flag: b.bloqueo })) }),
    },
    { status: 451, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * El predicado SQL de servicio por serie, para filtrar filas (`fs` y `rs` en el FROM): la misma regla
 * que `bloqueoDe` (redistribuible y, si el sitio monetiza, comercial; `NULL` cierra).
 */
export function condServible(): ReturnType<typeof sql> {
  return monetiza()
    ? sql`AND COALESCE(fs.redistribuible, rs.redistribuible) IS TRUE AND COALESCE(fs.comercial, rs.comercial) IS TRUE`
    : sql`AND COALESCE(fs.redistribuible, rs.redistribuible) IS TRUE`;
}

// ── Las CAPAS (fase 6, H2) ───────────────────────────────────────────────────────────────────────
// Cartografías, interpretaciones y unidades cartográficas con licencia propia pasan por la MISMA
// puerta: `decidirCapa` (en `licenciaCapa.ts`, que el volcado del catálogo carga con Node a secas) y
// el 451 de aquí. `monetiza` se reexporta para quien solo ENSEÑA si el sitio monetiza o lo pasa a
// una consulta de datos: fuera de esta puerta nadie lee `lib/licencias.ts` (`unSitio451.test.ts`).
export {
  decidirCapa,
  esCapaNoComercial,
  seSirvenNoComerciales,
  cacheDeListadoDeCapas,
  type LicenciaCapa,
  type ContextoCapa,
  type DecisionCapa,
} from "./licenciaCapa";
export { monetiza };

/**
 * El 451 de una capa que la puerta no deja servir (`decidirCapa`, `servir: false`): con la forma de
 * los otros (`error`, `flag`) y la capa pedida; sin caché, porque depende del entorno y no del dato.
 */
export function respuestaCapaBloqueada(capa: string, decision: { flag: string | null }): Response {
  return Response.json(
    { error: "licencia", flag: decision.flag, cartografia: capa },
    { status: 451, headers: { "Cache-Control": "no-store" } },
  );
}

/** Los valores de UNA serie pedida por su id (la faceta del explorador) no se pueden servir. */
export class SerieBloqueada extends Error {
  constructor(
    readonly serie: number,
    readonly flag: string,
  ) {
    super(`licencia: serie ${serie}=${flag}`);
    this.name = "SerieBloqueada";
  }
}

/** El 451 de una serie del explorador, con la forma de siempre: `{error, flag, serie}`, sin caché. */
export function respuestaSerieBloqueada(e: SerieBloqueada): Response {
  return Response.json({ error: "licencia", flag: e.flag, serie: e.serie }, { status: 451, headers: { "Cache-Control": "no-store" } });
}

/**
 * (Fase 6, H6.) La licencia efectiva de un dato hecho de VARIAS fuentes del registro (por su `source_id`,
 * la de `raw.v_licencia_efectiva` con `ambito='fuente'`, 186): la combinada de sus flags (`combinarFlagsDe`: permitido solo si lo permiten
 * todas). Una fuente que no está en el registro no consta: cuenta como sin clasificar, y cierra. `null`
 * sin fuentes. Es la de una medida de dominio que no sale de una sola edición (quién gobierna:
 * Wikidata, la editorial…), y con ella decide `bloqueoDe` como con cualquier serie.
 */
export async function flagsDeFuentes(ids: readonly string[]): Promise<FlagsLicencia | null> {
  const unicas = [...new Set(ids)];
  if (unicas.length === 0) return null;
  const filas = await sql<{
    source_id: string; redistribuible: boolean | null; derivable: boolean | null; comercial: boolean | null;
    copyleft: boolean | null; clasificacion: string | null;
  }[]>`
    SELECT l.clave AS source_id, l.redistribuible, l.derivable, l.comercial, l.copyleft, l.licencia_clasificacion AS clasificacion
      FROM raw.v_licencia_efectiva l
     WHERE l.ambito = 'fuente' AND l.clave = ANY(${unicas}::text[])`;
  const porId = new Map(filas.map((f) => [f.source_id, {
    redistribuible: f.redistribuible, derivable: f.derivable, comercial: f.comercial, copyleft: f.copyleft,
    clasificacion: (f.clasificacion as ClasificacionLicencia | null) ?? null,
  } satisfies FlagsLicencia]));
  return combinarFlagsDe(unicas.sort().map((id) => porId.get(id) ?? FLAGS_DESCONOCIDOS));
}
