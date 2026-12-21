// Las VISTAS del comparador de dos builds (generalización, fase 3, § A.4), escritas como dorado en
// `e2e/vistas-comparar.json`, que lee `e2e/comparar.mjs`. Salen de los casos del dorado de URLs
// (`_casosPuntoUnico.ts`): cada caso se fija en el store como allí y se escribe como enlace con el
// mismo serializador que la aplicación (`vistaAParams`). Se suman los enlaces fríos de ese dorado y
// las vistas que solo se ven en el navegador: cinco zooms sobre las provincias de España (la
// navegación por zoom), el Inspector de una unidad (también dentro de una comunidad, S4b), la Tabla,
// el menú «Ver por», las divisiones del mundo (C1; y, de S4a, un nivel de gbOpen de un país grande)
// y los municipios y las secciones (S4c: toda España, la Tabla de una provincia, el Inspector de una
// sección y el zoom hasta la banda de secciones).
//
// Desde C2b las divisiones son niveles SERVIDOS: su nivel es su profundidad («1», «2»…) y cada una se
// nombra por su entidad (`id:N`). Desde C3 también los PAÍSES (España incluida) y las entidades del
// mapa histórico, desde C4 las SUBREGIONES M49 y desde C5a las COMUNIDADES. El lado A es el main de
// antes del paso: un paso que cambia la forma del enlace le da a A la de antes (`urlA`, y `almacenA`
// para el escenario sembrado). Desde C5b el lado A (C5a) ya nombra las comunidades por su clave, como
// los países, las polities y las subregiones: todas las vistas abren el MISMO enlace y el mismo
// escenario en los dos lados. Las que enseñan países, subregiones, comunidades o divisiones se
// comparan por el nombre de cada unidad (`identidad: "nombre"`), que es lo que no cambia. Las de un
// escenario (las reasignaciones no viajan en el enlace) lo siembran en el almacén del navegador
// (`almacen`). Las de una simulación la abren con la interfaz (`pulsar`, `elegir`: las simulaciones no
// viajan ni en el enlace ni en el almacén).
//
// En C6a las PROVINCIAS pasaron a nombrarse por su clave (`id:N`) en B y por su código INE en A (C5b),
// con su forma de antes para A (`urlA`, `almacenA`) y una tabla de equivalencias. Desde C6b el lado A
// (C6a) ya las nombra por su clave: el mismo enlace y el mismo escenario en los dos lados.
//
// C6b (la base provincial al módulo electoral) añade lo electoral que se apoya en ella: el resultado
// de 2016 por provincias y por comunidades, España (el Inspector por defecto y en el mundo) en las tres
// generales, la simulación D'Hondt con barrera de una nueva, la comparación entre dos elecciones, la
// baseline ajustada (un municipio que cambia de provincia), los grupos de provincias y de municipios, el
// Inspector de un municipio y de una sección con el resultado, el Depurador y su versión en inglés.
//
// En C7 los MUNICIPIOS pasan a nombrarse por su clave (`id:N`) en B y por su código INE en A (C6b): las
// vistas cuyo enlace o escenario nombran un municipio llevan su forma de antes (`urlA`, `almacenA`,
// traducidas con la tabla de los municipios), y el comparador traduce los códigos de A con esa tabla
// (`e2e/equivalencias-municipios.json`, código INE → número de la clave, grabada de
// `/api/ubicaciones?ambito=id:281531&nivel=3`). Las secciones siguen con su código (C8).
//
// En C8 las SECCIONES pasan a nombrarse por su clave (`id:N`) en B y por su código INE en A (C7): las
// vistas cuyo enlace o escenario nombran una sección llevan su forma de antes (`urlA`, `almacenA`), y
// el comparador traduce los códigos de A con su tabla (`e2e/equivalencias-secciones.json`: las de las
// provincias de Burgos y Madrid, las de las vistas, y las que rodean Madrid, donde acaba el zoom,
// grabada de la BD del PC). Los municipios, en cambio, ya van por su clave en A (C7): el mismo enlace
// y el mismo escenario en los dos lados. C8 añade las secciones de
// un municipio (sin dato, con un indicador, con el resultado, en el mapa político y en la Tabla), las de
// una provincia, las de una comunidad y las de España (lo que caiga: en A, por municipios), el zoom
// hasta la banda de secciones con el resultado, una sección movida a otro municipio, una fusión de dos,
// un grupo de dos, el Inspector de una, el enlace por la clave de una sección y en inglés.
//
// Desde C10 el lado A (C8) ya nombra las secciones por su clave: todas las vistas abren el mismo enlace y
// el mismo escenario en los dos lados (la tabla de las secciones se queda para traducir lo que se lee).
// C10 (el contorno efectivo por clave) añade sus escenarios al final de los de C8 (`DE_C10`).
//
// Regenerar (a propósito, y revisar el diff):
//   docker run --rm --user 1001:1001 -e HOME=/tmp -v <checkout>:/repo -w /repo/web \
//     node:22-alpine node_modules/.bin/vitest run -u lib/__tests__/vistasComparar.test.ts
// Con `CI=1` no se escribe: un dorado ausente o distinto falla.

import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/lib/store";
import { P, vistaAParams } from "@/lib/vista/urlVista";
import { estadoVistaDe } from "@/lib/vista/useVistaUrl";
import { CASOS, ENLACES_FRIOS, INICIAL, aplicarCaso, type Caso } from "./_casosPuntoUnico";
import { VERSION_LAYOUT } from "@/lib/store/migraciones";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { CLAVE_COMUNIDAD, CLAVE_MUNICIPIO, CLAVE_PAIS, CLAVE_PROVINCIA, CLAVE_SECCION, CLAVE_SUBREGION } from "./_paisesPorClave";

const DORADO = path.join(__dirname, "..", "..", "e2e", "vistas-comparar.json");
/** El código INE de cada municipio → el número de su clave (la tabla del comparador, C7). */
const EQUIV_MUNICIPIOS: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "..", "e2e", "equivalencias-municipios.json"), "utf8"),
);
/** El código INE de cada sección de Burgos, Madrid y las provincias que la rodean → el número de su clave (la tabla del comparador, C8). */
const EQUIV_SECCIONES: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "..", "e2e", "equivalencias-secciones.json"), "utf8"),
);

/** Lo que `comparar.mjs` hace en la vista antes de leerla (espera a que se aquiete tras cada una). */
type Accion =
  /** Teclas sobre el lienzo del mapa (MapLibre: `Equal` acerca, `Minus` aleja, flechas desplazan). */
  | { teclas: string[] }
  /** Abre el menú de una ficha de la cabecera (`data-ficha`). */
  | { abrir: string }
  /** Pulsa un control por su papel y su nombre accesible (exacto), dentro de una región si se dice (C5b). */
  | { pulsar: { nombre: string; rol?: string; en?: { rol: string; nombre: string } } }
  /** Elige una opción (por su valor) de un desplegable por su nombre accesible (C5b). */
  | { elegir: { nombre: string; valor: string } }
  /**
   * El buscador universal (C12c): escribe `texto`, lee lo hallado y, si se dice, elige el resultado de
   * nombre `elegir` (y con `detalle` en su detalle, para dos homónimos).
   */
  | { buscar: { texto: string; elegir?: string; detalle?: string } }
  /**
   * Un control sin nombre accesible (fase 5, P0b): el `n`-ésimo `selector` (CSS), dentro de una región
   * si se dice, con el texto exacto `conTexto` si se dice, y en él `dentro`; con `valor` se elige o se
   * escribe, sin él se pulsa (los deslizadores del swing, el trasvase, los votos de Editar, Pactos).
   */
  | {
      control: {
        selector: string;
        conTexto?: string;
        n?: number;
        dentro?: string;
        valor?: string;
        en?: { rol: string; nombre: string };
      };
    };

interface Vista {
  id: string;
  /** Ruta y consulta, sin origen: la del lado B (y la del A si no lleva `urlA`). */
  url: string;
  /** La del lado A cuando la forma del enlace cambia en el paso (las divisiones, C2b). */
  urlA?: string;
  /** Comparar las unidades por su nombre: su código es lo que cambia (C2b). */
  identidad?: "nombre";
  origen: "dorado de URLs" | "enlace frío" | "navegador";
  acciones?: Accion[];
  /** Otra ventana (la Tabla, alta, para que entren sus 50 filas). */
  ventana?: { width: number; height: number };
  /** El escenario sembrado en el almacén del navegador (`datamaps-layout`, C4): el de B… */
  almacen?: string;
  /** …y el del lado A, con las claves de antes. */
  almacenA?: string;
  /** Leer además el Inspector en pantalla (`e2e/inspectorDom.mjs`, C12b). */
  inspector?: boolean;
  /** Leer además los paneles abiertos: Reparto, Pactos, Series, Escenarios… (`e2e/panelesDom.mjs`, fase 5, P0b). */
  paneles?: boolean;
  /** Leer además el color de cada unidad del mapa (`e2e/mapaDom.mjs`, fase 5, P0b). */
  mapa?: boolean;
}

/** El código de la raíz en A (el de su escalera) → el de B sin prefijo (su clave: fase 3, C9a). */
const EQUIVALENCIAS_RAIZ: Record<string, string> = { ES: CLAVE_PAIS.ESP.slice(CLAVE_PAIS.ESP.indexOf(":") + 1) };

/** La ventana de siempre del e2e (`e2e/lib.mjs`, `VENTANA`). */
const VENTANA = { width: 1440, height: 900 };

/** Las claves de las comunidades de las vistas (`_paisesPorClave.ts`). */
const CLAVES_COMUNIDAD: ReadonlySet<string> = new Set(Object.values(CLAVE_COMUNIDAD));
/** El prefijo con que el mapa nombra una subregión agregada (`aggCode`): lo lleva su `sel=`. */
const AGG_SUBREGION = "AGG:subregion:";
/** El de una comunidad agrupada entre provincias (C5a). */
const AGG_COMUNIDAD = "AGG:ccaa:";
/** Una polity del mapa histórico sin ISO-3, por su entidad (C3). */
const GUAYANA_BRITANICA = "id:282508";

/** ¿Enseña la vista países, subregiones, comunidades o divisiones (los niveles que se nombran por su entidad)? */
const conEntidades = (url: string) => {
  const p = new URL(url, "http://x").searchParams;
  const n = p.get("n") ?? "";
  const comunidad = (c: string | null) => !!c && c.split(",").some((x) => x.includes(CLAVE_COMUNIDAD_PREFIJO) || CLAVES_COMUNIDAD.has(x));
  return (
    n === "pais" ||
    n === "subregion" ||
    n === "ccaa" ||
    /^\d+$/.test(n) ||
    (p.get("a") ?? "").split("/").some((x) => x.startsWith("pais:") || x.startsWith("subregion:") || x.startsWith("ccaa:")) ||
    comunidad(p.get("co")) ||
    comunidad(p.get("sel"))
  );
};
/** Lo que delata a una comunidad por su clave en un `sel=` agrupado. */
const CLAVE_COMUNIDAD_PREFIJO = AGG_COMUNIDAD;

/**
 * Una vista con la identidad por nombre si enseña entidades. Desde C10 el lado A (C8) ya nombra las
 * secciones por su clave, como los municipios desde C7: todas abren el MISMO enlace y el mismo escenario
 * en los dos lados (C8 les daba a A su forma de antes, `urlA` y `almacenA`, con su código INE).
 */
const conLadoA = (v: Vista): Vista => ({
  ...v,
  ...(conEntidades(v.url) ? { identidad: "nombre" as const } : {}),
});

/** El enlace de un caso: su coordenada en el store, escrita como la escribe la aplicación. */
function urlDeCaso(c: Caso): string {
  aplicarCaso(c);
  const p = vistaAParams(estadoVistaDe(useAppStore.getState()));
  // `n=` se omite cuando es el nivel de los enlaces antiguos; una URL vacía abriría el aterrizaje.
  if (!p.has(P.nivel)) p.set(P.nivel, c.nivel);
  return `/?${p.toString()}`;
}

/** Los casos que la URL no sabe expresar (las reasignaciones son del escenario, no del enlace). */
const sinEnlace = (c: Caso) => (c.reasignaciones?.length ?? 0) > 0;

const DATO_POBLACION = "d=ind:poblacion";
const PROVINCIAS = `/?${DATO_POBLACION}&n=provincia`;
const veces = (n: number, tecla: string) => Array.from({ length: n }, () => tecla);
/**
 * La navegación por zoom despliega lo que ve al acabar cada movimiento, y lo que ve depende de lo
 * ya pintado: dos lecturas del MISMO build desplegaban a veces una provincia de borde de más. Tras
 * llegar y aquietarse, un paso a la izquierda y otro a la derecha la recalculan desde el mismo
 * encuadre con todo pintado; el comparador espera a la vista quieta tras cada tecla y relee hasta
 * dos veces la que difiere; y los encuadres se eligen sin provincias en el borde.
 */
const REENCUADRE: Accion = { teclas: ["ArrowLeft", "ArrowRight"] };
const zoom = (teclas: string[]): Accion[] => [{ teclas }, REENCUADRE];

/** Una subregión por su clave (C4): Europa Meridional y Europa Occidental. */
const S039 = CLAVE_SUBREGION["039"];
const S155 = CLAVE_SUBREGION["155"];
/** La Tabla, alta, para que entren sus filas. */
const ALTA = { width: 1440, height: 2400 };

/**
 * El escenario «Portugal a Europa Occidental» en el almacén del navegador (C4): una reasignación de
 * país a subregión. En B, la subregión por su clave; en A, por su M49 (Portugal, por su clave desde C3
 * en los dos).
 */
function portugalA(subregion: string): string {
  return JSON.stringify({
    state: {
      onboardingDismissed: true,
      reasignaciones: [{ id: "c4-prt", hijo: { nivel: "pais", codigo: CLAVE_PAIS.PRT }, padre: { nivel: "subregion", codigo: subregion } }],
      virtuales: [],
    },
    version: VERSION_LAYOUT,
  });
}
// Desde C5a el lado A ya nombra las subregiones por su clave (C4): el mismo escenario en los dos.
const PRT_A_OCCIDENTAL = { almacen: portugalA(S155) };

/** Un escenario en el almacén del navegador: reasignaciones y virtuales. */
const escenario = (reasignaciones: unknown[], virtuales: unknown[] = [], fusiones: unknown[] = []) =>
  JSON.stringify({
    state: { onboardingDismissed: true, reasignaciones, virtuales, ...(fusiones.length > 0 ? { fusiones } : {}) },
    version: VERSION_LAYOUT,
  });
/**
 * La raíz en el escenario (el padre de una comunidad virtual): por su clave, la de España como país (fase
 * 3, C9a: una sola identidad). Desde C10 el lado A (C9a) también: el mismo escenario en los dos lados.
 */
const RAIZ: { nivel: string; codigo: string } = { nivel: "pais", codigo: CLAVE_PAIS.ESP };
/** La raíz como la nombraba un escenario guardado antes de C9a, por el código de su escalera. */
const RAIZ_ANTES_DE_C9A: { nivel: string; codigo: string } = { nivel: "pais", codigo: "ES" };
/** Una comunidad en el escenario, por su clave (desde C5a; en los dos lados desde C5b). */
const ccaa = (ine: keyof typeof CLAVE_COMUNIDAD) => ({ nivel: "ccaa", codigo: CLAVE_COMUNIDAD[ine] });
/** Una provincia en el escenario, por su clave (desde C6a; en A, por su código: `almacenA`). */
const provincia = (ine: keyof typeof CLAVE_PROVINCIA) => ({ nivel: "provincia", codigo: CLAVE_PROVINCIA[ine] });
/** Burgos a La Rioja (C5a): una provincia que cambia de comunidad. */
const BURGOS_A_RIOJA = {
  almacen: escenario([{ id: "c5a-burgos", hijo: provincia("09"), padre: ccaa("17") }]),
};
/** León independiente (C5a): una comunidad virtual de una provincia, colgada de `raiz`. */
const leonIndependiente = (raiz: { nivel: string; codigo: string }) =>
  escenario(
    [{ id: "c5a-leon", hijo: provincia("24"), padre: { nivel: "ccaa", codigo: "VIR:c5a-leon" } }],
    [{ id: "c5a-leon", nivel: "ccaa", label: "León", color: "#7a5195", padre: raiz }],
  );
const LEON_INDEPENDIENTE = { almacen: leonIndependiente(RAIZ) };
/** Un país virtual de tres comunidades (C5a): Cataluña, la Comunitat Valenciana y las Illes Balears. */
const VIRTUAL_DE_COMUNIDADES = {
  almacen: escenario(
    (["09", "10", "04"] as const).map((ine) => ({
      id: `c5a-pc-${ine}`, hijo: ccaa(ine), padre: { nivel: "pais", codigo: "VIR:c5a-pc" },
    })),
    [{ id: "c5a-pc", nivel: "pais", label: "Països Catalans", color: "#ef5675", padre: { nivel: "subregion", codigo: S039 } }],
  ),
};
const CYL = CLAVE_COMUNIDAD["07"];
const RIOJA = CLAVE_COMUNIDAD["17"];

/** Las generales que se comparan por comunidades (C5b): la de defecto y otra, con otro reparto. */
const GENERALES_2023 = "el=generales-2023-07-23";
const GENERALES_2019_11 = "el=generales-2019-11-10";
const RESULTADO = "d=resultado";
const ANDALUCIA = "id:283082";
/**
 * Una simulación abierta con la interfaz (las simulaciones no viajan en el enlace ni en el almacén):
 * la sección Escenarios del raíl, «+ Nueva simulación» (la abre) y otro método de reparto en sus
 * reglas (Sainte-Laguë: cambian los escaños de las provincias, y con ellos los de cada comunidad).
 */
const SIMULACION_SAINTE_LAGUE: Accion[] = [
  { pulsar: { nombre: "Escenarios", en: { rol: "navigation", nombre: "Secciones de análisis" } } },
  { pulsar: { nombre: "+ Nueva simulación" } },
  { elegir: { nombre: "Método", valor: "sainte_lague" } },
];

/**
 * Lo electoral por comunidades (C5b: fuera el camino `Comunidad`; el resultado por comunidades se
 * compone de las provincias por la jerarquía, `agregarEnSusPadres` del módulo electoral): el mapa,
 * la Tabla y el Inspector de unas generales (2023) y de otras (2019-11), una simulación abierta, los
 * tres escenarios de C5a con el resultado (mapa, Tabla e Inspector), una comunidad agrupada entre
 * provincias y España desplegada desde el mundo con el resultado, y en inglés.
 */
const DE_C5B: Vista[] = [
  { id: "C5b · resultado por comunidades, generales 2023", url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa`, origen: "navegador" },
  { id: "C5b · resultado por comunidades, generales 2019-11", url: `/?${RESULTADO}&${GENERALES_2019_11}&n=ccaa`, origen: "navegador" },
  {
    id: "C5b · tabla del resultado por comunidades, generales 2023",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  {
    id: "C5b · tabla del resultado por comunidades, generales 2019-11",
    url: `/?${RESULTADO}&${GENERALES_2019_11}&n=ccaa&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  {
    id: "C5b · inspector de Castilla y León, resultado 2023",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa&sel=${CYL}`,
    origen: "navegador",
  },
  {
    id: "C5b · inspector de Andalucía, resultado 2019-11",
    url: `/?${RESULTADO}&${GENERALES_2019_11}&n=ccaa&sel=${ANDALUCIA}`,
    origen: "navegador",
  },
  {
    id: "C5b · simulación abierta por comunidades (Sainte-Laguë)",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa&sel=${CYL}`,
    origen: "navegador",
    acciones: SIMULACION_SAINTE_LAGUE,
  },
  {
    id: "C5b · simulación abierta por comunidades, 2019-11 (Sainte-Laguë)",
    url: `/?${RESULTADO}&${GENERALES_2019_11}&n=ccaa&sel=${ANDALUCIA}`,
    origen: "navegador",
    acciones: SIMULACION_SAINTE_LAGUE,
  },
  {
    id: "C5b · escenario · Burgos a La Rioja, tabla del resultado por comunidades",
    url: `/?${RESULTADO}&n=ccaa&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
    ...BURGOS_A_RIOJA,
  },
  {
    id: "C5b · escenario · Burgos a La Rioja, inspector de La Rioja con el resultado",
    url: `/?${RESULTADO}&n=ccaa&sel=${RIOJA}`,
    origen: "navegador",
    ...BURGOS_A_RIOJA,
  },
  {
    id: "C5b · escenario · Burgos a La Rioja, simulación abierta por comunidades",
    url: `/?${RESULTADO}&n=ccaa&sel=${RIOJA}`,
    origen: "navegador",
    acciones: SIMULACION_SAINTE_LAGUE,
    ...BURGOS_A_RIOJA,
  },
  { id: "C5b · escenario · León independiente, resultado por comunidades", url: `/?${RESULTADO}&n=ccaa`, origen: "navegador", ...LEON_INDEPENDIENTE },
  {
    id: "C5b · escenario · León independiente, tabla del resultado por comunidades",
    url: `/?${RESULTADO}&n=ccaa&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
    ...LEON_INDEPENDIENTE,
  },
  {
    id: "C5b · escenario · León independiente, inspector con el resultado",
    url: `/?${RESULTADO}&n=ccaa&sel=VIR:c5a-leon`,
    origen: "navegador",
    ...LEON_INDEPENDIENTE,
  },
  {
    id: "C5b · escenario · un país virtual de tres comunidades, resultado por comunidades",
    url: `/?${RESULTADO}&n=ccaa`,
    origen: "navegador",
    ...VIRTUAL_DE_COMUNIDADES,
  },
  {
    id: "C5b · escenario · un país virtual de tres comunidades, tabla del resultado",
    url: `/?${RESULTADO}&n=ccaa&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
    ...VIRTUAL_DE_COMUNIDADES,
  },
  {
    id: "C5b · escenario · un país virtual de tres comunidades, el mundo con el resultado",
    url: `/?${RESULTADO}&n=pais`,
    origen: "navegador",
    ...VIRTUAL_DE_COMUNIDADES,
  },
  {
    id: "C5b · comunidad agrupada entre provincias, resultado",
    url: `/?${RESULTADO}&n=provincia&co=${CYL}&sel=${AGG_COMUNIDAD}${CYL}`,
    origen: "navegador",
  },
  { id: "C5b · España desplegada en sus comunidades, resultado", url: `/?${RESULTADO}&n=pais&ex=${CLAVE_PAIS.ESP}`, origen: "navegador" },
  { id: "C5b · provincias de Castilla y León, resultado", url: `/?${RESULTADO}&n=provincia&a=ccaa:${CYL}`, origen: "navegador" },
  { id: "C5b · en inglés, resultado por comunidades", url: `/en?${RESULTADO}&n=ccaa`, origen: "navegador" },
  { id: "C5b · en inglés, tabla del resultado por comunidades", url: `/en?${RESULTADO}&n=ccaa&panel=tabla`, origen: "navegador", ventana: ALTA },
  { id: "C5b · en inglés, inspector de Castilla y León", url: `/en?${DATO_POBLACION}&n=ccaa&sel=${CYL}`, origen: "navegador" },
  {
    id: "C5b · en inglés, provincias de Castilla y León",
    url: `/en?${DATO_POBLACION}&n=provincia&a=ccaa:${CYL}`,
    origen: "navegador",
  },
];

/**
 * Las provincias por su clave y bajo demanda (C6a): España por provincias con tres datos (el que suma,
 * el ponderado y el completado desde los municipios), el resultado electoral por provincias de dos
 * generales (mapa, Tabla e Inspector de una), una simulación abierta, los cuatro escenarios (Burgos a
 * La Rioja, León independiente, una comunidad virtual de tres provincias y una fusión de dos) por
 * provincias y con el resultado, el drill de Andalucía a sus provincias y en inglés. Las de antes que
 * ya las enseñaban (el aterrizaje, las comunidades, los zooms, la Tabla y el Inspector de Madrid)
 * siguen arriba.
 */
const PIB_PC_EUR = encodeURIComponent(
  JSON.stringify({ conversion: "ninguna", moneda: "EUR", normalizacion: "per_capita", precios: "corrientes" }),
);
const RENTA_PC = encodeURIComponent(JSON.stringify({ normalizacion: "per_capita" }));
const BURGOS = CLAVE_PROVINCIA["09"];
const MADRID = CLAVE_PROVINCIA["28"];
/** Una comunidad virtual de tres provincias de dos comunidades (Burgos, La Rioja y Soria). */
const VIRTUAL_DE_PROVINCIAS = {
  almacen: escenario(
    (["09", "26", "42"] as const).map((ine) => ({
      id: `c6a-ebro-${ine}`, hijo: provincia(ine), padre: { nivel: "ccaa", codigo: "VIR:c6a-ebro" },
    })),
    [{ id: "c6a-ebro", nivel: "ccaa", label: "Alto Ebro", color: "#2f4b7c", padre: RAIZ }],
  ),
};
/** Una fusión de dos provincias (Burgos y Palencia): una ubicación que sustituye a sus miembros. */
const FUSION_DE_PROVINCIAS = {
  almacen: escenario([], [], [
    { id: "c6a-fus", label: "Burgos y Palencia", color: "#d45087", nivel: "provincia", codigos: [BURGOS, CLAVE_PROVINCIA["34"]] },
  ]),
};
const DE_C6A: Vista[] = [
  { id: "C6a · provincias · PIB per cápita en euros (ponderado)", url: `/?d=ind:pib&dm=${PIB_PC_EUR}&n=provincia`, origen: "navegador" },
  { id: "C6a · provincias · renta per cápita (completada)", url: `/?d=ind:renta&dm=${RENTA_PC}&n=provincia`, origen: "navegador" },
  { id: "C6a · provincias · paro registrado", url: "/?d=ind:paro_registrado&n=provincia", origen: "navegador" },
  { id: "C6a · resultado por provincias, generales 2023", url: `/?${RESULTADO}&${GENERALES_2023}&n=provincia`, origen: "navegador" },
  { id: "C6a · resultado por provincias, generales 2019-11", url: `/?${RESULTADO}&${GENERALES_2019_11}&n=provincia`, origen: "navegador" },
  {
    id: "C6a · tabla del resultado por provincias, generales 2023",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=provincia&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  {
    id: "C6a · tabla del resultado por provincias, generales 2019-11",
    url: `/?${RESULTADO}&${GENERALES_2019_11}&n=provincia&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  { id: "C6a · inspector de Burgos, resultado 2023", url: `/?${RESULTADO}&${GENERALES_2023}&n=provincia&sel=${BURGOS}`, origen: "navegador" },
  { id: "C6a · inspector de Madrid, resultado 2019-11", url: `/?${RESULTADO}&${GENERALES_2019_11}&n=provincia&sel=${MADRID}`, origen: "navegador" },
  {
    id: "C6a · simulación abierta por provincias (Sainte-Laguë)",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=provincia&sel=${MADRID}`,
    origen: "navegador",
    acciones: SIMULACION_SAINTE_LAGUE,
  },
  { id: "C6a · tabla de población por provincias", url: `${PROVINCIAS}&panel=tabla`, origen: "navegador", ventana: ALTA },
  // Dos fuentes (el e2e `smoke` 5): Eurostat de principal y el INE de extra, que completa las
  // provincias que Eurostat no publica, con su marca «de INE» en la Tabla.
  {
    id: "C6a · dos fuentes por provincias, tabla",
    url: "/?d=ind:poblacion&n=provincia&t=2021&ds=eurostat_dissemination&fs=d:ine_datos_abiertos&panel=tabla",
    origen: "navegador",
    ventana: ALTA,
  },
  {
    id: "C6a · dos fuentes por comunidades, tabla",
    url: "/?d=ind:poblacion&n=ccaa&t=2021&ds=eurostat_dissemination&fs=d:ine_datos_abiertos&panel=tabla",
    origen: "navegador",
    ventana: ALTA,
  },
  { id: "C6a · inspector de Burgos, población", url: `${PROVINCIAS}&sel=${BURGOS}`, origen: "navegador" },
  { id: "C6a · drill de Andalucía a provincias, población", url: `${PROVINCIAS}&a=ccaa:${ANDALUCIA}`, origen: "navegador" },
  { id: "C6a · drill de Andalucía a provincias, resultado", url: `/?${RESULTADO}&n=provincia&a=ccaa:${ANDALUCIA}`, origen: "navegador" },
  { id: "C6a · en inglés, provincias", url: `/en?${DATO_POBLACION}&n=provincia`, origen: "navegador" },
  { id: "C6a · en inglés, resultado por provincias", url: `/en?${RESULTADO}&n=provincia`, origen: "navegador" },
  { id: "C6a · en inglés, inspector de Burgos", url: `/en?${DATO_POBLACION}&n=provincia&sel=${BURGOS}`, origen: "navegador" },
  { id: "C6a · escenario · Burgos a La Rioja, resultado por provincias", url: `/?${RESULTADO}&n=provincia`, origen: "navegador", ...BURGOS_A_RIOJA },
  {
    id: "C6a · escenario · Burgos a La Rioja, inspector de Burgos",
    url: `${PROVINCIAS}&sel=${BURGOS}`,
    origen: "navegador",
    ...BURGOS_A_RIOJA,
  },
  {
    id: "C6a · escenario · Burgos a La Rioja, tabla por provincias",
    url: `${PROVINCIAS}&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
    ...BURGOS_A_RIOJA,
  },
  { id: "C6a · escenario · León independiente, resultado por provincias", url: `/?${RESULTADO}&n=provincia`, origen: "navegador", ...LEON_INDEPENDIENTE },
  {
    id: "C6a · escenario · León independiente, inspector de León",
    url: `${PROVINCIAS}&sel=${CLAVE_PROVINCIA["24"]}`,
    origen: "navegador",
    ...LEON_INDEPENDIENTE,
  },
  { id: "C6a · escenario · virtual de provincias, por provincias", url: PROVINCIAS, origen: "navegador", ...VIRTUAL_DE_PROVINCIAS },
  { id: "C6a · escenario · virtual de provincias, por comunidades", url: `/?${DATO_POBLACION}&n=ccaa`, origen: "navegador", ...VIRTUAL_DE_PROVINCIAS },
  {
    id: "C6a · escenario · virtual de provincias, resultado por comunidades",
    url: `/?${RESULTADO}&n=ccaa`,
    origen: "navegador",
    ...VIRTUAL_DE_PROVINCIAS,
  },
  {
    id: "C6a · escenario · virtual de provincias, inspector",
    url: `/?${DATO_POBLACION}&n=ccaa&sel=VIR:c6a-ebro`,
    origen: "navegador",
    ...VIRTUAL_DE_PROVINCIAS,
  },
  {
    id: "C6a · escenario · virtual de provincias, tabla por comunidades",
    url: `/?${DATO_POBLACION}&n=ccaa&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
    ...VIRTUAL_DE_PROVINCIAS,
  },
  { id: "C6a · escenario · fusión de dos provincias, por provincias", url: PROVINCIAS, origen: "navegador", ...FUSION_DE_PROVINCIAS },
  { id: "C6a · escenario · fusión de dos provincias, resultado", url: `/?${RESULTADO}&n=provincia`, origen: "navegador", ...FUSION_DE_PROVINCIAS },
  {
    id: "C6a · escenario · fusión de dos provincias, tabla",
    url: `${PROVINCIAS}&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
    ...FUSION_DE_PROVINCIAS,
  },
  {
    id: "C6a · escenario · fusión de dos provincias, inspector",
    url: `${PROVINCIAS}&sel=FUS:c6a-fus`,
    origen: "navegador",
    ...FUSION_DE_PROVINCIAS,
  },
];

/**
 * C6b: lo electoral que se apoya en la base provincial, que pasa al resolvedor del módulo electoral
 * (ver la cabecera).
 */
const GENERALES_2016 = "el=generales-2016-06-26";
/** Una simulación nueva: D'Hondt con la barrera por defecto (3 %). */
const SIMULACION_DHONDT: Accion[] = [
  { pulsar: { nombre: "Escenarios", en: { rol: "navigation", nombre: "Secciones de análisis" } } },
  { pulsar: { nombre: "+ Nueva simulación" } },
];
/** Un grupo de dos ubicaciones, con el teclado del mapa (modo «Ubicaciones»), y la sección Grupos. */
const GRUPO_DE_DOS: Accion[] = [
  { teclas: ["u", "Space", "ArrowRight", "Space", "Escape"] },
  { pulsar: { nombre: "Grupos", en: { rol: "navigation", nombre: "Secciones de análisis" } } },
];
/**
 * Treviño a Álava: un municipio que cambia de provincia (la baseline se ajusta y se re-reparte). Por su
 * clave desde C7 (en A, por su código INE: `almacenA`); su provincia de origen la dice su padre servido.
 */
const municipio = (ine: keyof typeof CLAVE_MUNICIPIO) => ({ nivel: "municipio", codigo: CLAVE_MUNICIPIO[ine] });
const TREVINO_A_ALAVA = {
  almacen: escenario([{ id: "c6b-trevino", hijo: municipio("09109"), padre: provincia("01") }]),
};
const BURGOS_M = CLAVE_MUNICIPIO["09059"];
const MADRID_P = CLAVE_PROVINCIA["28"];
const BURGOS_P = CLAVE_PROVINCIA["09"];
const DE_C6B: Vista[] = [
  { id: "C6b · resultado por provincias, generales 2016", url: `/?${RESULTADO}&${GENERALES_2016}&n=provincia`, origen: "navegador" },
  { id: "C6b · resultado por comunidades, generales 2016", url: `/?${RESULTADO}&${GENERALES_2016}&n=ccaa`, origen: "navegador" },
  {
    id: "C6b · tabla del resultado por comunidades, generales 2016",
    url: `/?${RESULTADO}&${GENERALES_2016}&n=ccaa&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  // España: la raíz por defecto del Inspector (por provincias, sin nada seleccionado) y en el mapa mundial.
  ...([["2023", GENERALES_2023], ["2019-11", GENERALES_2019_11], ["2016", GENERALES_2016]] as const).flatMap(([anio, el]) => [
    { id: `C6b · España en el Inspector, por provincias, resultado ${anio}`, url: `/?${RESULTADO}&${el}&n=provincia`, origen: "navegador" as const },
    {
      id: `C6b · España en el mundo, seleccionada, resultado ${anio}`,
      url: `/?${RESULTADO}&${el}&n=pais&sel=${CLAVE_PAIS.ESP}`,
      origen: "navegador" as const,
    },
  ]),
  // Una simulación nueva (D'Hondt, barrera del 3 %) por provincias, por comunidades y en 2019-11.
  {
    id: "C6b · simulación abierta por provincias (D'Hondt, barrera)",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=provincia&sel=${MADRID_P}`,
    origen: "navegador",
    acciones: SIMULACION_DHONDT,
  },
  {
    id: "C6b · simulación abierta por comunidades (D'Hondt, barrera)",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa&sel=${CYL}`,
    origen: "navegador",
    acciones: SIMULACION_DHONDT,
  },
  {
    id: "C6b · simulación abierta por provincias, 2019-11 (D'Hondt, barrera)",
    url: `/?${RESULTADO}&${GENERALES_2019_11}&n=provincia&sel=${BURGOS_P}`,
    origen: "navegador",
    acciones: SIMULACION_DHONDT,
  },
  // La comparación entre dos elecciones (2023 contra 2019-11), por provincias y por comunidades.
  {
    id: "C6b · comparar 2023 con 2019-11 por provincias (lado a lado)",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=provincia&cmp=t:generales-2019-11-10&cmm=lado_a_lado&sel=${MADRID_P}`,
    origen: "navegador",
  },
  {
    id: "C6b · comparar 2023 con 2019-11 por comunidades (diferencia)",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa&cmp=t:generales-2019-11-10&cmm=delta`,
    origen: "navegador",
  },
  // La baseline ajustada: Treviño a Álava, con el resultado (re-reparto de las dos provincias).
  { id: "C6b · escenario · Treviño a Álava, resultado por provincias", url: `/?${RESULTADO}&n=provincia`, origen: "navegador", ...TREVINO_A_ALAVA },
  {
    id: "C6b · escenario · Treviño a Álava, inspector de Álava",
    url: `/?${RESULTADO}&n=provincia&sel=${CLAVE_PROVINCIA["01"]}`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  {
    id: "C6b · escenario · Treviño a Álava, tabla del resultado por provincias",
    url: `/?${RESULTADO}&n=provincia&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
    ...TREVINO_A_ALAVA,
  },
  { id: "C6b · escenario · Treviño a Álava, resultado por comunidades", url: `/?${RESULTADO}&n=ccaa`, origen: "navegador", ...TREVINO_A_ALAVA },
  // Los grupos (Grupos): dos provincias con el resultado y dos municipios de Burgos con la población.
  { id: "C6b · grupos · dos provincias, resultado", url: `/?${RESULTADO}&n=provincia`, origen: "navegador", acciones: GRUPO_DE_DOS },
  { id: "C6b · grupos · dos provincias, población", url: PROVINCIAS, origen: "navegador", acciones: GRUPO_DE_DOS },
  {
    id: "C6b · grupos · dos municipios de Burgos, población",
    url: `/?${DATO_POBLACION}&n=municipio&a=provincia:${BURGOS_P}`,
    origen: "navegador",
    acciones: GRUPO_DE_DOS,
  },
  {
    id: "C6b · grupos · dos municipios de Burgos, resultado",
    url: `/?${RESULTADO}&n=municipio&a=provincia:${BURGOS_P}`,
    origen: "navegador",
    acciones: GRUPO_DE_DOS,
  },
  // El Inspector de un municipio y de una sección con el resultado, y el ámbito por defecto (Burgos).
  { id: "C6b · municipios de Burgos, resultado (el Inspector: Burgos)", url: `/?${RESULTADO}&n=municipio&a=provincia:${BURGOS_P}`, origen: "navegador" },
  {
    id: "C6b · inspector de un municipio de Burgos, resultado 2023",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=municipio&a=provincia:${BURGOS_P}&sel=${BURGOS_M}`,
    origen: "navegador",
  },
  {
    id: "C6b · inspector de una sección de Burgos, resultado 2023",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=seccion&a=provincia:${BURGOS_P}/municipio:${BURGOS_M}&sel=${CLAVE_SECCION["0905901001"]}`,
    origen: "navegador",
  },
  {
    id: "C6b · inspector de un municipio de Burgos, población",
    url: `/?${DATO_POBLACION}&n=municipio&a=provincia:${BURGOS_P}&sel=${BURGOS_M}`,
    origen: "navegador",
  },
  // El Depurador (la pestaña JSON), con el resultado por provincias y con la población por comunidades.
  { id: "C6b · depurador, resultado por provincias", url: `/?${RESULTADO}&n=provincia`, origen: "navegador", acciones: [{ pulsar: { nombre: "JSON" } }] },
  { id: "C6b · depurador, población por comunidades", url: `/?${DATO_POBLACION}&n=ccaa`, origen: "navegador", acciones: [{ pulsar: { nombre: "JSON" } }] },
  // En inglés: España en el Inspector y en el mundo, y el Inspector de un municipio con el resultado.
  { id: "C6b · en inglés, España en el Inspector, resultado por provincias", url: `/en?${RESULTADO}&n=provincia`, origen: "navegador" },
  { id: "C6b · en inglés, España en el mundo, resultado", url: `/en?${RESULTADO}&n=pais&sel=${CLAVE_PAIS.ESP}`, origen: "navegador" },
  {
    id: "C6b · en inglés, inspector de un municipio de Burgos, resultado",
    url: `/en?${RESULTADO}&n=municipio&a=provincia:${BURGOS_P}&sel=${BURGOS_M}`,
    origen: "navegador",
  },
  // Seleccionar enfoca el Inspector en cualquier nivel: la sección del Inspector abierta tras elegir
  // Grupos (una sección de análisis), por países y por municipios.
  { id: "C6b · inspector de Francia, población", url: `/?${DATO_POBLACION}&n=pais&sel=${CLAVE_PAIS.FRA}`, origen: "navegador" },
];

/**
 * C7: los municipios por su clave, por el cargador genérico, con su dato por entidad. Los de una
 * provincia sin dato, con un dato que suma, con uno ponderado y en el mapa político; los de una
 * comunidad; los de toda España (los 8.132, una sola petición: caben en el tope del servidor) con el
 * resultado; el escenario de Treviño a Álava por municipios (en Álava, en Burgos y en el País Vasco);
 * un grupo de municipios con el resultado; el Inspector de uno seleccionado por su clave; las
 * secciones de un municipio entrando solo por su clave; y en inglés.
 */
const RENTA_PC_M = encodeURIComponent(JSON.stringify({ normalizacion: "per_capita" }));
const ALAVA_P = CLAVE_PROVINCIA["01"];
const PAIS_VASCO = CLAVE_COMUNIDAD["16"];
const MUNICIPIOS_BURGOS = `n=municipio&a=provincia:${CLAVE_PROVINCIA["09"]}`;
const DE_C7: Vista[] = [
  { id: "C7 · municipios de Burgos, sin dato", url: `/?${MUNICIPIOS_BURGOS}`, origen: "navegador" },
  { id: "C7 · municipios de Burgos, renta per cápita (ponderada)", url: `/?d=ind:renta&dm=${RENTA_PC_M}&${MUNICIPIOS_BURGOS}`, origen: "navegador" },
  { id: "C7 · municipios de Burgos, mapa político", url: `/?${MUNICIPIOS_BURGOS}&l=politico`, origen: "navegador" },
  {
    id: "C7 · tabla de la renta por municipios de Burgos",
    url: `/?d=ind:renta&${MUNICIPIOS_BURGOS}&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  { id: "C7 · municipios de Castilla y León, población", url: `/?${DATO_POBLACION}&n=municipio&a=ccaa:${CYL}`, origen: "navegador" },
  { id: "C7 · municipios de España, resultado", url: `/?${RESULTADO}&n=municipio`, origen: "navegador" },
  { id: "C7 · escenario · Treviño a Álava, municipios de Álava", url: `/?${DATO_POBLACION}&n=municipio&a=provincia:${ALAVA_P}`, origen: "navegador", ...TREVINO_A_ALAVA },
  {
    id: "C7 · escenario · Treviño a Álava, resultado por municipios de Álava",
    url: `/?${RESULTADO}&n=municipio&a=provincia:${ALAVA_P}`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  { id: "C7 · escenario · Treviño a Álava, municipios de Burgos", url: `/?${DATO_POBLACION}&${MUNICIPIOS_BURGOS}`, origen: "navegador", ...TREVINO_A_ALAVA },
  {
    id: "C7 · escenario · Treviño a Álava, municipios del País Vasco",
    url: `/?${DATO_POBLACION}&n=municipio&a=ccaa:${PAIS_VASCO}`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  {
    id: "C7 · escenario · Treviño a Álava, inspector de Treviño",
    url: `/?${DATO_POBLACION}&n=municipio&a=provincia:${ALAVA_P}&sel=${CLAVE_MUNICIPIO["09109"]}`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  {
    id: "C7 · escenario · Treviño a Álava, Álava desplegada por provincias",
    url: `/?${DATO_POBLACION}&n=provincia&ex=${ALAVA_P}`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  {
    id: "C7 · provincias con Burgos desplegada en sus municipios",
    url: `/?${DATO_POBLACION}&n=provincia&ex=${CLAVE_PROVINCIA["09"]}`,
    origen: "navegador",
  },
  {
    id: "C7 · grupos · dos municipios de Burgos, renta",
    url: `/?d=ind:renta&${MUNICIPIOS_BURGOS}`,
    origen: "navegador",
    acciones: GRUPO_DE_DOS,
  },
  { id: "C7 · inspector de Madrid (municipio), población", url: `/?${DATO_POBLACION}&n=municipio&a=provincia:${MADRID_P}&sel=${CLAVE_MUNICIPIO["28079"]}`, origen: "navegador" },
  {
    id: "C7 · secciones de Burgos (municipio) con sus fronteras superiores",
    url: `/?d=ind:renta&n=seccion&a=provincia:${BURGOS_P}/municipio:${BURGOS_M}`,
    origen: "navegador",
  },
  // El enlace por la clave de un municipio (sin provincia: la dice su padre servido). Desde C8 el lado
  // A (C7) lo abre igual: el mismo enlace en los dos lados.
  {
    id: "C7 · enlace · un municipio por su clave, sus secciones",
    url: `/?d=ind:renta&n=seccion&a=${BURGOS_M}`,
    origen: "navegador",
  },
  { id: "C7 · en inglés, municipios de Burgos", url: `/en?${DATO_POBLACION}&${MUNICIPIOS_BURGOS}`, origen: "navegador" },
  { id: "C7 · en inglés, municipios de Burgos, resultado", url: `/en?${RESULTADO}&${MUNICIPIOS_BURGOS}`, origen: "navegador" },
];

/**
 * C8: las secciones por su clave, por el cargador genérico, con su dato y su resultado por entidad; qué
 * ámbito las acota lo decide el tope del servidor (una comunidad entera cabe; España, por padres).
 */
const SECCIONES_BURGOS = `n=seccion&a=provincia:${BURGOS_P}/municipio:${BURGOS_M}`;
/** Una sección en el escenario, por su clave (en A, por su código INE: `almacenA`). */
const seccion = (ine: keyof typeof CLAVE_SECCION) => ({ nivel: "seccion", codigo: CLAVE_SECCION[ine] });
/** Una sección de Burgos (la 01·001) a Abajas: una sección que cambia de municipio. */
const SECCION_A_ABAJAS = {
  almacen: escenario([{ id: "c8-sec", hijo: seccion("0905901001"), padre: municipio("09001") }]),
};
/** Una fusión de dos secciones de Burgos (la 01·001 y la 01·002). */
const FUSION_DE_SECCIONES = {
  almacen: escenario([], [], [
    { id: "c8-fus", label: "Centro de Burgos", color: "#d45087", nivel: "seccion", codigos: [CLAVE_SECCION["0905901001"], CLAVE_SECCION["0905901002"]] },
  ]),
};
const DE_C8: Vista[] = [
  { id: "C8 · secciones de Burgos (municipio), sin dato", url: `/?${SECCIONES_BURGOS}`, origen: "navegador" },
  { id: "C8 · secciones de Burgos (municipio), población", url: `/?${DATO_POBLACION}&${SECCIONES_BURGOS}`, origen: "navegador" },
  { id: "C8 · secciones de Burgos (municipio), resultado 2023", url: `/?${RESULTADO}&${GENERALES_2023}&${SECCIONES_BURGOS}`, origen: "navegador" },
  { id: "C8 · secciones de Burgos (municipio), mapa político", url: `/?${SECCIONES_BURGOS}&l=politico`, origen: "navegador" },
  {
    id: "C8 · tabla de la renta por secciones de Burgos (municipio)",
    url: `/?d=ind:renta&${SECCIONES_BURGOS}&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  {
    id: "C8 · secciones de Madrid (municipio), resultado",
    url: `/?${RESULTADO}&n=seccion&a=provincia:${MADRID_P}/municipio:${CLAVE_MUNICIPIO["28079"]}`,
    origen: "navegador",
  },
  { id: "C8 · secciones de la provincia de Burgos, población", url: `/?${DATO_POBLACION}&n=seccion&a=provincia:${BURGOS_P}`, origen: "navegador" },
  { id: "C8 · secciones de la provincia de Madrid, resultado", url: `/?${RESULTADO}&n=seccion&a=provincia:${MADRID_P}`, origen: "navegador" },
  // Lo que caiga: en A, por municipios (no se servían); en B, las de La Rioja enteras y las de España
  // por comunidades (el tope del servidor).
  { id: "C8 · secciones de La Rioja (comunidad), población", url: `/?${DATO_POBLACION}&n=seccion&a=ccaa:${RIOJA}`, origen: "navegador" },
  { id: "C8 · secciones de España, población", url: `/?${DATO_POBLACION}&n=seccion`, origen: "navegador" },
  {
    id: "C8 · zoom 6 · provincias de España hasta las secciones de Madrid, resultado",
    url: `/?${RESULTADO}&n=provincia`,
    origen: "navegador",
    acciones: zoom(["Equal", ...veces(3, "ArrowRight"), ...veces(5, "ArrowUp"), ...veces(5, "Equal")]),
  },
  { id: "C8 · escenario · una sección de Burgos a Abajas, secciones de Burgos (resultado)", url: `/?${RESULTADO}&${SECCIONES_BURGOS}`, origen: "navegador", ...SECCION_A_ABAJAS },
  {
    id: "C8 · escenario · una sección de Burgos a Abajas, secciones de Abajas (población)",
    url: `/?${DATO_POBLACION}&n=seccion&a=provincia:${BURGOS_P}/municipio:${CLAVE_MUNICIPIO["09001"]}`,
    origen: "navegador",
    ...SECCION_A_ABAJAS,
  },
  { id: "C8 · escenario · una sección de Burgos a Abajas, municipios de Burgos (resultado)", url: `/?${RESULTADO}&${MUNICIPIOS_BURGOS}`, origen: "navegador", ...SECCION_A_ABAJAS },
  { id: "C8 · escenario · fusión de dos secciones de Burgos, población", url: `/?${DATO_POBLACION}&${SECCIONES_BURGOS}`, origen: "navegador", ...FUSION_DE_SECCIONES },
  { id: "C8 · escenario · fusión de dos secciones de Burgos, resultado", url: `/?${RESULTADO}&${SECCIONES_BURGOS}`, origen: "navegador", ...FUSION_DE_SECCIONES },
  { id: "C8 · grupos · dos secciones de Burgos, resultado", url: `/?${RESULTADO}&${SECCIONES_BURGOS}`, origen: "navegador", acciones: GRUPO_DE_DOS },
  { id: "C8 · grupos · dos secciones de Burgos, población", url: `/?${DATO_POBLACION}&${SECCIONES_BURGOS}`, origen: "navegador", acciones: GRUPO_DE_DOS },
  {
    id: "C8 · inspector de una sección de Burgos, población",
    url: `/?${DATO_POBLACION}&${SECCIONES_BURGOS}&sel=${CLAVE_SECCION["0905901001"]}`,
    origen: "navegador",
  },
  // El enlace por la clave de una sección (a su propio nivel): se abre dentro de su municipio,
  // seleccionada (en los dos lados desde C10: A es C8).
  {
    id: "C8 · enlace · una sección por su clave",
    url: `/?d=ind:renta&n=seccion&a=${CLAVE_SECCION["0905901001"]}`,
    origen: "navegador",
  },
  { id: "C8 · en inglés, secciones de Burgos, población", url: `/en?${DATO_POBLACION}&${SECCIONES_BURGOS}`, origen: "navegador" },
  { id: "C8 · en inglés, secciones de Burgos, resultado", url: `/en?${RESULTADO}&${SECCIONES_BURGOS}`, origen: "navegador" },
];

// C10 (el contorno efectivo por clave): el cliente pide el contorno de toda unidad que un escenario
// cambia por la forma general de `/api/geom/efectiva`. Además de las vistas de escenario de antes: una
// región de Francia que pasa a otro país (Portugal, en otra subregión: Francia, Portugal y las dos
// subregiones cambian) y a España (la raíz con una pieza del mapa del mundo), el mismo escenario con
// otra cartografía (`fr=`) y en una fecha histórica, una fusión de dos municipios y en inglés.
/** Bretaña (una región de Francia, nivel servido 1) a otro país; su origen, el que guarda el diálogo. */
const BRETANA = { nivel: "1", codigo: "id:564216" };
const bretanaA = (destino: string) => ({
  almacen: escenario([
    { id: "c10-bre", hijo: BRETANA, padre: { nivel: "pais", codigo: destino }, origen: { nivel: "pais", codigo: CLAVE_PAIS.FRA } },
  ]),
});
const BRETANA_A_PORTUGAL = bretanaA(CLAVE_PAIS.PRT);
const BRETANA_A_ESPANA = bretanaA(CLAVE_PAIS.ESP);
/** Una fusión de dos municipios de Burgos (Burgos y Abajas). */
const FUSION_DE_MUNICIPIOS = {
  almacen: escenario([], [], [
    { id: "c10-fus", label: "Burgos y Abajas", color: "#d45087", nivel: "municipio", codigos: [CLAVE_MUNICIPIO["09059"], CLAVE_MUNICIPIO["09001"]] },
  ]),
};
const NATURAL_EARTH = "fr=natural_earth";
const OHM_1900 = "fr=openhistoricalmap&as=1900";
const DE_C10: Vista[] = [
  { id: "C10 · escenario · Bretaña a Portugal, el mundo", url: `/?${DATO_POBLACION}&n=pais`, origen: "navegador", ...BRETANA_A_PORTUGAL },
  { id: "C10 · escenario · Bretaña a Portugal, por subregiones", url: `/?${DATO_POBLACION}&n=subregion`, origen: "navegador", ...BRETANA_A_PORTUGAL },
  {
    id: "C10 · escenario · Bretaña a Portugal, regiones de Francia",
    url: `/?n=1&a=pais:${CLAVE_PAIS.FRA}`,
    origen: "navegador",
    ...BRETANA_A_PORTUGAL,
  },
  {
    id: "C10 · escenario · Bretaña a Portugal, el mundo con Natural Earth",
    url: `/?${DATO_POBLACION}&n=pais&${NATURAL_EARTH}`,
    origen: "navegador",
    ...BRETANA_A_PORTUGAL,
  },
  { id: "C10 · escenario · Bretaña a España, el mundo", url: `/?${DATO_POBLACION}&n=pais`, origen: "navegador", ...BRETANA_A_ESPANA },
  { id: "C10 · escenario · Burgos a La Rioja, comunidades con Natural Earth", url: `/?${DATO_POBLACION}&n=ccaa&${NATURAL_EARTH}`, origen: "navegador", ...BURGOS_A_RIOJA },
  { id: "C10 · escenario · Burgos a La Rioja, comunidades en 1900", url: `/?${DATO_POBLACION}&n=ccaa&${OHM_1900}`, origen: "navegador", ...BURGOS_A_RIOJA },
  {
    id: "C10 · escenario · Portugal a Europa Occidental, por subregiones con Natural Earth",
    url: `/?${DATO_POBLACION}&n=subregion&${NATURAL_EARTH}`,
    origen: "navegador",
    ...PRT_A_OCCIDENTAL,
  },
  { id: "C10 · escenario · Portugal a Europa Occidental, el mundo en 1900", url: `/?n=pais&${OHM_1900}`, origen: "navegador", ...PRT_A_OCCIDENTAL },
  {
    id: "C10 · escenario · un país virtual de tres comunidades, el mundo con Natural Earth",
    url: `/?${DATO_POBLACION}&n=pais&${NATURAL_EARTH}`,
    origen: "navegador",
    ...VIRTUAL_DE_COMUNIDADES,
  },
  { id: "C10 · escenario · fusión de dos municipios de Burgos, población", url: `/?${DATO_POBLACION}&${MUNICIPIOS_BURGOS}`, origen: "navegador", ...FUSION_DE_MUNICIPIOS },
  { id: "C10 · escenario · fusión de dos municipios de Burgos, resultado", url: `/?${RESULTADO}&${MUNICIPIOS_BURGOS}`, origen: "navegador", ...FUSION_DE_MUNICIPIOS },
  { id: "C10 · escenario · en inglés, un país virtual de tres comunidades, el mundo", url: `/en?${DATO_POBLACION}&n=pais`, origen: "navegador", ...VIRTUAL_DE_COMUNIDADES },
  { id: "C10 · escenario · en inglés, Treviño a Álava, provincias", url: `/en?${DATO_POBLACION}&n=provincia`, origen: "navegador", ...TREVINO_A_ALAVA },
  { id: "C10 · escenario · en inglés, Bretaña a Portugal, el mundo", url: `/en?${DATO_POBLACION}&n=pais`, origen: "navegador", ...BRETANA_A_PORTUGAL },
];

/**
 * La nación es el país España (fase 3, C9a): España entera como una sola unidad (`n=nacion`) sin dato,
 * en el mapa político, con un indicador de nivel nacional y con el resultado, su Tabla y su Inspector
 * (desde C10, por su clave en los dos lados); España seleccionada y desplegada en el
 * mundo por el mismo camino que Francia (también con Natural Earth, junto a Francia y con la Tabla); las
 * Series con el total; un escenario con Treviño en Álava mirando la cifra de España (en la nación y en el
 * Inspector por comunidades); y en inglés.
 */
const NACION = "n=nacion";
/**
 * El distrito único con una edición: una simulación nueva, la pestaña Editar sin selección (la raíz
 * entera, con su reparto de distrito único) y el primer partido a cero en ella. La edición va con la
 * clave de la raíz desde C9a (antes, con `ES`): la cifra y el reparto, los mismos.
 */
const DISTRITO_UNICO_CON_EDICION: Accion[] = [
  ...SIMULACION_DHONDT,
  { pulsar: { nombre: "Editar", en: { rol: "group", nombre: "Ubicación" } } },
  { pulsar: { nombre: "×", en: { rol: "complementary", nombre: "Panel de datos" } } },
];
const ESPANA = CLAVE_PAIS.ESP;
const FRANCIA = CLAVE_PAIS.FRA;
const DE_C9A: Vista[] = [
  { id: "C9a · la nación, sin dato", url: `/?${NACION}`, origen: "navegador" },
  { id: "C9a · la nación, mapa político", url: `/?${NACION}&l=politico`, origen: "navegador" },
  { id: "C9a · la nación, población", url: `/?${DATO_POBLACION}&${NACION}`, origen: "navegador" },
  // Un indicador que solo se publica a nivel nacional (el paro de la EPA: el nacional, por su entidad).
  { id: "C9a · la nación, tasa de paro de la EPA", url: `/?d=ind:epa_tasa_paro&${NACION}`, origen: "navegador" },
  { id: "C9a · la nación, IPC", url: `/?d=ind:ipc&${NACION}`, origen: "navegador" },
  { id: "C9a · la nación, resultado 2023", url: `/?${RESULTADO}&${GENERALES_2023}&${NACION}`, origen: "navegador" },
  { id: "C9a · la nación, resultado 2019-11", url: `/?${RESULTADO}&${GENERALES_2019_11}&${NACION}`, origen: "navegador" },
  {
    id: "C9a · tabla de la nación, población",
    url: `/?${DATO_POBLACION}&${NACION}&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  {
    id: "C9a · tabla de la nación, resultado",
    url: `/?${RESULTADO}&${GENERALES_2023}&${NACION}&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  {
    id: "C9a · inspector de la nación, población",
    url: `/?${DATO_POBLACION}&${NACION}&sel=${ESPANA}`,
    origen: "navegador",
  },
  { id: "C9a · series de la nación, población", url: `/?${DATO_POBLACION}&${NACION}&panel=series`, origen: "navegador" },
  { id: "C9a · series del total por comunidades, población", url: `/?${DATO_POBLACION}&n=ccaa&panel=series`, origen: "navegador" },
  { id: "C9a · España seleccionada en el mundo, sin dato", url: `/?n=pais&sel=${ESPANA}`, origen: "navegador" },
  { id: "C9a · España desplegada en el mundo, sin dato", url: `/?n=pais&ex=${ESPANA}`, origen: "navegador" },
  { id: "C9a · España desplegada en el mundo, mapa político", url: `/?n=pais&ex=${ESPANA}&l=politico`, origen: "navegador" },
  {
    id: "C9a · España desplegada en el mundo de Natural Earth, población",
    url: `/?${DATO_POBLACION}&n=pais&fr=natural_earth&ex=${ESPANA}`,
    origen: "navegador",
  },
  { id: "C9a · España y Francia desplegadas, población", url: `/?${DATO_POBLACION}&n=pais&ex=${ESPANA},${FRANCIA}`, origen: "navegador" },
  {
    id: "C9a · tabla del mundo con España desplegada, resultado",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=pais&ex=${ESPANA}&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
  },
  {
    id: "C9a · una comunidad de España desplegada en el mundo, inspector",
    url: `/?${DATO_POBLACION}&n=pais&ex=${ESPANA}&sel=${CYL}`,
    origen: "navegador",
  },
  {
    id: "C9a · distrito único con una edición, por comunidades",
    url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa`,
    origen: "navegador",
    acciones: DISTRITO_UNICO_CON_EDICION,
  },
  {
    id: "C9a · distrito único con una edición, la nación",
    url: `/?${RESULTADO}&${GENERALES_2023}&${NACION}`,
    origen: "navegador",
    acciones: DISTRITO_UNICO_CON_EDICION,
  },
  { id: "C9a · escenario · Treviño a Álava, la nación, resultado", url: `/?${RESULTADO}&${NACION}`, origen: "navegador", ...TREVINO_A_ALAVA },
  { id: "C9a · escenario · Treviño a Álava, la nación, población", url: `/?${DATO_POBLACION}&${NACION}`, origen: "navegador", ...TREVINO_A_ALAVA },
  {
    id: "C9a · escenario · Treviño a Álava, España en el Inspector por comunidades, resultado",
    url: `/?${RESULTADO}&n=ccaa`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  { id: "C9a · escenario · León independiente, la nación, resultado", url: `/?${RESULTADO}&${NACION}`, origen: "navegador", ...LEON_INDEPENDIENTE },
  // Un escenario guardado ANTES de C9a, con la virtual colgada de `ES` (el código de la raíz de
  // entonces), abierto en los dos lados: no se migra y se ignora sin romperse (la virtual cuelga de un
  // país que no existe: León se queda en su comunidad). Desde C10, en A (C9a) igual que en B.
  {
    id: "C9a · escenario guardado antes de C9a · León colgado de ES, por comunidades, resultado",
    url: `/?${RESULTADO}&n=ccaa`,
    origen: "navegador",
    almacen: leonIndependiente(RAIZ_ANTES_DE_C9A),
  },
  { id: "C9a · escenario · un país virtual de tres comunidades, la nación, población", url: `/?${DATO_POBLACION}&${NACION}`, origen: "navegador", ...VIRTUAL_DE_COMUNIDADES },
  { id: "C9a · en inglés, la nación, población", url: `/en?${DATO_POBLACION}&${NACION}`, origen: "navegador" },
  { id: "C9a · en inglés, la nación, resultado", url: `/en?${RESULTADO}&${NACION}`, origen: "navegador" },
  { id: "C9a · en inglés, España desplegada en el mundo", url: `/en?${DATO_POBLACION}&n=pais&ex=${ESPANA}`, origen: "navegador" },
];

/**
 * Ámbito, menú y fichas por la jerarquía servida (fase 3, C12a): la ficha «Ámbito» abierta en el mundo,
 * en cada nivel de España y en Francia (`editor`: sus peldaños, lo elegido y sus unidades); el menú
 * contextual de una ubicación de cada clase, abierto con el teclado (`u` entra en el modo «Ubicaciones»
 * en la más cercana al centro y `Mayús+F10` lo abre; `menuUbicacion`); el escenario de Treviño en Álava
 * (el nombre de su ámbito, el Inspector y el enlace por la clave del municipio); el eje «otra ubicación»
 * de la comparación en España y en Francia, y una comparación hecha; y en inglés. El editor, el menú y la
 * comparación se leen del DOM en los dos lados (`e2e/fichasDom.mjs`).
 */
const ABRIR_AMBITO: Accion[] = [{ abrir: "ambito" }];
const MENU: Accion[] = [{ teclas: ["u", "Shift+F10"] }];
// La ficha «Comparar» se pulsa por su nombre accesible (sin comparación, su valor es «—»): la de antes de
// C12a no lleva `data-ficha`, y el lado A tiene que poder abrirla igual.
const OTRA_UBICACION: Accion[] = [
  { pulsar: { nombre: "Comparar: —. Pulsa para cambiarlo" } },
  { elegir: { nombre: "Eje de comparación", valor: "ubicacion" } },
];
const TREVINO = CLAVE_MUNICIPIO["09109"];
const EN_REGIONES_FRANCIA = `n=1&a=pais:${FRANCIA}`;
const DE_C12A: Vista[] = [
  { id: "C12a · ámbito · el mundo", url: "/?n=pais", origen: "navegador", acciones: ABRIR_AMBITO },
  { id: "C12a · ámbito · comunidades de España", url: "/?n=ccaa", origen: "navegador", acciones: ABRIR_AMBITO, identidad: "nombre" },
  { id: "C12a · ámbito · provincias de España", url: PROVINCIAS, origen: "navegador", acciones: ABRIR_AMBITO },
  {
    id: "C12a · ámbito · provincias de Castilla y León",
    url: `${PROVINCIAS}&a=ccaa:${CYL}`,
    origen: "navegador",
    acciones: ABRIR_AMBITO,
    identidad: "nombre",
  },
  { id: "C12a · ámbito · municipios de Burgos", url: `/?${DATO_POBLACION}&${MUNICIPIOS_BURGOS}`, origen: "navegador", acciones: ABRIR_AMBITO },
  { id: "C12a · ámbito · secciones de Burgos", url: `/?${DATO_POBLACION}&${SECCIONES_BURGOS}`, origen: "navegador", acciones: ABRIR_AMBITO },
  { id: "C12a · ámbito · la nación", url: `/?${DATO_POBLACION}&${NACION}`, origen: "navegador", acciones: ABRIR_AMBITO },
  { id: "C12a · ámbito · regiones de Francia", url: `/?${DATO_POBLACION}&${EN_REGIONES_FRANCIA}`, origen: "navegador", acciones: ABRIR_AMBITO },
  {
    id: "C12a · ámbito · departamentos de Bretaña",
    url: `/?${DATO_POBLACION}&n=2&a=pais:${FRANCIA}/1:id:564216`,
    origen: "navegador",
    acciones: ABRIR_AMBITO,
  },
  // El mapa de 1900 con España: los peldaños que esa cartografía tiene ese año (los países de entonces), sin
  // las comunidades de hoy; elegir España la selecciona, no entra en ella (la regla del «ver …» de C12b).
  {
    id: "C12a · ámbito · OHM 1900 con España seleccionada",
    url: `/?${DATO_POBLACION}&n=pais&fr=openhistoricalmap&as=1900&sel=${CLAVE_PAIS.ESP}`,
    origen: "navegador",
    acciones: ABRIR_AMBITO,
  },
  // Ronda 1: la ficha abierta en las demás vistas históricas (las de C9c): por comunidades y por
  // provincias en 1900, Francia en el drill en 1900, el mundo en 1800 y Cliopatria 1500 con España.
  { id: "C12a · ámbito · OHM 1900 por comunidades", url: `/?${DATO_POBLACION}&n=ccaa&fr=openhistoricalmap&as=1900`, origen: "navegador", acciones: ABRIR_AMBITO },
  { id: "C12a · ámbito · OHM 1900 por provincias", url: `/?${DATO_POBLACION}&n=provincia&fr=openhistoricalmap&as=1900`, origen: "navegador", acciones: ABRIR_AMBITO },
  {
    id: "C12a · ámbito · OHM 1900 con Francia en el drill",
    url: `/?${DATO_POBLACION}&n=pais&fr=openhistoricalmap&as=1900&a=pais:${CLAVE_PAIS.FRA}`,
    origen: "navegador",
    acciones: ABRIR_AMBITO,
  },
  { id: "C12a · ámbito · OHM 1800, el mundo", url: "/?n=pais&fr=openhistoricalmap&as=1800", origen: "navegador", acciones: ABRIR_AMBITO },
  {
    id: "C12a · ámbito · Cliopatria 1500 con España seleccionada",
    url: `/?${DATO_POBLACION}&n=pais&fr=cliopatria&as=1500&sel=${ESPANA}`,
    origen: "navegador",
    acciones: ABRIR_AMBITO,
  },
  // Con la ubicación seleccionada: el modo «Ubicaciones» empieza en ella (si no, en la más cercana al
  // centro, que depende de cuándo se asienta el encuadre).
  { id: "C12a · menú · una comunidad", url: `/?n=ccaa&sel=${CYL}`, origen: "navegador", acciones: MENU, identidad: "nombre" },
  { id: "C12a · menú · una provincia", url: `${PROVINCIAS}&sel=${BURGOS_P}`, origen: "navegador", acciones: MENU },
  {
    id: "C12a · menú · un municipio de Burgos",
    url: `/?${DATO_POBLACION}&${MUNICIPIOS_BURGOS}&sel=${BURGOS_M}`,
    origen: "navegador",
    acciones: MENU,
  },
  {
    id: "C12a · menú · una sección de Burgos",
    url: `/?${DATO_POBLACION}&${SECCIONES_BURGOS}&sel=${CLAVE_SECCION["0905901001"]}`,
    origen: "navegador",
    acciones: MENU,
  },
  { id: "C12a · menú · un país", url: `/?${DATO_POBLACION}&n=pais&sel=${FRANCIA}`, origen: "navegador", acciones: MENU },
  { id: "C12a · menú · una región de Francia", url: `/?${DATO_POBLACION}&${EN_REGIONES_FRANCIA}&sel=id:564216`, origen: "navegador", acciones: MENU },
  {
    id: "C12a · escenario · Treviño a Álava, municipios de Álava con Treviño en el Inspector",
    url: `/?${DATO_POBLACION}&n=municipio&a=provincia:${ALAVA_P}&sel=${TREVINO}`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  {
    id: "C12a · escenario · Treviño a Álava, ámbito de los municipios de Álava",
    url: `/?${DATO_POBLACION}&n=municipio&a=provincia:${ALAVA_P}`,
    origen: "navegador",
    acciones: ABRIR_AMBITO,
    ...TREVINO_A_ALAVA,
  },
  {
    id: "C12a · escenario · Treviño a Álava, enlace por la clave de Treviño",
    url: `/?${DATO_POBLACION}&n=seccion&a=${TREVINO}`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  { id: "C12a · comparar · otra ubicación, provincias de España", url: PROVINCIAS, origen: "navegador", acciones: OTRA_UBICACION },
  {
    id: "C12a · comparar · otra ubicación, municipios de Burgos",
    url: `/?${DATO_POBLACION}&${MUNICIPIOS_BURGOS}`,
    origen: "navegador",
    acciones: OTRA_UBICACION,
  },
  {
    id: "C12a · comparar · otra ubicación, regiones de Francia",
    url: `/?${DATO_POBLACION}&${EN_REGIONES_FRANCIA}`,
    origen: "navegador",
    acciones: OTRA_UBICACION,
  },
  {
    id: "C12a · comparar · municipios de Burgos con los de Soria",
    url: `/?${DATO_POBLACION}&${MUNICIPIOS_BURGOS}`,
    origen: "navegador",
    acciones: [...OTRA_UBICACION, { elegir: { nombre: "Ubicación B", valor: `provincia:${CLAVE_PROVINCIA["42"]}` } }],
  },
  { id: "C12a · en inglés · ámbito de las regiones de Francia", url: `/en?${DATO_POBLACION}&${EN_REGIONES_FRANCIA}`, origen: "navegador", acciones: ABRIR_AMBITO },
  { id: "C12a · en inglés · menú de una provincia", url: `/en${PROVINCIAS.slice(1)}&sel=${BURGOS_P}`, origen: "navegador", acciones: MENU },
];

/**
 * Fase 3, C9b: la jerarquía sale solo de `/api/ubicaciones` (fuera `/api/hierarchy`). Lo que el resto
 * de vistas no mira: el «Ver por» del mundo y de la escalera de la raíz, el nivel 2 de Francia (CGAZ) y
 * de EE. UU., un nivel que la cartografía no sirve (Francia nivel 2 en Natural Earth, la nota de C2b) y
 * un país sin niveles (Aruba).
 */
const ARUBA = "id:281639";
const DE_C9B: Vista[] = [
  { id: "C9b · ver por · el mundo", url: "/?n=pais", origen: "navegador", acciones: [{ abrir: "granularidad" }] },
  { id: "C9b · ver por · comunidades de España", url: `/?${DATO_POBLACION}&n=ccaa`, origen: "navegador", acciones: [{ abrir: "granularidad" }] },
  { id: "C9b · ver por · la nación", url: `/?${NACION}`, origen: "navegador", acciones: [{ abrir: "granularidad" }] },
  {
    id: "C9b · ver por · Francia en Natural Earth",
    url: `/?n=1&a=pais:${CLAVE_PAIS.FRA}&fr=natural_earth`,
    origen: "navegador",
    acciones: [{ abrir: "granularidad" }],
  },
  { id: "C9b · Francia, nivel 2 (CGAZ)", url: `/?${DATO_POBLACION}&n=2&a=pais:${CLAVE_PAIS.FRA}`, origen: "navegador" },
  { id: "C9b · Francia, nivel 2 en Natural Earth (no lo sirve)", url: "/?n=2&fr=natural_earth&a=iso_3166_1_alpha3:FRA", origen: "navegador" },
  { id: "C9b · EE. UU., nivel 2", url: `/?${DATO_POBLACION}&n=2&a=pais:${CLAVE_PAIS.USA}`, origen: "navegador" },
  { id: "C9b · un país sin niveles (Aruba), seleccionado en el mundo", url: `/?n=pais&sel=${ARUBA}`, origen: "navegador", acciones: [{ abrir: "granularidad" }] },
  { id: "C9b · un país sin niveles (Aruba), su nivel 1 por enlace", url: `/?a=${ARUBA}&n=1`, origen: "navegador" },
];

/**
 * Fase 3, C9c: la raíz sin su escalera en una cartografía con fecha (el Inspector de España en OHM
 * 1900 no lista sus comunidades de hoy; lo mismo Francia y otra fuente histórica), las etiquetas
 * servidas (un valor reconstruido de una comunidad en el Inspector) y el topo de un país del drill
 * en una cartografía con fecha.
 */
const DE_C9C: Vista[] = [
  {
    id: "C9c · histórico · OHM 1900 con Francia seleccionada",
    url: `/?${DATO_POBLACION}&n=pais&fr=openhistoricalmap&as=1900&sel=${CLAVE_PAIS.FRA}`,
    origen: "navegador",
  },
  {
    id: "C9c · histórico · Cliopatria 1500 con España seleccionada",
    url: `/?${DATO_POBLACION}&n=pais&fr=cliopatria&as=1500&sel=${ESPANA}`,
    origen: "navegador",
  },
  { id: "C9c · procedencia · la renta de Castilla y León en el Inspector", url: `/?d=ind:renta&n=ccaa&sel=${CYL}`, origen: "navegador" },
  // Ronda 1: el mapa histórico por un nivel de España conserva la escalera de la raíz (en la ronda
  // anterior se quedaba sin nivel: la clave cruda, «Sin datos.» y el enlace sin `n`).
  { id: "C9c · histórico · OHM 1900 por comunidades", url: `/?${DATO_POBLACION}&n=ccaa&fr=openhistoricalmap&as=1900`, origen: "navegador" },
  { id: "C9c · histórico · OHM 1900 por provincias", url: `/?${DATO_POBLACION}&n=provincia&fr=openhistoricalmap&as=1900`, origen: "navegador" },
  { id: "C9c · histórico · OHM 1900 sin nivel", url: `/?${DATO_POBLACION}&fr=openhistoricalmap&as=1900`, origen: "navegador" },
  { id: "C9c · histórico · Cliopatria 1500 por provincias", url: `/?${DATO_POBLACION}&n=provincia&fr=cliopatria&as=1500`, origen: "navegador" },
  {
    id: "C9c · topo · Francia en el drill en OHM 1900",
    url: `/?${DATO_POBLACION}&n=pais&fr=openhistoricalmap&as=1900&a=pais:${CLAVE_PAIS.FRA}`,
    origen: "navegador",
  },
];

/**
 * El Inspector y las ubicaciones inferiores por la jerarquía servida (fase 3, C12b): con lo que se lee
 * del Inspector en pantalla (`inspector: true`, `e2e/inspectorDom.mjs`: el texto sin ficha, el «volver»
 * y el «ver …», el código, los campos, el desglose fila a fila y el gobierno). El Inspector vacío o por
 * defecto y con una unidad seleccionada en cada nivel de España (la nación, una comunidad, una provincia,
 * un municipio, una sección), en el mundo (un país, una subregión, dentro de ella), en Francia (una
 * región, un departamento) y en EE. UU.; el desglose de España, de una comunidad, de una provincia, de
 * Francia y de una región francesa con un indicador y con el resultado electoral; la vista de secciones
 * de Burgos (el Inspector enseña el municipio); un escenario (Treviño en Álava); el mapa histórico con
 * una entidad; y en inglés. El lado A (C9a) ya nombra las secciones por su clave: el mismo enlace.
 */
const IDF = "id:564274";
const PARIS_D = "id:583939";
const CALIFORNIA = "id:568414";
const conInspector = (vs: Vista[]): Vista[] => vs.map((v) => ({ ...v, inspector: true }));
const DE_C12B: Vista[] = conInspector([
  { id: "C12b · la nación, sin selección, población", url: `/?${DATO_POBLACION}&n=nacion`, origen: "navegador" },
  { id: "C12b · la nación, España seleccionada, población", url: `/?${DATO_POBLACION}&n=nacion&sel=${CLAVE_PAIS.ESP}`, origen: "navegador" },
  { id: "C12b · comunidades, España por defecto, población", url: `/?${DATO_POBLACION}&n=ccaa`, origen: "navegador" },
  { id: "C12b · comunidades, España por defecto, resultado", url: `/?${RESULTADO}&n=ccaa`, origen: "navegador" },
  { id: "C12b · comunidades, Castilla y León, población", url: `/?${DATO_POBLACION}&n=ccaa&sel=${CYL}`, origen: "navegador" },
  { id: "C12b · comunidades, Castilla y León, resultado", url: `/?${RESULTADO}&n=ccaa&sel=${CYL}`, origen: "navegador" },
  { id: "C12b · provincias, España por defecto, población", url: `/?${DATO_POBLACION}&n=provincia`, origen: "navegador" },
  { id: "C12b · provincias, España por defecto, resultado", url: `/?${RESULTADO}&n=provincia`, origen: "navegador" },
  { id: "C12b · provincias, Burgos, población", url: `/?${DATO_POBLACION}&n=provincia&sel=${BURGOS_P}`, origen: "navegador" },
  { id: "C12b · provincias, Burgos, resultado", url: `/?${RESULTADO}&n=provincia&sel=${BURGOS_P}`, origen: "navegador" },
  {
    id: "C12b · provincias de Castilla y León, la comunidad por defecto (gobierno por su clave)",
    url: `/?${DATO_POBLACION}&n=provincia&a=ccaa:${CYL}`,
    origen: "navegador",
  },
  { id: "C12b · municipios de Burgos, la provincia por defecto, población", url: `/?${DATO_POBLACION}&${MUNICIPIOS_BURGOS}`, origen: "navegador" },
  { id: "C12b · municipios de Burgos, la provincia por defecto, resultado", url: `/?${RESULTADO}&${MUNICIPIOS_BURGOS}`, origen: "navegador" },
  { id: "C12b · municipios de Burgos, Burgos, población", url: `/?${DATO_POBLACION}&${MUNICIPIOS_BURGOS}&sel=${BURGOS_M}`, origen: "navegador" },
  { id: "C12b · municipios de Burgos, Burgos, resultado", url: `/?${RESULTADO}&${MUNICIPIOS_BURGOS}&sel=${BURGOS_M}`, origen: "navegador" },
  { id: "C12b · secciones de Burgos, el municipio por defecto, población", url: `/?${DATO_POBLACION}&${SECCIONES_BURGOS}`, origen: "navegador" },
  { id: "C12b · secciones de Burgos, el municipio por defecto, resultado", url: `/?${RESULTADO}&${SECCIONES_BURGOS}`, origen: "navegador" },
  {
    id: "C12b · secciones de Burgos, una sección, renta",
    url: `/?d=ind:renta&${SECCIONES_BURGOS}&sel=${CLAVE_SECCION["0905901001"]}`,
    origen: "navegador",
  },
  {
    id: "C12b · secciones de Burgos, una sección, resultado",
    url: `/?${RESULTADO}&${SECCIONES_BURGOS}&sel=${CLAVE_SECCION["0905901001"]}`,
    origen: "navegador",
  },
  { id: "C12b · países, sin selección, población", url: `/?${DATO_POBLACION}&n=pais`, origen: "navegador" },
  { id: "C12b · países, Francia, población", url: `/?${DATO_POBLACION}&n=pais&sel=${CLAVE_PAIS.FRA}`, origen: "navegador" },
  { id: "C12b · países, Francia, resultado", url: `/?${RESULTADO}&n=pais&sel=${CLAVE_PAIS.FRA}`, origen: "navegador" },
  { id: "C12b · países, España, población", url: `/?${DATO_POBLACION}&n=pais&sel=${CLAVE_PAIS.ESP}`, origen: "navegador" },
  { id: "C12b · países, España, resultado", url: `/?${RESULTADO}&n=pais&sel=${CLAVE_PAIS.ESP}`, origen: "navegador" },
  { id: "C12b · subregiones, Europa Meridional, población", url: `/?${DATO_POBLACION}&n=subregion&sel=${AGG_SUBREGION}${S039}`, origen: "navegador" },
  { id: "C12b · dentro de Europa Meridional, por defecto, población", url: `/?${DATO_POBLACION}&n=pais&a=subregion:${S039}`, origen: "navegador" },
  { id: "C12b · regiones de Francia, sin selección, población", url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.FRA}`, origen: "navegador" },
  { id: "C12b · regiones de Francia, Île-de-France, población", url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.FRA}&sel=${IDF}`, origen: "navegador" },
  { id: "C12b · regiones de Francia, Île-de-France, resultado", url: `/?${RESULTADO}&n=1&a=pais:${CLAVE_PAIS.FRA}&sel=${IDF}`, origen: "navegador" },
  {
    id: "C12b · departamentos de Île-de-France, sin selección, población",
    url: `/?${DATO_POBLACION}&n=2&a=pais:${CLAVE_PAIS.FRA}/1:${IDF}`,
    origen: "navegador",
  },
  {
    id: "C12b · departamentos de Île-de-France, París, población",
    url: `/?${DATO_POBLACION}&n=2&a=pais:${CLAVE_PAIS.FRA}/1:${IDF}&sel=${PARIS_D}`,
    origen: "navegador",
  },
  { id: "C12b · estados de EE. UU., sin selección, población", url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.USA}`, origen: "navegador" },
  { id: "C12b · estados de EE. UU., California, población", url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.USA}&sel=${CALIFORNIA}`, origen: "navegador" },
  {
    id: "C12b · escenario · Treviño a Álava, Álava, población",
    url: `/?${DATO_POBLACION}&n=provincia&sel=${ALAVA_P}`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  {
    id: "C12b · escenario · Treviño a Álava, Álava, resultado",
    url: `/?${RESULTADO}&n=provincia&sel=${ALAVA_P}`,
    origen: "navegador",
    ...TREVINO_A_ALAVA,
  },
  {
    id: "C12b · histórico · OHM 1900, una entidad sin ISO-3",
    url: `/?n=pais&fr=openhistoricalmap&as=1900&sel=${GUAYANA_BRITANICA}`,
    origen: "navegador",
  },
  {
    id: "C12b · histórico · OHM 1900, España, población",
    url: `/?${DATO_POBLACION}&n=pais&fr=openhistoricalmap&as=1900&sel=${CLAVE_PAIS.ESP}`,
    origen: "navegador",
  },
  { id: "C12b · en inglés, provincias, Burgos, población", url: `/en?${DATO_POBLACION}&n=provincia&sel=${BURGOS_P}`, origen: "navegador" },
  { id: "C12b · en inglés, países, Francia, población", url: `/en?${DATO_POBLACION}&n=pais&sel=${CLAVE_PAIS.FRA}`, origen: "navegador" },
  { id: "C12b · en inglés, secciones de Burgos, resultado", url: `/en?${RESULTADO}&${SECCIONES_BURGOS}`, origen: "navegador" },
]);

/** Buscar con el buscador universal (⌘K) desde las provincias de España (fase 3, C12c). */
const buscar = (id: string, texto: string, elegir?: string, detalle?: string, en = false): Vista => ({
  id: `C12c · ${en ? "en inglés, " : ""}${id}`,
  url: `/${en ? "en" : ""}?${DATO_POBLACION}&n=provincia`,
  origen: "navegador",
  acciones: [{ buscar: { texto, ...(elegir ? { elegir } : {}), ...(detalle ? { detalle } : {}) } }],
});
/**
 * C11 (la navegación por zoom, la frontera de detalle y el modo libre genéricos, plan § B.4). En esta
 * ventana el encuadre de España queda a ~4,7 y cada paso de zoom suma 1: España por provincias a ~3,7,
 * ~5,7, ~7,7, ~10,7 y ~11,7 sobre Madrid y sobre Burgos (los umbrales del IGN: 5 / 7,2 / 10; ~3,7 y
 * ~10,7 sobre Madrid ya estaban, `zoom 1` y `zoom 6`); Francia por regiones a cinco zooms (antes no
 * navegaba: departamentos y, más cerca, distritos); EE. UU. por estados a tres; España por comunidades y
 * por municipios al acercarse; la frontera de detalle dentro de una comunidad, en las comunidades y en
 * los municipios de una provincia; el modo libre (dos grupos aislados) en las provincias, en las regiones
 * de Francia, en los municipios de Burgos y en el mundo; un escenario con zoom.
 */
const HACIA_MADRID = ["Equal", ...veces(3, "ArrowRight"), ...veces(5, "ArrowUp")];
const HACIA_BURGOS = ["Equal", ...veces(3, "ArrowRight"), ...veces(6, "ArrowUp")];
/** Dos ubicaciones en un grupo y el grupo aislado en el mapa (el modo libre). */
const AISLADO: Accion[] = [...GRUPO_DE_DOS, { pulsar: { nombre: "⊞ Aislar en mapa" } }];
const REGIONES_FRANCIA = `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.FRA}`;
const ESTADOS_EEUU = `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.USA}`;
const MUNICIPIOS_DE_BURGOS = `/?${DATO_POBLACION}&n=municipio&a=provincia:${BURGOS_P}`;
const DE_C11: Vista[] = [
  { id: "C11 · zoom · provincias sobre Madrid, ~5,7", url: PROVINCIAS, origen: "navegador", acciones: zoom(HACIA_MADRID) },
  { id: "C11 · zoom · provincias sobre Madrid, ~7,7", url: PROVINCIAS, origen: "navegador", acciones: zoom([...HACIA_MADRID, ...veces(2, "Equal")]) },
  { id: "C11 · zoom · provincias sobre Madrid, ~11,7", url: PROVINCIAS, origen: "navegador", acciones: zoom([...HACIA_MADRID, ...veces(6, "Equal")]) },
  {
    id: "C11 · zoom · provincias sobre Burgos, ~3,7",
    url: PROVINCIAS,
    origen: "navegador",
    acciones: zoom([...HACIA_BURGOS, "Minus", "Minus"]),
    identidad: "nombre",
  },
  { id: "C11 · zoom · provincias sobre Burgos, ~5,7", url: PROVINCIAS, origen: "navegador", acciones: zoom(HACIA_BURGOS) },
  { id: "C11 · zoom · provincias sobre Burgos, ~7,7", url: PROVINCIAS, origen: "navegador", acciones: zoom([...HACIA_BURGOS, ...veces(2, "Equal")]) },
  { id: "C11 · zoom · provincias sobre Burgos, ~10,7", url: PROVINCIAS, origen: "navegador", acciones: zoom([...HACIA_BURGOS, ...veces(5, "Equal")]) },
  { id: "C11 · zoom · provincias sobre Burgos, ~11,7", url: PROVINCIAS, origen: "navegador", acciones: zoom([...HACIA_BURGOS, ...veces(6, "Equal")]) },
  { id: "C11 · zoom · regiones de Francia, −1", url: REGIONES_FRANCIA, origen: "navegador", acciones: zoom(["Minus"]) },
  { id: "C11 · zoom · regiones de Francia, +1", url: REGIONES_FRANCIA, origen: "navegador", acciones: zoom(["Equal"]) },
  { id: "C11 · zoom · regiones de Francia, +3 al norte", url: REGIONES_FRANCIA, origen: "navegador", acciones: zoom([...veces(3, "Equal"), "ArrowUp"]) },
  {
    id: "C11 · zoom · regiones de Francia, +4 sobre París",
    url: REGIONES_FRANCIA,
    origen: "navegador",
    acciones: zoom([...veces(4, "Equal"), ...veces(2, "ArrowUp")]),
  },
  { id: "C11 · zoom · estados de EE. UU., +1", url: ESTADOS_EEUU, origen: "navegador", acciones: zoom(["Equal"]) },
  { id: "C11 · zoom · estados de EE. UU., +3", url: ESTADOS_EEUU, origen: "navegador", acciones: zoom(veces(3, "Equal")) },
  { id: "C11 · zoom · estados de EE. UU., +5", url: ESTADOS_EEUU, origen: "navegador", acciones: zoom(veces(5, "Equal")) },
  { id: "C11 · zoom · comunidades, +2", url: `/?${DATO_POBLACION}&n=ccaa`, origen: "navegador", acciones: zoom(veces(2, "Equal")) },
  { id: "C11 · zoom · comunidades, +4", url: `/?${DATO_POBLACION}&n=ccaa`, origen: "navegador", acciones: zoom(veces(4, "Equal")) },
  {
    id: "C11 · zoom · municipios de España hasta las secciones de Madrid",
    url: `/?${DATO_POBLACION}&n=municipio`,
    origen: "navegador",
    acciones: zoom([...HACIA_MADRID, ...veces(5, "Equal")]),
  },
  { id: "C11 · zoom · municipios de Burgos, +3", url: MUNICIPIOS_DE_BURGOS, origen: "navegador", acciones: zoom(veces(3, "Equal")) },
  {
    id: "C11 · frontera · provincias de Castilla y León con Burgos desplegada",
    url: `/?${DATO_POBLACION}&n=provincia&a=ccaa:${CYL}&ex=${BURGOS_P}`,
    origen: "navegador",
  },
  { id: "C11 · frontera · comunidades con Castilla y León desplegada", url: `/?${DATO_POBLACION}&n=ccaa&ex=${CYL}`, origen: "navegador" },
  { id: "C11 · frontera · municipios de Burgos con Burgos desplegado", url: `${MUNICIPIOS_DE_BURGOS}&ex=${BURGOS_M}`, origen: "navegador" },
  {
    id: "C11 · frontera · municipios de Burgos con Burgos desplegado, resultado",
    url: `/?${RESULTADO}&n=municipio&a=provincia:${BURGOS_P}&ex=${BURGOS_M}`,
    origen: "navegador",
  },
  { id: "C11 · modo libre · dos provincias aisladas", url: PROVINCIAS, origen: "navegador", acciones: AISLADO },
  { id: "C11 · modo libre · dos regiones de Francia aisladas", url: REGIONES_FRANCIA, origen: "navegador", acciones: AISLADO },
  { id: "C11 · modo libre · dos municipios de Burgos aislados", url: MUNICIPIOS_DE_BURGOS, origen: "navegador", acciones: AISLADO },
  { id: "C11 · modo libre · dos países aislados", url: `/?${DATO_POBLACION}&n=pais`, origen: "navegador", acciones: AISLADO },
  {
    id: "C11 · escenario · Burgos a La Rioja, provincias sobre Burgos, ~7,7",
    url: PROVINCIAS,
    origen: "navegador",
    acciones: zoom([...HACIA_BURGOS, ...veces(2, "Equal")]),
    ...BURGOS_A_RIOJA,
  },
];

/**
 * Fase 3, C11b: las secciones de una provincia entera vuelven a 0,0006 (el encuadre del ámbito entero,
 * `lib/core/resolucion.ts`), con su mapa político; los cuatro países que cruzan el antimeridiano se
 * encuadran sobre él (la caja de `lib/core/cajaEncuadre.ts`); el contorno efectivo de una unidad con
 * escenario va a la tolerancia de la capa en la que se dibuja (Burgos, con Treviño fuera, en la vista de
 * sus municipios: la de ellos; España sin Cataluña en la de la nación).
 */
const DE_C11B: Vista[] = [
  { id: "C11b · secciones de la provincia de Barcelona, población", url: `/?${DATO_POBLACION}&n=seccion&a=provincia:${CLAVE_PROVINCIA["08"]}`, origen: "navegador" },
  { id: "C11b · secciones de la provincia de Madrid, mapa político", url: `/?n=seccion&a=provincia:${MADRID_P}&l=politico`, origen: "navegador" },
  { id: "C11b · encuadre · estados de EE. UU.", url: ESTADOS_EEUU, origen: "navegador" },
  { id: "C11b · encuadre · divisiones de Rusia", url: `/?${DATO_POBLACION}&n=1&a=pais:id:281551`, origen: "navegador" },
  { id: "C11b · encuadre · divisiones de Fiyi", url: `/?${DATO_POBLACION}&n=1&a=pais:id:281578`, origen: "navegador" },
  { id: "C11b · encuadre · divisiones de Nueva Zelanda", url: `/?${DATO_POBLACION}&n=1&a=pais:id:281577`, origen: "navegador" },
  { id: "C11b · escenario · Treviño a Álava, municipios de Burgos", url: MUNICIPIOS_DE_BURGOS, origen: "navegador", ...TREVINO_A_ALAVA },
  {
    id: "C11b · escenario · Cataluña a un país virtual, por comunidades",
    url: `/?${DATO_POBLACION}&n=ccaa`,
    origen: "navegador",
    almacen: escenario(
      [{ id: "c11b-cat", hijo: ccaa("09"), padre: { nivel: "pais", codigo: "VIR:c11b-cat" } }],
      [{ id: "c11b-cat", nivel: "pais", label: "Catalunya", color: "#ef5675", padre: { nivel: "subregion", codigo: S039 } }],
    ),
  },
];

/**
 * D13a (fase 4): la cinta de una FÓRMULA (los años comunes de sus operandos, `aniosComunes`) sale de los
 * niveles de la escalera de la vista. Una fórmula no viaja en el enlace: va en el almacén (el dato activo
 * se persiste), con un enlace sin ningún parámetro de vista (`almacen=1` no es de la aplicación: sin
 * pregunta en el enlace, la sesión es la del almacén), y la granularidad se cambia con la interfaz. Las provincias no
 * publican el PIB del FMI: su operando toma los años de la reserva.
 */
const FX_PIB_POBLACION = {
  id: "fx-d13a",
  nombre: "",
  raiz: { tipo: "op", op: "cociente", a: { tipo: "dato", codigo: "pib" }, b: { tipo: "dato", codigo: "poblacion" } },
  plantilla: "per_capita",
};
const CON_FORMULA = JSON.stringify({
  state: {
    onboardingDismissed: true,
    formulas: [FX_PIB_POBLACION],
    dato: { ...DATO_INICIAL, metrica: { kind: "formula", formula: FX_PIB_POBLACION } },
  },
  version: VERSION_LAYOUT,
});
const DE_D13A: Vista[] = [
  { id: "D13a · fórmula PIB / población, por países", url: "/?almacen=1", origen: "navegador", almacen: CON_FORMULA },
  {
    id: "D13a · fórmula PIB / población, por provincias de España",
    url: "/?almacen=1",
    origen: "navegador",
    almacen: CON_FORMULA,
    acciones: [{ abrir: "granularidad" }, { pulsar: { nombre: "Provincias" } }],
  },
];

/**
 * D13b (fase 4): los puntos de los asentamientos (`rp=puntos`) leen la población de su serie de
 * `/api/datos` (`useAsentamientos`). Mapas históricos en tres fechas (una antes de Cristo) y el de hoy
 * a tres zooms, con la población pintada (color propio de cada punto), sin dato y con un dato que los
 * puntos heredan del territorio. La instantánea ve la leyenda de los puntos (cuántos y su regla).
 */
const PUNTOS = "rp=puntos";
const DE_D13B: Vista[] = [
  { id: "D13b · puntos · OHM 1500, población", url: `/?${DATO_POBLACION}&n=pais&fr=openhistoricalmap&as=1500&${PUNTOS}`, origen: "navegador" },
  { id: "D13b · puntos · OHM 1800, sin dato", url: `/?n=pais&fr=openhistoricalmap&as=1800&${PUNTOS}`, origen: "navegador" },
  { id: "D13b · puntos · OHM 1900, PIB", url: `/?d=ind:pib&n=pais&fr=openhistoricalmap&as=1900&${PUNTOS}`, origen: "navegador" },
  { id: "D13b · puntos · Cliopatria 500 a. C., población", url: `/?${DATO_POBLACION}&n=pais&fr=cliopatria&as=-500&${PUNTOS}`, origen: "navegador" },
  { id: "D13b · puntos · hoy, el mundo, población", url: `/?${DATO_POBLACION}&n=pais&${PUNTOS}`, origen: "navegador" },
  { id: "D13b · puntos · hoy, provincias de España, sin dato", url: `/?n=provincia&${PUNTOS}`, origen: "navegador" },
  { id: "D13b · puntos · hoy, provincias de España, población", url: `${PROVINCIAS}&${PUNTOS}`, origen: "navegador" },
  {
    id: "D13b · puntos · hoy, sobre Madrid +3, población",
    url: `${PROVINCIAS}&${PUNTOS}`,
    origen: "navegador",
    acciones: zoom(["Equal", ...veces(3, "ArrowRight"), ...veces(5, "ArrowUp"), ...veces(2, "Equal")]),
  },
  {
    id: "D13b · puntos · hoy, sobre Madrid +6, población",
    url: `${PROVINCIAS}&${PUNTOS}`,
    origen: "navegador",
    acciones: zoom(["Equal", ...veces(3, "ArrowRight"), ...veces(5, "ArrowUp"), ...veces(5, "Equal")]),
  },
  {
    id: "D13b · puntos · hoy, sobre Madrid +6, renta per cápita",
    url: `/?d=ind:renta&dm=${RENTA_PC}&n=provincia&${PUNTOS}`,
    origen: "navegador",
    acciones: zoom(["Equal", ...veces(3, "ArrowRight"), ...veces(5, "ArrowUp"), ...veces(5, "Equal")]),
  },
  { id: "D13b · puntos · OHM 1900 por provincias, población", url: `/?${DATO_POBLACION}&n=provincia&fr=openhistoricalmap&as=1900&${PUNTOS}`, origen: "navegador" },
  { id: "D13b · puntos · en inglés, hoy, el mundo, población", url: `/en?${DATO_POBLACION}&n=pais&${PUNTOS}`, origen: "navegador" },
];

/**
 * H0 (fase 6, la red de la fase): lo que la fase cambia por dentro y no puede cambiar a la vista. La
 * lente de gobierno (`l=gobierno`) en países (1990, muchos gobiernos), comunidades, provincias, estados
 * de EE. UU. y sobre una cartografía con fecha (OHM 1950), con el color de cada unidad (`mapa`) y la
 * leyenda de gobierno (en la instantánea, `leyenda`); el Inspector con su sección Gobierno (una entidad
 * de hoy) y con Historia y Pertenencias (una entidad histórica), añadidas con el selector del Inspector;
 * la segunda opinión (OHM + Cliopatria) y un dato de época sobre OHM. El año de la lente de hoy va fijo
 * en el eje (`ae=`): sin él, la fecha sería la de cada día.
 */
const OHM = "fr=openhistoricalmap";
const LENTE_GOBIERNO = "l=gobierno";
/** Añade una sección (relación) al Inspector con su selector (no tiene nombre accesible). */
const anadirSeccion = (rel: string): Accion => ({
  control: { selector: `aside.h-full select:has(option[value="rel:${rel}"])`, valor: `rel:${rel}` },
});
const IMPERIO_FRANCES = "id:281666";
const DE_H0: Vista[] = [
  { id: "H0 · gobierno · países, 1990", url: `/?n=pais&${LENTE_GOBIERNO}&ae=1990`, origen: "navegador", mapa: true },
  { id: "H0 · gobierno · en inglés, países, 1990", url: `/en?n=pais&${LENTE_GOBIERNO}&ae=1990`, origen: "navegador", mapa: true },
  { id: "H0 · gobierno · comunidades de España, 2020", url: `/?n=ccaa&${LENTE_GOBIERNO}&ae=2020`, origen: "navegador", mapa: true },
  { id: "H0 · gobierno · provincias de España, 2020", url: `/?n=provincia&${LENTE_GOBIERNO}&ae=2020`, origen: "navegador", mapa: true },
  { id: "H0 · gobierno · estados de EE. UU., 2020", url: `/?n=1&a=pais:${CLAVE_PAIS.USA}&${LENTE_GOBIERNO}&ae=2020`, origen: "navegador", mapa: true },
  { id: "H0 · gobierno · OHM 1950", url: `/?n=pais&${OHM}&as=1950&${LENTE_GOBIERNO}`, origen: "navegador", mapa: true },
  {
    id: "H0 · inspector · España hoy, sección Gobierno",
    url: `/?n=pais&${LENTE_GOBIERNO}&ae=2020&sel=${CLAVE_PAIS.ESP}`,
    origen: "navegador",
    inspector: true,
    acciones: [anadirSeccion("gobierno")],
  },
  {
    id: "H0 · inspector · Burgos hoy, sección Gobierno",
    url: `/?n=provincia&${LENTE_GOBIERNO}&ae=2020&sel=${CLAVE_PROVINCIA["09"]}`,
    origen: "navegador",
    inspector: true,
    acciones: [anadirSeccion("gobierno")],
  },
  {
    id: "H0 · inspector · España en OHM 1500, Historia y Pertenencias",
    url: `/?n=pais&${OHM}&as=1500&sel=${CLAVE_PAIS.ESP}`,
    origen: "navegador",
    inspector: true,
    acciones: [anadirSeccion("pertenencias")],
  },
  {
    id: "H0 · inspector · Imperio francés en OHM 1810, Historia y Pertenencias",
    url: `/?n=pais&${OHM}&as=1810&sel=${IMPERIO_FRANCES}`,
    origen: "navegador",
    inspector: true,
    acciones: [anadirSeccion("pertenencias")],
  },
  { id: "H0 · segunda opinión · OHM y Cliopatria, 1500", url: `/?n=pais&${OHM}&as=1500&fr2=cliopatria`, origen: "navegador", mapa: true },
  {
    id: "H0 · época · OHM 1900, PIB, España",
    url: `/?d=ind:pib&n=pais&${OHM}&as=1900&sel=${CLAVE_PAIS.ESP}`,
    origen: "navegador",
    inspector: true,
    mapa: true,
  },
];

const DE_C12C: Vista[] = [
  buscar("un municipio (Treviño)", "Treviño", "Condado de Treviño"),
  buscar("Madrid, la provincia", "Madrid", "Madrid", "Provincia"),
  buscar("Madrid, el municipio", "Madrid", "Madrid", "Municipio"),
  buscar("Madrid, la comunidad", "Madrid", "Comunidad de Madrid"),
  buscar("una provincia (Burgos)", "Burgos", "Burgos", "Provincia"),
  buscar("una comunidad (Castilla y León)", "Castilla y", "Castilla y León"),
  buscar("un país (Francia)", "Francia", "Francia"),
  buscar("una región de Francia (Bretagne)", "Bretagne", "Bretagne"),
  buscar("un estado de EE. UU. (California)", "California", "California"),
  buscar("una subregión (Europa Meridional)", "Europa Meridional", "Europa Meridional"),
  buscar("sin resultados", "zzqx"),
  buscar("por código (28)", "28"),
  buscar("por código (09059)", "09059", "Burgos"),
  buscar("muchos (san)", "san"),
  buscar("un indicador (paro)", "paro registrado", "Paro registrado"),
  buscar("España", "España", "España"),
  buscar("Spain", "Spain", "Spain", undefined, true),
  buscar("un municipio (Treviño)", "Treviño", "Condado de Treviño", undefined, true),
  buscar("France", "France", "France", undefined, true),
  buscar("population", "population", undefined, undefined, true),
  buscar("sin resultados", "zzqx", undefined, undefined, true),
];

/**
 * P0b (fase 5): lo electoral que el comparador no veía, antes de que la fase 5 lo cambie por dentro (de
 * dónde lee el mapa el resultado, cómo pinta las lentes, cómo simula). Las LENTES (ganador, ganador
 * gradual, participación y podio) por provincias en 2023 y en 2011, por municipios de la provincia de
 * Madrid en 2019-11 y por secciones del municipio de Madrid en 2023, una por comunidades, una con España
 * en el mundo y el % de un partido, con el color de cada unidad (`mapa`). Los PANELES (`paneles`):
 * Reparto con su hemiciclo (con y sin una circunscripción seleccionada), Pactos (sin y con una
 * coalición), Series electoral (España, una comunidad, una provincia, dos y tres territorios) y el
 * Inspector y la Tabla con el resultado. Los ESCENARIOS de una simulación, con Reparto abierto para que
 * los escaños entren: swing, trasvase, una edición de votos, Sainte-Laguë, la barrera, el distrito único
 * de un grupo, una provincia a otra comunidad, un municipio a otra provincia, una fusión, y la simulación
 * sin cambios de 2015-12 y 2019-04 con Navarra (hoy no da el reparto publicado: queda fotografiada tal
 * cual). La comparación entre elecciones, la Dispersión de una medida electoral y cuatro en inglés.
 */
const GENERALES_2011 = "el=generales-2011-11-20";
const GENERALES_2015 = "el=generales-2015-12-20";
const GENERALES_2019_04 = "el=generales-2019-04-28";
const MADRID_M = CLAVE_MUNICIPIO["28079"];
const PANEL_DATOS = { rol: "complementary", nombre: "Panel de datos" };
const UBICACION = { rol: "group", nombre: "Ubicación" };
/** Una pestaña de la ubicación en el Panel de datos (Reparto, Pactos, Editar). */
const pestana = (nombre: string, en = UBICACION): Accion => ({ pulsar: { nombre, en } });
const REPARTO = pestana("Reparto");
/** El swing de un partido en Reparto (su deslizador, en puntos). */
const swing = (sigla: string, puntos: string): Accion => ({
  control: { en: PANEL_DATOS, selector: "li:has(input[type=range])", conTexto: sigla, dentro: "input[type=range]", valor: puntos },
});
/** Un trasvase de `desde` a `hacia` en Reparto (el 10 % de partida): sus dos desplegables y «+». */
const trasvase = (desde: string, hacia: string): Accion[] => [
  { control: { en: PANEL_DATOS, selector: "select", n: 1, valor: desde } },
  { control: { en: PANEL_DATOS, selector: "select", n: 2, valor: hacia } },
  { control: { en: PANEL_DATOS, selector: "button[title='Añadir trasvase']" } },
];
/** Los votos de un partido en la circunscripción seleccionada (Editar, pestaña Unidad). */
const votos = (sigla: string, n: string): Accion => ({
  control: { en: PANEL_DATOS, selector: "li:has(input[type=number])", conTexto: sigla, dentro: "input[type=number]", valor: n },
});
/** «Sí» de un partido en Pactos (el primero de sus tres botones). */
const aFavor = (sigla: string): Accion => ({ control: { en: PANEL_DATOS, selector: "li", conTexto: sigla, dentro: "button" } });
/**
 * Seleccionar una provincia con el buscador (⌘K): abrir una simulación quita la selección del enlace
 * (`sel=`), así que la circunscripción que se edita o se mira se elige después.
 */
const elegirProvincia = (nombre: string): Accion => ({ buscar: { texto: nombre, elegir: nombre, detalle: "Provincia" } });
const conMapa = (vs: Vista[]): Vista[] => vs.map((v) => ({ ...v, mapa: true }));
const conPaneles = (vs: Vista[]): Vista[] => vs.map((v) => ({ ...v, paneles: true }));
const lentes = (id: string, base: string, ls: string[]): Vista[] =>
  ls.map((l) => ({ id: `P0b · lente ${l} · ${id}`, url: `${base}&l=${l}`, origen: "navegador" }));
const PROVINCIAS_2023 = `/?${RESULTADO}&${GENERALES_2023}&n=provincia`;
const SECCIONES_MADRID = `n=seccion&a=provincia:${MADRID_P}/municipio:${MADRID_M}`;
const DE_P0B: Vista[] = [
  ...conMapa([
    ...lentes("provincias, 2023", PROVINCIAS_2023, ["ganador", "ganador-gradual", "participacion", "podio:2", "podio:3"]),
    ...lentes("provincias, 2011", `/?${RESULTADO}&${GENERALES_2011}&n=provincia`, ["ganador", "ganador-gradual", "participacion", "podio:2"]),
    ...lentes("municipios de la provincia de Madrid, 2019-11", `/?${RESULTADO}&${GENERALES_2019_11}&n=municipio&a=provincia:${MADRID_P}`, [
      "ganador",
      "ganador-gradual",
      "participacion",
      "podio:2",
    ]),
    ...lentes("secciones del municipio de Madrid, 2023", `/?${RESULTADO}&${GENERALES_2023}&${SECCIONES_MADRID}`, [
      "ganador",
      "ganador-gradual",
      "participacion",
      "podio:3",
    ]),
    ...lentes("comunidades, 2023", `/?${RESULTADO}&${GENERALES_2023}&n=ccaa`, ["participacion"]),
    ...lentes("España en el mundo, 2023", `/?${RESULTADO}&${GENERALES_2023}&n=pais&sel=${ESPANA}`, ["ganador-gradual"]),
    { id: "P0b · % de votos del PSOE · provincias, 2023", url: `/?d=pct_votos:PSOE&${GENERALES_2023}&n=provincia`, origen: "navegador" },
  ]),
  ...conPaneles([
    { id: "P0b · Reparto · 2023, sin selección", url: PROVINCIAS_2023, origen: "navegador", acciones: [REPARTO] },
    { id: "P0b · Reparto · 2023, Madrid seleccionada", url: `${PROVINCIAS_2023}&sel=${MADRID_P}`, origen: "navegador", acciones: [REPARTO] },
    { id: "P0b · Reparto · 2011, sin selección", url: `/?${RESULTADO}&${GENERALES_2011}&n=provincia`, origen: "navegador", acciones: [REPARTO] },
    { id: "P0b · Pactos · 2023, sin coalición", url: PROVINCIAS_2023, origen: "navegador", acciones: [pestana("Pactos")] },
    {
      id: "P0b · Pactos · 2023, PSOE, SUMAR y ERC a favor",
      url: PROVINCIAS_2023,
      origen: "navegador",
      acciones: [pestana("Pactos"), aFavor("PSOE"), aFavor("SUMAR"), aFavor("ERC")],
    },
    { id: "P0b · Series electoral · España, 2023", url: `${PROVINCIAS_2023}&panel=series`, origen: "navegador" },
    { id: "P0b · Series electoral · Castilla y León, 2023", url: `/?${RESULTADO}&${GENERALES_2023}&n=provincia&a=ccaa:${CYL}&panel=series`, origen: "navegador" },
    { id: "P0b · Series electoral · Burgos, 2023", url: `/?${RESULTADO}&${GENERALES_2023}&n=municipio&a=provincia:${BURGOS_P}&panel=series`, origen: "navegador" },
    {
      id: "P0b · Series electoral · Castilla y León y Burgos, 2023",
      url: `/?${RESULTADO}&${GENERALES_2023}&n=provincia&a=ccaa:${CYL}&panel=series&sel=${BURGOS_P}`,
      origen: "navegador",
    },
    {
      id: "P0b · Series electoral · España, Burgos y Madrid, % de votos, 2023",
      url: `${PROVINCIAS_2023}&panel=series&sel=${BURGOS_P}`,
      origen: "navegador",
      acciones: [
        { control: { en: PANEL_DATOS, selector: "select", n: 0, valor: "Madrid" } },
        { control: { en: PANEL_DATOS, selector: "select", n: 1, valor: "pct_votos" } },
      ],
    },
    { id: "P0b · Inspector · Madrid (provincia), 2023", url: `${PROVINCIAS_2023}&sel=${MADRID_P}`, origen: "navegador", inspector: true },
    {
      id: "P0b · Inspector · Madrid (municipio), 2023",
      url: `/?${RESULTADO}&${GENERALES_2023}&n=municipio&a=provincia:${MADRID_P}&sel=${MADRID_M}`,
      origen: "navegador",
      inspector: true,
    },
    {
      id: "P0b · Inspector · una sección de Burgos con sus mesas, 2023",
      url: `/?${RESULTADO}&${GENERALES_2023}&${SECCIONES_BURGOS}&sel=${CLAVE_SECCION["0905901001"]}`,
      origen: "navegador",
      inspector: true,
    },
    {
      id: "P0b · Tabla · municipios de la provincia de Madrid, 2023",
      url: `/?${RESULTADO}&${GENERALES_2023}&n=municipio&a=provincia:${MADRID_P}&panel=tabla`,
      origen: "navegador",
      ventana: ALTA,
    },
  ]),
  ...conMapa(
    conPaneles([
      { id: "P0b · escenario · swing PSOE +2", url: PROVINCIAS_2023, origen: "navegador", acciones: [...SIMULACION_DHONDT, REPARTO, swing("PSOE", "2")] },
      { id: "P0b · escenario · trasvase PP → VOX", url: PROVINCIAS_2023, origen: "navegador", acciones: [...SIMULACION_DHONDT, REPARTO, ...trasvase("PP", "VOX")] },
      {
        id: "P0b · escenario · votos del PP en Madrid editados",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, elegirProvincia("Madrid"), pestana("Editar"), votos("PP", "500000"), REPARTO],
      },
      // La simulación como operación del escenario (fase 5, P7b): Editar y Pactos leen la base de la
      // simulación (antes `useEffectiveBaseline`), con el panel abierto al final.
      {
        id: "P7b · Editar · Madrid, swing PSOE +2 y votos del PP editados",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, REPARTO, swing("PSOE", "2"), elegirProvincia("Madrid"), pestana("Editar"), votos("PP", "500000")],
      },
      {
        id: "P7b · Pactos · trasvase PP → VOX, PSOE, SUMAR y ERC a favor",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, REPARTO, ...trasvase("PP", "VOX"), pestana("Pactos"), aFavor("PSOE"), aFavor("SUMAR"), aFavor("ERC")],
      },
      { id: "P0b · escenario · Sainte-Laguë", url: PROVINCIAS_2023, origen: "navegador", acciones: [...SIMULACION_SAINTE_LAGUE, REPARTO] },
      {
        id: "P0b · escenario · barrera del 5 %",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, REPARTO, { control: { en: PANEL_DATOS, selector: "input[type=range]", n: 0, valor: "5" } }],
      },
      {
        id: "P0b · escenario · distrito único de un grupo de dos provincias",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [...GRUPO_DE_DOS, { pulsar: { nombre: "Distrito único" } }],
        inspector: true,
      },
      {
        id: "P0b · escenario · Burgos a La Rioja, Reparto",
        url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa`,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, REPARTO],
        ...BURGOS_A_RIOJA,
      },
      {
        id: "P0b · escenario · Treviño a Álava, Reparto",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, REPARTO],
        ...TREVINO_A_ALAVA,
      },
      {
        id: "P0b · escenario · fusión de Burgos y Palencia, Reparto",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, REPARTO],
        ...FUSION_DE_PROVINCIAS,
      },
      // El re-reparto como operación del escenario (fase 5, P7c): el distrito único con otra regla, y cada
      // re-reparto del territorio (reasignación, comunidad virtual, fusión) combinado con un swing.
      {
        id: "P7c · escenario · distrito único de un grupo de dos provincias, Sainte-Laguë y barrera del 5 %",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [
          ...GRUPO_DE_DOS,
          { pulsar: { nombre: "Distrito único" } },
          ...SIMULACION_SAINTE_LAGUE,
          REPARTO,
          { control: { en: PANEL_DATOS, selector: "input[type=range]", n: 0, valor: "5" } },
        ],
        inspector: true,
      },
      {
        id: "P7c · escenario · Burgos a La Rioja, swing PSOE +2, Reparto",
        url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa`,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, REPARTO, swing("PSOE", "2")],
        ...BURGOS_A_RIOJA,
      },
      {
        id: "P7c · escenario · León independiente, swing PSOE +2, Reparto",
        url: `/?${RESULTADO}&${GENERALES_2023}&n=ccaa`,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, REPARTO, swing("PSOE", "2")],
        ...LEON_INDEPENDIENTE,
      },
      {
        id: "P7c · escenario · Treviño a Álava, swing PSOE +2, Reparto",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [...SIMULACION_DHONDT, REPARTO, swing("PSOE", "2")],
        ...TREVINO_A_ALAVA,
      },
      {
        id: "P7c · escenario · fusión de Burgos y Palencia en distrito único, swing PSOE +2",
        url: PROVINCIAS_2023,
        origen: "navegador",
        acciones: [...GRUPO_DE_DOS, { pulsar: { nombre: "Distrito único" } }, ...SIMULACION_DHONDT, REPARTO, swing("PSOE", "2")],
        inspector: true,
        ...FUSION_DE_PROVINCIAS,
      },
      ...[GENERALES_2015, GENERALES_2019_04].flatMap((el): Vista[] => [
        {
          id: `P0b · simulación sin cambios · ${el.slice("el=generales-".length)}, Navarra, Reparto`,
          url: `/?${RESULTADO}&${el}&n=provincia`,
          origen: "navegador",
          acciones: [...SIMULACION_DHONDT, elegirProvincia("Navarra"), REPARTO],
        },
        {
          id: `P0b · simulación sin cambios · ${el.slice("el=generales-".length)}, Navarra, Inspector`,
          url: `/?${RESULTADO}&${el}&n=provincia`,
          origen: "navegador",
          acciones: [...SIMULACION_DHONDT, elegirProvincia("Navarra")],
          inspector: true,
        },
      ]),
      {
        id: "P0b · comparar 2023 con 2019-11 · provincias, diferencia",
        url: `${PROVINCIAS_2023}&cmp=t:generales-2019-11-10&cmm=delta`,
        origen: "navegador",
      },
      {
        id: "P0b · comparar 2023 con 2019-11 · lado a lado, Madrid en el Inspector",
        url: `${PROVINCIAS_2023}&cmp=t:generales-2019-11-10&cmm=lado_a_lado&sel=${MADRID_P}`,
        origen: "navegador",
        inspector: true,
      },
      { id: "P0b · Dispersión · % de votos del PSOE, provincias, 2023", url: `/?d=pct_votos:PSOE&${GENERALES_2023}&n=provincia&panel=scatter`, origen: "navegador" },
      // En inglés: la lente de participación, Reparto, Pactos y Series electoral.
      { id: "P0b · en inglés · lente participacion · provincias, 2023", url: `/en?${RESULTADO}&${GENERALES_2023}&n=provincia&l=participacion`, origen: "navegador" },
      {
        id: "P0b · en inglés · Reparto · 2023",
        url: `/en?${RESULTADO}&${GENERALES_2023}&n=provincia`,
        origen: "navegador",
        acciones: [pestana("Apportionment", { rol: "group", nombre: "Location" })],
      },
      {
        id: "P0b · en inglés · Pactos · 2023",
        url: `/en?${RESULTADO}&${GENERALES_2023}&n=provincia`,
        origen: "navegador",
        acciones: [pestana("Pacts", { rol: "group", nombre: "Location" })],
      },
      { id: "P0b · en inglés · Series electoral · España, 2023", url: `/en?${RESULTADO}&${GENERALES_2023}&n=provincia&panel=series`, origen: "navegador" },
    ]),
  ),
];

/** Las vistas que solo existen en el navegador. */
const DEL_NAVEGADOR: Vista[] = [
  // La navegación por zoom (`MapCanvas`, bandas de `zoomNav.ts`) sobre las provincias de España:
  // alejar (comunidades), acercar a municipios en tres sitios y a secciones.
  // Alejar lleva a las comunidades, que desde C5a se nombran por su entidad: se compara por nombre.
  {
    id: "zoom 1 · provincias de España, alejado",
    url: PROVINCIAS,
    origen: "navegador",
    acciones: zoom(["Minus"]),
    identidad: "nombre",
  },
  { id: "zoom 2 · provincias de España, +3", url: PROVINCIAS, origen: "navegador", acciones: zoom(veces(3, "Equal")) },
  // Sin desplazar: al este, Córdoba quedaba en el borde y una lectura la desplegaba y otra no; al
  // oeste, Cádiz y Sevilla.
  { id: "zoom 3 · provincias de España, +4", url: PROVINCIAS, origen: "navegador", acciones: zoom(veces(4, "Equal")) },
  {
    // Seis pasos al norte y no cuatro: con cuatro, Ceuta quedaba en el borde y se desplegaba o no.
    id: "zoom 4 · provincias de España, +3 y al norte",
    url: PROVINCIAS,
    origen: "navegador",
    acciones: zoom([...veces(3, "Equal"), ...veces(6, "ArrowUp")]),
  },
  { id: "zoom 5 · provincias de España, +6", url: PROVINCIAS, origen: "navegador", acciones: zoom(veces(6, "Equal")) },
  // El Inspector de una unidad: Madrid, con su franja.
  { id: "inspector · Madrid, población por provincias", url: `${PROVINCIAS}&sel=${CLAVE_PROVINCIA["28"]}`, origen: "navegador" },
  // Las provincias de una comunidad con el Inspector de una de ellas (fase 3, S4b: la geometría de
  // las provincias, adaptador del camino general, es la de las 52 aunque la vista acote).
  {
    id: "inspector · Burgos, población por provincias de Castilla y León",
    url: `${PROVINCIAS}&a=ccaa:${CLAVE_COMUNIDAD["07"]}&sel=${CLAVE_PROVINCIA["09"]}`,
    origen: "navegador",
  },
  // La Tabla: la renta por provincias, en una ventana alta para que se pinten sus 50 primeras filas.
  {
    id: "tabla · renta por provincias",
    url: "/?d=ind:renta&n=provincia&panel=tabla",
    origen: "navegador",
    ventana: { width: 1440, height: 2400 },
  },
  // El menú «Ver por» (la ficha Granularidad): en España y en Francia.
  { id: "ver por · provincias de España", url: PROVINCIAS, origen: "navegador", acciones: [{ abrir: "granularidad" }] },
  { id: "ver por · regiones de Francia", url: `/?n=1&a=pais:${CLAVE_PAIS.FRA}`, origen: "navegador", acciones: [{ abrir: "granularidad" }] },
  // Las divisiones del mundo, que desde C1 pasan por el cargador genérico (fase 3): un nivel bajo
  // una división en Francia (CGAZ), los niveles finos de gbOpen en Madagascar (2 a 4) y en India
  // (5), la frontera de detalle dentro de la vista (una región y, debajo, un departamento) y desde
  // el mundo (un país y una de sus regiones), el zoom y el Inspector de una división.
  { id: "divisiones · departamentos de Bretaña", url: `/?${DATO_POBLACION}&n=2&a=pais:${CLAVE_PAIS.FRA}/1:id:564216`, origen: "navegador" },
  { id: "divisiones · distritos de Analamanga", url: `/?n=2&a=pais:${CLAVE_PAIS.MDG}/1:id:566324`, origen: "navegador" },
  {
    id: "divisiones · comunas de Ambohidratrimo",
    url: `/?n=3&a=pais:${CLAVE_PAIS.MDG}/1:id:566324/2:id:593855`,
    origen: "navegador",
  },
  {
    id: "divisiones · fokontany de Mahitsy",
    url: `/?n=4&a=pais:${CLAVE_PAIS.MDG}/1:id:566324/2:id:593855/3:id:681172`,
    origen: "navegador",
  },
  {
    id: "divisiones · aldeas de Medipalli (India)",
    url: `/?n=5&a=pais:${CLAVE_PAIS.IND}/1:id:564154/2:id:587425/3:id:668327/4:id:753325`,
    origen: "navegador",
  },
  {
    id: "divisiones · Francia con Bretaña y Finistère desplegados",
    url: `/?n=1&a=pais:${CLAVE_PAIS.FRA}&ex=id:564216,2:id:583897`,
    origen: "navegador",
  },
  { id: "divisiones · el mundo con Francia y Bretaña desplegadas", url: `/?n=pais&ex=${CLAVE_PAIS.FRA},1:id:564216`, origen: "navegador" },
  // C2b, ronda 1: un nivel por encima del tope del servidor (35.010 comunas de Francia > 20.000),
  // que el cargador pide por padres (las regiones) en vez de dar un 400.
  { id: "divisiones · comunas de Francia (nivel 5, por padres)", url: `/?n=5&a=pais:${CLAVE_PAIS.FRA}`, origen: "navegador" },
  {
    id: "divisiones · regiones de Francia, +2",
    url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.FRA}`,
    origen: "navegador",
    acciones: zoom(veces(2, "Equal")),
  },
  {
    // Zoom profundo (C2b): los departamentos de Bretaña muy de cerca, sobre Finistère.
    id: "divisiones · departamentos de Bretaña, +4 al oeste",
    url: `/?${DATO_POBLACION}&n=2&a=pais:${CLAVE_PAIS.FRA}/1:id:564216`,
    origen: "navegador",
    acciones: zoom([...veces(4, "Equal"), ...veces(3, "ArrowLeft")]),
  },
  { id: "divisiones · inspector de Île-de-France", url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.FRA}&sel=id:564274`, origen: "navegador" },
  // Un nivel de gbOpen de un país grande (fase 3, S4a): las 6.821 ADM3 de la India, por país.
  { id: "divisiones · ADM3 de la India", url: `/?n=3&a=pais:${CLAVE_PAIS.IND}`, origen: "navegador" },
  // C9g: los dos niveles más hondos de la India. El 4 (7.143) cabe de una vez; el 5 (649.707 aldeas) no
  // cabe ni por padres y se pinta por el encuadre: al aterrizar, el contorno de la India con el aviso
  // encima (antes, solo el aviso, sin mapa). Desde el zoom del nivel (~10,8), las aldeas de la pantalla
  // (+6 con el teclado): entra con C9g en `main` (C14b), cuando el lado A ya tiene mapa al que acercarse.
  { id: "divisiones · ADM4 de la India", url: `/?n=4&a=pais:${CLAVE_PAIS.IND}`, origen: "navegador" },
  { id: "divisiones · aldeas de la India (nivel 5, por el encuadre)", url: `/?n=5&a=pais:${CLAVE_PAIS.IND}`, origen: "navegador" },
  {
    id: "divisiones · aldeas de la India, +6 (las de la pantalla)",
    url: `/?n=5&a=pais:${CLAVE_PAIS.IND}`,
    origen: "navegador",
    acciones: zoom(veces(6, "Equal")),
  },
  // C2b: los estados de EE. UU. con el dato por estado (el único país con dato por división) y la
  // misma vista y Francia en Natural Earth, donde un estado tiene otro polígono y la misma entidad.
  { id: "divisiones · estados de EE. UU., población", url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.USA}`, origen: "navegador" },
  {
    id: "divisiones · estados de EE. UU. en Natural Earth, población",
    url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.USA}&fr=natural_earth`,
    origen: "navegador",
  },
  { id: "divisiones · inspector de California, población", url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.USA}&sel=id:568414`, origen: "navegador" },
  {
    id: "divisiones · departamentos de Francia en Natural Earth",
    url: `/?${DATO_POBLACION}&n=1&a=pais:${CLAVE_PAIS.FRA}&fr=natural_earth`,
    origen: "navegador",
  },
  { id: "ver por · Alemania", url: `/?n=1&a=pais:${CLAVE_PAIS.DEU}`, origen: "navegador", acciones: [{ abrir: "granularidad" }] },
  // Los países por su entidad (C3): España un país más en el mapa mundial (seleccionada, desplegada
  // en sus comunidades y entrando en ellas), Francia y EE. UU. desde el mundo, el Inspector y la
  // Tabla por países, una subregión agrupada (la pertenencia de los países a su subregión), el mapa
  // histórico con una entidad seleccionada (con ISO-3 y sin él) y una unidad de Cliopatria, y el
  // enlace del explorador a una división (con el país por su clave en `a=`).
  { id: "países · España seleccionada en el mundo", url: `/?${DATO_POBLACION}&n=pais&sel=${CLAVE_PAIS.ESP}`, origen: "navegador" },
  { id: "países · España desplegada en sus comunidades", url: `/?${DATO_POBLACION}&n=pais&ex=${CLAVE_PAIS.ESP}`, origen: "navegador" },
  { id: "países · dentro de España, sus comunidades", url: `/?${DATO_POBLACION}&n=ccaa&a=pais:${CLAVE_PAIS.ESP}`, origen: "navegador" },
  { id: "países · Francia desplegada desde el mundo", url: `/?${DATO_POBLACION}&n=pais&ex=${CLAVE_PAIS.FRA}`, origen: "navegador" },
  { id: "países · EE. UU. desplegado desde el mundo", url: `/?${DATO_POBLACION}&n=pais&ex=${CLAVE_PAIS.USA}`, origen: "navegador" },
  { id: "países · inspector de Francia", url: `/?${DATO_POBLACION}&n=pais&sel=${CLAVE_PAIS.FRA}`, origen: "navegador" },
  {
    id: "países · tabla por países",
    url: `/?${DATO_POBLACION}&n=pais&panel=tabla`,
    origen: "navegador",
    ventana: { width: 1440, height: 2400 },
  },
  { id: "países · Europa Meridional agrupada", url: `/?${DATO_POBLACION}&n=pais&co=${S039}`, origen: "navegador" },
  {
    id: "histórico · OHM 1900 con España seleccionada",
    url: `/?${DATO_POBLACION}&n=pais&fr=openhistoricalmap&as=1900&sel=${CLAVE_PAIS.ESP}`,
    origen: "navegador",
  },
  // El mapa histórico con el fondo: donde la cartografía de un año no dibuja nada se ven los países
  // de hoy en gris (la capa de contexto, de defecto en las cartografías con fecha: ronda 1 de C3).
  { id: "histórico · OHM 1600 con el fondo", url: "/?n=pais&fr=openhistoricalmap&as=1600", origen: "navegador" },
  { id: "histórico · OHM 1800 con el fondo", url: `/?${DATO_POBLACION}&n=pais&fr=openhistoricalmap&as=1800`, origen: "navegador" },
  {
    id: "histórico · OHM 1900 con la Guayana británica seleccionada",
    url: `/?n=pais&fr=openhistoricalmap&as=1900&sel=${GUAYANA_BRITANICA}`,
    origen: "navegador",
  },
  {
    id: "histórico · Cliopatria 1500 con Ayutthaya seleccionada",
    url: `/?n=pais&fr=cliopatria&as=1500&sel=${encodeURIComponent("cliopatria:Ayutthaya Kingdom")}`,
    origen: "navegador",
  },
  {
    id: "explorador · el enlace al mapa de Finistère",
    url: `/?n=2&a=${encodeURIComponent(`pais:${CLAVE_PAIS.FRA}/1:id:564216`)}&sel=${encodeURIComponent("id:583897")}`,
    origen: "navegador",
  },
  // Las subregiones por su entidad (C4): el mundo por subregiones con dato y sin él, en inglés (sus
  // nombres llegan en el idioma del servidor), dentro de Europa Meridional, agrupada en el mapa de
  // países, el Inspector de una y la Tabla; y el escenario de Portugal a Europa Occidental (el contorno
  // efectivo de las dos subregiones por la forma general y su agregado), sembrado en el almacén.
  { id: "subregiones · el mundo por subregiones, población", url: `/?${DATO_POBLACION}&n=subregion`, origen: "navegador" },
  { id: "subregiones · el mundo por subregiones, sin dato", url: "/?n=subregion", origen: "navegador" },
  { id: "subregiones · en inglés", url: `/en?${DATO_POBLACION}&n=subregion`, origen: "navegador" },
  { id: "subregiones · en inglés, Europa Meridional agrupada", url: `/en?${DATO_POBLACION}&n=pais&co=${S039}`, origen: "navegador" },
  { id: "subregiones · dentro de Europa Meridional", url: `/?${DATO_POBLACION}&n=pais&a=subregion:${S039}`, origen: "navegador" },
  {
    id: "subregiones · en inglés, dentro de Europa Meridional",
    url: `/en?${DATO_POBLACION}&n=pais&a=subregion:${S039}`,
    origen: "navegador",
  },
  {
    id: "subregiones · inspector de Europa Meridional",
    url: `/?${DATO_POBLACION}&n=subregion&sel=${AGG_SUBREGION}${S039}`,
    origen: "navegador",
  },
  {
    id: "subregiones · inspector de Europa Meridional agrupada",
    url: `/?${DATO_POBLACION}&n=pais&co=${S039}&sel=${AGG_SUBREGION}${S039}`,
    origen: "navegador",
  },
  { id: "subregiones · tabla por subregiones", url: `/?${DATO_POBLACION}&n=subregion&panel=tabla`, origen: "navegador", ventana: ALTA },
  {
    id: "escenario · Portugal a Europa Occidental, por subregiones",
    url: `/?${DATO_POBLACION}&n=subregion`,
    origen: "navegador",
    ...PRT_A_OCCIDENTAL,
  },
  {
    id: "escenario · Portugal a Europa Occidental, las dos agrupadas",
    url: `/?${DATO_POBLACION}&n=pais&co=${S155},${S039}`,
    origen: "navegador",
    ...PRT_A_OCCIDENTAL,
  },
  {
    id: "escenario · Portugal a Europa Occidental, dentro de ella",
    url: `/?${DATO_POBLACION}&n=pais&a=subregion:${S155}`,
    origen: "navegador",
    ...PRT_A_OCCIDENTAL,
  },
  {
    id: "escenario · Portugal a Europa Occidental, tabla por subregiones",
    url: `/?${DATO_POBLACION}&n=subregion&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
    ...PRT_A_OCCIDENTAL,
  },
  {
    id: "escenario · Portugal a Europa Occidental, inspector",
    url: `/?${DATO_POBLACION}&n=subregion&sel=${AGG_SUBREGION}${S155}`,
    origen: "navegador",
    ...PRT_A_OCCIDENTAL,
  },
  // Las comunidades por su clave (C5a): por el cargador genérico y con su dato por entidad,
  // autocompletado en el servidor. Tres datos (uno que suma, uno ponderado y uno que solo se publica
  // por provincia y se completa), el resultado electoral, la Tabla, el Inspector de una, en inglés,
  // desplegada, agrupada entre provincias (y su Inspector), y tres escenarios (Burgos a La Rioja,
  // León independiente y un país virtual de tres comunidades), sembrados en el almacén. Y el «Hecho
  // cuando» de la fase: Francia y España por el mismo camino, cada una por su token en `a=`.
  { id: "comunidades · población (suma)", url: `/?${DATO_POBLACION}&n=ccaa`, origen: "navegador" },
  { id: "comunidades · renta per cápita (ponderada)", url: "/?d=ind:renta&n=ccaa", origen: "navegador" },
  {
    id: "comunidades · paro registrado (por provincia, completado)",
    url: "/?d=ind:paro_registrado&n=ccaa",
    origen: "navegador",
  },
  { id: "comunidades · resultado electoral", url: "/?d=resultado&n=ccaa", origen: "navegador" },
  { id: "comunidades · tabla por comunidades", url: `/?${DATO_POBLACION}&n=ccaa&panel=tabla`, origen: "navegador", ventana: ALTA },
  { id: "comunidades · inspector de Castilla y León", url: `/?${DATO_POBLACION}&n=ccaa&sel=${CYL}`, origen: "navegador" },
  { id: "comunidades · en inglés", url: `/en?${DATO_POBLACION}&n=ccaa`, origen: "navegador" },
  { id: "comunidades · Castilla y León desplegada", url: `/?${DATO_POBLACION}&n=ccaa&ex=${CYL}`, origen: "navegador" },
  { id: "comunidades · agrupada entre provincias", url: `/?${DATO_POBLACION}&n=provincia&co=${CYL}`, origen: "navegador" },
  {
    id: "comunidades · inspector de una agrupada",
    url: `/?${DATO_POBLACION}&n=provincia&co=${CYL}&sel=${AGG_COMUNIDAD}${CYL}`,
    origen: "navegador",
  },
  { id: "comunidades · municipios de La Rioja", url: `/?${DATO_POBLACION}&n=municipio&a=ccaa:${RIOJA}`, origen: "navegador" },
  { id: "escenario · Burgos a La Rioja, por comunidades", url: `/?${DATO_POBLACION}&n=ccaa`, origen: "navegador", ...BURGOS_A_RIOJA },
  { id: "escenario · Burgos a La Rioja, por provincias", url: `/?${DATO_POBLACION}&n=provincia`, origen: "navegador", ...BURGOS_A_RIOJA },
  {
    id: "escenario · Burgos a La Rioja, tabla por comunidades",
    url: `/?${DATO_POBLACION}&n=ccaa&panel=tabla`,
    origen: "navegador",
    ventana: ALTA,
    ...BURGOS_A_RIOJA,
  },
  {
    id: "escenario · Burgos a La Rioja, inspector de La Rioja",
    url: `/?${DATO_POBLACION}&n=ccaa&sel=${RIOJA}`,
    origen: "navegador",
    ...BURGOS_A_RIOJA,
  },
  { id: "escenario · Burgos a La Rioja, resultado electoral por comunidades", url: "/?d=resultado&n=ccaa", origen: "navegador", ...BURGOS_A_RIOJA },
  { id: "escenario · León independiente, por comunidades", url: `/?${DATO_POBLACION}&n=ccaa`, origen: "navegador", ...LEON_INDEPENDIENTE },
  { id: "escenario · León independiente, por provincias", url: `/?${DATO_POBLACION}&n=provincia`, origen: "navegador", ...LEON_INDEPENDIENTE },
  {
    id: "escenario · León independiente, inspector",
    url: `/?${DATO_POBLACION}&n=ccaa&sel=VIR:c5a-leon`,
    origen: "navegador",
    ...LEON_INDEPENDIENTE,
  },
  {
    id: "escenario · un país virtual de tres comunidades, el mundo",
    url: `/?${DATO_POBLACION}&n=pais`,
    origen: "navegador",
    ...VIRTUAL_DE_COMUNIDADES,
  },
  {
    id: "escenario · un país virtual de tres comunidades, por comunidades",
    url: `/?${DATO_POBLACION}&n=ccaa`,
    origen: "navegador",
    ...VIRTUAL_DE_COMUNIDADES,
  },
  {
    id: "hecho cuando · Francia por su código, CGAZ, nivel 1",
    url: "/?a=iso_3166_1_alpha3:FRA&fr=geoboundaries_cgaz&n=1",
    origen: "navegador",
  },
  {
    id: "hecho cuando · España por su clave, nivel 1",
    url: `/?a=${CLAVE_PAIS.ESP}&n=1`,
    origen: "navegador",
  },
  // Un enlace por la clave de una comunidad y un nivel por su profundidad (C5a, ronda 1): sus
  // provincias y sus municipios (prod abría `n=2` como el nivel 2 del mundo, rotulado con el número de
  // la entidad). Desde C5b, el mismo enlace en los dos lados.
  {
    id: "enlace · Castilla y León por su clave, nivel 2",
    url: `/?d=ind:poblacion&a=${CYL}&n=2`,
    origen: "navegador",
  },
  {
    id: "enlace · Castilla y León por su clave, nivel 3",
    url: `/?d=ind:poblacion&a=${CYL}&n=3`,
    origen: "navegador",
  },
  ...DE_C5B,
  ...DE_C6A,
  ...DE_C6B,
  ...DE_C7,
  ...DE_C8,
  ...DE_C9A,
  ...DE_C9B,
  ...DE_C10,
  ...DE_C12A,
  ...DE_C12B,
  ...DE_C12C,
  ...DE_C9C,
  ...DE_C11,
  ...DE_C11B,
  ...DE_D13A,
  ...DE_D13B,
  ...DE_H0,
  ...DE_P0B,
  // Los municipios y las secciones como adaptadores del camino general (fase 3, S4c): los 8.132
  // municipios de toda España; la Tabla de los de una provincia (sin ordenar: sigue el orden de la
  // geometría); el Inspector de una sección dentro de su municipio; y el zoom desde las provincias
  // hasta la banda de secciones, que se piden por el bbox de la pantalla.
  { id: "municipios · España, población", url: `/?${DATO_POBLACION}&n=municipio`, origen: "navegador" },
  {
    id: "tabla · población por municipios de Burgos",
    url: `/?${DATO_POBLACION}&n=municipio&a=provincia:${CLAVE_PROVINCIA["09"]}&panel=tabla`,
    origen: "navegador",
    ventana: { width: 1440, height: 2400 },
  },
  {
    id: "inspector · una sección de Burgos, renta",
    url: `/?d=ind:renta&n=seccion&a=provincia:${CLAVE_PROVINCIA["09"]}/municipio:${CLAVE_MUNICIPIO["09059"]}&sel=${CLAVE_SECCION["0905902002"]}`,
    origen: "navegador",
  },
  {
    // El encuadre inicial (toda España con Canarias) se centra en el golfo de Cádiz, a zoom ~4,7: un
    // paso de zoom, tres a la derecha y cinco arriba llevan el centro a Madrid, y cinco pasos más
    // (zoom 11) entran en la banda de secciones, que se piden por el bbox de la pantalla.
    id: "zoom 6 · provincias de España hasta las secciones de Madrid",
    url: PROVINCIAS,
    origen: "navegador",
    acciones: zoom(["Equal", ...veces(3, "ArrowRight"), ...veces(5, "ArrowUp"), ...veces(5, "Equal")]),
  },
];

function vistas(): { vistas: Vista[]; omitidas: Array<{ id: string; motivo: string }> } {
  const deCasos: Vista[] = CASOS.filter((c) => !sinEnlace(c)).map((c) => ({
    id: c.id,
    url: urlDeCaso(c),
    origen: "dorado de URLs",
  }));
  const frios: Vista[] = ENLACES_FRIOS.map((q) => ({ id: `enlace frío · ?${q}`, url: `/?${q}`, origen: "enlace frío" }));
  const omitidas = CASOS.filter(sinEnlace).map((c) => ({
    id: c.id,
    motivo: "las reasignaciones del escenario no viajan en la URL",
  }));
  return { vistas: [...deCasos, ...frios, ...DEL_NAVEGADOR].map(conLadoA), omitidas };
}

afterEach(() => {
  useAppStore.setState(INICIAL, true);
});

describe("vistas del comparador de dos builds", () => {
  it("coinciden con el dorado (e2e/vistas-comparar.json)", async () => {
    const doc = {
      comentario:
        "Generado por lib/__tests__/vistasComparar.test.ts (vitest -u): las vistas que abre e2e/comparar.mjs en los dos builds.",
      ventana: VENTANA,
      // La raíz en A, por el código de su escalera; en B, por su clave (fase 3, C9a): la misma unidad.
      equivalenciasA: EQUIVALENCIAS_RAIZ,
      ...vistas(),
    };
    await expect(`${JSON.stringify(doc, null, 2)}\n`).toMatchFileSnapshot(DORADO);
  });

  it("los ids no se repiten y toda vista lleva una URL de la aplicación", () => {
    const { vistas: vs } = vistas();
    expect(new Set(vs.map((v) => v.id)).size).toBe(vs.length);
    // `/en?…`: las de la versión en inglés (C4).
    for (const v of vs) expect(v.url, v.id).toMatch(/^\/(en)?\?.+/);
  });

  it("el lado A (C8) abre los mismos enlaces y escenarios que B; las de entidades se comparan por nombre", () => {
    const { vistas: vs } = vistas();
    for (const v of vs) {
      expect(v.urlA, v.id).toBeUndefined();
      expect(v.almacenA, v.id).toBeUndefined();
    }
    // Los municipios y las secciones, por su clave en los dos lados (A es C8).
    expect(vs.some((v) => /id(?::|%3A)283955/.test(v.url))).toBe(true);
    expect(vs.some((v) => /id(?::|%3A)298610/.test(v.url))).toBe(true);
    // La tabla del comparador: todos los municipios, cada uno con su número de clave.
    expect(Object.keys(EQUIV_MUNICIPIOS).length).toBe(8132);
    for (const [ine, clave] of Object.entries(CLAVE_MUNICIPIO)) expect(`id:${EQUIV_MUNICIPIOS[ine]}`, ine).toBe(clave);
    // La de las secciones (C8): las de Burgos, Madrid y las provincias que la rodean (la navegación por
    // zoom hasta las secciones acaba en Madrid, Soria o Guadalajara según cómo se asiente el mapa), cada
    // una con su número de clave.
    expect(Object.keys(EQUIV_SECCIONES).every((ine) => /^(05|09|16|19|28|40|42|45)\d{8}$/.test(ine))).toBe(true);
    for (const [ine, clave] of Object.entries(CLAVE_SECCION)) expect(`id:${EQUIV_SECCIONES[ine]}`, ine).toBe(clave);
    // Las de comunidades (en el nivel, el camino, lo agrupado, lo desplegado o la selección), por nombre.
    for (const v of vs.filter((x) => /n=ccaa\b/.test(x.url) || x.url.includes(AGG_COMUNIDAD) || x.url.includes("ccaa%3Aid") || x.url.includes("ccaa:id"))) {
      expect(v.identidad, v.id).toBe("nombre");
    }
    // Las de la escalera de España sin comunidad en el enlace, sin identidad por nombre.
    // (Salvo la que aleja hasta las comunidades: esa, por nombre, como las demás de comunidades.)
    const alejaAComunidades = (x: Vista) => (x.acciones ?? []).some((a) => "teclas" in a && a.teclas.includes("Minus"));
    for (const v of vs.filter((x) => /n=(provincia|municipio|seccion)\b/.test(x.url) && !conEntidades(x.url) && !alejaAComunidades(x))) {
      expect(v.identidad, v.id).toBeUndefined();
    }
    // Lo electoral por comunidades de C5b: dos generales, una simulación abierta con la interfaz y los
    // tres escenarios con el resultado.
    const c5b = vs.filter((v) => v.id.startsWith("C5b · "));
    expect(c5b.some((v) => v.url.includes(GENERALES_2019_11))).toBe(true);
    expect(c5b.filter((v) => v.acciones?.some((a) => "elegir" in a)).length).toBeGreaterThanOrEqual(2);
    for (const e of [BURGOS_A_RIOJA, LEON_INDEPENDIENTE, VIRTUAL_DE_COMUNIDADES]) {
      expect(c5b.some((v) => v.almacen === e.almacen && v.url.includes(RESULTADO))).toBe(true);
    }
  });

  it("cada caso del dorado de URLs es una vista o está omitido con motivo", () => {
    const { vistas: vs, omitidas } = vistas();
    const ids = new Set([...vs.map((v) => v.id), ...omitidas.map((o) => o.id)]);
    for (const c of CASOS) expect(ids.has(c.id), c.id).toBe(true);
  });
});
