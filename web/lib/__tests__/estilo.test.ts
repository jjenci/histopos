import { describe, expect, it } from "vitest";
import { esFronteraAdministrativaBase } from "@/lib/map/estilo";

describe("esFronteraAdministrativaBase", () => {
  it("apaga las divisiones internas de OSM (admin_level 4–6)", () => {
    expect(esFronteraAdministrativaBase("boundary_3")).toBe(true);
    expect(esFronteraAdministrativaBase("boundary_4")).toBe(true);
    expect(esFronteraAdministrativaBase("boundary_3_casing")).toBe(true);
  });

  it("conserva las fronteras de país y las en disputa", () => {
    expect(esFronteraAdministrativaBase("boundary_2")).toBe(false);
    expect(esFronteraAdministrativaBase("boundary_2_casing")).toBe(false);
    expect(esFronteraAdministrativaBase("boundary_disputed")).toBe(false);
  });

  it("no toca capas que no son de frontera", () => {
    expect(esFronteraAdministrativaBase("water")).toBe(false);
    expect(esFronteraAdministrativaBase("road_major")).toBe(false);
    expect(esFronteraAdministrativaBase("place_label_city")).toBe(false);
    expect(esFronteraAdministrativaBase("xboundary_3")).toBe(false);
    expect(esFronteraAdministrativaBase("")).toBe(false);
  });
});
