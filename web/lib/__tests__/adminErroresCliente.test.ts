import { describe, expect, it } from "vitest";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import "@/lib/i18n/en/registro";

describe("mensajeDeError", () => {
  it("en español sale el message tal cual, se reconozca o no", () => {
    expect(mensajeDeError({ error: "conflict", message: "Ya existe un registro con ese valor." }, 409, "es")).toBe(
      "Ya existe un registro con ese valor.",
    );
    expect(mensajeDeError({ error: "server_error", message: "boom" }, 500, "es")).toBe("boom");
  });

  it("sin message, el HTTP de siempre en los dos idiomas", () => {
    expect(mensajeDeError({ error: "not_found" }, 404, "es")).toBe("HTTP 404");
    expect(mensajeDeError({}, 500, "en")).toBe("HTTP 500");
  });

  it("traduce por el error y el patrón del mensaje, con sus parámetros", () => {
    expect(mensajeDeError({ error: "conflict", message: "Ya existe un registro con ese valor." }, 409, "en")).toBe(
      "A record with that value already exists.",
    );
    expect(mensajeDeError({ error: "not_found", message: 'El objeto "barrio" no existe' }, 404, "en")).toBe(
      'The object "barrio" does not exist',
    );
    expect(
      mensajeDeError({ error: "conflict", message: 'Ya hay una ejecución de "watch" en curso para ine' }, 409, "en"),
    ).toBe('A run of "watch" is already in progress for ine');
    expect(mensajeDeError({ error: "esquema_pendiente", message: "Faltan migraciones de la BD (040+)" }, 503, "en")).toBe(
      "Database migrations are missing (040+)",
    );
  });

  it("el mismo texto bajo otro error no se reconoce: la regla es por código", () => {
    expect(mensajeDeError({ error: "not_found", message: "Ya existe un registro con ese valor." }, 404, "en")).toBe(
      "Ya existe un registro con ese valor.",
    );
  });

  it("lo no reconocido sale como llega: el detalle de Postgres no se traduce", () => {
    const pg = 'relation "ops.job" does not exist';
    expect(mensajeDeError({ error: "server_error", message: pg }, 500, "en")).toBe(pg);
    expect(mensajeDeError({ error: "conflict", codigo: "DM006", message: "Tiene datos asociados" }, 409, "en")).toBe(
      "Tiene datos asociados",
    );
  });

  it("el 42501 conserva el detalle de Postgres dentro de la frase traducida", () => {
    const msg =
      "La base de datos no deja al rol de la web (app_web) hacer esta escritura (permission denied for table x). Si debería poder, falta el permiso en la migración del rol (datamaps-ingest, 148).";
    const r = mensajeDeError({ error: "forbidden", codigo: "42501", message: msg }, 403, "en");
    expect(r).toContain("permission denied for table x");
    expect(r).toContain("The database does not let the web role");
  });

  it("el 409 de solo lectura de OHM, por su codigo", () => {
    const r = mensajeDeError({ error: "read_only", codigo: "OHM_ESPEJO", message: "lo que sea" }, 409, "en");
    expect(r).not.toContain("lo que sea");
    expect(r).toMatch(/https?:/);
  });
});
