/* eslint-disable @typescript-eslint/ban-ts-comment -- copia tal cual del código de hoy, sin tipos de su época: ver la línea siguiente */
// @ts-nocheck -- copia TAL CUAL de la B de la comparación de antes de P8c1 (fase 5: `lib/core/compare.ts` y
// `sanearComparacion` de `lib/store/workspaceSchema.ts` en `e9afa65e`), para el lado «hoy» de la prueba
// diferencial del tiempo (`lib/__tests__/tiempoDiferencial.test.ts`): la B de otra elección era
// `{ eleccionId, vuelta?, tier? }` también en memoria. Solo cambian las rutas de importación. No se edita.
import type { Miembro } from "@/lib/types";
import type { FuenteElegida, VersionId } from "@/lib/store/types";
import { idFuente, normalizarFuentes } from "@/lib/core/fuentes";

export type CompareModo = "delta" | "ratio" | "flip" | "lado_a_lado";
export type CompareEje = "tiempo" | "escenario" | "ubicacion" | "fuente";

/**
 * La coordenada B: el otro valor de la dimensión que se compara. Cinco formas para
 * cuatro ejes, porque el TIEMPO se dice de dos maneras según el dominio —otra elección
 * si se mira un resultado electoral, otro periodo si se mira un indicador—, igual que
 * ya lo bifurca la ficha «Tiempo» de la cabecera. La FUENTE es otra fuente del mismo
 * indicador (`lib/core/fuentes.ts`); con ella, la A es la primaria SOLA.
 */
export type CoordenadaB =
  // `vuelta`/`tier` (tarea 12): la 2.ª vuelta francesa o el tier de lista de la MISMA u
  // otra elección de fuera. Ausentes = 1 y 1, que es todo lo que una B de España dice.
  | { eleccionId: string; vuelta?: 1 | 2; tier?: 1 | 2 }
  | { periodo: string }
  | { versionId: VersionId }
  | { ambito: Miembro }
  | { fuente: FuenteElegida };

/** El eje de comparación activo. `null` en el store = sin comparación. */
export interface Comparison {
  eje: CompareEje;
  b: CoordenadaB;
  modo: CompareModo;
}

/** El eje se DERIVA de la forma de la B: no puede quedar desacompasado. */
export function ejeDe(b: CoordenadaB): CompareEje {
  // Una rama por forma, explícita: una B nueva que cayera al final se leería como
  // «tiempo» sin que nadie lo notara.
  if ("versionId" in b) return "escenario";
  if ("ambito" in b) return "ubicacion";
  if ("fuente" in b) return "fuente";
  if ("periodo" in b || "eleccionId" in b) return "tiempo";
  const nunca: never = b;
  throw new Error(`Coordenada B desconocida: ${JSON.stringify(nunca)}`);
}

/** Construye la comparación con el eje coherente con su B. */
export function nuevaComparacion(b: CoordenadaB, modo: CompareModo = "lado_a_lado"): Comparison {
  return { eje: ejeDe(b), b, modo };
}

/** Dos B son la misma coordenada (para no re-resolver ni re-pedir por identidad). */
export function mismaB(x: CoordenadaB, y: CoordenadaB): boolean {
  if ("eleccionId" in x)
    return (
      "eleccionId" in y &&
      x.eleccionId === y.eleccionId &&
      (x.vuelta ?? 1) === (y.vuelta ?? 1) &&
      (x.tier ?? 1) === (y.tier ?? 1)
    );
  if ("periodo" in x) return "periodo" in y && x.periodo === y.periodo;
  if ("versionId" in x) return "versionId" in y && x.versionId === y.versionId;
  if ("fuente" in x) return "fuente" in y && idFuente(x.fuente) === idFuente(y.fuente);
  if ("ambito" in x)
    return "ambito" in y && x.ambito.nivel === y.ambito.nivel && x.ambito.codigo === y.ambito.codigo;
  return false;
}

/**
 * Qué queda de la comparación al CAMBIAR DE ELECCIÓN (`setTiempo`, `lib/store/tiempoSlice.ts`). Deja solo las
 * versiones del escenario que tienen algo fuera de la elección (`versiones.vivas`, con la
 * activa que queda): una B de escenario que apunta a una que ya no existe, o que compararía
 * la A consigo misma, se va (sin `versiones`, toda B de escenario); y una B temporal igual
 * a la nueva A compararía una cosa consigo misma. El resto (otro periodo, otro ámbito, otra
 * elección distinta) sobrevive.
 */
export function comparacionTrasCambiarEleccion(
  cmp: Comparison | null,
  nuevaEleccion: string,
  versiones?: { activa: string; vivas: ReadonlySet<string> },
): Comparison | null {
  if (!cmp) return null;
  if ("versionId" in cmp.b) {
    const b = cmp.b.versionId;
    const viva = b === "real" || versiones?.vivas.has(b) === true;
    return versiones && viva && b !== versiones.activa ? cmp : null;
  }
  // Con su vuelta o su tier, la B de la misma elección es otro mapa (1.ª contra 2.ª
  // vuelta) y se queda; sin ellos, compararía la A consigo misma.
  if (
    "eleccionId" in cmp.b &&
    cmp.b.eleccionId === nuevaEleccion &&
    cmp.b.vuelta === undefined &&
    cmp.b.tier === undefined
  )
    return null;
  return cmp;
}

/**
 * Qué queda de la comparación al CAMBIAR EL DATO ACTIVO. Una B `{ periodo }` es de un
 * indicador concreto: con otro indicador (o sin indicador) no describe nada. Una B
 * `{ eleccionId }` solo tiene sentido mirando un resultado electoral. Una B `{ fuente }`
 * es de un indicador, y si pasa a ser la primaria compararía una fuente consigo misma.
 * Escenario y ámbito no dependen del dato.
 */
export function comparacionTrasCambiarDato(
  cmp: Comparison | null,
  ctx: { mismoIndicador: boolean; electoral: boolean; primaria?: FuenteElegida | null },
): Comparison | null {
  if (!cmp) return null;
  if ("periodo" in cmp.b) return ctx.mismoIndicador && !ctx.electoral ? cmp : null;
  if ("fuente" in cmp.b) {
    if (!ctx.mismoIndicador || ctx.electoral) return null;
    return ctx.primaria && idFuente(ctx.primaria) === idFuente(cmp.b.fuente) ? null : cmp;
  }
  if ("eleccionId" in cmp.b) return ctx.electoral ? cmp : null;
  return cmp;
}
const MODOS: CompareModo[] = ["delta", "ratio", "flip", "lado_a_lado"];

/**
 * Valida la forma de una `Comparison` persistida (schema ≥ 8); `null` si no es
 * utilizable. El eje se RECALCULA desde la B en vez de creerse el guardado: un payload
 * editado a mano no puede dejar la comparación desacompasada. Si la B es una
 * simulación, quien aplica comprueba además que exista (`existeVersion`).
 */
export function sanearComparacion(
  raw: unknown,
  existeVersion: (id: string) => boolean = () => true,
): Comparison | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { b?: unknown; modo?: unknown };
  const b = r.b as Record<string, unknown> | undefined;
  if (!b || typeof b !== "object") return null;
  let coord: CoordenadaB | null = null;
  if (typeof b.eleccionId === "string" && b.eleccionId)
    // La vuelta y el tier solo se guardan si son 2 (schema 16): una B de antes, o de
    // España, se lee exactamente como siempre.
    coord = {
      eleccionId: b.eleccionId,
      ...(b.vuelta === 2 ? { vuelta: 2 as const } : {}),
      ...(b.tier === 2 ? { tier: 2 as const } : {}),
    };
  else if (typeof b.periodo === "string" && b.periodo) coord = { periodo: b.periodo };
  else if (typeof b.versionId === "string" && b.versionId) {
    if (!existeVersion(b.versionId)) return null;
    coord = { versionId: b.versionId };
  } else if (b.fuente && typeof b.fuente === "object") {
    // Otra fuente del mismo dato (eje «fuente»). Misma validación que las extras.
    const [f] = normalizarFuentes([b.fuente]);
    if (f) coord = { fuente: f };
  } else if (b.ambito && typeof b.ambito === "object") {
    const a = b.ambito as { nivel?: unknown; codigo?: unknown };
    if (typeof a.nivel === "string" && a.nivel && typeof a.codigo === "string" && a.codigo)
      coord = { ambito: { nivel: a.nivel, codigo: a.codigo } };
  }
  if (!coord) return null;
  const modo = (MODOS as string[]).includes(r.modo as string) ? (r.modo as CompareModo) : "lado_a_lado";
  return { eje: ejeDe(coord), b: coord, modo };
}
