// @vitest-environment node
/**
 * Las cifras de la portada son estáticas (`lib/portada/cifras.ts`): este test es lo que impide
 * que se queden atrás respecto a la tabla «Qué hay dentro hoy» del README, que es donde se
 * actualizan al cargar datos. Si falla, hay que tocar los dos a la vez.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CIFRAS, FECHA_RECUENTO, URL_REPOSITORIO, formatearCifra } from "@/lib/portada/cifras";
import { FUENTES } from "@/lib/portada/fuentes";

const README = readFileSync(path.join(__dirname, "../../../README.md"), "utf8");

/** La tabla «Qué hay dentro hoy»: desde su cabecera hasta el siguiente `## `. */
function tablaQueHayDentro(): string {
  const inicio = README.indexOf("## Qué hay dentro hoy");
  expect(inicio).toBeGreaterThan(-1);
  const fin = README.indexOf("\n## ", inicio + 1);
  return README.slice(inicio, fin);
}

describe("cifras de la portada", () => {
  it("coinciden con la tabla «Qué hay dentro hoy» del README", () => {
    const tabla = tablaQueHayDentro();
    const n = (x: number) => formatearCifra(x, "es");
    for (const texto of [
      `${n(CIFRAS.indicadores)} indicadores`,
      `${n(CIFRAS.series)} series`,
      `${n(CIFRAS.observaciones)} observaciones`,
      `${n(CIFRAS.municipios)} municipios`,
      `${n(CIFRAS.secciones)} secciones`,
      `${n(CIFRAS.paises)} países`,
      `${n(CIFRAS.regionesAdm1)} regiones ADM1`,
      `${n(CIFRAS.fuentes)} fuentes`,
      `${n(CIFRAS.elecciones)} elecciones generales (${CIFRAS.eleccionesDesde}-${CIFRAS.eleccionesHasta})`,
      `${CIFRAS.seriesDesde}-${CIFRAS.seriesHasta}`,
    ]) {
      expect(tabla, `«${texto}» no está en la tabla del README`).toContain(texto);
    }
  });

  it("se formatean con separador de miles también en los de cuatro cifras", () => {
    expect(formatearCifra(8119, "es")).toBe("8.119");
    expect(formatearCifra(8119, "en")).toBe("8,119");
    expect(formatearCifra(554_155, "es")).toBe("554.155");
  });

  it("son enteras y coherentes", () => {
    for (const [clave, valor] of Object.entries(CIFRAS)) {
      expect(Number.isInteger(valor), clave).toBe(true);
      if (clave !== "lineaDesde") expect(valor, clave).toBeGreaterThan(0);
    }
    expect(CIFRAS.eleccionesDesde).toBeLessThan(CIFRAS.eleccionesHasta);
    expect(CIFRAS.seriesDesde).toBeLessThan(CIFRAS.seriesHasta);
    expect(CIFRAS.lineaDesde).toBeLessThan(0);
    expect(CIFRAS.lineaHasta).toBe(CIFRAS.seriesHasta);
    expect(FECHA_RECUENTO).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(URL_REPOSITORIO).toMatch(/^https:\/\/github\.com\//);
  });

  it("las fuentes no se repiten y enlazan por https", () => {
    const ids = FUENTES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of FUENTES) {
      expect(f.url, f.id).toMatch(/^https:\/\//);
      expect(f.nombre.trim(), f.id).not.toBe("");
      expect(f.licencia.trim(), f.id).not.toBe("");
    }
  });
});
