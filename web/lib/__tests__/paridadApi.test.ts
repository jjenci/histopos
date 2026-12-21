// Red de paridad de la API (generalización, fase 3, § A.3), sin red: el resumen de cada petición
// de `scripts/nucleo/paridad/peticiones.tsv` grabado ahora (`fixtures/paridad/nuevo/`) es el que se
// grabó antes de la fase (`viejo/`, congelado en S1 contra prod-249e254), salvo lo aprobado en
// `fixtures/paridad/aprobadas.tsv` con su motivo.
//
// Regrabar `nuevo/` tras cambiar una ruta (y revisar el diff):
//   docker run --rm --user 1001:1001 --network datamaps_net -v <checkout>:/repo -w /repo/web \
//     node:22-alpine node scripts/nucleo/paridad.mjs grabar http://<servidor del paso>:3000
// `viejo/` no se regraba (el script lo rechaza sin `--sobrescribir-viejo`).

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DIR_PARIDAD,
  aplicarAprobadas,
  diferencias,
  esFormaGeneral,
  esPeticionDato,
  huellaDiferencias,
  mapaClaves,
  leerAprobadas,
  leerPeticiones,
  leerResumen,
  medirGeometria,
  normalizarNombreViejo,
  unidadesConNombreViejo,
  opcionesComparar,
  resumir,
  rutaVieja,
  sinRutaVieja,
  textoDiferencia,
} from "../../scripts/nucleo/paridad.mjs";

interface Diferencia {
  peticion: string;
  clave: string;
  columna: string;
  antes: string;
  despues: string;
}

const PETICIONES = leerPeticiones();
const leer = (lado: "viejo" | "nuevo", id: string) => path.join(DIR_PARIDAD, lado, `${id}.tsv`);

/**
 * Las diferencias de toda la red, de viejo/ a nuevo/ (el padre general, con las claves de nuevo/).
 * Se calculan una vez: son unas 90.000 y las usan tres casos.
 */
let calculadas: Diferencia[] | null = null;
function todasLasDiferencias(): Diferencia[] {
  calculadas ??= calcularDiferencias();
  return calculadas;
}
function calcularDiferencias(): Diferencia[] {
  const claves = mapaClaves(
    PETICIONES.filter(esFormaGeneral)
      .filter((p) => existsSync(leer("nuevo", p.id)))
      .map((p) => readFileSync(leer("nuevo", p.id), "utf8")),
  );
  return PETICIONES.flatMap((p) =>
    existsSync(leer("nuevo", p.id)) && existsSync(leer("viejo", p.id))
      ? sinRutaVieja(
          diferencias(
            p.id,
            readFileSync(leer("viejo", p.id), "utf8"),
            readFileSync(leer("nuevo", p.id), "utf8"),
            opcionesComparar(p, claves),
          ),
          p,
        )
      : [],
  );
}

describe("red de paridad de la API", { timeout: 60_000 }, () => {
  it("hay unas 45 peticiones, todas GET de /api/", () => {
    expect(PETICIONES.length).toBeGreaterThanOrEqual(40);
    for (const p of PETICIONES) expect(p.ruta.startsWith("/api/")).toBe(true);
  });

  it("viejo/ y nuevo/ tienen un resumen por petición y nada más", () => {
    const esperados = PETICIONES.map((p) => `${p.id}.tsv`).sort();
    for (const lado of ["viejo", "nuevo"] as const) {
      expect(readdirSync(path.join(DIR_PARIDAD, lado)).sort(), lado).toEqual(esperados);
    }
  });

  it("nuevo == viejo salvo las diferencias aprobadas, toda aprobada aprueba algo y ninguna huella ha cambiado", () => {
    const aprobadas = leerAprobadas();
    const { pendientes, usadas, rotas } = aplicarAprobadas(todasLasDiferencias(), aprobadas);
    expect(pendientes.map(textoDiferencia)).toEqual([]);
    expect(rotas).toEqual([]);
    expect(aprobadas.filter((a) => !usadas.has(a.linea)).map((a) => a.linea)).toEqual([]);
  });

  it("forma general (S3): el padre se compara traducido a código; donde la vieja da padre, ninguno difiere", () => {
    const generales = PETICIONES.filter(esFormaGeneral);
    expect(generales.length).toBeGreaterThanOrEqual(9);
    const conPadre = generales.filter((p) =>
      leerResumen(readFileSync(leer("viejo", p.id), "utf8")).listas.get("features")?.filas.some((f: string[]) => f[2] !== ""),
    );
    // Municipios (padre provincia), secciones (padre municipio) y departamentos (padre región).
    expect(conPadre.map((p) => p.id).sort()).toEqual([
      "geom-general-adm2-fra",
      "geom-general-ign-3",
      "geom-general-seccion-bbox-madrid",
      "geom-general-seccion-padre-09059",
      "geom-general-seccion-padre-28",
    ]);
    const difs = todasLasDiferencias();
    for (const p of conPadre) {
      expect(difs.filter((d) => d.peticion === p.id && d.columna === "padre").map(textoDiferencia), p.id).toEqual([]);
    }
    // Donde la vieja no da padre, el nuevo es un campo que entra: antes vacío. Solo en las de la forma
    // general: el padre de una arista de `/api/hierarchy` cambia de código con su nivel (la subregión
    // de la raíz, de su M49 a su clave, fase 3, C4) y lo aprueba su regla.
    const ids = new Set(generales.map((p) => p.id));
    for (const d of difs.filter((x) => x.columna === "padre" && ids.has(x.peticion))) {
      expect(d.antes, textoDiferencia(d)).toBe("");
    }
  });

  it("forma general (S3): lo que se aprueba de `resto` son campos que entran o salen, nunca uno que cambia", () => {
    const difs = todasLasDiferencias().filter((d) => d.peticion.startsWith("geom-general-") && d.columna.startsWith("resto"));
    expect(difs.length).toBeGreaterThan(0);
    for (const d of difs) {
      expect(d.columna, textoDiferencia(d)).toMatch(/^resto\./);
      expect(d.antes === "(no está)" || d.despues === "(no está)", textoDiferencia(d)).toBe(true);
    }
    // Los campos que entran son los de una ubicación de /api/ubicaciones (y el id de la feature), y los
    // de la soberanía de hoy de un territorio dependiente (fase 6, H11: `soberano` y `relacion`).
    const entran = new Set(difs.filter((d) => d.antes === "(no está)").map((d) => d.columna));
    expect([...entran].sort()).toEqual([
      "resto.@id",
      "resto.clave",
      "resto.esquema",
      "resto.nHijos",
      "resto.profundidad",
      "resto.relacion",
      "resto.soberano",
    ]);
    // Los que cambian de nombre conservan el valor: entidad_id → @id y n_hijos → nHijos (divisiones).
    const valor = (peticion: string, clave: string, columna: string, lado: "antes" | "despues") =>
      difs.find((d) => d.peticion === peticion && d.clave === clave && d.columna === columna)?.[lado];
    let renombrados = 0;
    for (const d of difs.filter((x) => x.columna === "resto.entidad_id" || x.columna === "resto.n_hijos")) {
      const nueva = d.columna === "resto.entidad_id" ? "resto.@id" : "resto.nHijos";
      expect(valor(d.peticion, d.clave, nueva, "despues"), textoDiferencia(d)).toBe(d.antes);
      renombrados++;
    }
    expect(renombrados).toBe(2 * (13 + 96));
    // Y la clave es la de la entidad: clave = id:<@id>.
    for (const d of difs.filter((x) => x.columna === "resto.clave")) {
      expect(d.despues, textoDiferencia(d)).toBe(`"id:${valor(d.peticion, d.clave, "resto.@id", "despues")}"`);
    }
  });

  it("cada resumen de viejo/ dice su petición y su ruta (la vieja, si la tiene)", () => {
    for (const p of PETICIONES) {
      const { cabeceras } = leerResumen(readFileSync(leer("viejo", p.id), "utf8"));
      expect(cabeceras.get("peticion")).toBe(p.id);
      expect(cabeceras.get("ruta")).toBe(rutaVieja(p));
    }
  });

  it("las peticiones por clave (fase 3, S6) se grabaron en viejo/ con su forma vieja: el par, o nada si es la raíz", () => {
    // Las de C14a (`geom-cartografia-*`) vigilan el camino general por sí mismo: su `viejo/` se grabó
    // con la misma forma, porque la vieja de `/api/geom` ya no existe.
    const porClave = PETICIONES.filter((p) => /[?&]ambito=/.test(p.ruta) && !p.id.startsWith("geom-cartografia-"));
    expect(porClave.length).toBeGreaterThanOrEqual(2);
    for (const p of porClave) {
      expect(p.vieja, p.id).toBeDefined();
      expect(p.vieja, p.id).not.toMatch(/[?&]ambito=/);
    }
    expect(porClave.some((p) => /[?&]ambitoNivel=.*&ambitoCodigo=/.test(p.vieja ?? ""))).toBe(true);
  });
});

// La red solo sirve si VE lo que cambia: el resumen y la comparación, con respuestas de juguete.
describe("el resumen y la comparación", () => {
  const cuadrado = (lado: number) => ({
    type: "Polygon",
    coordinates: [[[0, 0], [lado, 0], [lado, lado], [0, lado], [0, 0]]],
  });
  const fc = (geom: object, nombre = "Uno", extra: Record<string, unknown> = {}) => ({
    type: "FeatureCollection",
    features: [
      { type: "Feature", id: "01", properties: { codigo_ine: "01", nombre, padre_codigo_ine: "P", ...extra }, geometry: geom },
      { type: "Feature", id: "02", properties: { codigo_ine: "02", nombre: "Dos", padre_codigo_ine: "P" }, geometry: cuadrado(1) },
    ],
  });
  const resumen = (cuerpo: unknown, estado = 200) =>
    resumir({ id: "x", ruta: "/api/x", estado, cabeceras: { "content-type": "application/json" }, cuerpo });
  const difs = (a: unknown, b: unknown) => diferencias("x", resumen(a), resumen(b)) as Diferencia[];

  it("mide vértices, área y bbox", () => {
    const m = medirGeometria(cuadrado(1));
    expect(m.n_puntos).toBe("5");
    // Un grado por un grado en el ecuador: ~12.390 km², a tres cifras.
    expect(m.area_km2).toBe("12400");
    expect(m.bbox).toBe("0.000,0.000,1.000,1.000");
  });

  it("sin cambios no hay diferencias, aunque cambie el orden de las features", () => {
    const a = fc(cuadrado(1));
    const b = { ...a, features: [...a.features].reverse() };
    expect(difs(a, b)).toEqual([]);
  });

  it("ve una geometría que cambia (vértices, área, bbox) y dice en qué unidad", () => {
    const masPuntos = { type: "Polygon", coordinates: [[[0, 0], [0.5, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] };
    expect(difs(fc(cuadrado(1)), fc(masPuntos)).map((d) => `${d.clave}·${d.columna}`)).toEqual(["features/01·n_puntos"]);
    expect(difs(fc(cuadrado(1)), fc(cuadrado(2))).map((d) => d.columna)).toEqual(["area_km2", "bbox"]);
  });

  it("ve un nombre, un campo, una unidad de más y el estado HTTP", () => {
    expect(difs(fc(cuadrado(1)), fc(cuadrado(1), "Otro")).map((d) => d.columna)).toEqual(["nombre"]);
    expect(difs(fc(cuadrado(1)), fc(cuadrado(1), "Uno", { ca_id: 3 })).map((d) => d.columna)).toEqual(["resto"]);
    const sinUna = { ...fc(cuadrado(1)), features: fc(cuadrado(1)).features.slice(1) };
    expect(difs(fc(cuadrado(1)), sinUna).map((d) => `${d.clave}·${d.columna}`)).toEqual(["features/01·fila"]);
    expect(diferencias("x", resumen({ a: 1 }), resumen({ a: 1 }, 404)).map((d: Diferencia) => d.columna)).toEqual(["estado"]);
  });

  it("ve la entidad de una fila del dato (`entidad=1`, S6): otra entidad es una diferencia", () => {
    const filas = (extra: Record<string, unknown>) => ({ items: [{ codigo_ine: "01", valor: 5, ...extra }] });
    expect(difs(filas({ entidad_id: 283082 }), filas({ entidad_id: 283082 }))).toEqual([]);
    expect(difs(filas({ entidad_id: 283082 }), filas({ entidad_id: 283083 })).map((d) => d.columna)).toEqual(["resto"]);
    expect(difs(filas({ entidad_id: 283082 }), filas({})).map((d) => d.columna)).toEqual(["resto"]);
    expect(resumen(filas({ entidad_id: 283082 }))).toContain("283082");
  });

  // C14b: el lado de ahora (`nuevo`) se resume con el nombre de antes; el de antes (`viejo/`), tal cual.
  const resumenNuevo = (cuerpo: unknown) =>
    resumir({ id: "x", ruta: "/api/x", estado: 200, cabeceras: { "content-type": "application/json" }, cuerpo }, { nuevo: true });
  const difsNuevo = (viejo: unknown, nuevo: unknown) => diferencias("x", resumen(viejo), resumenNuevo(nuevo)) as Diferencia[];

  it("C14b: la clave se llamaba `codigo_ine`; lo de ahora se resume con el nombre de antes y casa con viejo/", () => {
    // Las filas del dato y las features de la app: lo de antes y lo de ahora dan el mismo resumen.
    const antes = { items: [{ codigo_ine: "01", valor: 5, entidad_id: 283082 }] };
    const ahora = { items: [{ clave: "01", valor: 5, entidad_id: 283082 }] };
    expect(resumenNuevo(ahora)).toBe(resumen(antes));
    expect(difsNuevo(antes, ahora)).toEqual([]);
    expect(difsNuevo(fc(cuadrado(1)), { ...fc(cuadrado(1)), features: fc(cuadrado(1)).features.map((f) => {
      const { codigo_ine, ...resto } = f.properties;
      return { ...f, properties: { clave: codigo_ine, ...resto } };
    }) })).toEqual([]);
    // Otra clave sigue siendo una diferencia.
    expect(difsNuevo(antes, { items: [{ clave: "02", valor: 5, entidad_id: 283082 }] }).length).toBeGreaterThan(0);
    // La forma general (su clave junto a su código) no se toca: su fila es su código, como antes.
    const general = { clave: "id:5", codigo: "28", nombre: "Madrid", padre: null, nHijos: 179, profundidad: 2 };
    expect(normalizarNombreViejo(general)).toBe(general);
    // Y una unidad de antes tampoco.
    const vieja = { codigo_ine: "28", nombre: "Madrid" };
    expect(normalizarNombreViejo(vieja)).toBe(vieja);
  });

  it("C14b: una respuesta NUEVA que aún trae `codigo_ine` es una diferencia pendiente, no «lo mismo»", () => {
    const antes = { items: [{ codigo_ine: "01", valor: 5 }] };
    // La misma respuesta de antes servida por el build nuevo: sin el aviso, se daría por igual.
    const d = difsNuevo(antes, antes);
    expect(d.map((x) => `${x.clave}·${x.columna}·${x.despues}`)).toEqual(["(cabecera)·nombre-viejo·1 unidades con codigo_ine"]);
    // También en una feature, y con los dos nombres a la vez.
    expect(difsNuevo(fc(cuadrado(1)), fc(cuadrado(1))).map((x) => x.columna)).toEqual(["nombre-viejo"]);
    const conLosDos = { items: [{ codigo_ine: "01", clave: "01", valor: 5 }] };
    expect(difsNuevo(antes, conLosDos).some((x) => x.columna === "nombre-viejo")).toBe(true);
    expect(unidadesConNombreViejo([["items", conLosDos.items]])).toBe(1);
    // Grabar en viejo/ (la forma de antes) no avisa: ahí el nombre viejo es el que toca.
    expect(resumen(antes)).not.toContain("nombre-viejo");
  });

  it("C14b: con fecha, la clave de su entidad que salía aparte en `clave` se repone (OHM: o null; una interpretación: o nada)", () => {
    const cuerpo = (features: unknown[]) => ({ type: "FeatureCollection", cartografia: { id: "x", conFecha: true }, features });
    const feature = (id: unknown, properties: Record<string, unknown>) => ({ type: "Feature", id, properties, geometry: cuadrado(1) });
    const ohm = { codigo: "FRA", codigo_iso: "FRA", entidad_id: 7, nombre: "Francia" };
    const ohmSin = { codigo: null, codigo_iso: null, entidad_id: null, nombre: "X" };
    const antes = cuerpo([
      feature(7, { codigo_ine: "id:7", clave: "id:7", ...ohm }),
      feature("hist_polity:x", { codigo_ine: "hist_polity:x", clave: null, ...ohmSin }),
    ]);
    const ahora = cuerpo([feature(7, { clave: "id:7", ...ohm }), feature("hist_polity:x", { clave: "hist_polity:x", ...ohmSin })]);
    expect(resumenNuevo(ahora)).toBe(resumen(antes));
    const interp = { nombre: "A", entidad_id: 9, fuente: "cliopatria" };
    const interpSin = { nombre: "B", entidad_id: null, fuente: "cliopatria" };
    expect(resumenNuevo(cuerpo([feature("cliopatria:A", { clave: "cliopatria:A", ...interp }), feature("cliopatria:B", { clave: "cliopatria:B", ...interpSin })]))).toBe(
      resumen(cuerpo([
        feature("cliopatria:A", { codigo_ine: "cliopatria:A", ...interp, clave: "id:9" }),
        feature("cliopatria:B", { codigo_ine: "cliopatria:B", ...interpSin }),
      ])),
    );
    // Sin fecha, una feature con código es de la forma general: no se renombra y su fila es otra.
    expect(resumenNuevo({ features: [feature(7, { clave: "id:7", ...ohm })] })).not.toBe(
      resumen({ features: [feature(7, { codigo_ine: "id:7", clave: "id:7", ...ohm })] }),
    );
  });

  it("hay peticiones con entidad=1 a /api/indicadores: la red vigila la columna", () => {
    const conEntidad = PETICIONES.filter((p) => /[?&]entidad=1(&|$)/.test(p.ruta)).map((p) => p.ruta);
    // Las de `/api/results` se fueron con la ruta en P11 (fase 5): ninguna queda.
    expect(conEntidad.some((r) => r.startsWith("/api/results?"))).toBe(false);
    expect(conEntidad.some((r) => r.startsWith("/api/indicadores?"))).toBe(true);
    // En las de indicadores el resto de cada fila es corto y se lee; en las de resultados va en su
    // huella (`sha1:`), que cambia igual si cambia la entidad. Las que tienen forma vieja sin
    // `entidad=1` (las comunidades por su clave, C5a: lo que pedía prod) la llevan solo en nuevo/, y
    // la regla que la aprueba la fija con su huella.
    // Las que traen filas, todas con su entidad. Cuáles no traen filas está FIJADO por nombre en
    // peticiones.tsv (opción `sin-filas`, fase 4, D0): otro test exige que sea exactamente esa lista.
    for (const p of PETICIONES.filter((x) => /^\/api\/indicadores\?.*[?&]entidad=1(&|$)/.test(x.ruta))) {
      const lado = p.vieja && !/[?&]entidad=1(&|$)/.test(p.vieja) ? "nuevo" : "viejo";
      const texto = readFileSync(leer(lado, p.id), "utf8");
      if ((leerResumen(texto).listas.get("items")?.n ?? 0) === 0) continue;
      expect(texto, p.id).toMatch(/"entidad_id":\d+/);
    }
  });

  it("las peticiones de valores que contestan 200 sin filas son EXACTAMENTE las marcadas `sin-filas` (en viejo/ y en nuevo/)", () => {
    const sinFilas = (p: { opciones?: string[] }) => p.opciones?.includes("sin-filas") ?? false;
    let conFilas = 0;
    for (const p of PETICIONES.filter((x) => esPeticionDato(x.ruta))) {
      for (const lado of ["viejo", "nuevo"] as const) {
        const { cabeceras, listas } = leerResumen(readFileSync(leer(lado, p.id), "utf8"));
        if (cabeceras.get("estado") !== "200") {
          expect(sinFilas(p), `${p.id} (${lado}): sin-filas en una que no es 200`).toBe(false);
          continue;
        }
        const n = listas.get("items")?.n ?? 0;
        expect(n === 0, `${p.id} (${lado}): ${n} filas, sin-filas = ${sinFilas(p)}`).toBe(sinFilas(p));
        if (lado === "nuevo" && n > 0) conFilas++;
      }
    }
    expect(conFilas).toBeGreaterThan(0);
  });

  it("la forma vieja de una petición: tercera columna opcional, y solo esa diferencia de ruta no cuenta", () => {
    const [a, b] = leerPeticiones(
      "id\truta\nx\t/api/x?ambito=id:1\t/api/x?ambitoNivel=n&ambitoCodigo=1\ny\t/api/y\n",
    );
    expect(a).toEqual({ id: "x", ruta: "/api/x?ambito=id:1", vieja: "/api/x?ambitoNivel=n&ambitoCodigo=1" });
    expect(b).toEqual({ id: "y", ruta: "/api/y" });
    expect(rutaVieja(a)).toBe(a.vieja);
    expect(rutaVieja(b)).toBe("/api/y");
    expect(() => leerPeticiones("x\t/api/x\t\n")).toThrow(/mal formada/);
    // `-`: sin forma vieja, pero con opciones; solo, no vale.
    expect(leerPeticiones("x\t/api/x\t-\tsin-filas\n")).toEqual([{ id: "x", ruta: "/api/x", opciones: ["sin-filas"] }]);
    expect(() => leerPeticiones("x\t/api/x\t-\n")).toThrow(/mal formada/);
    expect(() => leerPeticiones("x\t/api/x\t/fuera\n")).toThrow(/fuera de \/api/);
    const cab = (antes: string, despues: string) => ({ peticion: "x", clave: "(cabecera)", columna: "ruta", antes, despues });
    const otra = { peticion: "x", clave: "items/01", columna: "resto", antes: "1", despues: "2" };
    expect(sinRutaVieja([cab(a.vieja!, a.ruta), otra], a)).toEqual([otra]);
    // Otra ruta en viejo/ que la declarada sí es una diferencia, y sin forma vieja no se quita nada.
    expect(sinRutaVieja([cab("/api/x?otra", a.ruta)], a)).toHaveLength(1);
    expect(sinRutaVieja([cab(a.vieja!, a.ruta)], b)).toHaveLength(1);
  });

  it("cuarta columna: opciones de la comparación; `clave-sin-prefijo` casa CA:01 con 01 y solo en esa petición", () => {
    const [a, b] = leerPeticiones(
      "x\t/api/x?ambito=id:1&nivel=1\t/api/x?nivel=ccaa\tclave-sin-prefijo\ny\t/api/y\t/api/y?v=1\n",
    );
    expect(a).toEqual({ id: "x", ruta: "/api/x?ambito=id:1&nivel=1", vieja: "/api/x?nivel=ccaa", opciones: ["clave-sin-prefijo"] });
    expect(opcionesComparar(a)).toMatchObject({ claveSinPrefijo: true, formaGeneral: false });
    expect(opcionesComparar(b)).toMatchObject({ claveSinPrefijo: false, formaGeneral: false });
    expect(() => leerPeticiones("x\t/api/x\t/api/x\totra\n")).toThrow(/opción desconocida/);
    expect(() => leerPeticiones("x\t/api/x\t/api/x\t\n")).toThrow(/mal formada/);
    const viejo = { features: [{ type: "Feature", properties: { codigo_ine: "CA:01", nombre: "Uno" }, geometry: cuadrado(1) }] };
    const nuevo = { features: [{ type: "Feature", id: 7, properties: { codigo: "01", nombre: "Uno" }, geometry: cuadrado(1) }] };
    // Sin la opción, dos filas sueltas; con ella, la misma unidad (y lo que sí cambia, el `@id`).
    expect(difs(viejo, nuevo).map((d) => `${d.clave}·${d.columna}`)).toEqual(["features/01·fila", "features/CA:01·fila"]);
    const con = diferencias("x", resumen(viejo), resumen(nuevo), { claveSinPrefijo: true }) as Diferencia[];
    expect(con.map((d) => `${d.clave}·${d.columna}`)).toEqual(["features/01·resto"]);
    // Una geometría distinta se sigue viendo.
    const otra = { features: [{ ...nuevo.features[0], geometry: cuadrado(2) }] };
    expect((diferencias("x", resumen(viejo), resumen(otra), { claveSinPrefijo: true }) as Diferencia[]).map((d) => d.columna)).toEqual([
      "area_km2",
      "bbox",
      "resto",
    ]);
  });

  it("forma general: el padre id:N se traduce al código con el mapa de claves; uno equivocado se ve", () => {
    // La vieja: el padre en `provincia_codigo_ine` y un campo de su tabla (`ca_id`).
    const viejo = {
      features: [{ type: "Feature", properties: { codigo_ine: "28079", nombre: "Madrid", provincia_codigo_ine: "28", ca_id: 13 }, geometry: cuadrado(1) }],
    };
    const nuevo = (padre: string) => ({
      features: [{ type: "Feature", id: 9, properties: { codigo: "28079", nombre: "Madrid", padre, clave: "id:9" }, geometry: cuadrado(1) }],
    });
    const padres = { features: [{ type: "Feature", id: 5, properties: { codigo: "28", nombre: "Madrid", clave: "id:5" }, geometry: cuadrado(1) }] };
    const claves = mapaClaves([resumen(padres)]);
    expect(claves.get("id:5")).toBe("28");
    const opciones = { formaGeneral: true, claves };
    const bien = diferencias("x", resumen(viejo), resumen(nuevo("id:5")), opciones) as Diferencia[];
    // El padre traducido es el de la vieja; `resto`, campo a campo: el que sale y los que entran.
    expect(bien.map((d) => `${d.columna}: ${d.antes} → ${d.despues}`).sort()).toEqual([
      'resto.@id: (no está) → 9',
      'resto.ca_id: 13 → (no está)',
      'resto.clave: (no está) → "id:9"',
    ]);
    // Un padre que no es el de la vieja (otra entidad, o una sin código en el mapa) es una diferencia.
    const mal = diferencias("x", resumen(viejo), resumen(nuevo("id:6")), opciones) as Diferencia[];
    expect(mal.filter((d) => d.columna === "padre").map((d) => [d.antes, d.despues])).toEqual([["28", "id:6"]]);
    // Sin la opción, el padre se compara tal cual y `resto` entero.
    expect((diferencias("x", resumen(viejo), resumen(nuevo("id:5"))) as Diferencia[]).map((d) => d.columna)).toEqual(["padre", "resto"]);
  });

  it("una regla con huella aprueba esas diferencias y no otras: si cambia una, quedan todas pendientes", () => {
    const d = difs(fc(cuadrado(1)), fc(cuadrado(2)));
    const h = huellaDiferencias(d);
    expect(h).toMatch(/^sha1:[0-9a-f]{12}$/);
    const conHuella = leerAprobadas(`x\tfeatures/*\t*\tla geometría se sirve más fina\t${h}\n`);
    expect(aplicarAprobadas(d, conHuella)).toMatchObject({ pendientes: [], rotas: [] });
    // Otra geometría (otro tamaño): la misma regla ya no aprueba nada.
    const otra = difs(fc(cuadrado(1)), fc(cuadrado(3)));
    const r = aplicarAprobadas(otra, conHuella);
    expect(r.pendientes).toHaveLength(otra.length);
    expect(r.usadas.size).toBe(0);
    expect(r.rotas).toEqual([{ linea: conHuella[0].linea, huella: huellaDiferencias(otra), n: otra.length }]);
    // Sin huella, el comodín aprueba cualquiera (lo de antes).
    expect(aplicarAprobadas(otra, leerAprobadas("x\tfeatures/*\t*\tmotivo\n")).pendientes).toEqual([]);
    expect(() => leerAprobadas("x\t*\t*\tmotivo\tsha1:corta\n")).toThrow(/huella/);
    expect(() => leerAprobadas(`x\t*\t*\tmotivo\t${h}\tsobra\n`)).toThrow(/huella/);
  });

  it("una columna constante va una vez y se repone al leer", () => {
    const texto = resumen(fc(cuadrado(1)));
    expect(texto).toContain("#= padre\tP");
    const { listas } = leerResumen(texto);
    expect(listas.get("features")?.filas.map((f: string[]) => f[2])).toEqual(["P", "P"]);
  });

  it("las aprobadas filtran por petición, clave y columna (con *), y piden motivo", () => {
    const d = difs(fc(cuadrado(1)), fc(cuadrado(2)));
    const aprobadas = leerAprobadas("x\tfeatures/0*\t*\tla geometría se sirve más fina\n");
    expect(aplicarAprobadas(d, aprobadas).pendientes).toEqual([]);
    expect(aplicarAprobadas(d, leerAprobadas("x\tfeatures/02\t*\totra unidad\n")).pendientes).toHaveLength(2);
    expect(() => leerAprobadas("x\t*\t*\t\n")).toThrow(/motivo/);
  });
});
