import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ambitoKey,
  ambitoQS,
  ambitoNoAplicable,
  normalizarAmbito,
  AMBITO_TODO,
  type AmbitoRef,
  type ResolverAmbito,
} from "../core/ambitoPeticion";

// El ámbito de una petición es un par (nivel, código). Lo que se prueba aquí es que ese
// par sobrevive entero por los dos caminos por los que viajaba partido: la clave de
// caché (donde había prefijos inventados por nivel) y el cable (donde había un nombre
// de parámetro distinto por nivel).

describe("ambitoKey", () => {
  it("mete el nivel DENTRO de la clave, así que dos códigos iguales no se pisan", () => {
    // La CCAA "09" es Cataluña y la provincia "09" es Burgos. Con el código a secas
    // compartían entrada de caché: quien pedía una recibía los datos de la otra.
    expect(ambitoKey({ nivel: "ccaa", codigo: "09" })).toBe("ccaa:09");
    expect(ambitoKey({ nivel: "provincia", codigo: "09" })).toBe("provincia:09");
    expect(ambitoKey({ nivel: "ccaa", codigo: "09" })).not.toBe(
      ambitoKey({ nivel: "provincia", codigo: "09" }),
    );
  });

  it("sin ámbito la clave es la de «todo»", () => {
    expect(ambitoKey(null)).toBe(AMBITO_TODO);
    expect(ambitoKey(undefined)).toBe(AMBITO_TODO);
  });
});

describe("ambitoQS", () => {
  it("nombra el nivel en el cable en vez de tener un parámetro por nivel", () => {
    expect(ambitoQS({ nivel: "provincia", codigo: "08" })).toBe(
      "&ambitoNivel=provincia&ambitoCodigo=08",
    );
  });

  it("sin ámbito no añade nada (la petición trae todo)", () => {
    expect(ambitoQS(null)).toBe("");
  });

  it("escapa lo que le den: la URL no se puede romper desde un código", () => {
    expect(ambitoQS({ nivel: "provincia", codigo: "0 8&x=1" })).toBe(
      "&ambitoNivel=provincia&ambitoCodigo=0%208%26x%3D1",
    );
  });

  it("una unidad por su clave (una comunidad desde la fase 3, C5a) va por la clave: la traduce el servidor", () => {
    expect(ambitoQS({ nivel: "ccaa", codigo: "id:283088" })).toBe("&ambito=id%3A283088");
  });

  it("un paso de enlace aún sin resolver (`a=id:N`: nivel `id`) va por su clave, no como un par que el servidor rechaza (C7)", () => {
    expect(ambitoQS({ nivel: "id", codigo: "283955" })).toBe("&ambito=id%3A283955");
  });
});

describe("normalizarAmbito", () => {
  const ACOTABLES = ["ccaa", "provincia", "municipio", "seccion"];
  /** Lo que devuelve sin rechazo: los parámetros (o `null` si rechazó, para fallar visible). */
  const params = async (p: Record<string, string>, resolver?: ResolverAmbito) => {
    const r = await normalizarAmbito(p, ACOTABLES, resolver);
    return r.ok ? r.params : null;
  };

  it("traduce el par genérico al parámetro por nivel que la consulta ya entiende", async () => {
    expect(
      await params({ eleccion: "e1", nivel: "municipio", ambitoNivel: "provincia", ambitoCodigo: "08" }),
    ).toEqual({ eleccion: "e1", nivel: "municipio", provincia: "08" });
  });

  it("es ADITIVO: los nombres por nivel de siempre siguen pasando intactos", async () => {
    const p = { eleccion: "e1", nivel: "municipio", provincia: "08" };
    expect(await params(p)).toEqual(p);
  });

  it("el nombre por nivel explícito manda sobre el genérico", async () => {
    // Un enlace antiguo que mande los dos no cambia de significado por haber añadido
    // el par: lo que ya decía sigue diciendo lo mismo.
    expect(
      await params({ nivel: "municipio", provincia: "08", ambitoNivel: "provincia", ambitoCodigo: "28" }),
    ).toEqual({ nivel: "municipio", provincia: "08" });
  });

  it("un nivel por el que la consulta no sabe acotar es un 400, no «toda España»", async () => {
    // Caer calladamente a todo serviría el país entero a quien pidió una parte.
    const r = await normalizarAmbito({ nivel: "municipio", ambitoNivel: "barrio", ambitoCodigo: "1" }, ACOTABLES);
    expect(r).toMatchObject({ ok: false, estado: 400, error: "bad_request" });
  });

  it("medio par también es un 400", async () => {
    expect(await normalizarAmbito({ ambitoNivel: "provincia" }, ACOTABLES)).toMatchObject({ ok: false, estado: 400 });
    expect(await normalizarAmbito({ ambitoCodigo: "08" }, ACOTABLES)).toMatchObject({ ok: false, estado: 400 });
  });

  it("no se salta la validación de formato: entrega el código tal cual para que la valide zod", async () => {
    // El regex de cada parámetro sigue siendo la única puerta: aquí sólo se cambia de
    // nombre, no se da nada por bueno.
    expect(await params({ ambitoNivel: "provincia", ambitoCodigo: "no-va" })).toEqual({ provincia: "no-va" });
  });
});

// La clave de un ámbito (`ambito=<clave>`, fase 3, S6): el servidor la traduce al par (nivel,
// código) con `geo.ubicacion_de` y lo que sigue es lo de siempre. Aquí con un resolvedor de juguete;
// el de verdad, en `ambitoViejo.test.ts`.
describe("normalizarAmbito · por clave", () => {
  const ACOTABLES = ["ccaa", "provincia", "municipio", "seccion"];
  const MADRID: AmbitoRef = { nivel: "provincia", codigo: "28" };
  const resolver = vi.fn<ResolverAmbito>(async (clave) =>
    clave === "id:283130" || clave === "ine_provincia:28"
      ? { ok: true, ambito: MADRID }
      : { ok: false, estado: 404, error: "not_found", mensaje: `ámbito no encontrado: ${clave}` },
  );
  beforeEach(() => resolver.mockClear());

  it("la clave da el mismo parámetro por nivel que el par de antes", async () => {
    const porClave = await normalizarAmbito({ nivel: "municipio", ambito: "id:283130" }, ACOTABLES, resolver);
    const porPar = await normalizarAmbito({ nivel: "municipio", ambitoNivel: "provincia", ambitoCodigo: "28" }, ACOTABLES);
    expect(porClave).toEqual({ ok: true, params: { nivel: "municipio", provincia: "28" } });
    expect(porClave).toEqual(porPar);
    // El resolvedor recibe la clave recortada y los niveles por los que acota la ruta.
    await normalizarAmbito({ ambito: " ine_provincia:28\n" }, ACOTABLES, resolver);
    expect(resolver).toHaveBeenLastCalledWith("ine_provincia:28", ACOTABLES);
  });

  it("el nombre por nivel explícito también manda sobre la clave", async () => {
    expect(
      await normalizarAmbito({ nivel: "municipio", provincia: "08", ambito: "id:283130" }, ACOTABLES, resolver),
    ).toEqual({ ok: true, params: { nivel: "municipio", provincia: "08" } });
  });

  it("sin clave ni par no pregunta a la BD: las formas de antes no cuestan nada más", async () => {
    await normalizarAmbito({ nivel: "municipio", provincia: "08" }, ACOTABLES, resolver);
    await normalizarAmbito({ nivel: "municipio", ambitoNivel: "provincia", ambitoCodigo: "08" }, ACOTABLES, resolver);
    expect(resolver).not.toHaveBeenCalled();
  });

  it("lo que no es una clave es un 400 sin tocar la BD", async () => {
    for (const ambito of ["", "28", "provincia:", ":28", "Provincia:28", "id:abc", "id:1 2"]) {
      expect(await normalizarAmbito({ ambito }, ACOTABLES, resolver), ambito).toMatchObject({
        ok: false, estado: 400, mensaje: expect.stringMatching(/no es una clave/),
      });
    }
    expect(resolver).not.toHaveBeenCalled();
  });

  it("clave y par a la vez es un 400: no se elige uno por quien pregunta", async () => {
    const r = await normalizarAmbito(
      { ambito: "id:283130", ambitoNivel: "provincia", ambitoCodigo: "28" }, ACOTABLES, resolver,
    );
    expect(r).toMatchObject({ ok: false, estado: 400, mensaje: expect.stringMatching(/no por los dos/) });
    expect(resolver).not.toHaveBeenCalled();
  });

  it("lo que dice el resolvedor (404, 400, 503) pasa tal cual", async () => {
    expect(await normalizarAmbito({ ambito: "id:9" }, ACOTABLES, resolver)).toEqual({
      ok: false, estado: 404, error: "not_found", mensaje: "ámbito no encontrado: id:9",
    });
  });

  it("un par fuera de los acotables, diga lo que diga el resolvedor, es un 400 y no «todo»", async () => {
    const suelto: ResolverAmbito = async () => ({ ok: true, ambito: { nivel: "barrio", codigo: "1" } });
    expect(await normalizarAmbito({ ambito: "id:1" }, ACOTABLES, suelto)).toMatchObject({ ok: false, estado: 400 });
  });

  it("una ruta que no sabe resolver claves las rechaza en vez de servir «todo»", async () => {
    expect(await normalizarAmbito({ ambito: "id:283130" }, ACOTABLES)).toMatchObject({ ok: false, estado: 400 });
  });
});

describe("ambitoNoAplicable", () => {
  // Las escaleras ya no están escritas en `ambitoPeticion.ts` (fase 3, C8, NIV-14): las da el servidor
  // del dato (`escalerasDelDato`, los niveles del dato bajo la raíz y los del mundo con su profundidad
  // declarada). Aquí, las de la BD del PC.
  const ESCALERAS = [
    new Map([["ccaa", 1], ["provincia", 2], ["municipio", 3], ["seccion", 4]]),
    new Map([["pais", 0], ["adm1", 1], ["adm2", 2], ["adm3", 3], ["adm4", 4], ["adm5", 5]]),
  ];
  const noAplicable = (nivel: string, params: Record<string, unknown>) => ambitoNoAplicable(nivel, params, ESCALERAS);

  it("un ámbito del mismo nivel o inferior a lo pedido no acota: es un 400", () => {
    expect(noAplicable("municipio", { municipio: "28079" })).toBe("municipio");
    expect(noAplicable("provincia", { municipio: "28079" })).toBe("municipio");
    expect(noAplicable("municipio", { provincia: "28" })).toBeNull();
    // De varios que no acotan, el más alto.
    expect(noAplicable("provincia", { seccion: "2807901001", municipio: "28079", provincia: "28" })).toBe("provincia");
  });

  it("las divisiones del mundo tienen su propia escalera: país → adm1 → … → adm5", () => {
    expect(noAplicable("adm2", { adm2: "ADM:1" })).toBe("adm2");
    expect(noAplicable("adm1", { adm4: "ADM:1" })).toBe("adm4");
    // Cualquier ancestro vale: el padre directo o el país.
    expect(noAplicable("adm2", { adm1: "ADM:493" })).toBeNull();
    expect(noAplicable("adm3", { adm1: "ADM:493" })).toBeNull();
    expect(noAplicable("adm3", { pais: "FRA" })).toBeNull();
    expect(noAplicable("pais", { pais: "FRA" })).toBe("pais");
    // Un nivel fuera de las escaleras no se juzga aquí, ni dos de escaleras distintas.
    expect(noAplicable("pais", { fuente: "x" })).toBeNull();
    expect(noAplicable("subregion", { pais: "FRA" })).toBeNull();
    expect(noAplicable("adm2", { provincia: "28" })).toBeNull();
    expect(noAplicable("municipio", { adm4: "ADM:1" })).toBeNull();
  });

  it("sin escaleras (la BD sin las migraciones) no se juzga nada", () => {
    expect(ambitoNoAplicable("municipio", { municipio: "28079" }, [])).toBeNull();
  });

  it("una escalera con otros nombres vale igual: no hay ningún nivel escrito", () => {
    const otra = [new Map([["region", 1], ["departement", 2], ["commune", 3]])];
    expect(ambitoNoAplicable("departement", { commune: "75056" }, otra)).toBe("commune");
    expect(ambitoNoAplicable("commune", { region: "11" }, otra)).toBeNull();
  });
});
