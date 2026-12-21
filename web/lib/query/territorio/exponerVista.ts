"use client";

/**
 * El GANCHO del comparador de dos builds (generalización, fase 3, § A.4): `window.__dmVista()`
 * devuelve lo que el usuario ve de la vista activa, normalizado, para que `e2e/comparar.mjs`
 * compare un build con otro sin mirar píxeles. Solo existe en los builds con
 * `NEXT_PUBLIC_E2E_HOOKS=1` (el comparador construye así sus dos lados): el Workbench lo monta
 * con un `import()` dentro de una rama que Next resuelve al compilar, así que sin la variable ni
 * se monta ni llega al bundle (`exponerVista.test.tsx`).
 *
 * Qué devuelve (todo texto o números, sin identidades de objeto):
 *  - del punto único (`useTerritoryData`): las filas `{nombre, valor, origen, marca}` por código,
 *    con el dato enriquecido como lo pinta el mapa (`useDatoActivo`, la misma petición que
 *    `MapCanvas`), y los códigos de las features, por la etiqueta de su nivel, y los de la capa
 *    de padres;
 *  - del DOM, lo que se lee en pantalla: las fichas Dato, Ámbito y Granularidad (la etiqueta del
 *    nivel), las migas (el «subir» de las fichas y la ruta del Inspector), la leyenda, el menú
 *    «Ver por» si está abierto, las 50 primeras filas de la Tabla si se ve y la franja del
 *    Inspector.
 * Los códigos van sin prefijos (lo que sigue al último `:`): `AGG:…:07` e `id:N` son
 * espacios de nombres de un mismo territorio, no otro territorio.
 */

import { useContext, useEffect, useRef } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { celdaDe, marcaDeFila, type Fila } from "@/lib/core/fila";
import type { QueryMetric } from "@/lib/core/medida";
import { OBSERVADO } from "@/lib/core/procedencia";
import { nivelDeFeature } from "@/lib/core/menuUbicacion";
import { etiquetaDeNivel, type Hierarchy } from "@/lib/core/hierarchy";
import { useAppStore } from "@/lib/store";
import type { GeoFeatureCollection } from "@/lib/types";
import type { TerritoryData } from "@/lib/query/contratoVista";
import { TerritoryDataContext } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";

/** Versión de la forma de la instantánea: si cambia, los dos lados deben llevar la misma. */
export const VERSION_INSTANTANEA = 1;
/** Filas de la Tabla que entran en la instantánea. */
export const FILAS_TABLA = 50;

/** ¿Lleva este build el gancho? Next sustituye la variable al compilar. */
export function ganchoActivo(): boolean {
  return process.env.NEXT_PUBLIC_E2E_HOOKS === "1";
}

export interface FilaInstantanea {
  nombre: string;
  valor: number | string | null;
  origen: string | null;
  marca: string | null;
}

export interface Instantanea {
  version: number;
  /**
   * `cargando`: la vista, el dato del mapa o CUALQUIER consulta en vuelo (React Query): mientras
   * llega algo, la instantánea no está quieta. Sin esto, la Tabla se leía con los valores aún «—»
   * y las provincias desplegadas sin sus municipios.
   */
  estado: { cargando: boolean; error: string | null };
  /** Fichas de la cabecera: Dato, Ámbito y Granularidad (la etiqueta del nivel). */
  fichas: { dato: string | null; ambito: string | null; nivel: string | null };
  /** El camino del ámbito, solo códigos sin prefijo. */
  camino: string[];
  /** El «subir a …» de las fichas y la ruta del Inspector. */
  migas: { subir: string | null; inspector: string | null };
  /** Filas de la vista por código (sin prefijo); un código repetido lleva `#2`, `#3`… */
  filas: Record<string, FilaInstantanea>;
  /** Códigos de las features pintadas, por la etiqueta (plural) de su nivel. */
  features: Record<string, string[]>;
  /** Códigos de la capa de fronteras superiores. */
  padres: string[];
  leyenda: string | null;
  /** Las opciones del menú «Ver por» (Granularidad) si está abierto; la elegida con `*`. */
  verPor: string[] | null;
  /** Las primeras filas de la Tabla (sus celdas), si la Tabla se ve. */
  tabla: string[][] | null;
  inspector: { nombre: string | null; franja: string | null } | null;
}

/** Un código sin espacios ni prefijos: lo que sigue al último `:`. */
export function codigoSinPrefijo(codigo: string): string {
  const c = String(codigo).trim();
  return c.slice(c.lastIndexOf(":") + 1);
}

const texto = (s: string | null | undefined): string | null => {
  const t = s?.replace(/\s+/g, " ").trim();
  return t ? t : null;
};

/** Un número con nueve cifras significativas: el mismo dato por dos caminos no difiere en el ruido. */
const redondear = (v: number | string | null): number | string | null =>
  typeof v === "number" && Number.isFinite(v) ? Number(v.toPrecision(9)) : v;

/** Lo que el mapa pone encima de las filas del punto único: el dato activo (`useDatoActivo`). */
export interface DatoDelMapa {
  /** La métrica de la coropleta, con su expresión; `null` sin dato o con una lente (el resultado). */
  metrica: QueryMetric | null;
  enriquecer: <T extends Fila>(items: readonly T[]) => T[];
  /** El dato aún llega, o hay otras consultas en vuelo (`useIsFetching`). */
  cargando?: boolean;
}

function filasDe(vista: TerritoryData, dato: DatoDelMapa | null): Record<string, FilaInstantanea> {
  const medida = dato?.metrica ?? vista.medidas[0]?.medida;
  const out: Record<string, FilaInstantanea> = {};
  for (const f of dato ? dato.enriquecer(vista.items) : vista.items) {
    const base = codigoSinPrefijo(f.clave);
    let clave = base;
    for (let i = 2; clave in out; i++) clave = `${base}#${i}`;
    // Una celda guardada puede no tener valor (solo su origen o su licencia): aquí cuenta como
    // ninguna, y sin `origen` es observada.
    const celda = medida ? celdaDe(f, medida) : null;
    const v = celda?.v ?? null;
    out[clave] = {
      nombre: texto(f.nombre) ?? "",
      valor: redondear(v),
      origen: v === null ? null : (celda!.origen ?? OBSERVADO).tipo,
      marca: marcaDeFila(f)?.etiqueta ?? null,
    };
  }
  return out;
}

function featuresDe(
  geom: GeoFeatureCollection | undefined,
  nivel: string,
  hierarchy: Hierarchy,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const f of geom?.features ?? []) {
    const p = f.properties;
    // El nivel que le da la aplicación, el mismo con que la nombra el menú de ubicación: el de su
    // profundidad declarada si es la de un nivel servido (la geometría general de la fase 3); un
    // país, que declara la del país, el de la jerarquía (C3).
    const clave = nivelDeFeature(p.clave, p, nivel, hierarchy) ?? nivel;
    const etiqueta = etiquetaDeNivel(hierarchy, clave, "plur");
    (out[etiqueta] ??= []).push(codigoSinPrefijo(p.clave));
  }
  for (const k of Object.keys(out)) out[k].sort();
  return out;
}

/** El valor de una ficha de la cabecera (`data-ficha`): su segundo texto. */
function ficha(doc: Document, id: string): string | null {
  const b = doc.querySelector(`[data-ficha="${id}"]`);
  return texto(b?.querySelectorAll("span")[1]?.textContent);
}

/** Las opciones del menú de una ficha si está abierto (el popover que controla el botón). */
function menuDeFicha(doc: Document, id: string): string[] | null {
  const b = doc.querySelector(`[data-ficha="${id}"]`);
  const panel = b?.getAttribute("aria-expanded") === "true" ? doc.getElementById(b.getAttribute("aria-controls") ?? "") : null;
  if (!panel) return null;
  return [...panel.querySelectorAll("button")].map(
    (o) => `${texto(o.textContent) ?? ""}${o.getAttribute("aria-pressed") === "true" ? " *" : ""}`,
  );
}

/** Las primeras filas de la Tabla que hay en el DOM, por su número de fila (va virtualizada). */
function tablaDe(doc: Document): string[][] | null {
  const tabla = doc.querySelector('[role="table"]');
  if (!tabla) return null;
  const grupos = tabla.querySelectorAll('[role="rowgroup"]');
  const cuerpo = grupos[grupos.length - 1];
  if (!cuerpo || grupos.length < 2) return [];
  const filas = [...cuerpo.querySelectorAll('[role="row"]')].map((r) =>
    [...r.querySelectorAll('[role="cell"]')].map((c) => texto(c.textContent) ?? ""),
  );
  const orden = (f: string[]) => Number.parseInt(f[0] ?? "", 10);
  return filas.sort((a, b) => (orden(a) || 0) - (orden(b) || 0)).slice(0, FILAS_TABLA);
}

function inspectorDe(doc: Document): Instantanea["inspector"] {
  const franja = doc.querySelector('[data-testid="inspector-franja"]');
  const ruta = doc.querySelector('[data-testid="inspector-ruta"]');
  const panel = (franja ?? ruta)?.closest("aside");
  if (!franja && !ruta) return null;
  return { nombre: texto(panel?.querySelector("h2")?.textContent), franja: texto(franja?.textContent) };
}

/** La instantánea de la vista: lo que compara el comparador de dos builds. */
export function instantanea(vista: TerritoryData, doc: Document, dato: DatoDelMapa | null = null): Instantanea {
  const s = useAppStore.getState();
  return {
    version: VERSION_INSTANTANEA,
    estado: {
      cargando: vista.loading || (dato?.cargando ?? false),
      error: vista.error ? String(vista.error.message) : null,
    },
    fichas: { dato: ficha(doc, "dato"), ambito: ficha(doc, "ambito"), nivel: ficha(doc, "granularidad") },
    camino: s.drillPath.map((p) => codigoSinPrefijo(p.codigo)),
    migas: {
      subir: texto(doc.querySelector('[data-ficha="subir"]')?.getAttribute("title")),
      inspector: texto(doc.querySelector('[data-testid="inspector-ruta"]')?.textContent),
    },
    filas: filasDe(vista, dato),
    features: featuresDe(vista.geom, s.nivel, s.hierarchy),
    padres: (vista.padresGeom?.features ?? []).map((f) => codigoSinPrefijo(f.properties.clave)).sort(),
    leyenda: texto(doc.querySelector('[data-testid="leyenda"]')?.textContent),
    verPor: menuDeFicha(doc, "granularidad"),
    tabla: tablaDe(doc),
    inspector: inspectorDe(doc),
  };
}

type VentanaConGancho = Window & { __dmVista?: () => Instantanea };

/** Sin consulta resaltada, el mapa pide el dato sin métricas extra (`MapCanvas`). Estable. */
const SIN_EXTRA: QueryMetric[] = [];

/** Instala `window.__dmVista` mientras el componente vive (solo si el build lleva el gancho). */
export function useExponerVista(): void {
  const vista = useContext(TerritoryDataContext);
  const { metrica, enriquecer, loading } = useDatoActivo({ extra: SIN_EXTRA });
  const enVuelo = useIsFetching();
  const cargando = loading || enVuelo > 0;
  const ultima = useRef({ vista, dato: { metrica, enriquecer, cargando } as DatoDelMapa });
  useEffect(() => {
    ultima.current = { vista, dato: { metrica, enriquecer, cargando } };
  }, [vista, metrica, enriquecer, cargando]);
  useEffect(() => {
    if (!ganchoActivo()) return;
    const w = window as VentanaConGancho;
    w.__dmVista = () => {
      const { vista: v, dato } = ultima.current;
      if (!v) throw new Error("__dmVista: sin TerritoryDataProvider");
      return instantanea(v, document, dato);
    };
    return () => {
      delete w.__dmVista;
    };
  }, []);
}

/** El gancho como componente (no pinta nada), para montarlo dentro del provider del Workbench. */
export default function ExponerVista(): null {
  useExponerVista();
  return null;
}
