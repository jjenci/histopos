// El dorado de las 10 generales (generalización, fase 5, P0): lo que la app sirve HOY de cada elección
// por circunscripciones, leído de las respuestas grabadas contra producción en `fixtures/electoral/`
// (`/api/results?eleccion=<id>&nivel=provincia&entidad=1` y `/api/simulador-baseline?eleccion=<id>&entidad=1`,
// con `scripts/nucleo/grabar-api.mjs --destino electoral`).
//
// `resumenEleccion` es la forma «vieja» contra la que se medirá la ruta nueva (P2: el proveedor
// electoral de `/api/datos`; P6a: el adaptador de celdas): una línea por hecho, sin nada del orden de
// llegada y con los números a 12 cifras significativas. Quien rehaga lo mismo por otro camino escribe
// el mismo resumen a partir de lo suyo y lo compara con `fixtures/electoral/viejo/<id>.tsv`.

import { readFileSync } from "node:fs";
import path from "node:path";
import { celdasDe, claveDeDesglose, claveDePedida, claveDeUbicacion, type MedidaPedida, type RespuestaDatos } from "@/lib/core/datos";

export const DIR_ELECTORAL = path.join(__dirname, "fixtures", "electoral");

/** Las elecciones del dorado: las 10 generales cargadas en el PC (las de `elections.eleccion`). */
export const ELECCIONES_DORADO = [
  "generales-1996-03-03",
  "generales-2000-03-12",
  "generales-2004-03-14",
  "generales-2008-03-09",
  "generales-2011-11-20",
  "generales-2015-12-20",
  "generales-2016-06-26",
  "generales-2019-04-28",
  "generales-2019-11-10",
  "generales-2023-07-23",
] as const;

export interface PartidoGrabado {
  sigla: string;
  color: string;
  votos: number;
  pct: number;
  escanos: number;
}
export interface ParticipacionGrabada {
  censo: number;
  votantes: number;
  validos: number;
  blancos: number;
  nulos: number;
  pct: number;
}
export interface CircunscripcionGrabada {
  id: number;
  entidad_id: number;
  clave: string;
  nombre: string;
  ganador: PartidoGrabado | null;
  partidos: PartidoGrabado[];
  participacion: ParticipacionGrabada | null;
  escanos_circunscripcion: number | null;
}
export interface ResultadosGrabados {
  eleccion: { id: string; escanos_totales: number; regla?: Record<string, unknown> };
  nivel: string;
  items: CircunscripcionGrabada[];
}
export interface BaselineGrabada {
  eleccion: { id: string; escanos_totales: number };
  partidos: { sigla: string; color: string }[];
  circunscripciones: {
    entidad_id: number;
    clave: string;
    nombre: string;
    escanos: number;
    votos_validos: number;
    censo: number | null;
    votantes: number | null;
    blancos: number | null;
    nulos: number | null;
    votos_por_partido: Record<string, number>;
  }[];
}

const leer = <T>(fichero: string): T => JSON.parse(readFileSync(path.join(DIR_ELECTORAL, fichero), "utf8")) as T;

export const resultadosGrabados = (eleccion: string) =>
  leer<ResultadosGrabados>(`results__eleccion=${eleccion}__nivel=provincia__entidad=1.json`);
export const baselineGrabada = (eleccion: string) =>
  leer<BaselineGrabada>(`simulador-baseline__eleccion=${eleccion}__entidad=1.json`);

/** Un número a 12 cifras significativas (`-` si falta): sumar en otro orden no es una diferencia. */
export function cifra(x: number | null | undefined): string {
  if (x == null) return "-";
  return Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(12)));
}

const porTexto = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * El resumen de una elección: su cabecera (escaños de la cámara, suma de magnitudes y de escaños
 * repartidos), una línea por circunscripción (magnitud, escaños repartidos y participación) y una por
 * candidatura con votos o escaños, y el total por sigla.
 */
export function resumenEleccion(r: ResultadosGrabados): string {
  const items = [...r.items].sort((a, b) => porTexto(a.clave, b.clave));
  const magnitud = items.reduce((s, it) => s + (it.escanos_circunscripcion ?? 0), 0);
  const repartidos = items.reduce((s, it) => s + it.partidos.reduce((t, p) => t + p.escanos, 0), 0);
  const out = [
    `# Dorado electoral de ${r.eleccion.id}. NO editar a mano: lo genera lib/__tests__/doradoElectoral.test.ts`,
    "# desde fixtures/electoral/ (grabadas contra producción). Regenerar: vitest run -u lib/__tests__/doradoElectoral.test.ts",
    `eleccion\t${r.eleccion.id}\tescanos_totales=${r.eleccion.escanos_totales}\tmagnitudes=${magnitud}\trepartidos=${repartidos}\tcircunscripciones=${items.length}`,
  ];
  const total = new Map<string, { votos: number; escanos: number }>();
  for (const it of items) {
    const p = it.participacion;
    const escanos = it.partidos.reduce((s, x) => s + x.escanos, 0);
    out.push(
      [
        "circ", it.clave, it.nombre, `entidad=${it.entidad_id}`, `magnitud=${cifra(it.escanos_circunscripcion)}`, `escanos=${escanos}`,
        `ganador=${it.ganador?.sigla ?? "-"}`, `censo=${cifra(p?.censo)}`, `votantes=${cifra(p?.votantes)}`, `validos=${cifra(p?.validos)}`,
        `blancos=${cifra(p?.blancos)}`, `nulos=${cifra(p?.nulos)}`, `participacion=${cifra(p?.pct)}`,
      ].join("\t"),
    );
    const partidos = it.partidos.filter((x) => x.votos > 0 || x.escanos > 0).sort((a, b) => porTexto(a.sigla, b.sigla));
    for (const x of partidos) {
      out.push(`voto\t${it.clave}\t${x.sigla}\tvotos=${cifra(x.votos)}\tescanos=${x.escanos}\tpct=${cifra(x.pct)}`);
      const t = total.get(x.sigla) ?? { votos: 0, escanos: 0 };
      t.votos += x.votos;
      t.escanos += x.escanos;
      total.set(x.sigla, t);
    }
  }
  for (const [sigla, t] of [...total].sort((a, b) => porTexto(a[0], b[0]))) {
    out.push(`total\t${sigla}\tvotos=${cifra(t.votos)}\tescanos=${t.escanos}`);
  }
  return `${out.join("\n")}\n`;
}

// ─── El «nuevo» (fase 5, P2): lo mismo desde `/api/datos` con el proveedor electoral ─────────────

/**
 * Las medidas que trae la petición del dorado nuevo (`scripts/electoral/dorado-nuevo.mjs`): las del
 * bloque de `/api/results`, con los votos, los escaños y el porcentaje abiertos por partido.
 */
export const MEDIDAS_DORADO: readonly MedidaPedida[] = [
  { indicador: "votos", desglose: ["partido"] },
  { indicador: "escanos", desglose: ["partido"] },
  { indicador: "pct_votos", desglose: ["partido"] },
  { indicador: "escanos_en_juego" },
  { indicador: "censo_electoral" },
  { indicador: "votantes" },
  { indicador: "votos_validos" },
  { indicador: "votos_blancos" },
  { indicador: "votos_nulos" },
  { indicador: "participacion" },
];

/** Lo grabado de `/api/datos` de una elección y las siglas de sus partidos (id del eje → sigla). */
export const datosGrabados = (eleccion: string) => leer<RespuestaDatos>(path.join("nuevo", `${eleccion}.json`));
/** La magnitud por comunidad, reconstruida por el núcleo (`completar`). */
export const comunidadesGrabadas = (eleccion: string) => leer<RespuestaDatos>(path.join("nuevo", `${eleccion}.ccaa.json`));
export const siglasGrabadas = () => leer<Record<string, string>>(path.join("nuevo", "partidos.json"));

/**
 * El bloque de `/api/results` rehecho desde las celdas de `/api/datos` (lo que hará el adaptador de
 * P6a): por circunscripción, los votos y escaños de cada partido (su sigla), su porcentaje como
 * fracción redondeada a 6 decimales como hoy (el servido es 0–100), la participación (fracción) y la
 * magnitud; la cámara, la suma de la magnitud de las comunidades que reconstruye el núcleo (el país
 * no se reconstruye desde debajo: herencia `sinReconstruirDesdeDebajoDelPais`). El
 * NOMBRE de cada circunscripción no es una cifra ni lo sirve `/api/datos`: se toma del viejo.
 */
export function resultadosDeDatos(eleccion: string): ResultadosGrabados {
  const r = datosGrabados(eleccion);
  const siglas = siglasGrabadas();
  const nombres = new Map(resultadosGrabados(eleccion).items.map((it) => [it.entidad_id, it.nombre]));
  const celdas = celdasDe(r);
  const fecha = eleccion.slice(-10);
  const unaCelda = (indicador: string, u: string): number | undefined => {
    const c = celdas.get(claveDePedida({ indicador }))?.get(u)?.get(fecha);
    return c?.v as number | undefined;
  };
  /** Por partido: token → partido → valor. */
  const porPartido = (m: MedidaPedida) => {
    const out = new Map<string, Map<string, number>>();
    for (const s of r.series) {
      if (r.medidas[s.medida]!.clave !== claveDePedida(m) || !s.dimensiones) continue;
      for (const [u, porPeriodo] of celdas.get(claveDeDesglose(claveDePedida(m), s.dimensiones)) ?? []) {
        const v = porPeriodo.get(fecha)?.v;
        if (typeof v !== "number") continue;
        const x = out.get(u) ?? new Map<string, number>();
        x.set(s.dimensiones.partido!, v);
        out.set(u, x);
      }
    }
    return out;
  };
  const [votos, escanos, pct] = MEDIDAS_DORADO.slice(0, 3).map(porPartido) as [Map<string, Map<string, number>>, Map<string, Map<string, number>>, Map<string, Map<string, number>>];
  const items: CircunscripcionGrabada[] = r.ubicaciones.filter((u) => u.nivel === "provincia").map((ub) => {
    const u = { ...ub, clave: claveDeUbicacion(ub) };
    const partidos: PartidoGrabado[] = [...(votos.get(u.clave) ?? [])].map(([p, v]) => ({
      sigla: siglas[p] ?? `?${p}`,
      color: "",
      votos: v,
      pct: Math.round(((pct.get(u.clave)?.get(p) ?? 0) / 100) * 1e6) / 1e6,
      escanos: escanos.get(u.clave)?.get(p) ?? 0,
    })).sort((a, b) => b.votos - a.votos || porTexto(a.sigla, b.sigla));
    const censo = unaCelda("censo_electoral", u.clave);
    return {
      id: u.entidad,
      entidad_id: u.entidad,
      clave: u.codigo,
      nombre: nombres.get(u.entidad) ?? "?",
      ganador: partidos[0] ?? null,
      partidos,
      participacion: censo === undefined ? null : {
        censo,
        votantes: unaCelda("votantes", u.clave)!,
        validos: unaCelda("votos_validos", u.clave)!,
        blancos: unaCelda("votos_blancos", u.clave)!,
        nulos: unaCelda("votos_nulos", u.clave)!,
        pct: unaCelda("participacion", u.clave)! / 100,
      },
      escanos_circunscripcion: unaCelda("escanos_en_juego", u.clave) ?? null,
    };
  });
  return {
    eleccion: { id: eleccion, escanos_totales: comunidadesGrabadas(eleccion).filas.v.reduce<number>((a, v) => a + (v as number), 0) },
    nivel: "provincia",
    items,
  };
}
