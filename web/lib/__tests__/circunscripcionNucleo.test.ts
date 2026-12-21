import { describe, expect, it } from "vitest";
import { componerCreditos, CREDITO_BASEMAP } from "@/lib/core/linaje";
import { creditosEleccion } from "@/lib/dominios/electoral/creditos";
import type { FuenteEleccion } from "@/lib/dominios/electoral/procedencia";
import { opcionesCompararEleccion } from "@/lib/core/eleccion";
import { etiquetaTier } from "@/lib/dominios/electoral/rotulos";
import { vaciarCatalogoElectoral } from "@/lib/dominios/electoral/catalogo";
import { registrarCatalogoDeLaBd } from "@/lib/dominios/electoral/__tests__/_catalogoElectoral";
import { emparejarPorEntidad } from "@/lib/query/useCrossEleccionData";
import { accionesMenuUbicacion, MOTIVO_CIRCUNSCRIPCION } from "@/lib/core/menuUbicacion";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conCircunscripciones } from "./_circunscripciones";
import type { Eleccion, FuenteDataset, HierarchyData, VotosPartido } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { comoServida } from "./_jerarquia";
import { conBloque } from "@/lib/__tests__/_bloque";

const circ = (id: number, codigo: string, partidos: VotosPartido[], extra: Partial<ResultadoAmbito> = {}): ResultadoAmbito => (conBloque({
  id, clave: codigo, nombre: codigo, partidos, ganador: partidos[0] ?? null, participacion: null, ...extra,
}));

describe("créditos con índice de procedencia", () => {
  const f = (sourceId: string, proveedor: string, requerida = true): FuenteDataset => ({
    sourceId, nombre: sourceId, proveedor, urlOficial: null, estado: null,
    licencia: { texto: "x", atribucion: proveedor, requerida, flags: null },
  });
  it("cita el índice detrás de los resultados; sin índice, lo de siempre", () => {
    const geom = f("bundeswahlleiterin_wahlkreise_geometrie", "Die Bundeswahlleiterin / BKG");
    const electoral = f("bundeswahlleiterin_kerg", "Die Bundeswahlleiterin");
    const indice = f("poliwave_sources_index", "Poliwave");
    // Lo acredita el dominio electoral (`creditosEleccion`), en la lista común de créditos.
    const lineas = (r: FuenteEleccion) => creditosEleccion(r, "es").flatMap((c) => (c.linea ? [c.linea] : []));
    const con = componerCreditos({ geom, dominio: lineas({ fuente: electoral, indice }) });
    expect(con[2]).toMatch(/^Índice de fuentes: .*Poliwave/);
    expect(con[con.length - 1]).toBe(CREDITO_BASEMAP);
    expect(componerCreditos({ geom, dominio: lineas({ fuente: electoral }) })).toEqual(
      componerCreditos({ geom, dominio: lineas({ fuente: electoral, indice: null }) }),
    );
  });
});

describe("comparar dentro de una elección de fuera", () => {
  const FR: Eleccion = {
    id: "fr-2024", tipo: "generales", fecha: "2024-06-30", denominacion: "Législatives 2024",
    jurisdiccion_id: "FR-AN", pais: "FR", vueltas: 2, tiers: [1],
  };
  const FR22: Eleccion = { ...FR, id: "fr-2022", denominacion: "Législatives 2022" };
  const DE: Eleccion = { ...FR, id: "de-2025", denominacion: "Bundestag 2025", jurisdiccion_id: "DE-BT", vueltas: 1, tiers: [1, 2] };

  it("Francia: la otra vuelta de la misma elección y las dos de la otra", () => {
    const ops = opcionesCompararEleccion([FR, FR22], FR, 1, 1, etiquetaTier)!;
    expect(ops.map((o) => o.b)).toEqual([
      { eleccionId: "fr-2024", vuelta: 2 },
      { eleccionId: "fr-2022" },
      { eleccionId: "fr-2022", vuelta: 2 },
    ]);
    expect(ops[0]!.nombre).toBe("Législatives 2024 · 2.ª vuelta");
  });

  it("Alemania: el otro tier de la misma elección", () => {
    // Los rótulos de los tiers del Bundestag salen del catálogo de la BD (fase 5, P5).
    registrarCatalogoDeLaBd({ ingles: false });
    const ops = opcionesCompararEleccion([DE], DE, 1, 1, etiquetaTier)!;
    vaciarCatalogoElectoral();
    expect(ops).toEqual([{ nombre: "Bundestag 2025 · Zweitstimme · listas", b: { eleccionId: "de-2025", tier: 2 } }]);
  });

  it("España: nada (el desplegable de siempre)", () => {
    expect(opcionesCompararEleccion([], { ...FR, jurisdiccion_id: "ES-CD" }, 1, 1, etiquetaTier)).toBeNull();
  });

  // Las que agrupan a otras ya no llegan en los resultados (fase 3, C13: `/api/results` sirve las
  // circunscripciones de la vista): nada que quitar aquí.
  it("entre elecciones se empareja por entidad, no por código", () => {
    const codigoA = new Map([[10, "1"], [11, "2"]]);
    const b = [circ(10, "1", []), circ(99, "2", []), circ(11, "7", [])];
    expect(emparejarPorEntidad(b, codigoA).map((it) => [it.id, it.clave])).toEqual([
      [10, "1"],
      [99, "entidad:99"], // mismo número, otro recorte: no casa
      [11, "2"], // misma entidad con otro código: casa
    ]);
  });
});

describe("menú de ubicación sobre una circunscripción", () => {
  const RAW: HierarchyData = {
    niveles: [
      { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
      { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
      { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    ],
    edges: [],
    raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
  };
  const h = buildHierarchy(conCircunscripciones(comoServida(RAW), ["DEU", "DE"]));

  it("reasignar e independizar se apagan con el motivo estructural; el grupo, no", () => {
    const acciones = accionesMenuUbicacion({
      codigo: "12", props: { padre: "L1" }, nivel: "circunscripcion", hierarchy: h,
      gestoDetallePosible: false, expandidas: [], enGrupoActivo: false, topeGruposAlcanzado: false,
    });
    const por = new Map(acciones.map((a) => [a.id, a]));
    expect(por.get("reasignar")).toMatchObject({ deshabilitada: true, motivo: MOTIVO_CIRCUNSCRIPCION });
    expect(por.get("independizar")).toMatchObject({ deshabilitada: true, motivo: MOTIVO_CIRCUNSCRIPCION });
    expect(por.get("grupo")?.deshabilitada).toBe(false);
  });
});
