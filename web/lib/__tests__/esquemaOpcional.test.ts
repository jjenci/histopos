import { describe, expect, it } from "vitest";
import { OBJETOS_GOBIERNO, conObjetoOpcional, faltaElObjeto } from "@/lib/esquemaOpcional";

function pgError(code: string | undefined, message: string) {
  return Object.assign(new Error(message), code === undefined ? {} : { code });
}

// Mensajes literales de Postgres contra una copia de la BD a la 145 (sin la 151-153).
const SIN_FUNCION = "function hist.gobiernos_en(bigint[], date, boolean) does not exist";
const SIN_TABLA = 'relation "hist.posicion_politica" does not exist';

describe("faltaElObjeto", () => {
  it("traga el 42883 de hist.gobiernos_en y el 42P01 de hist.posicion_politica", () => {
    expect(faltaElObjeto(pgError("42883", SIN_FUNCION), OBJETOS_GOBIERNO)).toBe(true);
    expect(faltaElObjeto(pgError("42P01", SIN_TABLA), OBJETOS_GOBIERNO)).toBe(true);
  });

  it("un 42883 de otra función no es una migración ausente", () => {
    expect(faltaElObjeto(pgError("42883", "function geo.entidad_por_codigo(text) does not exist"), OBJETOS_GOBIERNO)).toBe(false);
    // Nombre entero: un prefijo no casa.
    expect(faltaElObjeto(pgError("42883", "function hist.gobiernos_entero(int) does not exist"), OBJETOS_GOBIERNO)).toBe(false);
    expect(faltaElObjeto(pgError("42883", "function xhist.gobiernos_en(int) does not exist"), OBJETOS_GOBIERNO)).toBe(false);
  });

  it("columna ausente, permiso denegado o sin código se relanzan", () => {
    expect(faltaElObjeto(pgError("42703", 'column "posicion" of hist.gobiernos_en does not exist'), OBJETOS_GOBIERNO)).toBe(false);
    expect(faltaElObjeto(pgError("42501", "permission denied for function hist.gobiernos_en"), OBJETOS_GOBIERNO)).toBe(false);
    expect(faltaElObjeto(pgError(undefined, SIN_FUNCION), OBJETOS_GOBIERNO)).toBe(false);
    expect(faltaElObjeto(null, OBJETOS_GOBIERNO)).toBe(false);
    expect(faltaElObjeto("42883", OBJETOS_GOBIERNO)).toBe(false);
  });
});

describe("conObjetoOpcional", () => {
  it("devuelve el resultado, o el sustituto si falta el objeto", async () => {
    expect(await conObjetoOpcional(OBJETOS_GOBIERNO, async () => 7, null)).toBe(7);
    expect(
      await conObjetoOpcional(OBJETOS_GOBIERNO, async () => { throw pgError("42883", SIN_FUNCION); }, "falta"),
    ).toBe("falta");
  });

  it("relanza cualquier otro error", async () => {
    const e = pgError("42501", "permission denied for function hist.gobiernos_en");
    await expect(conObjetoOpcional(OBJETOS_GOBIERNO, async () => { throw e; }, null)).rejects.toBe(e);
  });
});
