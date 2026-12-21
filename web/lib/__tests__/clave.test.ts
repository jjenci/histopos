// La gramática de las claves de ubicación (`lib/core/clave.ts`) y que el cliente y el servidor
// (`geo.ubicacion_de`, migración 169 de la ingesta) aceptan y rechazan lo mismo.
//
// Sin BD: los patrones del servidor van copiados letra a letra de la 169 (el test de la ingesta
// `test_ubicacion_de_tiene_la_gramatica_de_gobierno` fija que la función los lleva), y cada caso
// lleva lo que `geo.ubicacion_de` devolvió para él en la BD del PC el 2026-11-11 (`resuelve`). Los
// casos son los de la verificación de la 169 y los bordes de la forma. Para volver a mirarlos:
//
//   docker exec datamaps-db psql -U datamaps -d datamaps -Atc \
//     "SELECT t, geo.ubicacion_de(t) IS NOT NULL FROM unnest(ARRAY['id:abc', 'ID:1', …]) t"

import { describe, expect, it } from "vitest";
import {
  RE_CODIGO_CLAVE,
  RE_ID_CLAVE,
  RE_PREFIJO_CLAVE,
  claveDeEntidad,
  clavesDeNivel,
  esClaveNivel,
  escribirClave,
  leerClave,
} from "@/lib/core/clave";

/** Los literales de `geo.ubicacion_de` (169): prefijo, código e id. */
const PATRONES_SQL = {
  prefijo: "^[a-z][a-z0-9_]{0,31}$",
  codigo: "^[A-Za-z0-9_.:-]{1,64}$",
  id: "^[0-9]{1,15}$",
};

/** [token, ¿tiene la forma? (cliente), ¿lo resuelve `geo.ubicacion_de` en la BD del PC?] */
const CASOS: [string, boolean, boolean][] = [
  ["id:281531", true, true],
  [" id:281531 ", true, true],
  ["\tid:281531\n", true, true],
  ["id:abc", false, false],
  ["ID:1", false, false],
  ["Id:1", false, false],
  ["id:", false, false],
  [":1", false, false],
  ["id", false, false],
  ["", false, false],
  ["id:x1", false, false],
  ["id:-1", false, false],
  ["id:1.0", false, false],
  ["id:1234567890123456", false, false],
  ["id:999999999999999", true, false], // la forma vale; esa entidad no existe
  ["provincia:8", true, false], // el código del INE lleva dos cifras
  ["provincia:08", true, true],
  ["ccaa:09", true, true],
  ["pais:ESP", true, true],
  ["pais:esp", true, false],
  ["nacional:ES", true, true],
  ["municipio:28079", true, true],
  ["iso_3166_1_alpha3:FRA", true, true],
  ["iso_3166_1_alpha3:fra", true, false], // los códigos no se pliegan
  ["iso_3166_1_alpha2:FR", true, true],
  ["un_m49:001", true, true],
  ["un_m49:150", true, true],
  ["ine_provincia:08", true, true],
  ["ine_ccaa:09", true, true],
  ["no_existe:QZQ", true, false],
  ["1pais:QZQ", false, false],
  ["pais:Q Z", false, false],
  [`pais:${"Q".repeat(65)}`, false, false],
  ["ñ:1", false, false],
  ["pais:ÉSP", false, false],
  ["id:1\n2", false, false],
  ["adm1:ADM:77", true, false],
  ["pais:entidad:id:12", true, false],
  [`a${"b".repeat(31)}:1`, true, false], // prefijo de 32: la forma vale
  [`a${"b".repeat(32)}:1`, false, false], // de 33, no
  [" id:281531", false, false], // el espacio duro no se recorta (btrim solo quita \s ASCII)
  ["\u000bid:281531", false, false],
  ["\u000cid:281531", false, false],
];

describe("la gramática de las claves", () => {
  it("los patrones son los de geo.ubicacion_de, letra a letra", () => {
    expect(RE_PREFIJO_CLAVE.source).toBe(PATRONES_SQL.prefijo);
    expect(RE_CODIGO_CLAVE.source).toBe(PATRONES_SQL.codigo);
    expect(RE_ID_CLAVE.source).toBe(PATRONES_SQL.id);
  });

  it.each(CASOS)("%j: forma %s", (token, forma) => {
    expect(leerClave(token) !== null).toBe(forma);
  });

  it("lo que el cliente rechaza, el servidor no lo resuelve; lo que el servidor resuelve, el cliente lo acepta", () => {
    const rechazadosQueResuelven = CASOS.filter(([, forma, resuelve]) => !forma && resuelve).map(([t]) => t);
    expect(rechazadosQueResuelven).toEqual([]);
    // Y la tabla no es trivial: hay de los tres tipos.
    expect(CASOS.some(([, f, r]) => f && r)).toBe(true);
    expect(CASOS.some(([, f, r]) => f && !r)).toBe(true);
    expect(CASOS.some(([, f]) => !f)).toBe(true);
  });

  it("parte por el primer «:», recorta como btrim y da el id como número", () => {
    expect(leerClave("pais:entidad:id:12")).toEqual({ clave: "pais:entidad:id:12", prefijo: "pais", codigo: "entidad:id:12" });
    expect(leerClave(" \tid:123\r\n")).toEqual({ clave: "id:123", id: 123 });
    expect(leerClave("iso_3166_1_alpha3:FRA")).toEqual({
      clave: "iso_3166_1_alpha3:FRA",
      prefijo: "iso_3166_1_alpha3",
      codigo: "FRA",
    });
    expect(leerClave("id:999999999999999")).toEqual({ clave: "id:999999999999999", id: 999999999999999 });
  });

  it("escribir y leer son inversas", () => {
    expect(escribirClave({ id: 7 })).toBe("id:7");
    expect(claveDeEntidad(281531)).toBe("id:281531");
    expect(escribirClave({ prefijo: "un_m49", codigo: "001" })).toBe("un_m49:001");
    for (const t of ["id:7", "un_m49:001", "adm1:ADM:77"]) {
      const c = leerClave(t);
      expect(c && escribirClave(c)).toBe(t);
    }
  });
});

describe("la clave de un nivel (fase 3, C2a)", () => {
  it("una profundidad como texto o un nombre con forma de prefijo; nada más", () => {
    // Las profundidades que sirve `/api/ubicaciones` (`niveles[].clave`) y los nombres de hoy.
    for (const n of ["0", "1", "-1", "-2", "12", "provincia", "adm5", "circunscripcion", "comarca_2"]) {
      expect(esClaveNivel(n), n).toBe(true);
    }
    for (const n of ["", " provincia", "Provincia", "1.5", "+1", "1234", "-", "pais:ESP", "id:12", "a b", "2abc", 1, null, undefined]) {
      expect(esClaveNivel(n), String(n)).toBe(false);
    }
  });

  it("un nivel con nombre tiene la forma del prefijo de `nivel:codigo`", () => {
    for (const n of ["provincia", "adm1", "x", "a".repeat(32)]) expect(esClaveNivel(n)).toBe(RE_PREFIJO_CLAVE.test(n));
    expect(esClaveNivel("a".repeat(33))).toBe(false);
  });

  it("las claves que una jerarquía cargada nombra: las de la respuesta y las de la compuesta", () => {
    const respuesta = { niveles: [{ key: "nacion" }, { key: "ccaa" }] };
    const compuesta = { levels: [{ key: "pais" }, { key: "ccaa" }, { key: "adm1" }] };
    expect([...clavesDeNivel(respuesta, compuesta)!].sort()).toEqual(["adm1", "ccaa", "nacion", "pais"]);
    // Sin respuesta no se sabe: no es «ninguna».
    expect(clavesDeNivel(undefined, compuesta)).toBeNull();
  });
});
