// @vitest-environment node
/**
 * Los dos árboles de páginas: `app/(es)` y su gemelo `app/(en)/en`. Cada ruta nueva tiene que
 * existir en los dos, y con la misma configuración de segmento, que Next lee de cada fichero y
 * no se hereda de un `export { default }`.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const APP = path.join(__dirname, "../../app");
const ES = path.join(APP, "(es)");
const EN = path.join(APP, "(en)/en");

function ficheros(raiz: string): string[] {
  return readdirSync(raiz, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(raiz, path.join(e.parentPath, e.name)))
    .sort();
}

const CONFIG = /export const (revalidate|dynamic|dynamicParams|runtime|fetchCache|preferredRegion|maxDuration)\b[^\n]*/g;
const FUNCIONES = /export (?:async )?function (generateStaticParams|generateMetadata|GET|POST)\b/g;

function configuracion(fichero: string): string[] {
  const texto = readFileSync(fichero, "utf8");
  // Un re-export (`export { default, generateStaticParams } from …`) cuenta como declararla.
  const reexportadas = [...texto.matchAll(/export \{([^}]*)\} from/g)]
    .flatMap((m) => m[1].split(","))
    .map((n) => n.trim())
    .filter((n) => n && n !== "default");
  return [
    ...[...texto.matchAll(CONFIG)].map((m) => m[0]),
    ...[...texto.matchAll(FUNCIONES)].map((m) => m[1]),
    ...reexportadas,
  ].sort();
}

describe("árboles de páginas por idioma", () => {
  const es = ficheros(ES);

  it("cada ruta en español tiene su gemela en /en, y al revés", () => {
    expect(ficheros(EN)).toEqual(es);
  });

  it.each(es)("%s declara lo mismo en los dos árboles", (rel) => {
    expect(configuracion(path.join(EN, rel))).toEqual(configuracion(path.join(ES, rel)));
  });

  it("el documento del árbol /en dice lang=en", () => {
    expect(readFileSync(path.join(EN, "layout.tsx"), "utf8")).toContain('lang="en"');
  });

  it("el árbol en español no arrastra el diccionario inglés", () => {
    const conIngles = es.filter((rel) => /i18n\/(en\/|IdiomaIngles)/.test(readFileSync(path.join(ES, rel), "utf8")));
    expect(conIngles).toEqual([]);
  });
});
