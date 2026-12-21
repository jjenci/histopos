// De `?vista=` a un paquete: el slug sin red, el uuid contra /api/escenarios/:id.

import { afterEach, describe, expect, it, vi } from "vitest";
import { paqueteDeEscenario, resolverVista, VISTA_ANTERIOR, type VistaResuelta } from "@/lib/vista/resolverVista";
import { vistaSistema } from "@/lib/core/vistasSistema";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";

const UUID = "3f0c5a52-4f6c-4c1e-9c43-0d2f6f6b1a11";

afterEach(() => vi.unstubAllGlobals());

const respuesta = (status: number, cuerpo: unknown) =>
  vi.fn(async () => ({ ok: status < 400, status, json: async () => cuerpo }) as Response);

describe("resolverVista", () => {
  it("un slug de fábrica no toca la red", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const r = (await resolverVista("militar")) as VistaResuelta;
    expect(r?.origen).toBe("defecto");
    expect(r?.paquete).toBe(vistaSistema("militar"));
    expect(f).not.toHaveBeenCalled();
  });

  it("un slug desconocido que no es uuid no existe y no pregunta a la red", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await resolverVista("inventada")).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("un uuid pide el escenario y toma el id y el nombre de la FILA, no del payload", async () => {
    const f = respuesta(200, {
      id: UUID, nombre: "Renombrada", tipo: "vista", descripcion: null, numero: 3,
      payload: { schema: SCHEMA_WORKSPACE, vistaGuardada: { ...vistaSistema("economica"), id: "otro", nombre: "Vieja" } },
    });
    vi.stubGlobal("fetch", f);
    const r = (await resolverVista(UUID)) as VistaResuelta;
    expect(f).toHaveBeenCalledWith(`/api/escenarios/${UUID}`, expect.anything());
    expect(r?.origen).toBe("guardada");
    expect(r?.paquete).toMatchObject({ id: UUID, nombre: "Renombrada", nivel: "pais" });
    expect(r?.paquete.dato.metrica).toEqual({ kind: "indicador", codigo: "pib" });
  });

  it("una vista guardada con otro schema (una versión anterior) se reconoce y no se abre", async () => {
    const vieja = { schema: 19, vistaGuardada: { ...vistaSistema("economica"), id: "x", nombre: "Vieja" } };
    vi.stubGlobal("fetch", respuesta(200, { id: UUID, nombre: "Vieja", payload: vieja }));
    expect(await resolverVista(UUID)).toBe(VISTA_ANTERIOR);
    expect(paqueteDeEscenario({ id: UUID, nombre: "Vieja", payload: vieja })).toBe(VISTA_ANTERIOR);
    expect(paqueteDeEscenario({ id: UUID, nombre: "Vieja", payload: { ...vieja, schema: undefined } })).toBe(VISTA_ANTERIOR);
  });

  it("una vista guardada con la 20 (fase 2) se abre: se lee como 21 (fase 3, C2a)", async () => {
    const de20 = { schema: 20, vistaGuardada: { ...vistaSistema("economica"), id: "x", nombre: "De la fase 2" } };
    vi.stubGlobal("fetch", respuesta(200, { id: UUID, nombre: "De la fase 2", payload: de20 }));
    const r = (await resolverVista(UUID)) as VistaResuelta;
    expect(r).not.toBe(VISTA_ANTERIOR);
    expect(r?.paquete).toMatchObject({ id: UUID, nombre: "De la fase 2", nivel: "pais" });
  });

  it("un uuid que es un escenario de siempre (sin vistaGuardada) no es una vista", async () => {
    vi.stubGlobal("fetch", respuesta(200, { id: UUID, nombre: "Esc", payload: { schema: SCHEMA_WORKSPACE, vista: {} } }));
    expect(await resolverVista(UUID)).toBeNull();
  });

  it("un 404 o un fallo de red dicen «no existe», no revientan", async () => {
    vi.stubGlobal("fetch", respuesta(404, {}));
    expect(await resolverVista(UUID)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("red"); }));
    expect(await resolverVista(UUID)).toBeNull();
  });

  it("una vista guardada rota se sanea al abrirla", () => {
    const p = paqueteDeEscenario({
      id: UUID, nombre: "Rota",
      payload: { schema: SCHEMA_WORKSPACE, vistaGuardada: { nivel: "planeta tierra", lens: { kind: "x" }, inspector: { presetId: "no" } } },
    });
    expect(p).toMatchObject({ id: UUID, nivel: "pais", lens: { kind: "politico" }, inspector: { presetId: "general" } });
    expect(paqueteDeEscenario({ id: UUID, nombre: "x", payload: null })).toBeNull();
    expect(paqueteDeEscenario({ id: UUID, nombre: "x", payload: { vistaGuardada: 3 } })).toBeNull();
  });
});
