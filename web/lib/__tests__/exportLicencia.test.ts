// La cabecera de licencia de los ficheros exportados (`lib/core/exportLicencia.ts`) y las
// fuentes citadas que se sacan de los créditos de la vista (`lib/export/licenciaVista.ts`).

import { describe, expect, it } from "vitest";
import { bloqueLicencia, licenciaResultante, urlLicencias, type FuenteCitada } from "@/lib/core/exportLicencia";
import { NOMBRE_PRODUCTO } from "@/lib/core/identidad";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { fuenteBasemap, fuentesCitadasDe } from "@/lib/export/licenciaVista";
import { cabeceraLicencia } from "@/lib/export/vista";
import { en } from "@/lib/i18n/en";
import { registrarDiccionario } from "@/lib/i18n";
import type { FuenteDataset } from "@/lib/types";

const permisiva: FlagsLicencia = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" };
const ine: FuenteCitada = { credito: "INE — Padrón", licencia: "RISP", url: "https://ine.es", flags: permisiva };
const vdem: FuenteCitada = { credito: "V-Dem (CC BY-SA)", licencia: "CC BY-SA 4.0", url: null, flags: { ...permisiva, copyleft: true } };
const fmi: FuenteCitada = { credito: "FMI — WEO", licencia: "FMI", url: null, flags: { ...permisiva, comercial: false } };
const inferida: FuenteCitada = { credito: "X", licencia: null, url: null, flags: { ...permisiva, clasificacion: "inferida" } };

describe("licenciaResultante", () => {
  it("solo atribución con fuentes permisivas", () => {
    expect(licenciaResultante([ine])).toBe("atribución a cada fuente citada");
  });
  it("compartir igual si cualquiera es copyleft, con su etiqueta", () => {
    expect(licenciaResultante([ine, vdem])).toMatch(/^compartir igual \(CC BY-SA\)/);
  });
  it("sin uso comercial, sin derivadas y por confirmar se añaden", () => {
    const r = licenciaResultante([ine, fmi, inferida, { ...ine, flags: { ...permisiva, derivable: false } }]);
    expect(r).toContain("sin uso comercial");
    expect(r).toContain("sin obras derivadas");
    expect(r).toContain("por confirmar");
  });
  it("sin flags en ninguna: la de cada fuente", () => {
    expect(licenciaResultante([{ ...ine, flags: null }])).toMatch(/sin clasificar/);
  });
});

describe("bloqueLicencia", () => {
  it("producto, fecha y vista; una línea por fuente con licencia y enlace; resultante y URL", () => {
    const l = bloqueLicencia({ licencia: { fuentes: [ine, vdem], tratamiento: "suma de 3 ubicaciones" }, vista: "población · provincia", fecha: "2026-11-04", sitio: "https://d.example/" });
    expect(l[0]).toBe(`${NOMBRE_PRODUCTO} · exportado el 2026-11-04 · vista: población · provincia`);
    expect(l[1]).toBe("Fuentes y licencias:");
    expect(l[2]).toBe("  - INE — Padrón · RISP · https://ine.es");
    expect(l[3]).toBe("  - V-Dem (CC BY-SA) · CC BY-SA 4.0");
    expect(l[4]).toBe(`Datos tratados por ${NOMBRE_PRODUCTO}: suma de 3 ubicaciones`);
    expect(l[5]).toMatch(/^Este fichero se entrega bajo: compartir igual/);
    expect(l[6]).toBe("Más información: https://d.example/licencias");
  });
  it("sin sitio, la URL es relativa; sin tratamiento no hay línea", () => {
    const l = bloqueLicencia({ licencia: { fuentes: [ine] }, vista: "v", fecha: "f" });
    expect(l.at(-1)).toBe("Más información: /licencias");
    expect(l.some((x) => x.startsWith("Datos tratados"))).toBe(false);
    expect(urlLicencias(null)).toBe("/licencias");
  });
  it("las líneas de crédito de siempre van tal cual tras el título: la tabla las completa, no las sustituye", () => {
    const l = bloqueLicencia({ licencia: { fuentes: [ine] }, creditos: ["Geometrías: IGN", "Texto literal de una fuente"], vista: "v", fecha: "f" });
    expect(l.slice(1, 4)).toEqual(["Geometrías: IGN", "Texto literal de una fuente", "Fuentes y licencias:"]);
  });
  it("en inglés, la cabecera sale en inglés", () => {
    registrarDiccionario("en", en);
    const l = bloqueLicencia({ licencia: { fuentes: [ine, fmi] }, vista: "v", fecha: "f" }, "en");
    expect(l[0]).toBe(`${NOMBRE_PRODUCTO} · exported on f · view: v`);
    expect(l[1]).toBe("Sources and licenses:");
    expect(l.at(-2)).toBe("This file is provided under: attribution to each cited source · no commercial use");
    expect(l.at(-1)).toBe("More information: /licencias");
  });
});

describe("cabeceraLicencia (lib/export/vista.ts)", () => {
  const base = { creditos: ["Geometrías: IGN"], fronteras: [], etiquetaValor: "Población", nivel: "1", sitio: "https://d.example" };
  it("sin licencia, las líneas de crédito de siempre", () => {
    expect(cabeceraLicencia({ ...base, licencia: null })).toEqual(["Geometrías: IGN"]);
  });
  it("con licencia, el bloque completo con los créditos dentro", () => {
    const l = cabeceraLicencia({ ...base, licencia: { fuentes: [ine] } });
    expect(l[0]).toMatch(new RegExp(`^${NOMBRE_PRODUCTO} · exportado el \\d{4}-\\d{2}-\\d{2} · vista: Población · 1$`));
    expect(l[1]).toBe("Geometrías: IGN");
    expect(l[2]).toBe("Fuentes y licencias:");
    expect(l[3]).toBe("  - INE — Padrón · RISP · https://ine.es");
    expect(l.at(-2)).toBe("Este fichero se entrega bajo: atribución a cada fuente citada");
    expect(l.at(-1)).toBe("Más información: https://d.example/licencias");
  });
});

describe("fuentesCitadasDe", () => {
  const f = (sourceId: string, extra: Partial<FuenteDataset["licencia"]> = {}): FuenteDataset => ({
    sourceId,
    nombre: `Dataset ${sourceId}`,
    proveedor: sourceId.toUpperCase(),
    urlOficial: `https://${sourceId}.example`,
    estado: "active",
    licencia: { texto: "CC BY 4.0", atribucion: null, requerida: true, flags: permisiva, ...extra },
  });
  it("geometría, lo del dominio y datos, sin repetir, con crédito, licencia y enlace", () => {
    const out = fuentesCitadasDe({ geom: f("ign"), dominio: [{ fuente: f("mir") }, { fuente: null }], datos: [f("ine"), f("ign")] });
    expect(out.map((x) => x.credito)).toEqual(["IGN", "MIR", "INE"]);
    expect(out[0]).toMatchObject({ licencia: "CC BY 4.0", url: "https://ign.example", flags: permisiva });
  });
  it("una fuente que no exige atribución se cita por su nombre; con basemap, OSM al final", () => {
    const out = fuentesCitadasDe({ geom: null, dominio: [], datos: [f("ine", { requerida: false })] }, { conBasemap: true });
    expect(out[0].credito).toBe("INE");
    expect(out.at(-1)).toEqual(fuenteBasemap());
    expect(fuenteBasemap().credito).toContain("© OpenStreetMap contributors");
    expect(fuenteBasemap().url).toContain("openstreetmap.org/copyright");
    expect(fuenteBasemap().flags?.copyleft).toBe(true);
  });
});
