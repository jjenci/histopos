// @vitest-environment node
/**
 * Las reglas `nucleo/*` («nada nuevo a medida», docs/nucleo.md § 9, `trinquete/reglas.mjs`):
 * - la lista `trinquete/a-medida.json` está ordenada, sin duplicados y con ficheros que existen;
 * - en los ficheros de la lista la regla no se aplica y fuera de ella va en error (un glob mal
 *   escapado dejaría la regla puesta, o quitada, sin avisar: lo mismo que vigila lintI18n);
 * - el «hecho cuando» de la fase 0: `"provincia"`, `"pib"` o `dominio === "elecciones"` en un
 *   fichero nuevo rompen el lint, cada uno con su regla;
 * - el vocabulario: los indicadores son los de la foto del catálogo y los niveles, los que nombra
 *   la jerarquía cargada de la foto de `/api/hierarchy` (`Nivel` es una clave de dato desde C2a).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";
import { NIVELES_CARGADOS } from "./_nivelesCargados";
import {
  REGLAS_NUCLEO,
  URL_A_MEDIDA,
  VOCABULARIO,
  escaparGlob,
} from "../../trinquete/reglas.mjs";
import { siglasConEscano, vocabularioDeFoto } from "../../scripts/nucleo/trinquete.mjs";
import foto from "./fixtures/catalogo-indicadores.json";

const WEB = path.join(__dirname, "../..");
const REGLAS = Object.keys(REGLAS_NUCLEO);
const TEXTO_LISTA = readFileSync(URL_A_MEDIDA, "utf8");
const LISTA: Record<string, Record<string, number>> = JSON.parse(TEXTO_LISTA);

/** Un fichero nuevo, fuera de la lista: ahí las reglas van en error. */
const NUEVO = "components/workbench/PruebaNucleo.tsx";

let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: WEB });
});

/** Severidad efectiva de `nucleo/<regla>` en `fichero` (0 si no está). */
async function severidad(fichero: string, regla: string): Promise<number> {
  const cfg = await eslint.calculateConfigForFile(path.join(WEB, fichero));
  const r = cfg?.rules?.[`nucleo/${regla}`];
  const s = Array.isArray(r) ? r[0] : r;
  return s === "error" || s === 2 ? 2 : s === "warn" || s === 1 ? 1 : 0;
}

/** Mensajes de las reglas `nucleo/*` al lintar `codigo` como si fuera `fichero`. */
async function mensajesNucleo(codigo: string, fichero = NUEVO): Promise<string[]> {
  const [r] = await eslint.lintText(codigo, { filePath: path.join(WEB, fichero) });
  return r.messages
    .filter((m) => m.ruleId?.startsWith("nucleo/"))
    .map((m) => `${m.ruleId}:${m.severity}`);
}

describe("lint del núcleo · lista de casos a medida", () => {
  it("una entrada por regla, en el formato que escribe el script", () => {
    expect(Object.keys(LISTA)).toEqual(REGLAS);
    // Mismo texto que `JSON.stringify(…, null, 2)`: ordenado y sin claves repetidas (JSON.parse
    // se queda con la última sin avisar, así que se compara el texto y no el objeto).
    const ordenada = Object.fromEntries(
      REGLAS.map((r) => [r, Object.fromEntries(Object.entries(LISTA[r]).sort(([a], [b]) => (a < b ? -1 : 1)))]),
    );
    expect(TEXTO_LISTA).toBe(`${JSON.stringify(ordenada, null, 2)}\n`);
  });

  it.each(REGLAS)("%s: ficheros que existen, con recuento entero positivo", (regla) => {
    for (const [f, n] of Object.entries(LISTA[regla])) {
      expect(existsSync(path.join(WEB, f)), f).toBe(true);
      expect(Number.isInteger(n) && n > 0, `${f}: ${n}`).toBe(true);
    }
  });

  it.each(REGLAS)("%s: no se aplica en los ficheros de su lista y sí fuera", async (regla) => {
    for (const f of Object.keys(LISTA[regla])) {
      expect(await severidad(f, regla), f).toBe(0);
    }
    expect(await severidad(NUEVO, regla)).toBe(2);
  }, 60_000);

  it("un fichero de una lista sigue con las otras reglas en error", async () => {
    // `lib/core/relaciones.ts` tiene literales de indicador, no ramas por dominio.
    // (Era `lib/core/indicadores.ts`, que salió de la lista en la fase 1, A6.)
    const f = "lib/core/relaciones.ts";
    expect(LISTA["literal-indicador"][f]).toBeGreaterThan(0);
    expect(LISTA["rama-dominio"][f]).toBeUndefined();
    expect(await severidad(f, "rama-dominio")).toBe(2);
  });

  it("tests y diccionarios de i18n quedan fuera", async () => {
    for (const regla of REGLAS) {
      expect(await severidad("lib/__tests__/prueba.test.ts", regla)).toBe(0);
      expect(await severidad("components/__tests__/Prueba.tsx", regla)).toBe(0);
      expect(await severidad("lib/i18n/es/prueba.ts", regla)).toBe(0);
      expect(await severidad("lib/i18n/en/prueba.ts", regla)).toBe(0);
    }
  });

  it("escaparGlob: una ruta con corchetes y paréntesis sale de la lista de verdad", async () => {
    const ruta = "app/(es)/admin/[entidad]/page.tsx";
    expect(escaparGlob(ruta)).toBe("app/\\(es\\)/admin/\\[entidad\\]/page.tsx");
    // Con la ruta tal cual, la regla seguiría puesta: el glob no casa con el fichero.
    const conLista = new ESLint({
      cwd: WEB,
      overrideConfigFile: true,
      overrideConfig: [
        {
          files: ["**/*.tsx"],
          ignores: [escaparGlob(ruta)],
          rules: { "no-restricted-syntax": ["error", "Literal"] },
        },
      ],
    });
    const cfg = await conLista.calculateConfigForFile(path.join(WEB, ruta));
    expect(cfg?.rules?.["no-restricted-syntax"]).toBeUndefined();
  });
});

describe("lint del núcleo · hecho cuando (fase 0)", () => {
  it('"provincia" en un fichero nuevo rompe el lint con nucleo/literal-nivel', async () => {
    expect(await mensajesNucleo(`export const nivel = "provincia";\n`)).toEqual([
      "nucleo/literal-nivel:2",
    ]);
  });

  it('"pib" en un fichero nuevo rompe el lint con nucleo/literal-indicador', async () => {
    expect(await mensajesNucleo(`export const codigo = "pib";\n`)).toEqual([
      "nucleo/literal-indicador:2",
    ]);
  });

  it('dominio === "elecciones" en un fichero nuevo rompe el lint con nucleo/rama-dominio', async () => {
    const codigo = `export function f(dominio: string) {\n  return dominio === "elecciones";\n}\n`;
    expect(await mensajesNucleo(codigo)).toEqual(["nucleo/rama-dominio:2"]);
  });

  it("los demás selectores también saltan", async () => {
    const casos: [string, string][] = [
      ["export const n = `municipio`;\n", "nucleo/literal-nivel:2"],
      ["export const o = { ccaa: 1 };\n", "nucleo/literal-nivel:2"],
      ["export const o = { poblacion: 1 };\n", "nucleo/literal-indicador:2"],
      ["export const t = `pib_per_capita`;\n", "nucleo/literal-indicador:2"],
      [
        "export const f = (v: { dominio: string }) => v.dominio !== \"datos\";\n",
        "nucleo/rama-dominio:2",
      ],
      [
        'export function f(d: string) {\n  switch (d) {\n    case "elecciones":\n      return 1;\n  }\n  return 0;\n}\n',
        "nucleo/rama-dominio:2",
      ],
      ["export const esElectoral = true;\n", "nucleo/rama-dominio:2"],
      [
        'import { useDominio } from "@/lib/query/useDominio";\nexport const h = useDominio;\n',
        "nucleo/rama-dominio:2",
      ],
    ];
    for (const [codigo, esperado] of casos) {
      expect(await mensajesNucleo(codigo), codigo).toEqual([esperado]);
    }
  });

  it("y no saltan con lo que no es un caso a medida", async () => {
    const codigo = [
      'export const a = "provincias";', // cadena parcial
      'export const b = "datos";', // "datos" suelto, sin comparar con el dominio
      'export const c = (x: string) => x === "datos";',
      "export const d = (o: Record<string, number>, k: string) => o[k];",
      'export const e = { "otra-cosa": 1 };',
    ].join("\n");
    expect(await mensajesNucleo(`${codigo}\n`)).toEqual([]);
  });

  it("en un diccionario de i18n, el mismo texto no salta", async () => {
    expect(await mensajesNucleo(`export const t = { provincia: "Provincia" };\n`, "lib/i18n/es/prueba.ts")).toEqual([]);
  });
});

describe("lint del núcleo · literal-electoral (fase 5, P0)", () => {
  it("salta con una jurisdicción, una sigla, un método, la barrera y la mayoría donde decide", async () => {
    const casos: string[] = [
      'export const j = "ES-CD";\n',
      "export const j = `DE-BT`;\n",
      'export const f = (s: string) => s === "PP";\n',
      'export const o = { PSOE: 1, "EH-BILDU": 2, "NA+": 3 };\n',
      'export const m = "dhondt";\n',
      'export function f(m: string) {\n  switch (m) {\n    case "voto_limitado":\n      return 1;\n  }\n  return 0;\n}\n',
      "export const b = 0.03;\n",
      "export const f = (u?: number) => u ?? 0.03;\n",
      "export const f = (e: number) => e >= 176;\n",
      "export const o = { total: 350 };\n",
      "export function f(total = 350) {\n  return total;\n}\n",
    ];
    for (const codigo of casos) {
      const m = await mensajesNucleo(codigo);
      expect(m.length, codigo).toBeGreaterThan(0);
      expect(new Set(m), codigo).toEqual(new Set(["nucleo/literal-electoral:2"]));
    }
    expect(await mensajesNucleo('export const o = { PSOE: 1, "EH-BILDU": 2, "NA+": 3 };\n')).toHaveLength(3);
  });

  it("no salta con lo que no es el catálogo electoral", async () => {
    const codigo = [
      "export const H = 176;", // una dimensión de un dibujo (el alto del hemiciclo)
      "export const W = 350;",
      'export const pa = ["PAN", "PA"];', // Panamá: sigla excluida (siglasExcluidas)
      'export const a = "pp";', // otra caja
      'export const b = "PP y PSOE";', // dentro de un texto
      'export const c = "ES-CDX";',
      "export const d = 0.05;",
      'export const e = "dhondt_x";',
    ].join("\n");
    expect(await mensajesNucleo(`${codigo}\n`)).toEqual([]);
  });

  it("en un diccionario de i18n o en un test, el mismo texto no salta", async () => {
    const codigo = 'export const t = { PP: "PP", j: "ES-CD", m: "dhondt" };\n';
    expect(await mensajesNucleo(codigo, "lib/i18n/es/prueba.ts")).toEqual([]);
    expect(await mensajesNucleo(codigo, "lib/i18n/en/prueba.ts")).toEqual([]);
    expect(await mensajesNucleo(codigo, "lib/__tests__/prueba.test.ts")).toEqual([]);
  });

  it("cuenta también dentro del módulo electoral: la regla está puesta en lib/dominios/electoral", async () => {
    expect(await severidad("lib/dominios/electoral/nuevo.ts", "literal-electoral")).toBe(2);
    expect(await severidad("lib/dominios/electoral/motor/nuevo.ts", "literal-electoral")).toBe(2);
  });
});

describe("lint del núcleo · literal-fuente (fase 6, H0)", () => {
  it("salta con el id de una fuente o de una cartografía: cadena, plantilla, clave y SQL", async () => {
    const casos: string[] = [
      'export const f = "openhistoricalmap";\n',
      "export const f = `geoboundaries_cgaz`;\n",
      'export const f = (s: string) => s === "cliopatria";\n',
      'export const o = { natural_earth: 1, "ign_es": 2 };\n',
      "declare const sql: (s: TemplateStringsArray, ...v: unknown[]) => unknown;\n" +
        "export const q = (n: number) => sql`SELECT 1 FROM geo.x WHERE fuente = 'pleiades_places' AND n = ${n}`;\n",
    ];
    for (const codigo of casos) {
      const m = await mensajesNucleo(codigo);
      expect(m.length, codigo).toBeGreaterThan(0);
      expect(new Set(m), codigo).toEqual(new Set(["nucleo/literal-fuente:2"]));
    }
    expect(await mensajesNucleo('export const o = { natural_earth: 1, "ign_es": 2 };\n')).toHaveLength(2);
  });

  it("no salta con lo que no es un id de fuente", async () => {
    const codigo = [
      'export const a = "OpenHistoricalMap";', // otra caja: un nombre para la vista
      'export const b = "fr=openhistoricalmap";', // dentro de un texto
      'export const c = "cliopatria:Roman Empire";', // la clave de una unidad de la fuente
      'export const d = "un_m49";', // excluido: también es un esquema de códigos
      "export const e = `id = 'openhistoricalmap_x'`;",
    ].join("\n");
    expect(await mensajesNucleo(`${codigo}\n`)).toEqual([]);
  });

  it("fuera de los módulos de dominio: en lib/dominios no salta; en un test o un diccionario, tampoco", async () => {
    const codigo = 'export const f = "openhistoricalmap";\n';
    expect(await severidad("lib/dominios/historico/nuevo.ts", "literal-fuente")).toBe(0);
    expect(await mensajesNucleo(codigo, "lib/dominios/historico/nuevo.ts")).toEqual([]);
    expect(await mensajesNucleo(codigo, "lib/__tests__/prueba.test.ts")).toEqual([]);
    expect(await mensajesNucleo(codigo, "lib/i18n/es/prueba.ts")).toEqual([]);
    expect(await severidad("lib/core/nuevo.ts", "literal-fuente")).toBe(2);
  });
});

describe("lint del núcleo · vocabulario", () => {
  it("las fuentes: ids de la BD (foto-catalogo.mjs --fuentes), ordenados, sin repetir y sin los excluidos", () => {
    const f = VOCABULARIO.fuentes;
    expect(f.ids).toEqual(expect.arrayContaining(["openhistoricalmap", "cliopatria", "geoboundaries_cgaz", "estandar"]));
    expect(f.ids).toEqual([...new Set(f.ids)].sort());
    for (const x of f.excluidas) expect(f.ids).not.toContain(x);
    expect(f.excluidas).toEqual(["un_m49"]);
  });

  it("el electoral: siglas = las de los partidos con escaño en el dorado de las 10 generales (menos las excluidas)", () => {
    const e = VOCABULARIO.electoral;
    expect(e.siglas).toEqual(siglasConEscano());
    expect(e.siglas).toEqual(expect.arrayContaining(["PP", "PSOE", "VOX", "SUMAR", "EH-BILDU", "NA+"]));
    for (const x of e.siglasExcluidas) expect(e.siglas).not.toContain(x);
    expect(e.jurisdicciones).toContain("ES-CD");
    expect(e.metodos).toEqual(expect.arrayContaining(["dhondt", "sainte_lague", "hare", "voto_limitado"]));
    expect(e.barreras).toEqual([0.03]);
    expect(e.camaras).toEqual([176, 350]);
    for (const lista of [e.jurisdicciones, e.siglas, e.metodos]) {
      expect(new Set(lista).size).toBe(lista.length);
      expect(lista).toEqual([...lista].sort());
    }
  });

  it("listas ordenadas y sin duplicados", () => {
    for (const lista of [VOCABULARIO.indicadores, VOCABULARIO.niveles]) {
      expect(new Set(lista).size).toBe(lista.length);
      expect(lista).toEqual([...lista].sort());
    }
  });

  it("indicadores = códigos y alias de la foto del catálogo (regenerar: trinquete.mjs --vocabulario)", () => {
    expect(VOCABULARIO).toEqual(vocabularioDeFoto(foto));
    expect(VOCABULARIO.indicadores.length).toBe(
      Object.keys(foto.indicadores).length + Object.keys(foto.alias).length,
    );
  });

  it("niveles = los que nombra la jerarquía cargada por su nombre, más nacional, mesa y los de la forma vieja", () => {
    // `Nivel` ya no es una unión cerrada que obligue a tocar este test (fase 3, C2a): los niveles
    // con nombre son los de la foto de `/api/hierarchy` y los que el cliente compone encima. Si la
    // foto cambia de niveles, este test lo dice y el vocabulario se revisa a mano.
    // Los niveles SERVIDOS (fase 3, C2b) se nombran por su profundidad («1», «2»…): no son
    // literales de nivel. Los cinco de la forma vieja de las divisiones (`adm1…adm5`) ya no los
    // nombra la jerarquía, pero siguen en el vocabulario: los leen los adaptadores viejos del
    // servidor (`lib/core/divisionVieja.ts`) y el trinquete los sigue contando hasta que salgan.
    const EXTRA = ["mesa", "nacional"];
    const VIEJOS = ["adm1", "adm2", "adm3", "adm4", "adm5"];
    const conNombre = NIVELES_CARGADOS.filter((n) => !/^-?\d+$/.test(n));
    expect(VOCABULARIO.niveles).toEqual([...conNombre, ...EXTRA, ...VIEJOS].sort());
    expect(conNombre).toHaveLength(8);
    expect(NIVELES_CARGADOS.filter((n) => /^\d+$/.test(n))).toEqual(["1", "2", "3", "4", "5"]);
  });
});
