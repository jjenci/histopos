/**
 * Para los dobles de red de los tests (fase 5, P6a2): la respuesta de `/api/datos` con el resultado de
 * una elección (`urlDelResultado`) hecha desde unas filas de `/api/results` (las que ya sirven los
 * dobles), para que la ruta nueva y la vieja lean los MISMOS datos. Cada partido es un valor del eje con
 * su sigla y su color (su id, el orden de primera aparición); cada fila con entidad, sus celdas.
 */
import { leerPeticion, type RespuestaDatos, type SerieServida } from "@/lib/core/datos";
import type { Eleccion } from "@/lib/types";
import entornoTiempo from "@/lib/__tests__/fixtures/tiempoHoy/entorno.json";
import { cuerpoCatalogoDeElecciones } from "./_catalogoDeElecciones";
import { MEDIDA } from "../celdas";
import { EJE } from "../servidor/periodos";
import type { Fila } from "@/lib/core/fila";
import { comoFilaPlana, type ResultadoPlano } from "../tipos";

const MEDIDAS = [
  MEDIDA.votos, MEDIDA.escanos, MEDIDA.escanosEnJuego, MEDIDA.censo, MEDIDA.votantes, MEDIDA.validos, MEDIDA.blancos, MEDIDA.nulos,
] as const;

/** `items`: filas con el bloque en su ranura o en plano (las de `/api/results`). */
export function celdasDeResultados(filasEntrada: readonly Fila[], nivel: string): RespuestaDatos {
  const items = filasEntrada.map((f) => comoFilaPlana(f) as ResultadoPlano);
  const partidos = new Map<string, { id: string; color: string }>();
  for (const it of items) for (const p of it.partidos) if (!partidos.has(p.sigla)) partidos.set(p.sigla, { id: String(partidos.size + 1), color: p.color });
  const series: SerieServida[] = [];
  const serie = (medida: number, partido?: string): number => {
    const i = series.findIndex((s) => s.medida === medida && s.dimensiones?.[EJE.partido] === partido);
    if (i >= 0) return i;
    series.push({
      medida, serie: null, sourceId: "doble", dataset: "doble", nombre: null, vintage: null, unidad: null,
      licencia: { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "manual" },
      atribucion: null, ...(partido !== undefined ? { dimensiones: { [EJE.partido]: partido } } : {}),
    } as SerieServida);
    return series.length - 1;
  };
  const ubicaciones: RespuestaDatos["ubicaciones"][number][] = [];
  const filas = { s: [] as number[], u: [] as number[], p: [] as number[], v: [] as number[] };
  const fila = (s: number, u: number, v: number | null | undefined) => {
    if (v === null || v === undefined) return;
    filas.s.push(s); filas.u.push(u); filas.p.push(0); filas.v.push(v);
  };
  for (const it of items) {
    if (it.entidad_id == null) continue;
    const u = ubicaciones.push({ entidad: it.entidad_id, codigo: it.clave, nivel }) - 1;
    for (const p of it.partidos) {
      const id = partidos.get(p.sigla)!.id;
      fila(serie(0, id), u, p.votos);
      fila(serie(1, id), u, p.escanos);
    }
    fila(serie(2), u, it.escanos_circunscripcion);
    const x = it.participacion;
    if (x) {
      fila(serie(3), u, x.censo);
      fila(serie(4), u, x.votantes);
      fila(serie(5), u, x.validos);
      fila(serie(6), u, x.blancos);
      fila(serie(7), u, x.nulos);
    }
  }
  return {
    v: 1,
    periodos: [{ periodo: "doble", frecuencia: "diaria", fecha: "2000-01-01" }],
    ubicaciones,
    series,
    medidas: MEDIDAS.map((indicador) => ({ clave: `ind:${indicador}`, pedida: { indicador }, indicador, dimensiones: {}, estado: "ok", porNivel: {} })),
    valoresEje: { [EJE.partido]: Object.fromEntries([...partidos].map(([sigla, p]) => [p.id, { etiqueta: sigla, nombre: null, color: p.color }])) },
    filas,
  } as unknown as RespuestaDatos;
}

/**
 * El puente de un doble que servía el resultado en la forma de `/api/results` (fase 5, P11: la ruta se
 * borró): la pregunta de `/api/datos` del resultado de una elección (votos con su jurisdicción, en su
 * fecha) se vuelve la URL de la ruta vieja que pedía hoy el cliente (`/api/results?eleccion=…&nivel=…
 * [&ambito=…][&bbox=…]&entidad=1`; el ámbito solo si no es la raíz de la elección), se pide al doble y su `items`
 * vuelve como celdas (`celdasDeResultados`). Y `/api/catalogo?dominio=electoral` con la lista dada (de él
 * sale la lista de elecciones). `undefined` = no es ninguna de las dos: que responda el doble.
 */
export function puenteResultados(
  u: URL,
  viejo: (url: URL) => unknown,
  lista: readonly Eleccion[] = entornoTiempo.elecciones as unknown as Eleccion[],
): unknown {
  if (u.pathname === "/api/catalogo" && u.searchParams.get("dominio") === "electoral") return cuerpoCatalogoDeElecciones(lista);
  if (u.pathname !== "/api/datos") return undefined;
  const l = leerPeticion(u.searchParams);
  if (!l.ok) return undefined;
  const p = l.peticion;
  const eje = p.eje;
  if (eje.tipo !== "corte") return undefined;
  const votos = p.medidas.find((m) => m.indicador === MEDIDA.votos);
  const fecha = eje.tiempo.instante;
  if (!votos || !fecha) return undefined;
  const jurisdiccion = votos.dimensiones?.jurisdiccion ?? null;
  const e = lista.find((x) => x.fecha === fecha && (x.jurisdiccion_id ?? null) === jurisdiccion);
  if (!e) return undefined;
  const q = new URLSearchParams({ eleccion: e.id, nivel: p.nivel ?? "" });
  if (p.ambito !== e.pais_clave) q.set("ambito", p.ambito);
  if (p.bbox) q.set("bbox", p.bbox.join(","));
  q.set("entidad", "1");
  const r = viejo(new URL(`/api/results?${q.toString()}`, "http://doble")) as { items?: Parameters<typeof celdasDeResultados>[0] } | null;
  return celdasDeResultados(r?.items ?? [], p.nivel ?? "");
}
