// @vitest-environment node
/**
 * El contrato del punto único, DECLARADO (generalización, fase 2, E9). `useTerritoryDataDe` se
 * anota con `TerritoryData` (`lib/query/contratoVista.ts`) = la `Vista` del núcleo
 * (`lib/core/vista.ts`) más los campos por nivel que la fase 3 borra. Antes el contrato era el
 * `ReturnType` del hook: lo que el hook devolviera entraba en él sin que nadie lo decidiera.
 *
 * - Tipos (los comprueba `tsc`; en ejecución `expectTypeOf` no hace nada): el hook devuelve
 *   exactamente el contrato; el contrato tiene exactamente los campos declarados (añadir uno es
 *   cambiar esta lista a propósito); ni la `Vista` ni el contrato tienen `partidos` (ELL-88), que
 *   va en la extensión del dominio electoral.
 * - Un campo nuevo en el hook sin declararlo no compila. Lo garantiza el `satisfies TerritoryData`
 *   con que se cierra el objeto de su memo, NO la anotación: `useMemo<TerritoryData>(() => ({…}))`
 *   (o el tipo de retorno del hook) acepta campos de más, porque TypeScript no comprueba el exceso
 *   de propiedades del objeto que devuelve una flecha. El `@ts-expect-error` de abajo fija que
 *   `satisfies` sí lo comprueba, y el barrido del fuente que el memo lo lleva. Comprobado además con
 *   una mutación (fase 2, E9): con `campoNuevo: 1` en el memo, `tsc` falla con TS2353.
 * - Ejecución: las medidas de la vista (la del mapa, o ninguna sin dato; identidad por contenido)
 *   y la extensión electoral (los partidos, que solo lee su módulo).
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { Fila } from "@/lib/core/fila";
import { claveDeMedidas, medidasDeVista, type MedidaEnVista, type Vista } from "@/lib/core/vista";
import type { CamposPorNivel, TerritoryData } from "@/lib/query/contratoVista";
import type { TerritoryData as TerritoryDataDelHook, useTerritoryDataDe } from "@/lib/query/useTerritoryData";
import { extensionElectoral, extensionesElectorales, partidosDeVista } from "@/lib/dominios/electoral/vista";
import type { Partido } from "@/lib/types";

/** Los campos del contrato, uno a uno: la `Vista` y los transitorios por nivel. */
type CamposVista =
  | "geom"
  | "items"
  | "itemsBase"
  | "medidas"
  | "loading"
  | "error"
  | "fusionesAplicadas"
  | "reasignacionesAplicadas"
  | "reasignacionesPendientes"
  | "padresGeom"
  | "extensiones";
// Fase 3, C6b: fuera `provItems`, `provItemsEf`, `scenProvItems` y `scenProvAjustado` (las provincias
// por su nombre); las filas de un nivel que no es el de la vista, `filasNivel(nivel)`. C7: fuera
// `muniGeomEf` (sin consumidores; los municipios los pinta el cargador genérico). C9d: fuera `provGeomEf`,
// `ccaaGeomEf` y `subregionGeomEf` (sin consumidores fuera del punto único).
type CamposNivel =
  | "filasNivel"
  | "nivelesConFilas"
  | "paisItems"
  | "paisGeomEf"
  | "ambitoDivision"
  | "paisAfectado";

describe("contrato del punto único · tipos", () => {
  it("el hook devuelve exactamente el contrato declarado", () => {
    expectTypeOf<ReturnType<typeof useTerritoryDataDe>>().toEqualTypeOf<TerritoryData>();
    expectTypeOf<TerritoryData>().toEqualTypeOf<Vista & CamposPorNivel>();
    // `useTerritoryData.ts` lo reexporta: es el mismo tipo, no uno inferido aparte.
    expectTypeOf<TerritoryDataDelHook>().toEqualTypeOf<TerritoryData>();
  });

  it("tiene exactamente los campos declarados", () => {
    expectTypeOf<keyof Vista>().toEqualTypeOf<CamposVista>();
    expectTypeOf<keyof CamposPorNivel>().toEqualTypeOf<CamposNivel>();
    expectTypeOf<keyof TerritoryData>().toEqualTypeOf<CamposVista | CamposNivel>();
  });

  it("las filas son neutras y de solo lectura", () => {
    expectTypeOf<TerritoryData["items"]>().toEqualTypeOf<readonly Fila[]>();
    expectTypeOf<TerritoryData["itemsBase"]>().toEqualTypeOf<readonly Fila[]>();
    expectTypeOf<ReturnType<TerritoryData["filasNivel"]>>().toEqualTypeOf<readonly Fila[]>();
    expectTypeOf<TerritoryData["paisItems"]>().toEqualTypeOf<readonly Fila[]>();
    expectTypeOf<TerritoryData["medidas"]>().toEqualTypeOf<readonly MedidaEnVista[]>();
  });

  it("ni la Vista ni el contrato tienen `partidos` (ELL-88): van en la extensión electoral", () => {
    type TieneCampo<T, K extends string> = K extends keyof T ? true : false;
    expectTypeOf<TieneCampo<Vista, "partidos">>().toEqualTypeOf<false>();
    expectTypeOf<TieneCampo<TerritoryData, "partidos">>().toEqualTypeOf<false>();
    // Ni ningún otro campo del bloque electoral.
    expectTypeOf<TieneCampo<TerritoryData, "ganador">>().toEqualTypeOf<false>();
  });

  it("un campo sin declarar no es un TerritoryData", () => {
    const vista: TerritoryData = vistaVacia();
    // @ts-expect-error — `partidos` no está en el contrato.
    const conPartidos: TerritoryData = { ...vistaVacia(), partidos: [] };
    expect(Object.keys(conPartidos)).toContain("partidos");
    expect(Object.keys(vista)).not.toContain("partidos");
    // Lo mismo en el retorno de una flecha, como el del memo del hook: con `satisfies`.
    // @ts-expect-error — `campoNuevo` no está en el contrato (TS2353).
    const delMemo = () => ({ ...vistaVacia(), campoNuevo: 1 }) satisfies TerritoryData;
    expect(Object.keys(delMemo())).toContain("campoNuevo");
  });
});

describe("contrato del punto único · el memo del hook", () => {
  /** El objeto que devuelve el memo con el que acaba `useTerritoryDataDe`, tal como está escrito. */
  function retornoDelHook(): ts.Expression {
    const ruta = path.join(__dirname, "../query/useTerritoryData.ts");
    const fuente = ts.createSourceFile(ruta, fs.readFileSync(ruta, "utf8"), ts.ScriptTarget.Latest, true);
    const hook = fuente.statements.find(
      (s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === "useTerritoryDataDe",
    );
    const ultima = hook?.body?.statements.at(-1);
    if (!ultima || !ts.isReturnStatement(ultima) || !ultima.expression) throw new Error("el hook no acaba en un return");
    const llamada = ultima.expression;
    if (!ts.isCallExpression(llamada) || llamada.expression.getText() !== "useMemo") {
      throw new Error("el hook no devuelve un useMemo");
    }
    const flecha = llamada.arguments[0];
    if (!flecha || !ts.isArrowFunction(flecha) || ts.isBlock(flecha.body)) throw new Error("el memo no es una flecha");
    let cuerpo: ts.Expression = flecha.body;
    while (ts.isParenthesizedExpression(cuerpo)) cuerpo = cuerpo.expression;
    return cuerpo;
  }

  it("cierra el objeto con `satisfies TerritoryData`, que es lo que rechaza un campo sin declarar", () => {
    const cuerpo = retornoDelHook();
    expect(ts.isSatisfiesExpression(cuerpo)).toBe(true);
    const satisface = cuerpo as ts.SatisfiesExpression;
    expect(satisface.type.getText()).toBe("TerritoryData");
    expect(ts.isObjectLiteralExpression(satisface.expression)).toBe(true);
  });
});

describe("contrato del punto único · ejecución", () => {
  it("las medidas de la vista: la del mapa, o ninguna sin dato", () => {
    expect(medidasDeVista(null)).toEqual([]);
    const pib = { kind: "indicador", codigo: "pib" } as const;
    expect(medidasDeVista(pib)).toEqual([{ clave: "ind:pib", medida: pib, dominio: null }]);
    // Con la expresión del dato, la clave es la de su valor.
    const [conDims] = medidasDeVista({ ...pib, dimensiones: { normalizacion: "per_capita" } });
    expect(conDims.clave).toBe("ind:pib#normalizacion=per_capita");
    // El resultado electoral es del dominio que lo aporta.
    expect(medidasDeVista({ kind: "resultado" })).toEqual([
      { clave: "resultado", medida: { kind: "resultado" }, dominio: "electoral" },
    ]);
    // Un `kind` que el catálogo no describe (el de un dominio apagado) es «sin dato».
    expect(medidasDeVista({ kind: "inventada" } as never)).toEqual([]);
  });

  it("la identidad de las medidas es por contenido: con ella el memo del hook no cambia con un objeto igual", () => {
    const pib = { kind: "indicador", codigo: "pib" } as const;
    expect(claveDeMedidas(null)).toBe("");
    // Dos objetos iguales: la misma clave.
    expect(claveDeMedidas({ ...pib })).toBe(claveDeMedidas({ ...pib }));
    // Otra expresión u otro dato: otra.
    expect(claveDeMedidas({ ...pib, dimensiones: { normalizacion: "per_capita" } })).not.toBe(claveDeMedidas(pib));
    expect(claveDeMedidas({ kind: "indicador", codigo: "poblacion" })).not.toBe(claveDeMedidas(pib));
    // Una fórmula editada conserva su clave de medida (`fx:<id>`), pero no es la misma medida.
    const formula = (constante: number) =>
      ({
        kind: "formula",
        formula: { id: "f1", nombre: "F", raiz: { tipo: "constante", valor: constante } },
      }) as never;
    expect(medidasDeVista(formula(1))[0].clave).toBe(medidasDeVista(formula(2))[0].clave);
    expect(claveDeMedidas(formula(1))).not.toBe(claveDeMedidas(formula(2)));
  });

  it("los partidos van en la extensión del dominio electoral, y solo los lee su módulo", () => {
    const partidos: Partido[] = [{ sigla: "A", color: "#f00" }];
    const vista: Pick<Vista, "extensiones"> = { extensiones: extensionesElectorales(partidos) };
    expect(Object.keys(vista.extensiones)).toEqual(["electoral"]);
    expect(partidosDeVista(vista)).toBe(partidos);
    // Sin la extensión (el dominio apagado, una vista a mano): ningún partido, nunca un fallo.
    expect(extensionElectoral({ extensiones: {} })).toBeNull();
    expect(partidosDeVista({ extensiones: {} })).toEqual([]);
    expect(partidosDeVista({ extensiones: { electoral: { otraCosa: 1 } } })).toEqual([]);
  });
});

function vistaVacia(): TerritoryData {
  return {
    geom: undefined,
    items: [],
    itemsBase: [],
    medidas: [],
    loading: false,
    error: null,
    fusionesAplicadas: [],
    reasignacionesAplicadas: [],
    reasignacionesPendientes: new Map(),
    padresGeom: null,
    extensiones: {},
    filasNivel: () => [],
    nivelesConFilas: [],
    paisItems: [],
    ambitoDivision: null,
    paisAfectado: false,
  };
}
