import { describe, expect, it, vi } from "vitest";
import { canonizarSelHist } from "@/lib/vista/selHistLegado";

/** Un `fetch` falso que responde la ficha (o el estado) indicado y apunta las URLs. */
function fetchFalso(estado: number, cuerpo: unknown = {}) {
  return vi.fn(async () => new Response(JSON.stringify(cuerpo), { status: estado }));
}

describe("selHistLegado: un sel= viejo del mapa histórico", () => {
  // Desde la fase 6 (H8) por el resolvedor de agentes (sin nivel: un código del mapa histórico), no
  // por la ficha propia del histórico, que ya no existe; el canónico es la clave de su entidad.
  it("un QID heredado se traduce a la clave de la entidad que da el resolvedor", async () => {
    const f = fetchFalso(200, { urn: "entidad:id:282701" });
    expect(await canonizarSelHist("Q12345", "1900", f as unknown as typeof fetch)).toBe("id:282701");
    expect(f).toHaveBeenCalledWith("/api/agentes/resolver?codigo=Q12345&fecha=1900");
  });

  it("una relación de OHM heredada va codificada en la query", async () => {
    const f = fetchFalso(200, { urn: "entidad:id:7" });
    expect(await canonizarSelHist("ohm:4567", null, f as unknown as typeof fetch)).toBe("id:7");
    expect(f).toHaveBeenCalledWith("/api/agentes/resolver?codigo=ohm%3A4567");
  });

  it("un urn que no es de una entidad por su id no cambia nada", async () => {
    const f = fetchFalso(200, { urn: "entidad:iso_3166_1_alpha3:ESP" });
    expect(await canonizarSelHist("Q1", "1900", f as unknown as typeof fetch)).toBeNull();
  });

  it("un 404 deja la selección como estaba", async () => {
    const f = fetchFalso(404, { error: "not_found" });
    expect(await canonizarSelHist("Q1", "1900", f as unknown as typeof fetch)).toBeNull();
  });

  it("un fallo de red tampoco cambia nada", async () => {
    const f = vi.fn(async () => {
      throw new Error("sin red");
    });
    expect(await canonizarSelHist("Q1", "1900", f as unknown as typeof fetch)).toBeNull();
  });

  it("un código ya canónico no hace ninguna petición", async () => {
    const f = fetchFalso(200, { codigo: "x" });
    // Desde C3 el canónico es la clave de la entidad (`id:12`); `ESP` y `entidad:id:12` son legado.
    for (const c of ["id:12", "08019", "CA:09"]) {
      expect(await canonizarSelHist(c, "1900", f as unknown as typeof fetch), c).toBeNull();
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("una fecha que la ruta no sabría leer no se manda", async () => {
    const f = fetchFalso(200, { urn: "entidad:id:7" });
    await canonizarSelHist("Q1", "ayer", f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledWith("/api/agentes/resolver?codigo=Q1");
  });
});
