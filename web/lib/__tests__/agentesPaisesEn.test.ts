// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { nombreDeEnlace, nombreDeResumen, valorDeCelda } from "@/lib/agentes/etiquetas";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";

describe("países y zonas del mundo en las filas del explorador", () => {
  beforeEach(() => {
    vaciarCatalogos();
    registrarCatalogo("en", {
      iso_3166_1_alpha3: { nombre: { DEU: "Germany" } },
      region: { nombre: { "Europa Meridional": "Southern Europe" } },
    });
  });

  it("en inglés, un país por su ISO-3 y una zona por su nombre; el resto, tal cual", () => {
    expect(valorDeCelda("hijos", "nombre", { nombre: "Alemania", iso3: "DEU" }, "en")).toBe("Germany");
    expect(valorDeCelda("relaciones", "otro_nombre", { otro_nombre: "Alemania", otro_iso3: "DEU" }, "en")).toBe("Germany");
    expect(valorDeCelda("hijos", "nombre", { nombre: "Europa Meridional", iso3: null }, "en")).toBe("Southern Europe");
    expect(valorDeCelda("hijos", "nombre", { nombre: "Sevilla", iso3: null }, "en")).toBe("Sevilla");
    expect(nombreDeResumen({ urn: "entidad:id:1", tipo: "entidad", nombre: "Alemania", detalle: null, clase: null, vigencia: null, iso3: "DEU" }, "en")).toBe("Germany");
    expect(nombreDeEnlace("Europa Meridional", "entidad:id:9", "en")).toBe("Southern Europe");
  });

  it("en español no toca nada", () => {
    expect(valorDeCelda("hijos", "nombre", { nombre: "Alemania", iso3: "DEU" }, "es")).toBe("Alemania");
    expect(nombreDeEnlace("Europa Meridional", "entidad:id:9", "es")).toBe("Europa Meridional");
  });
});
