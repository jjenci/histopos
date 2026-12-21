// Doble de red por URL para los tests dorados del núcleo (generalización, fase 0, P4).
//
// Sustituye a `fetch` y responde según la RUTA, sin servidor:
//   · una respuesta grabada de `fixtures/api/` si la hay para esa ruta y consulta exactas
//     (`scripts/nucleo/grabar-api.mjs`; mismo nombre de fichero que da ese script);
//   · el catálogo de `_catalogoPibPoblacion.ts` en `/api/indicadores` sin consulta;
//   · una respuesta VACÍA y válida en las familias que el pipeline pide por ubicación
//     (`/api/indicadores?indicador=…`, `/api/geom`, `/api/geom/efectiva`; `/api/datos` por el puente): lo
//     que se mira aquí es QUÉ se pide, no qué vuelve, y una respuesta vacía no dispara reintentos
//     (`reintentarIndicador` reintenta todo lo que no sea 451, con esperas reales);
//   · el catálogo electoral (`/api/catalogo?dominio=electoral`) con las 10 generales del PC (P11);
//   · 404 en cualquier otra ruta, que queda anotada (`sinDoble`) para que el test la vea.
//
// Y anota cada URL pedida, normalizada (`normalizarUrl`) para que un dorado no dependa del
// orden en que se construyen los parámetros.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { act } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { vi } from "vitest";
import { PIB, POBLACION, VOCABULARIO } from "./_catalogoPibPoblacion";
import {
  leerPeticion,
  ubicacionDeFila,
  type MedidaEnNivel,
  type MedidaPedida,
  type MedidaServida,
  type PeriodoServido,
  type PeticionDatos,
  type RespuestaDatos,
  type SerieServida,
  type UbicacionServida,
} from "@/lib/core/datos";
import { esPermisiva } from "@/lib/core/licencias";
import { anioDeEtiqueta } from "@/lib/core/etiquetaPeriodo";
import { puenteResultados } from "@/lib/dominios/electoral/__tests__/_celdasDeResultados";

const DIR_FIXTURES = path.join(__dirname, "fixtures", "api");

/** Parámetros que no describen QUÉ se pide sino la versión de la caché HTTP (`versionGeo.ts`). */
const PARAMETROS_DE_CACHE = new Set(["gv"]);

/**
 * La URL con la consulta ordenada (por clave y, a igualdad, por valor), los valores
 * decodificados y sin `gv=`. Dos URLs que piden lo mismo con los parámetros en otro
 * orden salen iguales; cualquier parámetro que cambie de valor, aparezca o desaparezca,
 * no.
 */
export function normalizarUrl(url: string): string {
  const u = new URL(url, "http://doble");
  const pares = [...u.searchParams]
    .filter(([k]) => !PARAMETROS_DE_CACHE.has(k))
    .sort(([ka, va], [kb, vb]) => (ka < kb ? -1 : ka > kb ? 1 : va < vb ? -1 : va > vb ? 1 : 0));
  const consulta = pares.map(([k, v]) => `${k}=${v}`).join("&");
  return consulta ? `${u.pathname}?${consulta}` : u.pathname;
}

/**
 * Nombre del fichero grabado de una ruta: el MISMO criterio que `nombreFixture` de
 * `scripts/nucleo/grabar-api.mjs` (se repite aquí porque un `.mjs` sin tipos no se importa
 * desde TypeScript estricto). Si divergieran, la ruta grabada dejaría de servirse y el
 * dorado la marcaría con «(404)».
 */
export function nombreFixture(ruta: string): string {
  const u = new URL(ruta, "http://x");
  const base = u.pathname.replace(/^\/api\//, "").replace(/\/+$/, "").replaceAll("/", "-");
  const consulta = [...u.searchParams].map(([k, v]) => `__${k}=${v}`).join("");
  return `${base}${consulta}.json`.replace(/[^A-Za-z0-9_.=,-]/g, "_");
}

const COLECCION_VACIA = { type: "FeatureCollection", features: [] };

/** Lo que responde el doble a una URL: `null` = no hay doble (404). */
export function responder(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  for (const k of PARAMETROS_DE_CACHE) u.searchParams.delete(k);
  const ruta = `${u.pathname}${u.search}`;
  const fichero = path.join(DIR_FIXTURES, nombreFixture(ruta));
  if (u.pathname.startsWith("/api/") && existsSync(fichero)) {
    return { status: 200, cuerpo: JSON.parse(readFileSync(fichero, "utf8")) };
  }
  if (u.pathname === "/api/indicadores") {
    if ([...u.searchParams].length === 0) {
      return { status: 200, cuerpo: { indicadores: [PIB, POBLACION], vocabulario: VOCABULARIO } };
    }
    if (u.searchParams.has("indicador")) return { status: 200, cuerpo: { items: [], periodo: null } };
  }
  // El contorno efectivo de un padre con reasignaciones (`useContornoEfectivo`) también es
  // una colección, de una sola pieza.
  if (u.pathname === "/api/geom" || u.pathname === "/api/geom/efectiva") return { status: 200, cuerpo: COLECCION_VACIA };
  // El catálogo electoral (fase 5, P11: de él sale la lista de elecciones; `/api/elections` y
  // `/api/results` se borraron), con las 10 generales de la BD del PC, y el resultado de una de ellas por
  // `/api/datos`, vacío (como lo era aquí el de la ruta vieja).
  const electoral = puenteResultados(u, () => ({ items: [] }));
  if (electoral !== undefined) return { status: 200, cuerpo: electoral };
  return null;
}

// ─── El puente de `/api/datos` (fase 4, D6a) ─────────────────────────────────
//
// Desde D6a el punto único pide `/api/datos`. Los dobles de los tests responden en la forma de la ruta
// vieja (`/api/indicadores?indicador=…`, la que siguen pidiendo las fuentes extra del mapa y el proxy):
// el puente traduce cada `/api/datos` a la pregunta de `/api/indicadores` que el cliente hacía antes
// (la inversa de `peticionDeIndicadores`, con `entidad=1`), pide la respuesta al doble y la vuelve
// `RespuestaDatos` con lo que `aRespuestaIndicadores` necesita para devolver la misma (la licencia y el
// periodo de hoy en `MedidaEnNivel.hoy`). Así los dobles de siempre sirven igual a los dos caminos.

/** La etiqueta de hoy de un tiempo y una frecuencia (la inversa de `tiempoDeEtiqueta`). */
function etiquetaDe(t: { anio: number | null; instante: string | null }, f: string | undefined): string | null {
  if (t.anio === null) return null;
  if (t.instante === null) return String(t.anio);
  if (!f || f === "diaria" || f === "semanal") return t.instante;
  const mes = Number(t.instante.slice(-5, -3));
  if (f === "mensual") return `${t.anio}-M${String(mes).padStart(2, "0")}`;
  if (f === "trimestral") return `${t.anio}-T${Math.floor((mes - 1) / 3) + 1}`;
  return `${t.anio}-S${mes <= 6 ? 1 : 2}`;
}

/** La URL de `/api/indicadores` que pedía hoy el cliente para una de `/api/datos` (o `null` si no lo es). */
export function urlViejaDeDatos(url: string): string | null {
  const u = new URL(url, "http://doble");
  if (u.pathname !== "/api/datos") return null;
  const l = leerPeticion(u.searchParams);
  if (!l.ok) return null;
  const p = l.peticion;
  // El resultado de una elección (sus medidas con la jurisdicción; desde P11 solo va por aquí) no era una
  // pregunta de `/api/indicadores`: lo sirve el doble tal cual (`puenteResultados`).
  if (p.medidas.some((m) => m.dimensiones && "jurisdiccion" in m.dimensiones)) return null;
  const m = p.medidas[0]!;
  const q = new URLSearchParams({ indicador: m.indicador, nivel: p.nivel ?? "" });
  if (m.variante) q.set("variante", JSON.stringify(m.variante));
  if (m.dimensiones) q.set("dim", JSON.stringify(m.dimensiones));
  const etiqueta = p.eje.tipo === "corte" ? etiquetaDe(p.eje.tiempo, m.frecuencia) : null;
  if (etiqueta) q.set("periodo", etiqueta);
  if (m.fuente) q.set("fuente", m.fuente);
  if (m.dataset) q.set("dataset", m.dataset);
  if (p.completar) q.set("completar", "1");
  q.set("entidad", "1");
  return `/api/indicadores?${q.toString()}`;
}

type CuerpoViejo = {
  items?: { clave: string; entidad_id?: number; valor: number; procedencia?: unknown }[];
  periodo?: string | null;
  licencia?: ({ fuente: string | null } & Record<string, unknown>) | null;
  resolucion?: { anio: number } & Record<string, unknown>;
  referencia?: unknown;
};

/** Una respuesta de la ruta vieja en la forma del contrato (ver la cabecera del puente). */
export function respuestaDatosDe(url: string, cuerpo: CuerpoViejo): RespuestaDatos {
  const p = (leerPeticion(new URL(url, "http://doble").searchParams) as { ok: true; peticion: import("@/lib/core/datos").PeticionDatos }).peticion;
  const nivel = p.nivel ?? "";
  const items = cuerpo.items ?? [];
  const periodo = cuerpo.periodo ?? null;
  const ubicaciones: UbicacionServida[] = items.map((it, i) => {
    const deClave = /^id:(\d+)$/.exec(it.clave)?.[1];
    return { entidad: it.entidad_id ?? (deClave ? Number(deClave) : 9_000_000 + i), codigo: it.clave, nivel };
  });
  const licencia = cuerpo.licencia ?? null;
  const flags = licencia && !esPermisiva(licencia as never)
    ? { redistribuible: licencia.redistribuible, derivable: licencia.derivable, comercial: licencia.comercial, copyleft: licencia.copyleft, clasificacion: licencia.clasificacion } as never
    : { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" } as const;
  const anio = periodo !== null ? anioDeEtiqueta(periodo) : null;
  const o: Record<number, unknown> = {};
  items.forEach((it, i) => { if (it.procedencia) o[i] = it.procedencia; });
  const enNivel: MedidaEnNivel = {
    estado: items.length > 0 ? "ok" : "sin_dato",
    frecuencia: "anual",
    anioServido: items.length > 0 ? anio : null,
    periodoServido: items.length > 0 ? periodo : null,
    resolucion: cuerpo.resolucion ? { [cuerpo.resolucion.anio]: cuerpo.resolucion as never } : {},
    cobertura: [],
    ...(cuerpo.referencia ? { referencia: cuerpo.referencia as never } : {}),
    hoy: { licencia: licencia as never, periodo },
  };
  return {
    v: 1,
    periodos: items.length > 0 && periodo !== null ? [{ periodo, fecha: `${anio}-01-01`, anio: anio ?? 0, frecuencia: "anual" }] : [],
    ubicaciones,
    series: items.length > 0
      ? [{ medida: 0, serie: null, sourceId: licencia?.fuente ?? "doble", dataset: "doble", nombre: null, vintage: null, unidad: null, licencia: flags, atribucion: null }]
      : [],
    medidas: [{ clave: "ind:doble", pedida: p.medidas[0]!, indicador: p.medidas[0]!.indicador, dimensiones: {}, estado: enNivel.estado, porNivel: { [nivel]: enNivel } }],
    filas: {
      s: items.map(() => 0),
      u: items.map((_x, i) => i),
      p: items.map(() => 0),
      v: items.map((it) => it.valor),
      ...(Object.keys(o).length > 0 ? { o: o as never } : {}),
    },
  };
}

/**
 * Los niveles en que el puente busca una ubicación suelta (`u=`, fase 4, D6b): la ruta vieja no sabía de
 * ellas, así que su fila se busca, por su entidad, en la respuesta del doble a cada uno de estos niveles.
 */
const NIVELES_DE_SUELTAS = ["municipio", "seccion", "provincia", "ccaa", "nacion", "pais", "subregion", "region"];

/**
 * Añade a `r` las filas de las ubicaciones sueltas de la petición (`u=`), cada una servida en SU nivel:
 * la del doble para ese nivel (como la serviría el servidor, D2), con su periodo.
 */
function conSueltas<R extends { status: number; cuerpo: unknown } | null>(
  url: string,
  r: RespuestaDatos,
  responderCon: (url: string) => R,
): RespuestaDatos {
  const p = (leerPeticion(new URL(url, "http://doble").searchParams) as { ok: true; peticion: import("@/lib/core/datos").PeticionDatos }).peticion;
  const sueltas = (p.ubicaciones ?? []).map((u) => Number(/^id:(\d+)$/.exec(u)?.[1])).filter((n) => Number.isFinite(n));
  if (sueltas.length === 0) return r;
  const ubicaciones = [...r.ubicaciones];
  const filas = { s: [...r.filas.s], u: r.filas.s.map((_x, i) => ubicacionDeFila(r.filas, i)), p: [...r.filas.p], v: [...r.filas.v] };
  const periodos = [...r.periodos];
  const porNivel = { ...r.medidas[0]!.porNivel };
  let series = r.series;
  for (const entidad of sueltas) {
    for (const nivel of NIVELES_DE_SUELTAS) {
      if (nivel === p.nivel) continue;
      const vieja = urlViejaDeDatos(url.replace(/([?&])nivel=[^&]*/, `$1nivel=${nivel}`));
      const otra = vieja ? responderCon(vieja) : null;
      const item = otra?.status === 200 ? (otra.cuerpo as CuerpoViejo).items?.find((it) => it.entidad_id === entidad) : undefined;
      if (!item) continue;
      const periodo = (otra!.cuerpo as CuerpoViejo).periodo ?? null;
      if (series.length === 0) series = respuestaDatosDe(url, { items: [item], periodo }).series;
      let ip = periodos.findIndex((x) => x.periodo === periodo);
      if (ip < 0 && periodo !== null) {
        const anio = anioDeEtiqueta(periodo);
        periodos.push({ periodo, fecha: `${anio}-01-01`, anio: anio ?? 0, frecuencia: "anual" });
        ip = periodos.length - 1;
      }
      ubicaciones.push({ entidad, codigo: item.clave, nivel });
      filas.s.push(0);
      filas.u.push(ubicaciones.length - 1);
      filas.p.push(Math.max(ip, 0));
      filas.v.push(item.valor);
      porNivel[nivel] = { estado: "ok", frecuencia: "anual", anioServido: periodo ? anioDeEtiqueta(periodo) : null, periodoServido: periodo, resolucion: {}, cobertura: [] };
      break;
    }
  }
  return { ...r, periodos, ubicaciones, series, medidas: [{ ...r.medidas[0]!, porNivel }], filas: { ...r.filas, ...filas } };
}

/** La pregunta de `/api/indicadores` de UNA medida de una petición, en un periodo y un nivel. */
function urlViejaDeMedida(p: PeticionDatos, m: MedidaPedida, periodo: string, nivel: string): string {
  const q = new URLSearchParams({ indicador: m.indicador, nivel });
  if (m.variante) q.set("variante", JSON.stringify(m.variante));
  if (m.dimensiones) q.set("dim", JSON.stringify(m.dimensiones));
  q.set("periodo", periodo);
  if (m.fuente) q.set("fuente", m.fuente);
  if (m.dataset) q.set("dataset", m.dataset);
  if (p.completar) q.set("completar", "1");
  q.set("entidad", "1");
  return `/api/indicadores?${q.toString()}`;
}

/** Los flags de una licencia de la ruta vieja (permisivos si no la hay). */
function flagsDe(licencia: CuerpoViejo["licencia"]): SerieServida["licencia"] {
  return licencia && !esPermisiva(licencia as never)
    ? { redistribuible: licencia.redistribuible, derivable: licencia.derivable, comercial: licencia.comercial, copyleft: licencia.copyleft, clasificacion: licencia.clasificacion } as never
    : { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" };
}

/**
 * EL RANGO (fase 4, D7: la ventana de una Serie, varias medidas y varios años en una petición): cada medida,
 * cada año del rango, se pregunta al doble como la ruta vieja (`periodo=<año>`) en el nivel pedido y, para
 * cada ubicación suelta (`u=`), en los niveles de `NIVELES_DE_SUELTAS`; lo que contesta con filas entra con
 * el periodo que el doble dice servir. Sin la herencia del corte (`hoy`): en un rango no viaja. `null` si la
 * petición no es un rango.
 */
export function respuestaDeRango<R extends { status: number; cuerpo: unknown } | null>(
  url: string,
  responderCon: (url: string) => R,
): RespuestaDatos | null {
  const u = new URL(url, "http://doble");
  if (u.pathname !== "/api/datos") return null;
  const l = leerPeticion(u.searchParams);
  if (!l.ok || l.peticion.eje.tipo !== "rango") return null;
  const p = l.peticion;
  const eje = p.eje as { tipo: "rango"; desde: number; hasta: number };
  const nivelPedido = p.nivel ?? "";
  const sueltas = (p.ubicaciones ?? []).map((x) => Number(/^id:(\d+)$/.exec(x)?.[1])).filter((n) => Number.isFinite(n));
  const periodos: PeriodoServido[] = [];
  const ubicaciones: UbicacionServida[] = [];
  const series: SerieServida[] = [];
  const medidas: MedidaServida[] = [];
  const filas = { s: [] as number[], u: [] as number[], p: [] as number[], v: [] as number[] };
  const o: Record<number, unknown> = {};
  const posPeriodo = new Map<string, number>();
  const posUbicacion = new Map<string, number>();
  const periodoDe = (etiqueta: string) => {
    let i = posPeriodo.get(etiqueta);
    if (i === undefined) {
      const anio = anioDeEtiqueta(etiqueta) ?? 0;
      periodos.push({ periodo: etiqueta, fecha: `${anio}-01-01`, anio, frecuencia: "anual" });
      posPeriodo.set(etiqueta, (i = periodos.length - 1));
    }
    return i;
  };
  const ubicacionDe = (it: { clave: string; entidad_id?: number }, nivel: string) => {
    const deClave = /^id:(\d+)$/.exec(it.clave)?.[1];
    const k = `${nivel}\u0000${it.entidad_id ?? deClave ?? it.clave}`;
    let i = posUbicacion.get(k);
    if (i === undefined) {
      const entidad = it.entidad_id ?? (deClave ? Number(deClave) : 9_000_000 + posUbicacion.size);
      ubicaciones.push({ entidad, codigo: it.clave, nivel });
      posUbicacion.set(k, (i = ubicaciones.length - 1));
    }
    return i;
  };
  p.medidas.forEach((m, k) => {
    const porNivel: Record<string, MedidaEnNivel> = {};
    const nivelDe = (nivel: string): MedidaEnNivel =>
      (porNivel[nivel] ??= { estado: "sin_dato", frecuencia: "anual", anioServido: null, periodoServido: null, resolucion: {}, cobertura: [] });
    nivelDe(nivelPedido);
    for (let anio = eje.desde; anio <= eje.hasta; anio++) {
      if (anio === 0) continue;
      // Lo que el doble sirve a un nivel ese año; solo si su periodo es de ese año (un rango no cae a otro).
      const deNivel = (nivel: string): CuerpoViejo | null => {
        const r = responderCon(urlViejaDeMedida(p, m, String(anio), nivel));
        if (!r || r.status !== 200) return null;
        const c = r.cuerpo as CuerpoViejo;
        return anioDeEtiqueta(c.periodo ?? String(anio)) === anio ? c : null;
      };
      const anadir = (c: CuerpoViejo, nivel: string, suyas: NonNullable<CuerpoViejo["items"]>) => {
        if (suyas.length === 0) return;
        series.push({ medida: k, serie: null, sourceId: c.licencia?.fuente ?? "doble", dataset: "doble", nombre: null, vintage: null, unidad: null, licencia: flagsDe(c.licencia), atribucion: null });
        const n = nivelDe(nivel);
        n.estado = "ok";
        n.anioServido = Math.max(n.anioServido ?? anio, anio);
        for (const it of suyas) {
          if (it.procedencia) o[filas.s.length] = it.procedencia;
          filas.s.push(series.length - 1);
          filas.u.push(ubicacionDe(it, nivel));
          filas.p.push(periodoDe(c.periodo ?? String(anio)));
          filas.v.push(it.valor);
        }
      };
      const propio = deNivel(nivelPedido);
      if (propio?.resolucion) (nivelDe(nivelPedido).resolucion as Record<number, unknown>)[propio.resolucion.anio] = propio.resolucion;
      if (propio) anadir(propio, nivelPedido, propio.items ?? []);
      // Cada suelta, en el PRIMER otro nivel que la sirve (como `conSueltas`).
      const otros = new Map<string, CuerpoViejo | null>();
      for (const entidad of sueltas) {
        for (const nivel of NIVELES_DE_SUELTAS) {
          if (nivel === nivelPedido) continue;
          if (!otros.has(nivel)) otros.set(nivel, deNivel(nivel));
          const c = otros.get(nivel);
          const item = c?.items?.find((it) => it.entidad_id === entidad);
          if (!c || !item) continue;
          anadir(c, nivel, [item]);
          break;
        }
      }
    }
    const estado = Object.values(porNivel).some((n) => n.estado === "ok") ? "ok" : "sin_dato";
    medidas.push({ clave: `ind:doble${k}`, pedida: m, indicador: m.indicador, dimensiones: {}, estado, porNivel } as never);
  });
  return { v: 1, periodos, ubicaciones, series, medidas, filas: { ...filas, ...(Object.keys(o).length > 0 ? { o: o as never } : {}) } };
}

/** Un doble por URL que sirve también `/api/datos` desde sus respuestas de la ruta vieja (el puente). */
export function conPuenteDatos<R extends { status: number; cuerpo: unknown } | null>(
  responderCon: (url: string) => R,
): (url: string) => R | { status: number; cuerpo: unknown } | null {
  return (url) => {
    const rango = respuestaDeRango(url, responderCon);
    if (rango) return { status: 200, cuerpo: rango };
    const vieja = urlViejaDeDatos(url);
    if (!vieja) return responderCon(url);
    const r = responderCon(vieja);
    if (!r || r.status !== 200) return r;
    return { status: 200, cuerpo: conSueltas(url, respuestaDatosDe(url, r.cuerpo as CuerpoViejo), responderCon) };
  };
}

/**
 * Las URLs pedidas con las de `/api/datos` escritas como la pregunta de `/api/indicadores` que hacía hoy
 * el cliente (`urlViejaDeDatos`, normalizada): para comprobar que se piden LAS MISMAS medidas que antes.
 */
export function traducidas(pedidas: readonly string[]): string[] {
  return pedidas.map((u) => {
    const vieja = urlViejaDeDatos(u);
    if (!vieja) return u;
    // Las ubicaciones sueltas (D6b), que la ruta vieja no tenía: al final, para poder decir cuáles van.
    const sueltas = new URL(u, "http://doble").searchParams.get("u");
    return `${normalizarUrl(vieja)}${sueltas ? `&u=${sueltas}` : ""}`;
  });
}

export interface RedDoble {
  /** Las URLs pedidas, normalizadas, sin repetir y ordenadas. */
  pedidas(): string[];
  /** Las pedidas que el doble no sabía servir (respondió 404), normalizadas y ordenadas. */
  sinDoble(): string[];
  /** Olvida lo pedido (la caché de React Query no: eso es del `QueryClient`). */
  olvidar(): void;
}

/**
 * Sustituye `fetch` por el doble (con `vi.stubGlobal`; deshacer con `vi.unstubAllGlobals()`).
 * `responderCon` permite cambiar la respuesta de una URL concreta (p. ej. para un caso de
 * sensibilidad) sin tocar el doble.
 */
export function instalarRedDoble(
  responderCon: (url: string) => { status: number; cuerpo: unknown } | null = responder,
): RedDoble {
  const pedidas = new Set<string>();
  const sinDoble = new Set<string>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: RequestInfo | URL) => {
      const url = String(entrada instanceof Request ? entrada.url : entrada);
      const normal = normalizarUrl(url);
      pedidas.add(normal);
      const r = conPuenteDatos(responderCon)(url);
      if (!r) sinDoble.add(normal);
      const { status, cuerpo } = r ?? { status: 404, cuerpo: { error: "sin doble" } };
      return new Response(JSON.stringify(cuerpo), {
        status,
        headers: { "content-type": "application/json" },
      });
    }),
  );
  return {
    pedidas: () => [...pedidas].sort(),
    sinDoble: () => [...sinDoble].sort(),
    olvidar: () => {
      pedidas.clear();
      sinDoble.clear();
    },
  };
}

/**
 * Espera a que la red se calme: `qc.isFetching() === 0` en `CALMA` comprobaciones seguidas,
 * con un ciclo de React y de microtareas entre ellas (una respuesta que llega puede hacer
 * que un efecto o una consulta dependiente pida otra cosa en el render siguiente). Sin
 * temporizadores largos: cada paso es un `setTimeout(0)` dentro de `act`. Si no se calma en
 * `maxPasos`, falla en vez de colgar el test.
 *
 * Eran dos comprobaciones; con la máquina cargada (la suite entera en paralelo), una consulta
 * que solo se lanza cuando ha llegado otra (la vista dentro de una división espera a los
 * niveles servidos del país, C2b ronda 1) a veces caía después y el dorado salía sin ella.
 */
const CALMA = 8;

export async function trasCalma(qc: QueryClient, maxPasos = 500): Promise<void> {
  let seguidas = 0;
  for (let i = 0; i < maxPasos; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    seguidas = qc.isFetching() === 0 ? seguidas + 1 : 0;
    if (seguidas >= CALMA) return;
  }
  throw new Error(`la red no se calma tras ${maxPasos} pasos (${qc.isFetching()} consultas en vuelo)`);
}
