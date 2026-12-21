// Los cuerpos de alta y edición de un indicador en /api/admin/indicadores, con su regla de
// agregación (migración 161). Las restricciones de la regla (`fallosRegla`) se comprueban
// aquí, antes de llegar a la BD, para responder 400 con el campo que falla en vez del 23514
// de un CHECK.

import { NextResponse } from "next/server";
import { z } from "zod";
import { MAGNITUDES_LISTA, MODOS_LISTA } from "@/lib/core/metaDato";
import { CAMPO_DEL_FALLO, fallosRegla, type ReglaIndicadorAdmin } from "@/lib/core/reglaAgregacion";

/** Un código de indicador o de eje (el mismo formato que exige el alta). */
const CODIGO = /^[a-z0-9_]+$/;
/** Los códigos que llegan de la ingesta pueden traer mayúsculas y puntos (`VC.BTL.DETH`). */
const CODIGO_EXISTENTE = /^[A-Za-z0-9_.]+$/;

const camposComunes = {
  nombre: z.string().min(1).max(120),
  unidad_defecto: z.string().max(40).default(""),
  descripcion: z.string().max(400).default(""),
};

const camposRegla = {
  magnitud: z.enum(MAGNITUDES_LISTA),
  agregacion: z.enum(MODOS_LISTA),
  peso_indicador: z.string().min(1).max(60).regex(CODIGO_EXISTENTE).nullable().default(null),
  peso_dimensiones: z
    .record(z.string().regex(CODIGO).max(60), z.string().min(1).max(60))
    .default({}),
  peso_hereda: z
    .array(z.string().regex(CODIGO).max(60))
    .max(30)
    .default([])
    .refine((ejes) => new Set(ejes).size === ejes.length, { message: "eje repetido" }),
};

function comprobarRegla(r: ReglaIndicadorAdmin, ctx: z.RefinementCtx, codigo: string | undefined): void {
  for (const fallo of fallosRegla(r, codigo)) {
    ctx.addIssue({ code: "custom", path: [CAMPO_DEL_FALLO[fallo]], message: fallo });
  }
}

export const CuerpoAlta = z
  .object({ codigo: z.string().min(1).max(60).regex(CODIGO), ...camposComunes, ...camposRegla })
  .superRefine((b, ctx) => comprobarRegla(b, ctx, b.codigo));

/** El de edición: el código viene en la ruta (no se cambia) y hace falta para `peso_propio`. */
export function cuerpoEdicion(codigo: string) {
  return z
    .object({
      nombre: camposComunes.nombre,
      unidad_defecto: z.string().max(40),
      descripcion: z.string().max(400),
      ...camposRegla,
    })
    .superRefine((b, ctx) => comprobarRegla(b, ctx, codigo));
}

export type CuerpoAltaIndicador = z.infer<typeof CuerpoAlta>;
export type CuerpoEdicionIndicador = z.infer<ReturnType<typeof cuerpoEdicion>>;

/**
 * Los errores de la BD propios de la regla, o `null`:
 *   · 42703 (columna que no existe): la BD no tiene la 161. La lista sigue saliendo (lee las
 *     columnas por `to_jsonb`), pero el alta y la edición las nombran;
 *   · P0001: un trigger de la 161 rechaza un eje o un valor fuera del vocabulario en
 *     `peso_dimensiones` o `peso_hereda`; su mensaje ya dice cuál.
 */
export function respuestaDeRegla(e: unknown): NextResponse | null {
  const codigo = typeof e === "object" && e !== null ? (e as { code?: unknown }).code : undefined;
  if (codigo === "42703") {
    return NextResponse.json(
      {
        error: "unavailable",
        message: "Falta aplicar la migración de la regla de agregación (161) en la base de datos.",
      },
      { status: 503 },
    );
  }
  if (codigo === "P0001") {
    return NextResponse.json(
      { error: "bad_request", message: e instanceof Error ? e.message : "Regla no válida" },
      { status: 400 },
    );
  }
  return null;
}

/** 400 si el peso de una media ponderada no es una medida que se suma (`null` si vale). */
export async function respuestaDePeso(
  peso: string | null,
  esPesoSumable: (codigo: string) => Promise<boolean>,
): Promise<NextResponse | null> {
  if (peso === null || (await esPesoSumable(peso))) return null;
  return NextResponse.json(
    {
      error: "bad_request",
      issues: [{ code: "custom", path: ["peso_indicador"], message: "peso_no_suma" }],
      message: `El peso «${peso}» no es un indicador que se sume.`,
    },
    { status: 400 },
  );
}

/**
 * 400 si se quiere dejar de SUMAR un indicador que es el peso de otras reglas (`null` si vale).
 * Una media ponderada necesita un peso que se sume; la BD no lo impide al cambiar la regla del
 * peso, así que lo impide la ruta. Solo en la edición: un alta aún no es el peso de nadie.
 */
export async function respuestaDePesoEnUso(
  codigo: string,
  agregacion: string,
  usosComoPeso: (codigo: string) => Promise<string[]>,
): Promise<NextResponse | null> {
  if (agregacion === "suma") return null;
  const usos = await usosComoPeso(codigo);
  if (usos.length === 0) return null;
  return NextResponse.json(
    {
      error: "bad_request",
      issues: [{ code: "custom", path: ["agregacion"], message: "peso_en_uso" }],
      usos,
      message: `«${codigo}» es el peso de ${usos.join(", ")}: su regla tiene que ser «suma».`,
    },
    { status: 400 },
  );
}
