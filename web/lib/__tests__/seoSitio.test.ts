import { describe, expect, it } from "vitest";
import { pathFicha, prefijoLocale, urlFicha, urlSitio, urnAPathCanonico } from "@/lib/seo/sitio";

describe("urlSitio", () => {
  it("devuelve el origen sin barra final", () => {
    expect(urlSitio("https://datamaps.example")).toBe("https://datamaps.example");
    expect(urlSitio("https://datamaps.example/")).toBe("https://datamaps.example");
    expect(urlSitio("  http://localhost:3006/  ")).toBe("http://localhost:3006");
  });
  it("descarta ruta, query y hash", () => {
    expect(urlSitio("https://datamaps.example/algo/?x=1#h")).toBe("https://datamaps.example");
  });
  it("ausente, vacía o inválida valen como ausente", () => {
    expect(urlSitio(undefined)).toBeNull();
    expect(urlSitio("")).toBeNull();
    expect(urlSitio("   ")).toBeNull();
    expect(urlSitio("datamaps.example")).toBeNull();
    expect(urlSitio("ftp://datamaps.example")).toBeNull();
    expect(urlSitio("javascript:alert(1)")).toBeNull();
  });
});

describe("urnAPathCanonico", () => {
  it("conserva los dos puntos y escapa lo demás", () => {
    expect(urnAPathCanonico("entidad:iso_3166_1_alpha3:ESP")).toBe("entidad:iso_3166_1_alpha3:ESP");
    expect(urnAPathCanonico("entidad:ine_municipio:28079")).toBe("entidad:ine_municipio:28079");
    expect(urnAPathCanonico("entidad:x:a/b c?d")).toBe("entidad:x:a%2Fb%20c%3Fd");
  });
});

describe("rutas por idioma", () => {
  it("el idioma de defecto no lleva prefijo y los demás sí", () => {
    expect(prefijoLocale("es")).toBe("");
    expect(prefijoLocale("en")).toBe("/en");
    expect(pathFicha("entidad:ine_ccaa:09")).toBe("/explorador/entidad:ine_ccaa:09");
    expect(pathFicha("entidad:ine_ccaa:09", "en")).toBe("/en/explorador/entidad:ine_ccaa:09");
  });
  it("urlFicha es absoluta solo con sitio", () => {
    expect(urlFicha("entidad:ine_ccaa:09", "es", "https://d.example")).toBe(
      "https://d.example/explorador/entidad:ine_ccaa:09",
    );
    expect(urlFicha("entidad:ine_ccaa:09", "es", null)).toBeNull();
  });
});
