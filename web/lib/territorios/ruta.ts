// Piezas comunes de las rutas /api/admin/territorios/**: id de la URL, cuerpo JSON
// validado con zod y fechas ISO. Los errores de la BD los traduce `conIntegridad`.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export const Fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "fecha AAAA-MM-DD");
export const FechaOpcional = Fecha.nullable().optional();
/** Texto de daterange canónico `[desde,hasta)` con cualquiera de los dos vacío. */
export const Rango = z.string().regex(/^\[(\d{4}-\d{2}-\d{2})?,(\d{4}-\d{2}-\d{2})?\)$/, "rango [AAAA-MM-DD,AAAA-MM-DD)");
export const Fuente = z.string().min(1).max(80);
export const Simular = z.boolean().optional();

export function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function idDe(ctx: { params: Promise<{ id: string }> }): Promise<number | null> {
  const { id } = await ctx.params;
  return parseId(id);
}

export const idInvalido = () =>
  NextResponse.json({ error: "bad_request", message: "id inválido" }, { status: 400 });

type Lectura<T> = { ok: true; data: T } | { ok: false; res: NextResponse };

export async function leerCuerpo<T extends z.ZodType>(req: NextRequest, esquema: T): Promise<Lectura<z.infer<T>>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, res: NextResponse.json({ error: "bad_request", message: "JSON inválido" }, { status: 400 }) };
  }
  const parsed = esquema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      res: NextResponse.json(
        { error: "bad_request", message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), issues: parsed.error.issues },
        { status: 400 },
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

/** `?simular=1` en las rutas sin cuerpo (DELETE). */
export function simularDe(req: NextRequest): boolean {
  const v = req.nextUrl.searchParams.get("simular");
  return v === "1" || v === "true";
}

/** `?fecha=` o hoy. */
export function fechaDe(req: NextRequest): string {
  const f = req.nextUrl.searchParams.get("fecha");
  return f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : new Date().toISOString().slice(0, 10);
}
