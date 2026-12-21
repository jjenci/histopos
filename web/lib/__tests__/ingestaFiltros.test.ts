import { describe, expect, it } from "vitest";
import { valorDeFiltro, limiteDePagina, MetamodeloError } from "@/lib/ingesta/sqlBuilder";
import { validarArgs } from "@/lib/ingesta/argsJob";
import type { MetaCampo } from "@/lib/ingesta/tipos";

describe("ingesta · filtros y límite de la query string", () => {
  const campo = (tipo: string) => ({ clave: "c", tipo }) as unknown as MetaCampo;

  it("un booleano escrito como texto filtra por lo que dice", () => {
    expect(valorDeFiltro(campo("booleano"), "true")).toBe(true);
    expect(valorDeFiltro(campo("booleano"), "t")).toBe(true);
    expect(valorDeFiltro(campo("booleano"), "false")).toBe(false);
    expect(() => valorDeFiltro(campo("booleano"), "quizá")).toThrow(MetamodeloError);
  });

  it("un valor que no es del tipo del campo es un error del llamante, no de Postgres", () => {
    expect(() => valorDeFiltro(campo("entero"), "abc")).toThrow(MetamodeloError);
    expect(() => valorDeFiltro(campo("fecha"), "hola")).toThrow(MetamodeloError);
    expect(valorDeFiltro(campo("entero"), "455544")).toBe("455544");
    expect(valorDeFiltro(campo("texto"), "abc")).toBe("abc");
  });

  it("el límite se acota igual para el SELECT y para decidir si hay más", () => {
    expect(limiteDePagina(500)).toBe(200);
    expect(limiteDePagina(0)).toBe(1);
    expect(limiteDePagina(undefined)).toBe(50);
    expect(() => limiteDePagina(Number("abc"))).toThrow(MetamodeloError);
  });
});

describe("ingesta · argumentos de un job contra el catálogo", () => {
  const params = [
    { nombre: "source", flag: "--source", tipo: "enum_fuente", requerido: true },
    { nombre: "anio", flag: "--anio", tipo: "int" },
    { nombre: "mesas", flag: "--mesas", tipo: "bool" },
  ] as const;
  const validar = (args: Record<string, unknown>) =>
    validarArgs(params as never, args, ["ine_datos_abiertos"]);

  it("acepta lo que el catálogo declara y recorta los textos", () => {
    expect(validar({ source: " ine_datos_abiertos ", anio: 2023, mesas: true })).toEqual({
      ok: true,
      args: { source: "ine_datos_abiertos", anio: 2023, mesas: true },
    });
  });

  it("rechaza parámetros que no existen, obligatorios ausentes y tipos equivocados", () => {
    expect(validar({ source: "ine_datos_abiertos", "--foo": "x" }).ok).toBe(false);
    expect(validar({ anio: 2023 }).ok).toBe(false);
    expect(validar({ source: "ine_datos_abiertos", anio: "2023" }).ok).toBe(false);
    expect(validar({ source: "fuente_sin_adaptador" }).ok).toBe(false);
  });
});

describe("ingesta · el comando watch (migración 146) contra validarArgs", () => {
  // Los params, literales de `ops.comando` en la 146 de datamaps-ingest.
  const WATCH = [
    { nombre: "source", flag: "--source", tipo: "enum_fuente", requerido: false, ayuda: "Limitar a una fuente" },
    { nombre: "dry_run", flag: "--dry-run", tipo: "bool", requerido: false, ayuda: "Solo decir qué tocaría, sin red ni escritura" },
    { nombre: "forzar", flag: "--forzar", tipo: "bool", requerido: false, ayuda: "Comprobar aunque no toque" },
    { nombre: "max_encolados", flag: "--max-encolados", tipo: "int", requerido: false, default: 5, ayuda: "Tope de jobs que encola en una pasada" },
  ] as const;
  const validar = (args: Record<string, unknown>) =>
    validarArgs(WATCH as never, args, ["ine_datos_abiertos"]);

  it("acepta lo que envía «Comprobar ahora»: {source, forzar: true}", () => {
    expect(validar({ source: "ine_datos_abiertos", forzar: true })).toEqual({
      ok: true,
      args: { source: "ine_datos_abiertos", forzar: true },
    });
  });

  it("rechaza un parámetro que el comando no tiene", () => {
    const r = validar({ source: "ine_datos_abiertos", forzar: true, aceptar: true });
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.motivo).toMatch(/aceptar/);
  });

  it("rechaza una fuente sin adaptador (no tiene con qué comprobarse) y un forzar mal tipado", () => {
    expect(validar({ source: "sin_adaptador", forzar: true }).ok).toBe(false);
    expect(validar({ source: "ine_datos_abiertos", forzar: "true" }).ok).toBe(false);
  });
});
