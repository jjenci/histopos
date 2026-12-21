// Errores de dominio de /api/ingesta que la capa HTTP traduce. Módulo aparte y sin
// dependencias: `respuesta.ts` los reconoce sin arrastrar `lib/db`.

export class ObjetoDesconocidoError extends Error {}

/** El cuerpo de un alta no cumple el esquema del metamodelo. Lleva los `issues` de
 *  zod para que la ruta los devuelva tal cual en el 400. */
export class RegistroInvalidoError extends Error {
  constructor(
    message: string,
    readonly issues: readonly unknown[] = [],
  ) {
    super(message);
  }
}
