/**
 * La sección «Gobierno» del Inspector y la lente Gobierno con las unidades nombradas por su clave
 * (fase 3, C6a, ronda 1). Una provincia (C6a) o una comunidad (C5a) por su clave se pide (desde H7, a
 * `/api/datos` con `u=`; antes, a `/api/gobierno`) por su clave sola: `provincia:id:N` no lo resuelve nadie, y el Inspector se quedaba
 * sin la Jefatura de Gobierno heredada cuando la unidad no estaba en la geometría (el ámbito de un
 * drill: los municipios o las secciones de Burgos).
 */
import { describe, expect, it } from "vitest";
import { tokenDeUnidad as tokenGobierno, unidadesDeGeom as miembrosDeGeom } from "@/lib/core/unidadesDeLente";
import { tokenGobiernoDelFoco } from "@/lib/dominios/historico/ui/FichaInspector";
import type { ContextoInspector } from "@/lib/dominios/tipos";
import type { Fila } from "@/lib/core/fila";
import type { GeoFeatureCollection } from "@/lib/types";

const BURGOS = "id:283101";
const CYL = "id:283077";

const fila = (clave: string, nombre: string): Fila => ({ clave, nombre }) as Fila;
const geom = (features: Array<Record<string, unknown>>): GeoFeatureCollection =>
  ({ type: "FeatureCollection", features: features.map((properties) => ({ type: "Feature", geometry: null, properties })) }) as unknown as GeoFeatureCollection;

const ctx = (c: Partial<ContextoInspector> & Pick<ContextoInspector, "fila" | "foco">): ContextoInspector => ({
  nivel: null,
  nivelVista: "provincia",
  codigoMapa: null,
  seleccionado: null,
  geom: null,
  codigoPais: null,
  interpretacion: false,
  ...c,
});

const delFoco = (c: ContextoInspector) => tokenGobiernoDelFoco(c, miembrosDeGeom(c.geom, c.nivelVista));

describe("el token de una unidad por su clave", () => {
  it("su clave sola, sea cual sea su nivel; el código de antes, como siempre", () => {
    expect(tokenGobierno({ nivel: "provincia", codigo: BURGOS })).toBe(BURGOS);
    expect(tokenGobierno({ nivel: "ccaa", codigo: CYL })).toBe(CYL);
    expect(tokenGobierno({ nivel: "pais", codigo: "id:281531" })).toBe("id:281531");
    expect(tokenGobierno({ nivel: "1", codigo: "id:566721" })).toBe("id:566721");
    // Lo que no es una clave de entidad no se toca.
    expect(tokenGobierno({ nivel: "municipio", codigo: "09059" })).toBe("municipio:09059");
    expect(tokenGobierno({ nivel: "adm1", codigo: "ADM:77" })).toBe("adm1:ADM:77");
    expect(tokenGobierno({ nivel: "pais", codigo: "entidad:id:12" })).toBe("pais:entidad:id:12");
  });
});

describe("la sección «Gobierno» del Inspector con una unidad por su clave", () => {
  // Los municipios de Burgos: la provincia es el ámbito y no está en la geometría.
  const municipios = geom([{ clave: "09059", nombre: "Burgos", provincia_codigo_ine: "09" }]);

  it("el ámbito de una provincia por su clave (sus municipios o sus secciones): la clave de la provincia", () => {
    expect(delFoco(ctx({ foco: "ambito", fila: fila(BURGOS, "Burgos"), nivel: "provincia", nivelVista: "municipio", geom: municipios }))).toBe(BURGOS);
    expect(delFoco(ctx({ foco: "ambito", fila: fila(BURGOS, "Burgos"), nivel: "provincia", nivelVista: "seccion", geom: null }))).toBe(BURGOS);
  });

  it("el ámbito de una comunidad por su clave (sus provincias): la clave de la comunidad", () => {
    const provincias = geom([{ clave: BURGOS, nombre: "Burgos", entidad_id: 283101, codigo: "09" }]);
    expect(delFoco(ctx({ foco: "ambito", fila: fila(CYL, "Castilla y León"), nivel: "ccaa", nivelVista: "provincia", geom: provincias }))).toBe(CYL);
  });

  it("una provincia y una comunidad seleccionadas en su vista (`sel=`): su entidad, con o sin ella en la geometría", () => {
    const conEntidad = geom([{ clave: BURGOS, nombre: "Burgos", entidad_id: 283101 }]);
    expect(delFoco(ctx({ foco: "ubicacion", fila: fila(BURGOS, "Burgos"), nivelVista: "provincia", geom: conEntidad }))).toBe(BURGOS);
    // Sin la entidad en sus propiedades (o fuera de la geometría): su clave, no `provincia:id:N`.
    expect(delFoco(ctx({ foco: "ubicacion", fila: fila(BURGOS, "Burgos"), nivelVista: "provincia", geom: geom([]) }))).toBe(BURGOS);
    expect(delFoco(ctx({ foco: "ubicacion", fila: fila(CYL, "Castilla y León"), nivelVista: "ccaa", geom: geom([{ clave: CYL, nombre: "Castilla y León" }]) }))).toBe(CYL);
  });

  it("la raíz (España por defecto en el Inspector): por su clave, no `pais:ES`", () => {
    const raiz = ctx({ foco: "raiz", fila: fila("ES", "España"), nivel: "pais", nivelVista: "ccaa", claveRaiz: "id:281531" });
    expect(delFoco(raiz)).toBe("id:281531");
    // Sin su clave (una jerarquía sin `codigoMapa`), como antes: su nivel y su código.
    expect(delFoco({ ...raiz, claveRaiz: null })).toBe("pais:ES");
  });

  it("la lente Gobierno: una feature por su clave sin entidad en sus propiedades, por su clave", () => {
    const m = miembrosDeGeom(geom([{ clave: CYL, nombre: "Castilla y León" }, { clave: "AGG:ccaa:id:283084", nombre: "Cataluña" }]), "provincia");
    expect(m.get(CYL)).toBe(CYL);
    expect(m.get("AGG:ccaa:id:283084")).toBe("id:283084");
  });
});
