/**
 * El catálogo de PIEZAS del topo: lo que asoma enterrado en el estrato profundo
 * (hallazgos), lo que lleva en la cabeza (gorros) y las paletas de estratos.
 *
 * Cada pieza se dibuja en su propia caja local y `svg.ts` la coloca: los hallazgos en
 * 40×40 (origen arriba-izquierda), los gorros en 36×24 con el borde inferior (y = 24)
 * apoyado en la coronilla. Los colores van por CLAVE de `PALETA_TOPO`; una pieza nunca
 * trae un hex.
 *
 * Añadir una pieza es añadir una entrada: `epocas` dice cuándo puede salir, `regiones`
 * dónde (ausente = en cualquier sitio, es la genérica de su época) y `prioridad` desempata
 * entre las que encajan igual (`elegir.ts`). Es deliberadamente ilustrativo, no un atlas:
 * una columna jónica para la antigüedad mediterránea, un arco de herradura para la Iberia
 * medieval, un cable de fibra para hoy.
 */
import type { ClaveColor } from "./paleta";
import type { Epoca } from "./epocas";
import type { Region } from "./regiones";

export interface Trazo {
  d: string;
  relleno?: ClaveColor;
  trazo?: ClaveColor;
  /** Grosor del trazo, en unidades de la caja local. */
  grosor?: number;
}

export interface Pieza {
  id: string;
  epocas: readonly Epoca[];
  /** Ausente: pieza genérica, vale en cualquier región. */
  regiones?: readonly Region[];
  /** Más alto gana a igualdad de encaje. */
  prioridad: number;
  /** Giro en grados alrededor del centro de la caja; un hallazgo yace torcido. */
  giro?: number;
  trazos: readonly Trazo[];
}

/** Las paletas de estratos, de arriba abajo. La última es siempre `topo`: ahí yace la ruina. */
export const ESTRATOS = {
  /** La de la referencia: ocre, teja y tierra oscura. */
  tierra: ["ocre", "teja", "topo"],
  /** La que sustituye al teal de la referencia por un gris oliva. */
  arcilla: ["ocre", "arcilla", "teja", "topo"],
  /** Arena y cuero: desierto, sur. */
  arena: ["arena", "cuero", "teja", "topo"],
} as const satisfies Record<string, readonly ClaveColor[]>;

export type ClaveEstratos = keyof typeof ESTRATOS;

export const ESTRATOS_POR_REGION: Record<Region, ClaveEstratos> = {
  iberia: "tierra",
  mediterraneo: "tierra",
  americas: "tierra",
  mundo: "tierra",
  europa: "arcilla",
  "islas-britanicas": "arcilla",
  oriente: "arcilla",
  africa: "arena",
};

/** Un engranaje centrado en (cx, cy): `dientes` dientes entre los radios exterior e interior. */
function engranaje(cx: number, cy: number, rExt: number, rInt: number, dientes: number): string {
  const paso = (Math.PI * 2) / dientes;
  const partes: string[] = [];
  for (let i = 0; i < dientes; i++) {
    const a = i * paso;
    const puntos: Array<[number, number]> = [
      [rInt, a - paso * 0.3],
      [rExt, a - paso * 0.15],
      [rExt, a + paso * 0.15],
      [rInt, a + paso * 0.3],
    ];
    for (const [r, ang] of puntos) {
      partes.push(`${(cx + r * Math.cos(ang)).toFixed(2)},${(cy + r * Math.sin(ang)).toFixed(2)}`);
    }
  }
  return `M${partes.join(" L")} Z`;
}

export const HALLAZGOS: readonly Pieza[] = [
  // ── Prehistoria ─────────────────────────────────────────────────────────────
  {
    id: "bifaz",
    epocas: ["prehistoria"],
    prioridad: 2,
    giro: 18,
    trazos: [
      { d: "M20,3 C28,10 32,22 28,34 C26,38 14,38 12,34 C8,22 12,10 20,3 Z", relleno: "arena" },
      { d: "M20,8 L16,20 M20,8 L24,20 M14,26 L20,18 L26,26", trazo: "cuero", grosor: 1.3 },
    ],
  },
  {
    id: "vasija-ondas",
    epocas: ["prehistoria", "antiguedad"],
    prioridad: 1,
    giro: -8,
    trazos: [
      {
        d: "M20,3 C16,3 15,6 15,8 C10,11 8,20 10,28 C12,36 16,38 20,38 C24,38 28,36 30,28 C32,20 30,11 25,8 C25,6 24,3 20,3 Z",
        relleno: "hueso",
      },
      { d: "M12,17 C15,14 18,20 21,17 C24,14 27,20 29,17 M11,24 C14,21 17,27 20,24 C23,21 26,27 29,24", trazo: "topo", grosor: 1.6 },
      { d: "M15,8 H25", trazo: "topo", grosor: 1.2 },
    ],
  },
  // ── Antigüedad ──────────────────────────────────────────────────────────────
  {
    id: "columna-jonica",
    epocas: ["antiguedad"],
    regiones: ["mediterraneo", "iberia", "europa"],
    prioridad: 3,
    giro: -14,
    trazos: [
      { d: "M11,10 H29 V38 H11 Z", relleno: "hueso" },
      { d: "M4,4 H36 V9 H4 Z", relleno: "hueso" },
      { d: "M6,6.5 a2.5,2.5 0 1,0 0.01,0 M34,6.5 a2.5,2.5 0 1,0 -0.01,0", trazo: "topo", grosor: 1.2 },
      { d: "M16,13 V36 M20,13 V36 M24,13 V36", trazo: "cuero", grosor: 1.3 },
    ],
  },
  {
    id: "anfora",
    epocas: ["antiguedad"],
    regiones: ["mediterraneo", "iberia", "africa"],
    prioridad: 2,
    giro: 10,
    trazos: [
      {
        d: "M20,3 C15,3 13,6 14,10 C8,13 7,22 11,30 C13,36 16,38 20,38 C24,38 27,36 29,30 C33,22 32,13 26,10 C27,6 25,3 20,3 Z",
        relleno: "teja",
      },
      { d: "M14,11 C9,12 8,20 12,22 M26,11 C31,12 32,20 28,22", trazo: "topo", grosor: 2 },
      { d: "M12,20 L15,17 L18,20 L21,17 L24,20 L27,17 M11,27 H29", trazo: "topo", grosor: 1.3 },
    ],
  },
  {
    id: "tablilla-rota",
    epocas: ["antiguedad"],
    regiones: ["oriente", "mundo", "africa"],
    prioridad: 2,
    giro: 12,
    trazos: [
      { d: "M5,9 L27,5 L29,14 L7,18 Z", relleno: "hueso" },
      { d: "M9,21 L33,16 L35,27 L11,32 Z", relleno: "hueso" },
      { d: "M9,12 L24,9 M13,25 L30,21 M14,29 L26,26", trazo: "cuero", grosor: 1.3 },
    ],
  },
  {
    id: "mosaico",
    epocas: ["antiguedad"],
    regiones: ["iberia", "mediterraneo"],
    prioridad: 1,
    giro: 8,
    trazos: [
      { d: "M6,8 h7 v7 h-7 z M15,8 h7 v7 h-7 z M24,8 h7 v7 h-7 z M6,17 h7 v7 h-7 z M24,17 h7 v7 h-7 z M6,26 h7 v7 h-7 z M15,26 h7 v7 h-7 z", relleno: "hueso" },
      { d: "M15,17 h7 v7 h-7 z", relleno: "teja" },
      { d: "M24,26 h7 v7 h-7 z", relleno: "arena" },
    ],
  },
  // ── Medieval ────────────────────────────────────────────────────────────────
  {
    id: "arco-herradura",
    epocas: ["medieval"],
    regiones: ["iberia", "africa", "mediterraneo"],
    prioridad: 3,
    giro: -10,
    trazos: [
      { d: "M5,38 V18 C5,5 35,5 35,18 V38 H28 V19 C28,12 12,12 12,19 V38 Z", relleno: "hueso" },
      { d: "M8,22 L14,22 M9,14 L15,16 M20,7 V13 M31,14 L25,16 M32,22 L26,22", trazo: "teja", grosor: 2.2 },
    ],
  },
  {
    id: "almena",
    epocas: ["medieval"],
    prioridad: 2,
    giro: 6,
    trazos: [
      { d: "M4,38 V13 H10 V6 H16 V13 H24 V6 H30 V13 H36 V38 Z", relleno: "hueso" },
      { d: "M4,22 H36 M4,30 H36 M14,22 V30 M26,22 V30 M20,13 V22 M20,30 V38", trazo: "cuero", grosor: 1.3 },
    ],
  },
  // ── Moderna ─────────────────────────────────────────────────────────────────
  {
    id: "ancla",
    epocas: ["moderna"],
    regiones: ["iberia", "americas", "islas-britanicas", "mediterraneo"],
    prioridad: 3,
    giro: -16,
    trazos: [
      { d: "M20,9 a3.5,3.5 0 1,0 0.01,0", trazo: "arena", grosor: 2.4 },
      { d: "M20,12 V36 M11,17 H29", trazo: "arena", grosor: 3 },
      { d: "M6,26 C8,34 14,37 20,36 C26,37 32,34 34,26 L30,27 L31,30 C27,32 24,32 20,31 C16,32 13,32 9,30 L10,27 Z", relleno: "arena" },
    ],
  },
  {
    id: "moneda",
    epocas: ["moderna"],
    prioridad: 1,
    giro: 0,
    trazos: [
      { d: "M20,6 a14,14 0 1,0 0.01,0", relleno: "ocre" },
      { d: "M20,10 a10,10 0 1,0 0.01,0", trazo: "teja", grosor: 1.4 },
      { d: "M14,20 H26 M20,14 V26", trazo: "teja", grosor: 2 },
    ],
  },
  // ── Contemporánea ───────────────────────────────────────────────────────────
  {
    id: "rueda-dentada",
    epocas: ["contemporanea"],
    regiones: ["europa", "islas-britanicas", "americas", "iberia"],
    prioridad: 3,
    giro: 12,
    trazos: [
      { d: engranaje(20, 20, 17, 12.5, 10), relleno: "arena" },
      { d: "M20,15 a5,5 0 1,0 0.01,0", relleno: "topo" },
    ],
  },
  {
    id: "rail",
    epocas: ["contemporanea"],
    prioridad: 1,
    giro: -20,
    trazos: [
      { d: "M4,16 H36 M4,26 H36", trazo: "arena", grosor: 2.6 },
      { d: "M9,12 V30 M19,12 V30 M29,12 V30", trazo: "cuero", grosor: 3 },
    ],
  },
  // ── Actual ──────────────────────────────────────────────────────────────────
  {
    id: "cable-fibra",
    epocas: ["actual"],
    prioridad: 2,
    giro: 6,
    trazos: [
      { d: "M3,30 C3,14 16,12 18,22 C20,32 32,32 34,16", trazo: "arena", grosor: 3 },
      { d: "M30,6 H38 V17 H30 Z", relleno: "hueso" },
      { d: "M33,9 V14 M35,9 V14", trazo: "topo", grosor: 1 },
    ],
  },
  {
    id: "chip",
    epocas: ["actual"],
    regiones: ["oriente", "americas", "europa"],
    prioridad: 3,
    giro: -12,
    trazos: [
      { d: "M10,10 H30 V30 H10 Z", relleno: "arena" },
      { d: "M14,10 V5 M20,10 V5 M26,10 V5 M14,30 V35 M20,30 V35 M26,30 V35 M10,14 H5 M10,20 H5 M10,26 H5 M30,14 H35 M30,20 H35 M30,26 H35", trazo: "hueso", grosor: 1.8 },
      { d: "M15,15 H25 V25 H15 Z", relleno: "teja" },
    ],
  },
];

export const GORROS: readonly Pieza[] = [
  {
    id: "casco-romano",
    epocas: ["antiguedad"],
    regiones: ["mediterraneo", "iberia", "europa", "islas-britanicas"],
    prioridad: 3,
    trazos: [
      { d: "M4,24 C4,12 10,6 18,6 C26,6 32,12 32,24 Z", relleno: "cuero" },
      { d: "M11,8 C13,1 23,1 25,8 C21,5 15,5 11,8 Z", relleno: "teja" },
      { d: "M6,19 H30", trazo: "topo", grosor: 1.2 },
    ],
  },
  {
    id: "tocado-faraon",
    epocas: ["antiguedad"],
    regiones: ["africa"],
    prioridad: 3,
    trazos: [
      { d: "M4,24 L8,5 H28 L32,24 Z", relleno: "ocre" },
      { d: "M10,8 L7,24 M14,8 L12,24 M22,8 L24,24 M26,8 L29,24", trazo: "topo", grosor: 1.4 },
    ],
  },
  {
    id: "yelmo",
    epocas: ["medieval"],
    regiones: ["europa", "iberia", "islas-britanicas"],
    prioridad: 3,
    trazos: [
      { d: "M5,24 C5,12 10,5 18,5 C26,5 31,12 31,24 Z", relleno: "arena" },
      { d: "M18,5 V24 M8,16 H28", trazo: "topo", grosor: 1.4 },
    ],
  },
  {
    id: "capucha-monje",
    epocas: ["medieval"],
    prioridad: 1,
    trazos: [
      { d: "M3,24 C3,10 10,4 18,4 C26,4 33,10 33,24 Z", relleno: "cuero" },
      { d: "M9,24 C9,15 13,11 18,11 C23,11 27,15 27,24 Z", relleno: "topo" },
    ],
  },
  {
    id: "chambergo",
    epocas: ["moderna"],
    regiones: ["iberia", "americas", "europa", "mediterraneo"],
    prioridad: 3,
    trazos: [
      { d: "M9,21 C9,9 12,5 18,5 C24,5 27,9 27,21 Z", relleno: "topo" },
      { d: "M1,21 C6,17 30,17 35,21 C30,25 6,25 1,21 Z", relleno: "topo" },
      { d: "M24,12 C28,4 34,2 36,6 C32,7 28,10 25,14 Z", relleno: "teja" },
      { d: "M10,18 H26", trazo: "cuero", grosor: 1.5 },
    ],
  },
  {
    id: "tricornio",
    epocas: ["moderna"],
    prioridad: 1,
    trazos: [
      { d: "M2,21 L10,8 L18,13 L26,8 L34,21 Z", relleno: "topo" },
      { d: "M2,21 H34 V24 H2 Z", relleno: "topo" },
      { d: "M6,19 L12,12 M30,19 L24,12", trazo: "arena", grosor: 1.3 },
    ],
  },
  {
    id: "chistera",
    epocas: ["contemporanea"],
    regiones: ["europa", "islas-britanicas", "americas"],
    prioridad: 3,
    trazos: [
      { d: "M9,21 V4 H27 V21 Z", relleno: "topo" },
      { d: "M2,21 H34 V24 H2 Z", relleno: "topo" },
      { d: "M9,16 H27 V19 H9 Z", relleno: "teja" },
    ],
  },
  {
    id: "boina",
    epocas: ["contemporanea", "actual"],
    regiones: ["iberia"],
    prioridad: 3,
    trazos: [
      { d: "M3,20 C3,9 12,6 18,6 C26,6 33,9 33,20 C25,23 11,23 3,20 Z", relleno: "teja" },
      { d: "M18,6 V3", trazo: "topo", grosor: 1.6 },
    ],
  },
  {
    id: "gorra",
    epocas: ["contemporanea", "actual"],
    regiones: ["americas", "oriente"],
    prioridad: 2,
    trazos: [
      { d: "M6,21 C6,10 11,6 18,6 C25,6 30,10 30,21 Z", relleno: "teja" },
      { d: "M18,21 H36 C34,17 28,16 24,17 Z", relleno: "teja" },
      { d: "M18,6 C14,8 11,13 10,21", trazo: "topo", grosor: 1.1 },
    ],
  },
  {
    id: "casco-obra",
    epocas: ["actual"],
    prioridad: 1,
    trazos: [
      { d: "M7,21 C7,9 12,5 18,5 C24,5 29,9 29,21 Z", relleno: "ocre" },
      { d: "M2,21 H34 V24 H2 Z", relleno: "ocre" },
      { d: "M15,7 V18 M21,7 V18", trazo: "arena", grosor: 1.5 },
    ],
  },
];
