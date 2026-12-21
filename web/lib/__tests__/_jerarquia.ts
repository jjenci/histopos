// La jerarquía de prueba (generalización, fase 3, C9b): sale solo de `/api/ubicaciones`, como en la
// aplicación (`useHierarchy` → `jerarquiaDeUbicaciones`). Aquí están:
//  - las respuestas REALES grabadas (`fixtures/api/`, `scripts/nucleo/grabar-api.mjs`): el mundo con
//    sus países y los ámbitos con cartografía propia con la raíz dentro (C9c,
//    `ubicaciones__nivel=0__campos=padre__propios=2.json`, la petición de la jerarquía), las subregiones
//    (`ubicaciones__nivel=-1.json`) y la raíz con sus comunidades y sus provincias
//    (`ubicaciones__ambito=id_281531*.json`), y la jerarquía que componen (`JERARQUIA_GRABADA`);
//  - `respuestasDeJerarquia`: las respuestas que darían una jerarquía de prueba escrita con la forma
//    de siempre (la de `/api/hierarchy`: un nivel raíz, la escalera bajo él, las aristas), para los
//    tests que la escriben a mano; y `comoServida`, la jerarquía que la aplicación compone con ellas;
//  - `sembrarJerarquia`: siembra esas respuestas en la caché con las claves de `useHierarchy`.
// Puro (sin store ni React): vale también en los tests con `@vitest-environment node`.

import { readFileSync } from "node:fs";
import path from "node:path";
import type { QueryClient } from "@tanstack/react-query";
import { jerarquiaDeUbicaciones, type UbicacionesDeLaJerarquia } from "@/lib/core/hierarchy";
import { PROFUNDIDAD_PAIS } from "@/lib/core/clave";
import {
  consultaJerarquiaMundo,
  consultaUbicaciones,
  consultaUbicacionesDeNivel,
  consultaUnidadesMundo,
} from "@/lib/query/territorio/nivelServido";
import type { RespuestaUbicaciones, Ubicacion } from "@/lib/territorios/ubicaciones";
import type { HierarchyData, NivelDesc } from "@/lib/types";

const leer = <T>(nombre: string): T =>
  JSON.parse(readFileSync(path.join(__dirname, "fixtures", "api", nombre), "utf8")) as T;

/** Las respuestas de `/api/ubicaciones` de las que la aplicación compone la jerarquía, todas. */
export type RespuestasJerarquia = { [K in keyof UbicacionesDeLaJerarquia]-?: RespuestaUbicaciones };

/** Las grabadas (España como ámbito con cartografía propia, la del IGN). */
export const UBICACIONES_GRABADAS: RespuestasJerarquia = {
  mundo: leer<RespuestaUbicaciones>("ubicaciones__nivel=0__campos=padre__propios=2.json"),
  encima: leer<RespuestaUbicaciones>("ubicaciones__nivel=-1.json"),
  raiz: leer<RespuestaUbicaciones>("ubicaciones__ambito=id_281531.json"),
  segundo: leer<RespuestaUbicaciones>("ubicaciones__ambito=id_281531__nivel=2.json"),
};

/** La jerarquía que la aplicación compone con las grabadas (sin niveles servidos ni circunscripciones). */
export const JERARQUIA_GRABADA: HierarchyData = jerarquiaDeUbicaciones(UBICACIONES_GRABADAS);

/** Los niveles de las divisiones del mundo que sirve CGAZ (sin etiqueta: genéricos), como en `./_nivelesServidos`. */
const DIVISIONES_DEL_MUNDO = [1, 2, 3, 4, 5].map((k) => ({
  clave: String(k),
  etiqueta: null,
  etiquetaPlural: null,
  nUnidades: 10 * k,
  conFrontera: true,
  areaKm2: null,
  zoomMin: null,
  nivelDato: `adm${k}`,
}));

/** Una respuesta vacía de `/api/ubicaciones` (un nivel sin unidades). */
const VACIA: RespuestaUbicaciones = {
  ambito: null,
  cartografia: { id: "geoboundaries_cgaz", conFecha: false },
  niveles: [],
  ubicaciones: [],
};

/**
 * Las respuestas de `/api/ubicaciones` que darían una jerarquía escrita con la forma de siempre: su
 * raíz (`raiz.nivel`, o el nivel `pais` si no la tiene) es un ámbito con cartografía propia; los
 * niveles de encima, el esqueleto del mundo (sin nivel del dato); la escalera de debajo, sus niveles
 * (cada uno con su clave como nivel del dato); las aristas de los países, sus unidades con su padre, y
 * las de los dos primeros niveles de la raíz, las suyas. Cada unidad se nombra por su clave y lleva
 * su código propio si la jerarquía lo trae (`codigos`). Lo de más abajo no se puede servir así.
 */
export function respuestasDeJerarquia(d: HierarchyData): RespuestasJerarquia {
  const raiz = d.raiz ?? null;
  const nivelRaiz = d.niveles.find((n) => n.key === raiz?.nivel) ?? d.niveles.find((n) => n.key === "pais");
  if (!nivelRaiz) throw new Error("respuestasDeJerarquia: la jerarquía no tiene nivel raíz");
  const prof = (n: NivelDesc) => n.depth - nivelRaiz.depth;
  const servido = (n: NivelDesc, nivelDato: string | null) => ({
    clave: String(prof(n)),
    etiqueta: n.labelSing,
    etiquetaPlural: n.labelPlur,
    nUnidades: n.nUnidades ?? 0,
    conFrontera: n.tieneGeom !== false,
    areaKm2: null,
    zoomMin: null,
    nivelDato,
  });
  const codigoDe = new Map((d.codigos ?? []).map((c) => [c.clave, c.codigo] as const));
  const ub = (clave: string, padre: string, profundidad: number, codigo: string | null = null): Ubicacion => ({
    clave,
    nombre: clave,
    codigo: codigo ?? codigoDe.get(clave) ?? null,
    esquema: null,
    padre,
    nHijos: 0,
    profundidad,
  });
  const encima = d.niveles.filter((n) => n.depth < nivelRaiz.depth).sort((a, b) => a.depth - b.depth);
  const bajo = d.niveles.filter((n) => n.depth > nivelRaiz.depth && !n.soloPais).sort((a, b) => a.depth - b.depth);
  const deEncima = new Set(encima.map((n) => n.key));
  const delPais = new Set([nivelRaiz.key, "pais"]);
  const paises = d.edges.filter((e) => delPais.has(e.hijoNivel) && deEncima.has(e.padreNivel));
  const primero = bajo[0]?.key ?? null;
  const mundo: RespuestaUbicaciones = {
    ...VACIA,
    // La raíz como una sola unidad, como la declara el servidor con la BD de hoy (D14, `unidadDeLaRaiz`):
    // la clave de su vista y su nivel del dato (o los que traiga la jerarquía escrita).
    ...(raiz
      ? {
          ambitosPropios: [
            { clave: raiz.codigo, cartografia: "propia", nivel: raiz.nivelComoUnidad ?? "nacion", nivelDato: raiz.nivelDato ?? "nacional" },
          ],
        }
      : {}),
    // Los del esqueleto, el de los países y, como el mundo de verdad en CGAZ, cinco de divisiones sin
    // etiqueta (los niveles servidos del mapa mundial: «1»…«5»).
    niveles: [...encima.map((n) => servido(n, null)), servido(nivelRaiz, "pais"), ...DIVISIONES_DEL_MUNDO],
    ubicaciones: paises.map((e) =>
      ub(e.hijoCodigo, e.padreCodigo, PROFUNDIDAD_PAIS, e.hijoCodigo === raiz?.codigo ? (raiz?.codigoPais ?? null) : null),
    ),
  };
  const padres = [...new Set(paises.map((e) => e.padreCodigo))];
  const encimaR: RespuestaUbicaciones = {
    ...VACIA,
    ubicaciones: padres.map((c) => ({ ...ub(c, "", PROFUNDIDAD_PAIS - 1), padre: null })),
  };
  const raizR: RespuestaUbicaciones = raiz
    ? {
        ...VACIA,
        ambito: {
          clave: raiz.codigo,
          nombre: raiz.nombre,
          codigo: raiz.codigoPais ?? null,
          esquema: null,
          clase: "pais",
          profundidad: PROFUNDIDAD_PAIS,
          padre: null,
          bbox: null,
        },
        cartografia: { id: "propia", conFecha: false },
        niveles: bajo.map((n) => servido(n, n.key)),
        ubicaciones: d.edges
          .filter((e) => e.padreNivel === nivelRaiz.key && e.padreCodigo === raiz.codigo && e.hijoNivel === primero)
          .map((e) => ub(e.hijoCodigo, raiz.codigo, PROFUNDIDAD_PAIS + 1)),
      }
    : VACIA;
  const segundoR: RespuestaUbicaciones = {
    ...VACIA,
    ubicaciones: primero
      ? d.edges.filter((e) => e.padreNivel === primero).map((e) => ub(e.hijoCodigo, e.padreCodigo, PROFUNDIDAD_PAIS + 2))
      : [],
  };
  return { mundo, encima: encimaR, raiz: raizR, segundo: segundoR };
}

/** La jerarquía que la aplicación compone para una escrita con la forma de siempre (`respuestasDeJerarquia`). */
export function comoServida(d: HierarchyData): HierarchyData {
  return jerarquiaDeUbicaciones(respuestasDeJerarquia(d));
}

/**
 * Siembra en la caché las respuestas de las que `useHierarchy` compone la jerarquía, con sus claves:
 * las grabadas, las de una jerarquía escrita con la forma de siempre o unas dadas. `nombres`: el
 * nombre de las unidades del primer nivel bajo la raíz (las comunidades), por su clave; `con`, alguna
 * respuesta entera en lugar de la que saldría (las provincias con su nombre y su código, p. ej.).
 */
export function sembrarJerarquia(
  qc: QueryClient,
  u: RespuestasJerarquia | HierarchyData = UBICACIONES_GRABADAS,
  {
    locale = "es",
    nombres,
    con,
  }: { locale?: "es" | "en"; nombres?: Readonly<Record<string, string>>; con?: Partial<RespuestasJerarquia> } = {},
): RespuestasJerarquia {
  const r = { ...("edges" in u ? respuestasDeJerarquia(u) : u), ...con };
  const raiz =
    nombres && r.raiz
      ? { ...r.raiz, ubicaciones: r.raiz.ubicaciones.map((x) => ({ ...x, nombre: nombres[x.clave] ?? x.nombre })) }
      : r.raiz;
  qc.setQueryData(consultaJerarquiaMundo(locale).queryKey, r.mundo);
  qc.setQueryData(consultaUnidadesMundo(PROFUNDIDAD_PAIS - 1, null, locale).queryKey, r.encima);
  const clave = r.mundo.ambitosPropios?.[0]?.clave;
  if (clave) {
    qc.setQueryData(consultaUbicaciones(clave, null, locale).queryKey, raiz);
    qc.setQueryData(consultaUbicacionesDeNivel(clave, PROFUNDIDAD_PAIS + 2, null).queryKey, r.segundo);
  }
  return { ...r, raiz };
}

/**
 * Siembra la respuesta de `/api/ubicaciones` de la raíz (`clave`) ENCIMA de la que ya sembró
 * `sembrarJerarquia`: su ámbito y sus unidades la sustituyen, y sus niveles se suman a los sembrados
 * (los de la misma clave, los suyos). Para los tests que dan a la raíz el nombre de sus comunidades o
 * la etiqueta de un nivel: desde C9b sus niveles son los de la escalera de la jerarquía, y una
 * respuesta con solo uno la dejaría sin los demás.
 */
export function sembrarRaiz(
  qc: QueryClient,
  clave: string,
  respuesta: {
    ambito?: Partial<NonNullable<RespuestaUbicaciones["ambito"]>>;
    niveles?: ReadonlyArray<Partial<RespuestaUbicaciones["niveles"][number]> & { clave: string }>;
    ubicaciones?: Ubicacion[];
    cartografia?: RespuestaUbicaciones["cartografia"] | null;
  },
  locale: "es" | "en" = "es",
): void {
  const clv = consultaUbicaciones(clave, null, locale).queryKey;
  const ya = qc.getQueryData<RespuestaUbicaciones>(clv) ?? VACIA;
  const suyos = new Set((respuesta.niveles ?? []).map((n) => n.clave));
  const lleno = (n: Partial<RespuestaUbicaciones["niveles"][number]> & { clave: string }) => ({
    etiqueta: null, etiquetaPlural: null, nUnidades: 0, conFrontera: true, areaKm2: null, zoomMin: null, nivelDato: null, ...n,
  });
  qc.setQueryData(clv, {
    ...ya,
    ...(respuesta.ubicaciones ? { ubicaciones: respuesta.ubicaciones } : {}),
    ...(respuesta.cartografia ? { cartografia: respuesta.cartografia } : {}),
    ambito: { ...(ya.ambito ?? {}), ...(respuesta.ambito ?? {}) },
    niveles: [...ya.niveles.filter((n) => !suyos.has(n.clave)), ...(respuesta.niveles ?? []).map(lleno)].sort(
      (a, b) => Number(a.clave) - Number(b.clave),
    ),
  });
}

/**
 * Las aristas de una jerarquía escrita con la forma de siempre que `/api/ubicaciones` no sirve con la
 * raíz (las de más abajo de su segundo nivel: los municipios, las secciones): las que la aplicación
 * sabe por los padres servidos de las unidades que nombra el espacio de trabajo (`useAristasSueltas`).
 * Para los tests que las escribían en la jerarquía y doblan ese hook.
 */
export function aristasNoServidas(d: HierarchyData): HierarchyData["edges"] {
  const servidas = new Set(comoServida(d).edges.map((e) => `${e.hijoNivel}:${e.hijoCodigo}`));
  const delPais = new Set(["pais", d.raiz?.nivel ?? "pais"]);
  return d.edges.filter((e) => !servidas.has(`${e.hijoNivel}:${e.hijoCodigo}`) && !delPais.has(e.hijoNivel));
}
