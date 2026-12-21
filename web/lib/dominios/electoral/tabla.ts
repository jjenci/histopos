/**
 * Las columnas con que abren las listas de filas mirando una elección
 * (`TablaDominio.columnasPartida`, `lib/dominios/tipos.ts`): la Tabla y las coincidencias de una
 * consulta. Antes las elegía cada panel con `dominio === "elecciones"`, y la Tabla calculaba
 * aparte las de la vista por circunscripciones (ELL-76); ahora las da el dominio, en función de lo
 * que publica la elección que se mira.
 *
 * Puro y sin React: lo prueba `__tests__/tablaElectoral.test.ts` y lo registra `ui/tabla.tsx`.
 */
import type { QueryMetric } from "@/lib/core/medida";
import type { CtxFilas } from "@/lib/dominios/tipos";
import { esResultado, resultadoDe, type ResultadoAmbito } from "./tipos";

/** Las de la Tabla cuando la elección publica participación: participación y censo. */
const COLUMNAS_CON_PARTICIPACION: readonly QueryMetric[] = Object.freeze([
  { kind: "participacion" },
  { kind: "censo" },
]);

/** Las de las coincidencias de una consulta: quién ganó, la participación y el censo. */
const COLUMNAS_COINCIDENCIAS: readonly QueryMetric[] = Object.freeze([
  { kind: "ganador" },
  { kind: "participacion" },
  { kind: "censo" },
]);

/**
 * Las columnas con que abre la Tabla cuando la elección no publica participación (las de fuera
 * por circunscripciones, tarea 12: la 117 no guarda censo ni participación): ganador, escaños, y
 * votos y escaños de los `n` partidos más votados en el conjunto. Los escaños de un partido solo
 * si alguna fila le da alguno: una columna de ceros (el tier de lista alemán, que la fuente
 * cargada no reparte) no dice nada.
 */
export function columnasCircunscripcion(items: readonly ResultadoAmbito[], n = 3): QueryMetric[] {
  const conEscanos = new Set<string>();
  for (const it of items) for (const p of resultadoDe(it)?.partidos ?? []) if (p.escanos > 0) conEscanos.add(p.sigla);
  const top = siglasMasVotadas(items, n);
  const out: QueryMetric[] = [{ kind: "ganador" }];
  if (conEscanos.size > 0) out.push({ kind: "escanos_total" });
  for (const sigla of top) {
    out.push({ kind: "votos_abs", sigla });
    if (conEscanos.has(sigla)) out.push({ kind: "escanos", sigla });
  }
  return out;
}

/**
 * Las siglas de los `n` partidos más votados en el conjunto de `items` (a igualdad, por sigla):
 * los partidos por defecto de lo que se compara mirando una elección, en vez de unas siglas
 * españolas escritas a mano (UI-17).
 */
export function siglasMasVotadas(items: readonly ResultadoAmbito[], n: number): string[] {
  const votos = new Map<string, number>();
  for (const it of items) for (const p of resultadoDe(it)?.partidos ?? []) votos.set(p.sigla, (votos.get(p.sigla) ?? 0) + p.votos);
  return [...votos.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([sigla]) => sigla);
}

/** Sin columnas (identidad estable): aún no se sabe qué publica la elección. */
const SIN_COLUMNAS: readonly QueryMetric[] = Object.freeze([]);

/**
 * Las columnas de partida mirando una elección. En las coincidencias de una consulta, ganador,
 * participación y censo. En la Tabla, según lo que publica la elección: participación y censo si
 * alguna fila con resultado trae participación; si no, las de `columnasCircunscripcion`. Mientras
 * no llega ninguna fila con resultado, ninguna: decidir antes daría participación y censo a una
 * elección por circunscripciones y las cambiaría al cargar.
 */
export function columnasPartidaElectorales(ctx: CtxFilas): readonly QueryMetric[] {
  if (ctx.vista === "consulta") return COLUMNAS_COINCIDENCIAS;
  const conResultado = ctx.filas.filter(esResultado);
  if (conResultado.length === 0) return SIN_COLUMNAS;
  return conResultado.some((f) => resultadoDe(f)?.participacion != null) ? COLUMNAS_CON_PARTICIPACION : columnasCircunscripcion(conResultado);
}
