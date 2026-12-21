// Traducción de los errores de integridad de Postgres en las rutas de /api/admin.
//
// Las rutas comprueban antes de escribir («¿tiene familias asignadas?»), pero la
// comprobación no ve todo lo que la BD protege (filas históricas cerradas, otras
// tablas con FK) ni es atómica con la escritura. Cuando la BD dice que no, eso es
// un conflicto del llamante (409), no un fallo del servidor (500).

import { NextResponse } from "next/server";

function codigoPg(e: unknown): string | undefined {
  return typeof e === "object" && e !== null && "code" in e
    ? String((e as { code: unknown }).code)
    : undefined;
}

/**
 * 42501 (insufficient_privilege): la web se conecta con el rol `app_web` (migración 148
 * de datamaps-ingest), que solo puede escribir lo que la app escribe. Que salte quiere
 * decir que una ruta escribe algo fuera de la matriz de permisos: es un 403 con nombre,
 * no un 500, y el mensaje de Postgres («permission denied for table …») dice qué falta.
 */
export function mensajeSinPermiso(e: unknown): string {
  const detalle = e instanceof Error && e.message ? ` (${e.message})` : "";
  return `La base de datos no deja al rol de la web (app_web) hacer esta escritura${detalle}. Si debería poder, falta el permiso en la migración del rol (datamaps-ingest, 148).`;
}

/** 403 con nombre si `e` es un 42501 del rol de la web, o `null`. Para las rutas que
 *  traducen sus errores por su cuenta (p. ej. todo a 409) antes de `conIntegridad`. */
export function respuestaSinPermiso(e: unknown): NextResponse | null {
  if (codigoPg(e) !== "42501") return null;
  return NextResponse.json({ error: "forbidden", message: mensajeSinPermiso(e), codigo: "42501" }, { status: 403 });
}

/** La respuesta para un error de integridad conocido, o `null` si no es uno. */
export function respuestaDeIntegridad(e: unknown): NextResponse | null {
  switch (codigoPg(e)) {
    case "23503":
      return NextResponse.json(
        { error: "conflict", message: "Otros registros dependen de este; no se puede borrar ni cambiar así." },
        { status: 409 },
      );
    case "23505":
      return NextResponse.json(
        { error: "conflict", message: "Ya existe un registro con ese valor." },
        { status: 409 },
      );
    case "23514":
    case "22P02":
    case "22007":
    case "22008":
      return NextResponse.json(
        { error: "bad_request", message: "Algún valor no es válido para ese campo." },
        { status: 400 },
      );
    // Restricciones de exclusión: un código o una arista que ya existe en esas fechas.
    case "23P01":
      return NextResponse.json(
        { error: "conflict", message: "Choca en el tiempo con otro registro (código o relación ya vigente en esas fechas)." },
        { status: 409 },
      );
    case "42501":
      return respuestaSinPermiso(e);
    // La función SQL que la ruta llama no existe: la migración no está aplicada.
    case "42883":
      return NextResponse.json(
        { error: "unavailable", message: "Falta aplicar la migración de gestión de territorios (132) en la base de datos." },
        { status: 503 },
      );
  }
  return respuestaDeGestion(e);
}

/**
 * Errores de `geo.gestion_*` (migración 132): SQLSTATE propios con un mensaje
 * legible ya en español, que se pasa tal cual. DM404 no existe; DM004/DM005
 * parámetro o geometría inválidos; el resto (ciclo, datos asociados, hijos
 * vigentes) es un conflicto con el estado.
 */
function respuestaDeGestion(e: unknown): NextResponse | null {
  const codigo = codigoPg(e);
  if (!codigo?.startsWith("DM")) return null;
  const message = e instanceof Error ? e.message : "Operación rechazada";
  if (codigo === "DM404") return NextResponse.json({ error: "not_found", message, codigo }, { status: 404 });
  if (codigo === "DM004" || codigo === "DM005") {
    return NextResponse.json({ error: "bad_request", message, codigo }, { status: 400 });
  }
  return NextResponse.json({ error: "conflict", message, codigo }, { status: 409 });
}

/** Ejecuta el cuerpo de una ruta y convierte los errores de integridad en su respuesta. */
export async function conIntegridad(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await fn();
  } catch (e) {
    const r = respuestaDeIntegridad(e);
    if (r) return r;
    throw e;
  }
}
