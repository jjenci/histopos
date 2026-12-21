// ─────────────────────────────────────────────────────────────────────────────
// ¿Tiene la BD la entidad canónica (migración 171 de la ingesta, una entidad por territorio)?
// (generalización, fase 3, S2b)
//
// La app se despliega antes que la 171 y tiene que responder igual con ella y sin ella. Lo que
// nombra algo de la 171 (`geo.canonica`, `geo.entidad_en_cartografia`, `geo.entidad.canonica_id`)
// rompe la consulta al analizarla si la migración no está, así que la SQL se elige ANTES, con esta
// marca: el catálogo (`to_regprocedure`), sin nombrar nada que pueda no estar.
//
// Dos formas. `canonicaEnBd()` es la expresión, para quien ya hace una consulta y la lleva dentro
// sin viaje de más (`leerContexto` de `./ubicaciones`). `hayCanonica()` es la consulta, guardada
// `VIGENCIA_MS`: la piden el dato con `entidad=1` (`opcionesEntidad`) y el ámbito de las rutas viejas
// (`./ambitoViejo`), una vez cada tanto y no una por petición. Tras aplicar (o deshacer) la 171,
// como mucho ese tiempo con la marca de antes.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";

/** Lo que vale `hayCanonica()` antes de volver a preguntar. */
export const VIGENCIA_MS = 30_000;

/** La expresión: `true` si la BD tiene la 171. */
export const canonicaEnBd = () => sql`to_regprocedure('geo.entidad_en_cartografia(bigint,text,date)') IS NOT NULL`;

let memo: { hay: Promise<boolean>; hasta: number } | null = null;

/** ¿Tiene la BD la 171? Guardado `VIGENCIA_MS`; un error no se guarda. */
export function hayCanonica(): Promise<boolean> {
  const ahora = Date.now();
  if (memo && ahora < memo.hasta) return memo.hay;
  const hay = Promise.resolve(sql<{ hay: boolean }[]>`SELECT ${canonicaEnBd()} AS hay`).then(([r]) => r?.hay === true);
  const este = { hay, hasta: ahora + VIGENCIA_MS };
  memo = este;
  hay.catch(() => {
    if (memo === este) memo = null;
  });
  return hay;
}

/** Olvida la marca guardada (tests). */
export function olvidarCanonica(): void {
  memo = null;
}

/**
 * Las opciones de las filas del dato (`OpcionesFilas` de `lib/queries.ts`) para `entidad=0|1`: con
 * la entidad, si es la canónica de la 171 o la tal cual. Sin pedirla, ni se pregunta.
 */
export async function opcionesEntidad(pedida: boolean): Promise<{ entidad: boolean; canonica?: boolean }> {
  return pedida ? { entidad: true, canonica: await hayCanonica() } : { entidad: false };
}
