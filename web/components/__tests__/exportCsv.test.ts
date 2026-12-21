import { describe, it, expect } from "vitest";
import { celdaCsv, textoCSV } from "@/components/charts/export";

// El CSV lo abre casi siempre una hoja de cálculo. Estas pruebas fijan lo que la hoja
// hace con él: que lea bien los acentos (BOM), que no EJECUTE una sigla que empieza
// por un signo, y que un número negativo siga siendo un número.

describe("textoCSV", () => {
  it("empieza por el BOM y separa por coma con CRLF", () => {
    expect(textoCSV(["a", "b"], [[1, "Cádiz"]])).toBe("﻿a,b\r\n1,Cádiz");
  });

  it("entrecomilla lo que partiría la fila o la columna", () => {
    expect(celdaCsv("Rivas, Madrid")).toBe('"Rivas, Madrid"');
    expect(celdaCsv('dijo "no"')).toBe('"dijo ""no"""');
    expect(celdaCsv("a;b")).toBe('"a;b"');
    expect(celdaCsv("a\nb")).toBe('"a\nb"');
    expect(celdaCsv("a\rb")).toBe('"a\rb"');
    expect(celdaCsv(null)).toBe("");
  });
});

describe("celdaCsv: inyección de fórmulas", () => {
  it("neutraliza con un apóstrofo el TEXTO que empieza por = + - @", () => {
    expect(celdaCsv("+MAS+")).toBe("'+MAS+");
    expect(celdaCsv("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(celdaCsv("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(celdaCsv("-PSOE")).toBe("'-PSOE");
    expect(celdaCsv("-1+1")).toBe("'-1+1");
    expect(celdaCsv("\t=1")).toBe("'\t=1");
  });

  it("no toca los números negativos, vengan como number o como texto", () => {
    expect(celdaCsv(-3.5)).toBe("-3.5");
    expect(celdaCsv("-3.50")).toBe("-3.50");
    expect(celdaCsv("+12")).toBe("+12");
    expect(celdaCsv("-1e-7")).toBe("-1e-7");
    expect(celdaCsv("-12 %")).toBe("-12 %");
    // Formato es-ES: sigue siendo un número, y la coma decimal obliga a comillas.
    expect(celdaCsv("-1.234,5")).toBe('"-1.234,5"');
  });

  it("deja en paz el texto corriente, aunque lleve un signo dentro", () => {
    expect(celdaCsv("PSOE-PSC")).toBe("PSOE-PSC");
    expect(celdaCsv("# Fuente: INE")).toBe("# Fuente: INE");
  });
});
