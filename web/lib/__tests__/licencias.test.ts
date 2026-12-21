import { describe, expect, it } from "vitest";
import {
  combinarFlags,
  combinarFlagsDe,
  decidirServicio,
  esPermisiva,
  etiquetaCopyleft,
  FLAGS_DESCONOCIDOS,
  licenciaConfirmada,
  puedeDerivar,
  puedeServir,
  type FlagsLicencia,
} from "@/lib/core/licencias";
import { combinarRollup } from "@/lib/core/rollup";
import { combinarDatos } from "@/lib/query/useDatoCombinado";

const permisiva: FlagsLicencia = {
  redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia",
};
const sa: FlagsLicencia = { ...permisiva, copyleft: true };
const noComercial: FlagsLicencia = { ...permisiva, comercial: false };
const noDerivable: FlagsLicencia = { ...permisiva, derivable: false };
const inferida: FlagsLicencia = { ...permisiva, clasificacion: "inferida" };

// La regla que gobierna el bloque: NULL CIERRA. Un flag que no consta no es «probablemente
// sí», y todas las preguntas son `=== true`, nunca `!== false`.
describe("core/licencias · null cierra", () => {
  it("una fuente sin clasificar no se sirve ni se deriva", () => {
    expect(puedeServir(FLAGS_DESCONOCIDOS, false)).toBe(false);
    expect(puedeDerivar(FLAGS_DESCONOCIDOS)).toBe(false);
    expect(licenciaConfirmada(FLAGS_DESCONOCIDOS)).toBe(false);
  });

  it("un solo eje a null cierra ese eje aunque el resto sea permisivo", () => {
    expect(puedeServir({ ...permisiva, redistribuible: null }, false)).toBe(false);
    expect(puedeDerivar({ ...permisiva, derivable: null })).toBe(false);
    // y con monetización, `comercial: null` también cierra
    expect(puedeServir({ ...permisiva, comercial: null }, true)).toBe(false);
    expect(puedeServir({ ...permisiva, comercial: null }, false)).toBe(true);
  });

  it("sin flags no hay nada que afirmar", () => {
    expect(puedeServir(null, false)).toBe(false);
    expect(puedeDerivar(undefined)).toBe(false);
  });
});

describe("core/licencias · decidirServicio (la decisión de /api/indicadores)", () => {
  it("permisiva: se sirve y se puede reconstruir", () => {
    expect(decidirServicio(permisiva, false)).toEqual({ servir: true, derivar: true });
  });

  it("comercial=false solo corta cuando el sitio monetiza, y entonces es 451 sin fallback", () => {
    expect(decidirServicio(noComercial, false)).toEqual({ servir: true, derivar: true });
    expect(decidirServicio(noComercial, true)).toEqual({ servir: false, flag: "comercial" });
  });

  it("derivable=false se sirve (el valor observado) pero no se reconstruye", () => {
    expect(decidirServicio(noDerivable, false)).toEqual({ servir: true, derivar: false });
  });

  it("redistribuible ausente cierra aunque no se monetice", () => {
    expect(decidirServicio({ ...permisiva, redistribuible: null }, false)).toEqual({
      servir: false, flag: "redistribuible",
    });
  });

  it("sin ninguna serie que clasificar se deja pasar (la respuesta irá vacía)", () => {
    expect(decidirServicio(null, true)).toEqual({ servir: true, derivar: false });
  });
});

describe("core/licencias · combinar", () => {
  it("un agregado hereda la restricción de cualquiera de sus piezas", () => {
    const c = combinarFlags(permisiva, noDerivable);
    expect(c.derivable).toBe(false);
    expect(c.redistribuible).toBe(true);
  });

  it("basta una componente copyleft para que el resultado quede marcado", () => {
    expect(combinarFlags(permisiva, sa).copyleft).toBe(true);
    expect(combinarFlagsDe([permisiva, permisiva, sa])?.copyleft).toBe(true);
  });

  it("un null en una pieza deja el eje a null (cerrado), salvo que otra lo niegue", () => {
    expect(combinarFlags(permisiva, { ...permisiva, comercial: null }).comercial).toBeNull();
    expect(combinarFlags(noComercial, { ...permisiva, comercial: null }).comercial).toBe(false);
  });

  it("la clasificación combinada es la más débil", () => {
    expect(combinarFlags(permisiva, inferida).clasificacion).toBe("inferida");
    expect(combinarFlags(permisiva, FLAGS_DESCONOCIDOS).clasificacion).toBeNull();
  });

  it("combinar una lista vacía no afirma nada", () => {
    expect(combinarFlagsDe([])).toBeNull();
    expect(combinarFlagsDe([null, undefined])).toBeNull();
  });
});

describe("core/licencias · payload disperso y etiquetas", () => {
  it("solo lo permisivo con evidencia queda fuera del payload", () => {
    expect(esPermisiva(permisiva)).toBe(true);
    expect(esPermisiva(sa)).toBe(false);
    expect(esPermisiva(noComercial)).toBe(false);
    expect(esPermisiva(inferida)).toBe(false);
    expect(esPermisiva(null)).toBe(false);
  });

  it("ODbL se distingue por el texto; lo demás se marca CC BY-SA", () => {
    expect(etiquetaCopyleft("ODbL 1.0")).toBe("ODbL");
    expect(etiquetaCopyleft("CC BY-SA 4.0 con atribucion")).toBe("CC BY-SA");
    expect(etiquetaCopyleft(null)).toBe("CC BY-SA");
  });
});

describe("core/rollup · combinarRollup", () => {
  it("suma las magnitudes extensivas y marca como reconstruido lo que vino de abajo", () => {
    const out = combinarRollup("poblacion", [
      { clave: "09", wnum: 0, wden: 0, snum: 140, scnt: 2, nivel_origen: "provincia", n_hijos: 2, n_hijos_total: 4, cobertura_peso: null },
      { clave: "01", wnum: 0, wden: 0, snum: 10, scnt: 1, nivel_origen: null, n_hijos: 0, n_hijos_total: 0, cobertura_peso: null },
    ]);
    expect(out).toEqual([
      { clave: "09", valor: 140, procedencia: { tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 4 } },
      { clave: "01", valor: 10 },
    ]);
  });

  it("la entidad de cada fila (fase 3, S6) pasa tal cual, junto al código; sin entidad, no se inventa", () => {
    const fila = { wnum: 0, wden: 0, snum: 7, scnt: 1, nivel_origen: null, n_hijos: 0, n_hijos_total: 0, cobertura_peso: null };
    expect(combinarRollup("poblacion", [
      { clave: "28", entidad_id: 283130, ...fila },
      { clave: "29", entidad_id: null, ...fila },
    ])).toEqual([
      { clave: "28", entidad_id: 283130, valor: 7 },
      { clave: "29", valor: 7 },
    ]);
  });

  it("con derivable=false la decisión no autoriza el rollup: la ruta sirve lo observado", () => {
    // `combinarRollup` nunca llega a llamarse; lo que lo impide es `decidirServicio`.
    expect(decidirServicio(noDerivable, false).servir && decidirServicio(noDerivable, false)).toEqual({
      servir: true, derivar: false,
    });
  });
});

describe("core/licencias · marcasLicencia (selector y fichas)", () => {
  it("permisiva con evidencia no lleva marcas; lo demás se nombra", async () => {
    const { marcasLicencia } = await import("@/lib/core/licencias");
    expect(marcasLicencia(permisiva)).toEqual([]);
    expect(marcasLicencia(sa, "CC BY-SA 4.0")).toEqual(["CC BY-SA"]);
    expect(marcasLicencia(noComercial)).toEqual(["sin uso comercial"]);
    expect(marcasLicencia({ ...noDerivable, clasificacion: "inferida" })).toEqual([
      "no derivable", "por confirmar",
    ]);
    expect(marcasLicencia(null)).toEqual(["licencia sin clasificar"]);
    expect(marcasLicencia(FLAGS_DESCONOCIDOS)).toEqual(["licencia sin clasificar"]);
  });
});

// Varias fuentes para un dato: la licencia que apaga «Completar» y avisa en el Gestor es
// la combinada de las fuentes que APORTAN; una bloqueada (451) o vacía no cuenta.
describe("core/licencias · varias fuentes", () => {
  const datos = {
    byCodigo: new Map([["poblacion", new Map([["28", 7]])]]),
    procedenciaByCodigo: new Map(),
    licenciasByCodigo: new Map<string, FlagsLicencia>(),
    periodoByCodigo: new Map([["poblacion", "2021"]]),
    resolucionByCodigo: new Map(),
  };
  const extra = (id: string, n: number, licencia: FlagsLicencia | null) => ({
    id, fuente: { dataset: id }, periodo: "2021", estado: "ok" as const,
    entrada: { id, valores: new Map(n > 0 ? [["51", 1]] : []), licencia },
  });

  it("una fuente no derivable que aporta hace no derivable al dato", () => {
    const { datos: d } = combinarDatos(datos, "poblacion", "eurostat", [extra("ine", 1, noDerivable)]);
    expect(puedeDerivar(d.licenciasByCodigo.get("poblacion"))).toBe(false);
  });

  it("una fuente bloqueada o vacía no condiciona la licencia del dato", () => {
    const { datos: d } = combinarDatos(datos, "poblacion", "eurostat", [extra("ine", 0, noDerivable)]);
    expect(d.licenciasByCodigo.has("poblacion")).toBe(false);
  });

  it("un copyleft que aporta marca el dato (basta uno)", () => {
    const { datos: d } = combinarDatos(datos, "poblacion", "eurostat", [extra("ine", 1, sa)]);
    expect(d.licenciasByCodigo.get("poblacion")?.copyleft).toBe(true);
  });
});
