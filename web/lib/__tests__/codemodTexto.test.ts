// @vitest-environment node
/**
 * El codemod de la escala tipográfica (`scripts/diseno/codemod-texto.mjs`, PR 9). Se vuelve a
 * pasar sobre las ramas que lleguen después, así que lo que más importa es que sea
 * idempotente: una segunda pasada no cambia nada.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { pendientes, transformar } from "../../../scripts/diseno/codemod-texto.mjs";

const SCRIPT = path.join(__dirname, "../../../scripts/diseno/codemod-texto.mjs");

// Un componente con todos los casos: variantes, plantillas, CSS que no es clase, `num` ya
// puesto, muestras pequeñas y grandes, y un tamaño que ninguna regla convierte.
const ANTES = `export function Ficha({ fijada }: { fijada: boolean }) {
  return (
    <div className="text-xs">
      <span className="text-[10px] uppercase tracking-wide">Título</span>
      <span className={\`md:text-[8px] \${fijada ? "text-[9px]" : "text-[11px]"}\`}>x</span>
      <span className="ml-auto tabular-nums text-fg-subtle">{n}</span>
      <span className="num tabular-nums">{n}</span>
      <span className="lg:tabular-nums">{n}</span>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{n}</span>
      <span className="inline-block h-3 w-3 rounded-sm" />
      <button className="h-8 rounded-sm px-2">Botón</button>
      <a className="sr-only focus:not-sr-only focus:z-[2000]">Saltar</a>
      <span className="text-[12px] text-[10.5px]">raro</span>
    </div>
  );
}
`;

const DESPUES = `export function Ficha({ fijada }: { fijada: boolean }) {
  return (
    <div className="text-xs">
      <span className="text-2xs uppercase tracking-wide">Título</span>
      <span className={\`md:text-2xs \${fijada ? "text-2xs" : "text-2xs"}\`}>x</span>
      <span className="ml-auto num text-fg-subtle">{n}</span>
      <span className="num">{n}</span>
      <span className="lg:num">{n}</span>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{n}</span>
      <span className="inline-block h-3 w-3 rounded-xs" />
      <button className="h-8 rounded-sm px-2">Botón</button>
      <a className="sr-only focus:not-sr-only focus:z-skip">Saltar</a>
      <span className="text-[12px] text-[10.5px]">raro</span>
    </div>
  );
}
`;

describe("codemod-texto · transformar", () => {
  it("convierte el fixture", () => {
    const { texto, cuenta } = transformar(ANTES);
    expect(texto).toBe(DESPUES);
    expect(cuenta).toEqual({ "texto-px": 4, num: 3, "z-salto": 1, "radio-muestra": 1 });
  });

  it("es idempotente: la segunda pasada no cambia nada", () => {
    const una = transformar(ANTES).texto;
    const dos = transformar(una);
    expect(dos.texto).toBe(una);
    expect(dos.cuenta).toEqual({});
  });

  it("no mueve las líneas", () => {
    expect(transformar(ANTES).texto.split("\n")).toHaveLength(ANTES.split("\n").length);
  });

  it("aplica solo las reglas pedidas", () => {
    const { texto, cuenta } = transformar(ANTES, { reglas: ["num"] });
    expect(cuenta).toEqual({ num: 3 });
    expect(texto).toContain('"text-[10px] uppercase');
    expect(texto).toContain("rounded-sm");
  });

  it("lista los text-[Npx] que no sabe convertir", () => {
    expect(pendientes(transformar(ANTES).texto).map((p) => p.clase)).toEqual([
      "text-[12px]",
      "text-[10.5px]",
    ]);
  });
});

describe("codemod-texto · CLI", () => {
  let raiz = "";
  afterEach(() => {
    if (raiz) fs.rmSync(raiz, { recursive: true, force: true });
  });

  /** Un árbol mínimo de DataMaps con el fixture en un directorio migrado y en `panels`. */
  function arbol() {
    raiz = fs.mkdtempSync(path.join(os.tmpdir(), "codemod-texto-"));
    const escribir = (rel: string, texto: string) => {
      fs.mkdirSync(path.dirname(path.join(raiz, rel)), { recursive: true });
      fs.writeFileSync(path.join(raiz, rel), texto);
    };
    escribir("web/package.json", "{}");
    escribir("web/components/map/Ficha.tsx", ANTES);
    escribir("web/components/panels/Panel.tsx", ANTES);
    return raiz;
  }
  const correr = (...args: string[]) =>
    spawnSync(process.execPath, [SCRIPT, "--raiz", raiz, ...args], { encoding: "utf8" });
  const leer = (rel: string) => fs.readFileSync(path.join(raiz, rel), "utf8");

  it("--dry-run lista los cambios y no escribe", () => {
    arbol();
    const r = correr("--dry-run");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("web/components/map/Ficha.tsx");
    expect(r.stdout).toContain('- <span className="text-[10px] uppercase tracking-wide">Título</span>');
    expect(r.stdout).toContain('+ <span className="text-2xs uppercase tracking-wide">Título</span>');
    expect(r.stdout).toContain("Cambiaría 1 ficheros");
    expect(leer("web/components/map/Ficha.tsx")).toBe(ANTES);
  });

  it("escribe, salta components/panels y la segunda pasada no cambia nada", () => {
    arbol();
    expect(correr().status).toBe(0);
    expect(leer("web/components/map/Ficha.tsx")).toBe(DESPUES);
    expect(leer("web/components/panels/Panel.tsx")).toBe(ANTES);
    const otra = correr();
    expect(otra.status).toBe(0);
    expect(otra.stdout).toContain("Cambiados 0 ficheros: nada.");
    expect(leer("web/components/map/Ficha.tsx")).toBe(DESPUES);
  });

  it("una ruta explícita dentro de panels sí se procesa", () => {
    arbol();
    expect(correr("--reglas", "radio-muestra", "web/components/panels").status).toBe(0);
    expect(leer("web/components/panels/Panel.tsx")).toContain("h-3 w-3 rounded-xs");
    expect(leer("web/components/panels/Panel.tsx")).toContain("text-[10px]");
  });

  it("rechaza una regla desconocida", () => {
    arbol();
    const r = correr("--reglas", "otra");
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("regla desconocida: otra");
  });
});
