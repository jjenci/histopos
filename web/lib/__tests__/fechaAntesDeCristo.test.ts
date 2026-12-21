// Un año antes de Cristo por el camino general (fase 3, C3, ronda 2). `/api/geom?nivel=0&cartografia=
// cliopatria&asOf=-500` daba 500 (`RangeError: Invalid time value`): la fecha se leía bien
// (`fechaDeAsOf` + `fechaPostgres`, las de la ruta vieja) y lo que reventaba era el driver, que pasa
// un parámetro `date` por `new Date(x).toISOString()`. Aquí, la lectura del `asOf` y lo que el
// cliente de la BD de verdad le manda a Postgres; contra la BD, `fronterasHistBd.test.ts`.

import { describe, expect, it } from "vitest";
import { fechaDeAsOf, fechaPostgres } from "@/lib/core/asOf";
import { serializarFecha, sql } from "@/lib/db";

/** Lo que la ruta hace con el `asOf` de la petición: `null` es un 400. */
const fechaDeLaPeticion = (asOf: string) => {
  const f = fechaDeAsOf(asOf);
  return f === null ? null : fechaPostgres(f);
};

describe("el asOf del camino general, hasta Postgres", () => {
  it.each([
    ["-4500", "4500-07-01 BC"],
    ["-500", "0500-07-01 BC"],
    ["-1", "0001-07-01 BC"],
    ["1", "0001-07-01"],
    ["476", "0476-07-01"],
    ["1500", "1500-07-01"],
    ["2020", "2020-07-01"],
    ["1697-09-20", "1697-09-20"],
  ])("%s → %s, y así viaja", (asOf, fecha) => {
    expect(fechaDeLaPeticion(asOf)).toBe(fecha);
    // Lo que manda el cliente de la BD: el serializador del parámetro `date` (OID 1082) de `sql`.
    const serializar = sql.options.serializers[1082] as (x: unknown) => unknown;
    expect(serializar(fecha)).toBe(fecha);
  });

  it.each(["abc", "0", "-0", "12345", "--5", "1500-13-01", "1500-02-30", "-", "", "15OO"])(
    "mal formado (%j): no es una fecha, la ruta da 400",
    (asOf) => {
      expect(fechaDeLaPeticion(asOf)).toBeNull();
    },
  );

  it("un Date viaja como antes (su ISO); leer una columna `date` no cambia", () => {
    const d = new Date(Date.UTC(2020, 6, 1));
    expect(serializarFecha(d)).toBe("2020-07-01T00:00:00.000Z");
    expect(sql.options.serializers[1082]).toBe(serializarFecha);
    // El parser de `date` sigue siendo el de postgres.js (un Date), no el `parse` de relleno.
    expect((sql.options.parsers[1082] as (x: string) => unknown)("2020-07-01")).toBeInstanceOf(Date);
  });
});
