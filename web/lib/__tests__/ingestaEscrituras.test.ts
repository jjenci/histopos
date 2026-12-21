// Las decisiones puras de las escrituras de /ingesta: qué extremos limita una
// cardinalidad y a qué error se traduce cada CHECK de `raw.raw_sources`. Las
// consultas que las rodean necesitan una BD; esto es lo que se puede fijar sin ella.

import { describe, expect, it } from "vitest";
import { extremosUnicos } from "@/lib/ingesta/queries/relaciones";
import {
  LicenciaVaciaError,
  SinLicenciaError,
  errorDeCheck,
} from "@/lib/ingesta/queries/fuentes";
import { ObjetoDesconocidoError } from "@/lib/ingesta/errores";
import { errorDelLlamante } from "@/lib/ingesta/respuesta";

describe("extremosUnicos", () => {
  it("cada cardinalidad limita el extremo que declara como 1", () => {
    expect(extremosUnicos("n-1")).toEqual({ origen: true, destino: false });
    // Antes solo se miraba el origen: `1-n` no limitaba nada y `1-1` dejaba
    // varios orígenes para un mismo destino.
    expect(extremosUnicos("1-n")).toEqual({ origen: false, destino: true });
    expect(extremosUnicos("1-1")).toEqual({ origen: true, destino: true });
    expect(extremosUnicos("n-n")).toEqual({ origen: false, destino: false });
  });
});

describe("errorDeCheck", () => {
  it("el gate de licencia sigue siendo «no se puede activar»", () => {
    const e = errorDeCheck("raw_sources_check");
    expect(e).toBeInstanceOf(SinLicenciaError);
    expect(e?.message).toMatch(/sin licencia trazable/);
  });

  it("activar sin clasificar la licencia dice que falta la clasificación", () => {
    const e = errorDeCheck("raw_sources_licencia_activa_check");
    expect(e).toBeInstanceOf(SinLicenciaError);
    expect(e?.message).toMatch(/sin clasificar/);
  });

  it("una licencia en blanco no se cuenta como intento de activar", () => {
    const e = errorDeCheck("raw_sources_license_check");
    expect(e).toBeInstanceOf(LicenciaVaciaError);
    expect(e).not.toBeInstanceOf(SinLicenciaError);
  });

  it("un CHECK que no sabe explicar no se disfraza de otro", () => {
    expect(errorDeCheck("raw_sources_priority_check")).toBeNull();
    expect(errorDeCheck(undefined)).toBeNull();
  });
});

describe("errorDelLlamante en las rutas de escritura", () => {
  it("lo que no existe es un 404 y un id mal formado un 400", () => {
    expect(errorDelLlamante(new ObjetoDesconocidoError("La relación no existe"))?.status).toBe(404);
    expect(errorDelLlamante(Object.assign(new Error("invalid uuid"), { code: "22P02" }))?.status).toBe(400);
    expect(errorDelLlamante(new Error("otra cosa"))).toBeNull();
  });

  it("sin permiso del rol de la web (42501) es un 403 que nombra app_web", async () => {
    const r = errorDelLlamante(Object.assign(new Error("permission denied for table raw_sources"), { code: "42501" }));
    expect(r?.status).toBe(403);
    const cuerpo = await r!.json();
    expect(cuerpo.error).toBe("forbidden");
    expect(cuerpo.message).toContain("app_web");
    expect(cuerpo.message).toContain("permission denied for table raw_sources");
  });
});
