// ─────────────────────────────────────────────────────────────────────────────
// Utilidades comunes de las rutas de /api/ingesta.
//
// La app y la ingesta viven en repos distintos y se despliegan por separado, así
// que hay una ventana real en la que el código web ya está arriba y las
// migraciones 037+ todavía no se han aplicado. Sin tratarlo, la pantalla revienta
// con un `relation "ops.job" does not exist` que no le dice nada a nadie.
// ─────────────────────────────────────────────────────────────────────────────

import { NextResponse } from "next/server";
import { mensajeSinPermiso } from "@/lib/adminErrores";
import { conReintento, esErrorTransitorioBd } from "@/lib/errorBd";
import { ObjetoDesconocidoError } from "./errores";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** Códigos de Postgres para "el esquema entero no está".
 *
 * Deliberadamente **sin** `42703` (undefined_column): una columna que falta es
 * casi siempre un bug de la consulta, y meterla aquí disfrazaba de "faltan
 * migraciones" un error que no tenía nada que ver. Pasó de verdad con la vista
 * de observaciones, y el mensaje mandó a buscar en el sitio equivocado. */
const FALTA_ESQUEMA = new Set(["42P01", "3F000"]);

function codigo(e: unknown): string | undefined {
  return typeof e === "object" && e !== null && "code" in e
    ? String((e as { code: unknown }).code)
    : undefined;
}

export function esEsquemaPendiente(e: unknown): boolean {
  const c = codigo(e);
  return c !== undefined && FALTA_ESQUEMA.has(c);
}

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

export function error(
  error: string,
  message: string,
  status: number,
  extra: Record<string, unknown> = {},
): NextResponse {
  return NextResponse.json({ error, message, ...extra }, { status, headers: NO_STORE });
}

/** Postgres: el texto no es del tipo de la columna (`abc` o `NaN` en un id, una fecha imposible). */
const VALOR_INVALIDO = new Set(["22P02", "22007", "22008"]);

/**
 * Los errores que son del LLAMANTE y no del servidor: pedir algo que no existe es
 * un 404 y mandar un id que no es un id es un 400 (y una escritura que el rol de la
 * web no tiene permitida, un 403). Antes salían todos como 500, que
 * es decirle a quien llama que el fallo es nuestro. `null` si el error no es de estos.
 */
export function errorDelLlamante(e: unknown): NextResponse | null {
  const c = codigo(e);
  const mensaje = e instanceof Error ? e.message : "";
  if (c === "404" || e instanceof ObjetoDesconocidoError || /no existe$/i.test(mensaje)) {
    return error("not_found", mensaje || "no existe", 404);
  }
  if (c !== undefined && VALOR_INVALIDO.has(c)) {
    return error("bad_request", "Algún parámetro no tiene el formato esperado", 400);
  }
  // El rol de la web (app_web) no puede hacer esa escritura: ver `mensajeSinPermiso`.
  if (c === "42501") return error("forbidden", mensajeSinPermiso(e), 403, { codigo: "42501" });
  return null;
}

/**
 * La BD no contestó a tiempo, sin conexión o sobrecargada (`lib/errorBd.ts`): 503 con
 * `Retry-After`. Solo para lecturas: una escritura que pierde la conexión puede haberse
 * hecho, y reintentarla a ciegas no es lo que pide un 503.
 */
export function errorTransitorioLectura(e: unknown): NextResponse | null {
  if (!esErrorTransitorioBd(e)) return null;
  console.error("[api/ingesta] la BD no pudo contestar a tiempo", e);
  return conReintento(error("bd_no_disponible", "La BD no pudo contestar a tiempo: inténtalo de nuevo", 503));
}

/**
 * Envuelve el cuerpo de una ruta DE LECTURA (todos sus usos son `GET`) y traduce el
 * esquema ausente a un 503 con nombre, que la UI pinta como "faltan migraciones" en vez
 * de como un fallo genérico, y lo transitorio de la BD a un 503 con `Retry-After`.
 * Cualquier otro error sigue siendo un 500 con su mensaje.
 */
export async function responder<T>(fn: () => Promise<T>): Promise<NextResponse> {
  try {
    return ok(await fn());
  } catch (e) {
    const conocido = errorDelLlamante(e) ?? errorTransitorioLectura(e);
    if (conocido) return conocido;
    if (esEsquemaPendiente(e)) {
      return error(
        "esquema_pendiente",
        "Faltan migraciones de la BD (037+). Ejecuta `docker compose run --rm migrate up` en datamaps-ingest.",
        503,
      );
    }
    console.error("[api/ingesta]", e);
    return error("server_error", e instanceof Error ? e.message : "error inesperado", 500);
  }
}
