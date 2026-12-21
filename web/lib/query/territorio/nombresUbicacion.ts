"use client";

/**
 * EL NOMBRE DE UNA UBICACIÓN POR SU CLAVE, en un solo sitio (generalización, fase 3, C12a, NIV-64).
 *
 * Toda unidad que la aplicación ha pedido a `/api/ubicaciones` (el ámbito de una respuesta y las
 * unidades que lista: la raíz y sus comunidades, el país del drill, las unidades de un nivel de la ficha
 * «Ámbito», el padre servido de una unidad suelta…) queda en la caché de React Query con su nombre en
 * el idioma de la página. El índice de nombres es ESA caché, leída por la clave de cada unidad
 * (`id:N`), sin una lista por nivel: antes el nombre se buscaba en cuatro listas por nivel
 * (comunidades, subregiones, provincias, países) y la raíz caía a un literal.
 *
 * Quien necesita el nombre de unas unidades concretas que quizá nadie ha pedido (la ficha «Ámbito»:
 * las del camino; la comparación: la otra ubicación) las pide con `usePedirNombres`: una petición por
 * unidad, `/api/ubicaciones?ambito=<clave>`, la MISMA consulta (y la misma caché) con la que el padre
 * servido de una unidad suelta se pregunta (`padresServidos.ts`) y la jerarquía nombra la raíz.
 *
 * Las respuestas sin idioma en su clave (`consultaUbicacionesDeNivel`, en español) solo cuentan para
 * lo que no tenga nombre en el idioma de la página (los topónimos no se traducen).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQueries, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { codigoOficial, esFusion, esVirtual, idDeVirtual } from "@/lib/core/ambito";
import { esClaveEntidad } from "@/lib/core/clave";
import type { Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/navegacion";
import type { Miembro } from "@/lib/types";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { useAppStore } from "@/lib/store";
import { rotuloGuardado } from "@/lib/store/rotulos";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { consultaUbicaciones, tokenDeAmbito } from "./nivelServido";

/** Lo que cambia el índice: una respuesta de `/api/ubicaciones` que llega. Por cliente de consultas. */
interface Suscripcion {
  version: number;
  oyentes: Set<() => void>;
}
const SUSCRIPCIONES = new WeakMap<QueryClient, Suscripcion>();

function suscripcion(client: QueryClient): Suscripcion {
  const s = SUSCRIPCIONES.get(client);
  if (s) return s;
  const nueva: Suscripcion = { version: 0, oyentes: new Set() };
  client.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.action.type !== "success" || e.query.queryKey[0] !== "ubicaciones") return;
    nueva.version += 1;
    for (const o of nueva.oyentes) o();
  });
  SUSCRIPCIONES.set(client, nueva);
  return nueva;
}

/** El idioma de una consulta de `/api/ubicaciones` por su clave: el último elemento si es un idioma. */
function idiomaDeClave(clave: readonly unknown[]): Locale | null {
  const ultimo = clave[clave.length - 1];
  return ultimo === "es" || ultimo === "en" ? ultimo : null;
}

/**
 * El índice clave → nombre de todo lo que la caché tiene de `/api/ubicaciones` en `locale` (y, para lo
 * que no, las respuestas sin idioma). Puro sobre la caché.
 */
export function indiceDeNombres(client: QueryClient, locale: Locale): ReadonlyMap<string, string> {
  const enIdioma = new Map<string, string>();
  const sinIdioma = new Map<string, string>();
  for (const q of client.getQueryCache().findAll({ queryKey: ["ubicaciones"] })) {
    const datos = q.state.data as RespuestaUbicaciones | undefined;
    if (!datos || typeof datos !== "object") continue;
    const idioma = idiomaDeClave(q.queryKey);
    if (idioma !== null && idioma !== locale) continue;
    const destino = idioma === null ? sinIdioma : enIdioma;
    if (datos.ambito?.clave && datos.ambito.nombre) destino.set(datos.ambito.clave, datos.ambito.nombre);
    for (const u of datos.ubicaciones ?? []) if (u.clave && u.nombre && !destino.has(u.clave)) destino.set(u.clave, u.nombre);
  }
  for (const [c, n] of sinIdioma) if (!enIdioma.has(c)) enIdioma.set(c, n);
  return enIdioma;
}

/** El índice de nombres de la caché, que se rehace cuando llega una respuesta de `/api/ubicaciones`. */
export function useIndiceDeNombres(): ReadonlyMap<string, string> {
  const client = useQueryClient();
  const locale = useLocale();
  const s = suscripcion(client);
  const version = useSyncExternalStore(
    (o) => {
      s.oyentes.add(o);
      return () => s.oyentes.delete(o);
    },
    () => s.version,
    () => s.version,
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => indiceDeNombres(client, locale), [client, locale, version]);
}

/** La clave por la que se busca el nombre de `m`: su clave (`id:N`) o, si no lo es, `nivel:codigo`. */
export function claveDeNombre(m: Miembro): string {
  const c = codigoOficial(m.codigo).trim();
  return esClaveEntidad(c) ? c : `${m.nivel}:${c}`;
}

/** ¿Se puede preguntar al servidor el nombre de `m`? No si es del escenario (virtual o fusión). Pura. */
function pedible(m: Miembro): boolean {
  const c = codigoOficial(m.codigo).trim();
  return c !== "" && !esVirtual(c) && !esFusion(m.codigo);
}

/**
 * Pide el nombre de las unidades `miembros` que el índice aún no tiene (`/api/ubicaciones?ambito=<su
 * clave>`, una hora en caché); al llegar, el índice las nombra. No devuelve nada: el nombre se lee del
 * índice (`useIndiceDeNombres`).
 */
export function usePedirNombres(miembros: readonly Miembro[], indice: ReadonlyMap<string, string>): void {
  const locale = useLocale();
  const tokens = useMemo(() => {
    const vistos = new Set<string>();
    const out: string[] = [];
    for (const m of miembros) {
      if (!pedible(m)) continue;
      const token = tokenDeAmbito(m);
      const clave = claveDeNombre(m);
      if (vistos.has(token) || indice.has(clave) || indice.has(token)) continue;
      vistos.add(token);
      out.push(token);
    }
    return out;
  }, [miembros, indice]);
  // Sin reintentos propios: un nombre que no llega se dice por el rótulo de su nivel.
  useQueries({ queries: tokens.map((token) => consultaUbicaciones(token, null, locale)) });
}

const SIN_VIRTUALES: ReadonlyArray<{ id: string; label: string }> = [];
/** Lo más que se espera a la calma antes de pedir un nombre que falta (una vista que no para de pedir). */
const ESPERA_CALMA_MS = 3000;
const SIN_PEDIDOS: readonly Miembro[] = [];

/**
 * El nombre de una unidad por su clave, en el idioma de la página: una virtual, por su rótulo; las
 * demás, del índice (la caché de `/api/ubicaciones`) o, si no está, de `extra` (lo que quien llama ya
 * tiene nombrado: las filas de la vista) o, la raíz, el suyo. `null` si no se sabe (nunca la clave).
 * Pide las de `pedir` que el índice aún no tenga (`usePedirNombres`) y, además, las que se le
 * pregunten y no sepa (la subregión de un país en la ruta del Inspector): las anota y, tras el render,
 * las pide; al llegar, el índice las nombra y quien preguntó se vuelve a pintar. Esas se piden con la
 * aplicación en calma (nada pidiéndose, o tras `ESPERA_CALMA_MS`) y solo si siguen sin nombre: mientras
 * la vista carga, sus filas (las de la base, las provincias bajo las secciones de un municipio) aún no
 * han llegado, y lo que nombran no se pide.
 */
export function useNombresDeUbicaciones(
  pedir: readonly Miembro[],
  extra?: ReadonlyMap<string, string>,
): (m: Miembro) => string | null {
  const indice = useIndiceDeNombres();
  const client = useQueryClient();
  // Las que se han preguntado sin nombre y aún no se han pedido, y las ya pedidas por eso.
  const faltan = useRef(new Map<string, Miembro>());
  const [pedidos, setPedidos] = useState<readonly Miembro[]>(SIN_PEDIDOS);
  // Para volver a mirar cuando llega la calma (o se acaba la espera).
  const [, setCalma] = useState(0);
  const desde = useRef<number | null>(null);
  // Tras CADA render (las preguntas se hacen pintando): sin dependencias a propósito. No encadena
  // renders: solo cambia el estado si hay alguna nueva, y una ya pedida no vuelve a entrar.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (faltan.current.size === 0) {
      desde.current = null;
      return;
    }
    const ahora = Date.now();
    desde.current ??= ahora;
    const queda = desde.current + ESPERA_CALMA_MS - ahora;
    if (client.isFetching() > 0 && queda > 0) {
      // Lo que falta puede llegar con lo que se está pidiendo: se vuelve a mirar en calma. Fuera del
      // aviso de la caché (que puede llegar mientras otro componente se pinta), en la siguiente vuelta.
      const despertar = () => setCalma((n) => n + 1);
      const reloj = setTimeout(despertar, queda);
      let enCalma: ReturnType<typeof setTimeout> | null = null;
      const quitar = client.getQueryCache().subscribe(() => {
        if (enCalma === null && client.isFetching() === 0) enCalma = setTimeout(despertar, 0);
      });
      return () => {
        clearTimeout(reloj);
        if (enCalma !== null) clearTimeout(enCalma);
        quitar();
      };
    }
    desde.current = null;
    const nuevos = [...faltan.current.entries()].filter(([k]) => !indice.has(k) && !extra?.has(k)).map(([, m]) => m);
    faltan.current.clear();
    if (nuevos.length === 0) return;
    setPedidos((p) => {
      const ya = new Set(p.map(claveDeNombre));
      const mas = nuevos.filter((m) => !ya.has(claveDeNombre(m)));
      return mas.length > 0 ? [...p, ...mas] : p;
    });
  });
  const todos = useMemo(() => (pedidos.length > 0 ? [...pedir, ...pedidos] : pedir), [pedir, pedidos]);
  usePedirNombres(todos, indice);
  const locale = useLocale();
  // `?? …`: los tests que doblan el store con un estado parcial no traen el slice.
  const virtuales = useAppStore((s) => s.virtuales) ?? SIN_VIRTUALES;
  const { hierarchy } = useHierarchy();
  const raiz = hierarchy.raiz;
  return useCallback(
    (m: Miembro) => {
      const c = codigoOficial(m.codigo).trim();
      const vid = idDeVirtual(c);
      if (vid !== null) {
        const v = virtuales.find((x) => x.id === vid);
        return v ? rotuloGuardado(v.label, locale) : null;
      }
      const k = claveDeNombre(m);
      const nombre = indice.get(k) ?? extra?.get(k) ?? (raiz && c === raiz.codigo.trim() ? raiz.nombre : null);
      if (nombre === null && pedible(m)) faltan.current.set(k, { nivel: m.nivel, codigo: c });
      return nombre;
    },
    [indice, extra, virtuales, raiz, locale],
  );
}
