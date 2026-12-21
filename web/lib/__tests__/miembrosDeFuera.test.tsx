// LOS MIEMBROS DE OTRO NIVEL EN EL PUNTO ÚNICO (fase 4, D6b). Lo que fija:
//   · cuáles entran (`miembrosDeFuera`): los de un grupo que el render de la vista no tiene
//     (`codigoRender` nulo), los del drill de un nivel que se pide por padre; por su entidad, sin
//     repetir, sin fusiones ni virtuales; uno de un nivel MÁS ALTO, no (se compone de la vista);
//   · su conversión (`respuestaDeFuera`): una fila por miembro, por su clave, cada una de su nivel, y
//     la respuesta del nivel de la vista sin ellas (también si la raíz se sirve con otro nombre);
//   · el transporte (`useIndicadorData`): la petición del nivel de la vista lleva `u=`, las de otros
//     niveles no; sus valores van en `fuera`, no en `byCodigo`; con un 400 se pide sin ellos; la clave
//     vieja (una Serie) nunca sustituye a una petición con miembros de otro nivel;
//   · la segunda línea de la ficha de hover y la fila del grupo en la exportación.

import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import type { Hierarchy } from "@/lib/core/hierarchy";
import type { MedidaEnNivel, RespuestaDatos } from "@/lib/core/datos";
import { aRespuestaIndicadores, respuestaDeFuera, type ConsultaIndicadores } from "@/lib/core/respuestaIndicadores";
import {
  agregadosDeGrupos, filasDeFuera, miembrosDeFuera, pintarGruposConFuera, useFilasDeFuera, useMiembrosDeFuera,
} from "@/lib/query/territorio/miembrosDeFuera";
import {
  aIndicadorResponse, aIndicadorResponseDeFuera, planDePeticion, ubicacionesRechazadas, useIndicadorData,
} from "@/lib/query/useIndicadorData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { esExpresionDefecto } from "@/lib/core/claveIndicador";
import { numeroDe, claveDeRanura } from "@/lib/core/fila";
import { useDatoCombinado } from "@/lib/query/useDatoCombinado";
import { useCeldasDatos } from "@/lib/query/territorio/useCeldas";
import { claveDato, type IndicadorReq } from "@/lib/query/evaluateQuery";
import { construirFicha } from "@/lib/core/tooltip";
import { filas as filasExportadas } from "@/lib/export/vista";
import { MAX_UBICACIONES } from "@/lib/core/datos";
import type { SelectionGroup } from "@/lib/types";
import type { Fila } from "@/lib/core/fila";
import { instalarRedDoble, trasCalma, traducidas } from "./_redDoble";
import { CLAVE_MUNICIPIO } from "./_paisesPorClave";
import { aplicar, claveProvincia, INICIAL, PERIODO, POBLACION_TOTAL, responderMismoValor, VALORES } from "./_mismoValor";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

// ─── Una jerarquía pequeña: el mundo, el país, comunidad, provincia, municipio (por padre), sección ───
const PROF: Record<string, number> = { pais: 0, ccaa: 1, provincia: 2, municipio: 3, seccion: 4 };
const PADRE: Record<string, string | null> = { pais: null, ccaa: "pais", provincia: "ccaa", municipio: "provincia", seccion: "municipio" };
const JERARQUIA = {
  levels: Object.keys(PROF).map((n) => ({ key: n, depth: PROF[n] })),
  level: (n: string) => (n in PROF ? { key: n, depth: PROF[n] } : null),
  parentLevel: (n: string) => PADRE[n] ?? null,
  // Los que se piden por padre (municipios y secciones) no los enumera la jerarquía.
  unidadesDe: (n: string) => (n === "municipio" || n === "seccion" ? [] : ["x"]),
} as unknown as Hierarchy;

const grupo = (miembros: { nivel: string; codigo: string }[], id = "g"): SelectionGroup => ({ id, label: "G", color: "#000", miembros });

describe("miembrosDeFuera", () => {
  it("los de un grupo que el render no tiene: un nivel más bajo o de otra rama; uno más alto o el mismo, no", () => {
    const g = grupo([
      { nivel: "provincia", codigo: "id:1" }, // el de la vista
      { nivel: "ccaa", codigo: "id:2" }, // más alto: se compone de las provincias
      { nivel: "municipio", codigo: "id:3" }, // más bajo
      { nivel: "seccion", codigo: "id:4" }, // más bajo
      { nivel: "otro", codigo: "id:5" }, // un nivel que la jerarquía no conoce
    ]);
    expect(miembrosDeFuera([g], [], "provincia", JERARQUIA, JERARQUIA)).toEqual([
      { nivel: "municipio", codigo: "id:3" },
      { nivel: "seccion", codigo: "id:4" },
    ]);
    // Viendo comunidades, la provincia también es de otro nivel.
    expect(miembrosDeFuera([g], [], "ccaa", JERARQUIA, JERARQUIA).map((m) => m.codigo)).toEqual(["id:1", "id:3", "id:4"]);
  });

  it("solo por su entidad, sin repetir (entre grupos y con el drill), sin fusiones ni virtuales, hasta el tope", () => {
    const a = grupo([
      { nivel: "municipio", codigo: "28079" }, // un código de otro esquema: no se sabe situar
      { nivel: "municipio", codigo: "id:3" },
      { nivel: "municipio", codigo: "FUS:x" },
      { nivel: "municipio", codigo: "VIR:y" },
    ], "a");
    const b = grupo([{ nivel: "municipio", codigo: "id:3" }, { nivel: "municipio", codigo: " id:6 " }], "b");
    expect(miembrosDeFuera([a, b], [{ nivel: "municipio", codigo: "id:3" }], "provincia", JERARQUIA, JERARQUIA)).toEqual([
      { nivel: "municipio", codigo: "id:3" },
      { nivel: "municipio", codigo: "id:6" },
    ]);
    const muchos = grupo(Array.from({ length: MAX_UBICACIONES + 5 }, (_x, i) => ({ nivel: "municipio", codigo: `id:${1000 + i}` })));
    expect(miembrosDeFuera([muchos], [], "provincia", JERARQUIA, JERARQUIA)).toHaveLength(MAX_UBICACIONES);
  });

  it("del drill, solo los de un nivel que se pide por padre (el municipio cuyas secciones se ven)", () => {
    const drill = [{ nivel: "ccaa", codigo: "id:2" }, { nivel: "provincia", codigo: "id:1" }, { nivel: "municipio", codigo: "id:3" }];
    expect(miembrosDeFuera([], drill, "seccion", JERARQUIA, JERARQUIA)).toEqual([{ nivel: "municipio", codigo: "id:3" }]);
    // Viendo los municipios de una provincia, ninguno: la provincia y la comunidad no se piden por padre.
    expect(miembrosDeFuera([], drill.slice(0, 2), "municipio", JERARQUIA, JERARQUIA)).toEqual([]);
  });

  it("sus filas, sin dato y por su clave; el nombre, el que se sepa", () => {
    expect(filasDeFuera([{ nivel: "municipio", codigo: "id:3" }])).toEqual([{ id: -1, clave: "id:3", nombre: "id:3" }]);
    expect(filasDeFuera([{ nivel: "municipio", codigo: "id:3" }], () => "Madrid")[0]!.nombre).toBe("Madrid");
  });
});

// ─── La conversión ────────────────────────────────────────────────────────────
const FLAGS = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" } as const;
function conSueltas(nivelVista = "provincia"): RespuestaDatos {
  const enNivel = (periodo: string, extra: Partial<MedidaEnNivel> = {}) =>
    ({ estado: "ok", frecuencia: "anual", anioServido: Number(periodo), periodoServido: periodo, resolucion: {}, cobertura: [], ...extra }) as MedidaEnNivel;
  return {
    v: 1,
    periodos: [{ periodo: "2021", fecha: "2021-01-01", anio: 2021, frecuencia: "anual" }, { periodo: "2019", fecha: "2019-01-01", anio: 2019, frecuencia: "anual" }],
    ubicaciones: [
      { entidad: 101, codigo: "01", nivel: nivelVista },
      { entidad: 102, codigo: "02", nivel: nivelVista },
      { entidad: 300, codigo: "28079", nivel: "municipio" },
    ],
    series: [
      { medida: 0, serie: 1, sourceId: "ine", dataset: "ine", nombre: null, vintage: null, unidad: null, licencia: FLAGS, atribucion: null },
      { medida: 0, serie: 2, sourceId: "padron", dataset: "padron", nombre: null, vintage: null, unidad: null, licencia: FLAGS, atribucion: null },
    ],
    medidas: [{
      clave: "ind:x", pedida: { indicador: "poblacion" }, indicador: "poblacion", dimensiones: {}, estado: "ok",
      porNivel: { [nivelVista]: enNivel("2021"), municipio: enNivel("2019", { hoy: { licencia: { fuente: "padron", ...FLAGS } } }) },
    }],
    filas: { s: [0, 0, 1], u: [0, 1, 2], p: [0, 0, 1], v: [10, 20, 7], o: { 2: { tipo: "reconstruido", nivelOrigen: "seccion", nHijos: 3, nHijosTotal: 4 } } as never },
  };
}
const C = (extra: Partial<ConsultaIndicadores> = {}): ConsultaIndicadores => ({
  indicador: "poblacion", nivel: "provincia", completar: false, procedencia: false, entidad: true, ...extra,
});

describe("respuestaDeFuera y la respuesta de la vista con miembros de otro nivel", () => {
  it("una fila por miembro pedido, por su clave, con su procedencia; el periodo y la licencia, los de su nivel", () => {
    const r = respuestaDeFuera(conSueltas(), C(), ["id:300"]);
    expect(r.items).toEqual([{ clave: "id:300", valor: 7, procedencia: { tipo: "reconstruido", nivelOrigen: "seccion", nHijos: 3, nHijosTotal: 4 } }]);
    expect(r.periodo).toBe("2019");
    expect(r.licencia).toMatchObject({ fuente: "padron" });
    // Lo que no se pidió como suelto no entra, ni las filas de la vista (aunque una sea de la misma entidad).
    expect(respuestaDeFuera(conSueltas(), C(), ["id:999"]).items).toEqual([]);
    expect(respuestaDeFuera(conSueltas(), C(), ["id:101", "id:300"]).items.map((i) => i.clave)).toEqual(["id:300"]);
    expect(respuestaDeFuera(conSueltas(), C(), []).items).toEqual([]);
  });

  it("la respuesta de la vista no lleva las sueltas, y su nivel es el pedido aunque se sirva con otro nombre", () => {
    expect(aRespuestaIndicadores(conSueltas(), C(), { fuera: ["id:300"] }).items.map((i) => i.clave)).toEqual(["01", "02"]);
    // La raíz como unidad: pedido `nacion`, servido `nacional`, y la suelta en `municipio`.
    const raiz = aRespuestaIndicadores(conSueltas("nacional"), C({ nivel: "nacion" }), { fuera: ["id:300"] });
    expect(raiz.items.map((i) => i.clave)).toEqual(["01", "02"]);
    expect(raiz.periodo).toBe("2021");
    // Sin decir cuáles son las sueltas, con dos niveles servidos no se sabría cuál es el de la vista.
    expect(aRespuestaIndicadores(conSueltas("nacional"), C({ nivel: "nacion" })).items).toEqual([]);
    expect(respuestaDeFuera(conSueltas("nacional"), C({ nivel: "nacion" }), ["id:300"]).items.map((i) => i.clave)).toEqual(["id:300"]);
  });

  it("la conversión de la caché (`aIndicadorResponse`) es por respuesta, pregunta Y miembros: la misma respuesta con otros miembros es otra", () => {
    const x = conSueltas("nacional");
    const c = C({ nivel: "nacion" });
    expect(aIndicadorResponse(x, c)!.items).toEqual([]);
    expect(aIndicadorResponse(x, c, ["id:300"])!.items.map((i) => i.clave)).toEqual(["01", "02"]);
    // La misma pregunta y los mismos miembros: el mismo objeto.
    expect(aIndicadorResponse(x, c, ["id:300"])).toBe(aIndicadorResponse(x, c, ["id:300"]));
  });

  it("la conversión de los miembros de la caché (`aIndicadorResponseDeFuera`) es también por los miembros con que se pidió", () => {
    const x = conSueltas("nacional");
    const c = C({ nivel: "nacion" });
    expect(aIndicadorResponseDeFuera(x, c, ["id:300"])!.items.map((i) => i.clave)).toEqual(["id:300"]);
    // Pedida con un miembro del nivel servido de la vista: ese es el de los miembros, y `id:300`, de la vista.
    const otra = aIndicadorResponseDeFuera(x, c, ["id:300"], ["id:101"])!;
    expect(otra.items).toEqual(respuestaDeFuera(x, c, ["id:300"], ["id:101"]).items);
    expect(otra.items).toEqual([]);
  });

  it("la de los miembros, con los miembros con que se pidió (`pedidas`) para saber el nivel de la vista", () => {
    // La reserva: la respuesta se pidió con `id:300`; ahora no hay ningún miembro de ese nivel.
    expect(respuestaDeFuera(conSueltas("nacional"), C({ nivel: "nacion" }), ["id:301"], ["id:300"]).items).toEqual([]);
    expect(respuestaDeFuera(conSueltas("nacional"), C({ nivel: "nacion" }), ["id:300"], ["id:300", "id:301"]).items.map((i) => i.clave)).toEqual(["id:300"]);
  });
});

// ─── El transporte ────────────────────────────────────────────────────────────
const BURGOS = claveProvincia("09");
const MADRID_M = CLAVE_MUNICIPIO["28079"];
const GRUPO: SelectionGroup = {
  id: "g-mv", label: "Burgos y Madrid ciudad", color: "#1f77b4",
  miembros: [{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: MADRID_M }],
};
const POB: IndicadorReq[] = [{ codigo: "poblacion", dimensiones: { normalizacion: "total" }, periodo: PERIODO }];
const CLAVE = claveDato(POB[0]!);

let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
beforeEach(() => {
  useAppStore.setState(INICIAL, true);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  qc.clear();
  useAppStore.setState(INICIAL, true);
});
const datos = (pedidas: string[]) => pedidas.filter((u) => u.startsWith("/api/datos?"));
/** Como `trasCalma`, pero solo con las peticiones de datos (`["datos", …]`). */
async function calmaDeDatos(q: QueryClient): Promise<void> {
  let seguidas = 0;
  for (let i = 0; i < 500 && seguidas < 5; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    seguidas = q.isFetching({ queryKey: ["datos"] }) === 0 ? seguidas + 1 : 0;
  }
  expect(seguidas).toBe(5);
}

describe("useIndicadorData con miembros de otro nivel", () => {
  it("la petición del nivel de la vista lleva `u=`; su valor va en `fuera`, no entre las filas de la vista", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    const red = instalarRedDoble(responderMismoValor);
    const { result } = renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await trasCalma(qc);
    expect(datos(red.pedidas())).toHaveLength(1);
    expect(datos(red.pedidas())[0]).toContain(`u=${MADRID_M}`);
    expect(result.current.byCodigo.get(CLAVE)?.has(MADRID_M)).toBe(false);
    expect(result.current.fuera?.byCodigo.get(CLAVE)?.get(MADRID_M)).toBe(VALORES.poblacion.municipio[PERIODO]["28079"]);
    expect(result.current.fuera?.periodoByCodigo.get(CLAVE)).toBe(PERIODO);
  });

  it("mientras no se sabe cuáles son (la jerarquía aún viaja), se espera: no se pide sin ellas y luego con ellas", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    const red = instalarRedDoble(responderMismoValor);
    // Las respuestas de la raíz (de las que sale la jerarquía) llegan tarde; la del mundo (de la que sale
    // dónde se pide), enseguida.
    const doble = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => {
      if (String(u).startsWith("/api/ubicaciones?ambito=id:281531")) await new Promise((r) => setTimeout(r, 120));
      return doble(u);
    }));
    renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await trasCalma(qc, 2000);
    expect(datos(red.pedidas())).toHaveLength(1);
    expect(datos(red.pedidas())[0]).toContain(`u=${MADRID_M}`);
  });

  it("con un paso del drill que aún es el token de un enlace (`a=id:N`), se espera a que se resuelva", async () => {
    aplicar({ nivel: "seccion", indicador: POBLACION_TOTAL });
    useAppStore.setState({ drillPath: [{ nivel: "id", codigo: "283955" }] });
    instalarRedDoble(responderMismoValor);
    const { result } = renderHook(() => useMiembrosDeFuera(), { wrapper });
    await trasCalma(qc);
    expect(result.current).toMatchObject({ listo: false, claves: [] });
    // Resuelto (lo hace `ResolverAmbitoEnlace`): el municipio, por su clave, entra.
    await act(async () => {
      useAppStore.setState({ drillPath: [{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: "id:283955" }] });
    });
    await trasCalma(qc);
    expect(result.current).toMatchObject({ listo: true, claves: ["id:283955"] });
  });

  it("a otro nivel (el de las piezas, otro nivel cualquiera) no", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    const red = instalarRedDoble(responderMismoValor);
    const { result } = renderHook(() => useIndicadorData(useRef(POB).current, "ccaa"), { wrapper });
    await trasCalma(qc);
    expect(datos(red.pedidas()).every((u) => !u.includes("u="))).toBe(true);
    expect(result.current.fuera?.byCodigo.size).toBe(0);
  });

  it("sin miembros de otro nivel, la de siempre (sin `u=`, `fuera` vacío)", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [grupo([{ nivel: "provincia", codigo: BURGOS }])] });
    const red = instalarRedDoble(responderMismoValor);
    const { result } = renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await trasCalma(qc);
    expect(datos(red.pedidas()).every((u) => !u.includes("u="))).toBe(true);
    expect(result.current.fuera?.byCodigo.size).toBe(0);
  });

  it("si el servidor no admite las sueltas (400), se pide sin ellas: la vista con su dato", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    const red = instalarRedDoble(responderMismoValor);
    // El servidor no admite las sueltas: un 400 a la petición con `u=` (el doble responde a lo demás).
    const doble = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn((u: RequestInfo | URL) =>
      String(u).startsWith("/api/datos?") && String(u).includes("u=")
        ? Promise.resolve(new Response(JSON.stringify({ error: "bad_request" }), { status: 400 }))
        : doble(u)));
    const { result } = renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await trasCalma(qc);
    // La que da 400 no la anota el doble (no llega a él): solo la de sin sueltas.
    expect(datos(red.pedidas())).toHaveLength(1);
    expect(datos(red.pedidas())[0]).not.toContain("u=");
    expect(result.current.byCodigo.get(CLAVE)?.get(BURGOS)).toBe(VALORES.poblacion.provincia[PERIODO]["09"]);
    expect(result.current.fuera?.byCodigo.get(CLAVE)?.size ?? 0).toBe(0);
  });

  it("un miembro que el servidor no resuelve (404) no se lleva a los demás: se quita ESE y se pide el resto", async () => {
    const MALO = "id:999999999";
    const conMalo: SelectionGroup = { ...GRUPO, miembros: [...GRUPO.miembros, { nivel: "municipio", codigo: MALO }] };
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [conMalo] });
    const red = instalarRedDoble(responderMismoValor);
    const doble = globalThis.fetch;
    const rechazadas: string[] = [];
    // El servidor de verdad: 404 nombrando la ubicación que no encuentra (la primera).
    vi.stubGlobal("fetch", vi.fn((u: RequestInfo | URL) => {
      if (String(u).startsWith("/api/datos?") && String(u).includes(MALO)) {
        rechazadas.push(String(u));
        return Promise.resolve(new Response(JSON.stringify({ error: "not_found", message: `ubicación no encontrada: ${MALO}` }), { status: 404 }));
      }
      return doble(u);
    }));
    const { result } = renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    // La jerarquía reintenta situar al miembro que no existe (`["ubicaciones", …]`): se espera a los datos.
    await calmaDeDatos(qc);
    expect(rechazadas).toHaveLength(1);
    expect(rechazadas[0]).toContain(`u=${MADRID_M},${MALO}`);
    // Una sola petición más (la del resto), como antes era una (la de sin sueltas): con Madrid y sin el malo.
    expect(datos(red.pedidas())).toHaveLength(1);
    expect(datos(red.pedidas())[0]).toContain(`u=${MADRID_M}`);
    expect(datos(red.pedidas())[0]).not.toContain(MALO);
    expect(result.current.fuera?.byCodigo.get(CLAVE)?.get(MADRID_M)).toBe(VALORES.poblacion.municipio[PERIODO]["28079"]);
    expect(result.current.fuera?.byCodigo.get(CLAVE)?.has(MALO)).toBe(false);
    expect(result.current.byCodigo.get(CLAVE)?.get(BURGOS)).toBe(VALORES.poblacion.provincia[PERIODO]["09"]);
  });

  it("`ubicacionesRechazadas`: las que nombra el motivo, enteras", () => {
    const fuera = ["id:12", "id:123", "id:7"];
    expect(ubicacionesRechazadas("ubicación no encontrada: id:123", fuera)).toEqual(["id:123"]);
    expect(ubicacionesRechazadas("ubicación no encontrada: id:12", fuera)).toEqual(["id:12"]);
    expect(ubicacionesRechazadas("la ubicación id:7 no tiene nivel del dato", fuera)).toEqual(["id:7"]);
    expect(ubicacionesRechazadas("indicador desconocido: x", fuera)).toEqual([]);
    expect(ubicacionesRechazadas("", fuera)).toEqual([]);
    // `xid:12` o `id:12a` no son la clave `id:12`.
    expect(ubicacionesRechazadas("ubicación no encontrada: xid:12 id:12a", fuera)).toEqual([]);
  });

  it("al quitar o añadir un miembro de otro nivel, la vista conserva su dato mientras llega la respuesta nueva", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    const red = instalarRedDoble(responderMismoValor);
    const doble = globalThis.fetch;
    let espera = 0;
    vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => {
      if (espera > 0 && String(u).startsWith("/api/datos?")) await new Promise((r) => setTimeout(r, espera));
      return doble(u);
    }));
    const { result } = renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await trasCalma(qc);
    const burgos = VALORES.poblacion.provincia[PERIODO]["09"];
    const madrid = VALORES.poblacion.municipio[PERIODO]["28079"];
    expect(result.current.byCodigo.get(CLAVE)?.get(BURGOS)).toBe(burgos);

    // Quitar Madrid ciudad: otra pregunta (sin `u=`), que tarda; mientras, el dato de la vista sigue.
    espera = 200;
    await act(async () => {
      useAppStore.setState({ selectionGroups: [{ ...GRUPO, miembros: [GRUPO.miembros[0]!] }] });
    });
    expect(qc.isFetching()).toBeGreaterThan(0);
    expect(result.current.loading).toBe(false);
    expect(result.current.byCodigo.get(CLAVE)?.get(BURGOS)).toBe(burgos);
    expect(result.current.fuera?.byCodigo.size ?? 0).toBe(0);
    await trasCalma(qc);
    expect(result.current.byCodigo.get(CLAVE)?.get(BURGOS)).toBe(burgos);
    expect(datos(red.pedidas())).toHaveLength(2);

    // Volver a ponerlo: esa pregunta ya está en la caché, sin pedir nada.
    await act(async () => {
      useAppStore.setState({ selectionGroups: [GRUPO] });
    });
    expect(qc.isFetching()).toBe(0);
    expect(result.current.fuera?.byCodigo.get(CLAVE)?.get(MADRID_M)).toBe(madrid);
    expect(datos(red.pedidas())).toHaveLength(2);

    // Añadir otro (un municipio nuevo): se pide; mientras, la vista y Madrid conservan su valor.
    const OTRO = CLAVE_MUNICIPIO["09059"]!;
    await act(async () => {
      useAppStore.setState({ selectionGroups: [{ ...GRUPO, miembros: [...GRUPO.miembros, { nivel: "municipio", codigo: OTRO }] }] });
    });
    expect(qc.isFetching()).toBeGreaterThan(0);
    expect(result.current.byCodigo.get(CLAVE)?.get(BURGOS)).toBe(burgos);
    expect(result.current.fuera?.byCodigo.get(CLAVE)?.get(MADRID_M)).toBe(madrid);
    await trasCalma(qc);
    expect(datos(red.pedidas())).toHaveLength(3);
    expect(datos(red.pedidas()).filter((u) => u.includes(OTRO) && u.includes(MADRID_M))).toHaveLength(1);
    expect(result.current.fuera?.byCodigo.get(CLAVE)?.get(MADRID_M)).toBe(madrid);
    expect(result.current.byCodigo.get(CLAVE)?.get(BURGOS)).toBe(burgos);
  });

  it("la clave de la caché con la expresión por defecto plegada lleva sus miembros (`u=`): otros miembros, otra petición", () => {
    const req = POB[0]!;
    expect(esExpresionDefecto(req.codigo, req.dimensiones!)).toBe(true);
    const donde = { ambito: "id:281531", cartografia: "ign_es", nivel: "provincia" };
    const plan = (fuera: string[]) =>
      planDePeticion(req, claveDato(req), { nivel: "provincia", porEntidad: true }, "provincia", true, donde, fuera).datos!;
    const sin = plan([]);
    const con = plan([MADRID_M]);
    expect(String(con.clave[1])).toContain(`u=${MADRID_M}`);
    expect(con.clave).not.toEqual(sin.clave);
    expect(plan([MADRID_M, "id:7"]).clave).not.toEqual(con.clave);
    // La pregunta (sin `u=`) es la misma: la de la reserva.
    expect(con.claveSola).toBe(sin.claveSola);
    expect(con.claveSola).toBe(String(sin.clave[1]));
  });

  it("mientras no se sabe cuáles son los miembros (un paso del drill sin resolver), no se pide nada; luego, con ellos", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL });
    useAppStore.setState({ drillPath: [{ nivel: "id", codigo: "283955" }] });
    const red = instalarRedDoble(responderMismoValor);
    const medidas = [{ kind: "indicador" as const, codigo: "poblacion", dimensiones: { normalizacion: "total" } }];
    renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await trasCalma(qc);
    expect(datos(red.pedidas())).toEqual([]);
    await act(async () => {
      useAppStore.setState({ drillPath: [{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: "id:283955" }] });
    });
    await trasCalma(qc);
    expect(datos(red.pedidas())).toHaveLength(1);
    expect(datos(red.pedidas())[0]).toContain("u=id:283955");
    void medidas;
  });

  it("las celdas del contrato (`useCeldasDatos`) tampoco piden mientras no se sabe cuáles son", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL });
    useAppStore.setState({ drillPath: [{ nivel: "id", codigo: "283955" }] });
    const red = instalarRedDoble(responderMismoValor);
    const medidas = [{ kind: "indicador" as const, codigo: "poblacion", dimensiones: { normalizacion: "total" } }];
    renderHook(() => useCeldasDatos({ medidas: useRef(medidas).current, eje: "vista" }), { wrapper });
    await trasCalma(qc);
    expect(datos(red.pedidas())).toEqual([]);
    await act(async () => {
      useAppStore.setState({ drillPath: [{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: "id:283955" }] });
    });
    await trasCalma(qc);
    expect(datos(red.pedidas())).toHaveLength(1);
    expect(datos(red.pedidas())[0]).toContain("u=id:283955");
  });

  it("el valor de un miembro de otro nivel lleva las ediciones del escenario (`enriquecerFuera` con sus overrides)", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    useAppStore.setState({
      simVersions: [{ id: "v1", nombre: "v1", indicadores: { [MADRID_M]: { [CLAVE]: 12_345 } } }] as never,
      activeVersionId: "v1",
    });
    instalarRedDoble(responderMismoValor);
    const { result } = renderHook(() => {
      const { enriquecerFuera } = useDatoActivo();
      return enriquecerFuera(useFilasDeFuera());
    }, { wrapper });
    await trasCalma(qc);
    expect(result.current).toHaveLength(1);
    expect(numeroDe(result.current[0]!, claveDeRanura(CLAVE))).toBe(12_345);
  });

  it("la clave vieja recibe lo del nivel de la vista leído CON sus miembros (la raíz como unidad, servida con otro nombre)", async () => {
    const g = grupo([{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: "id:300" }]);
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [g] });
    instalarRedDoble(responderMismoValor);
    const doble = globalThis.fetch;
    // El servidor sirve el nivel de la vista con otro nombre (`nacional`) y el miembro en el suyo.
    vi.stubGlobal("fetch", vi.fn((u: RequestInfo | URL) =>
      String(u).startsWith("/api/datos?")
        ? Promise.resolve(new Response(JSON.stringify(conSueltas("nacional")), { status: 200 }))
        : doble(u)));
    const { result } = renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    // La jerarquía reintenta situar `id:300`, que el doble no conoce: se espera a los datos.
    await calmaDeDatos(qc);
    expect([...(result.current.byCodigo.get(CLAVE)?.keys() ?? [])]).toEqual(["id:101", "id:102"]);
    // La clave vieja de esta pregunta: `["indicador", nivel, clave de la petición, completar, entidad]`.
    const viejas = qc.getQueryCache().findAll({ queryKey: ["indicador", "provincia"] });
    expect(viejas).toHaveLength(1);
    expect((viejas[0]!.state.data as { items: { clave: string }[] }).items.map((i) => i.clave)).toEqual(["01", "02"]);
  });

  it("la reserva se lee con SUS miembros: cambiar el miembro no vacía la vista servida con otro nombre", async () => {
    const g = (codigo: string) => grupo([{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo }]);
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [g("id:300")] });
    instalarRedDoble(responderMismoValor);
    const doble = globalThis.fetch;
    let espera = 0;
    // El servidor sirve el nivel de la vista con otro nombre (`nacional`) y el miembro en el suyo.
    vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => {
      if (!String(u).startsWith("/api/datos?")) return doble(u);
      if (espera > 0) await new Promise((r) => setTimeout(r, espera));
      return new Response(JSON.stringify(conSueltas("nacional")), { status: 200 });
    }));
    const { result } = renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await calmaDeDatos(qc);
    expect([...(result.current.byCodigo.get(CLAVE)?.keys() ?? [])]).toEqual(["id:101", "id:102"]);
    // Otro municipio (que esa respuesta no trae): mientras llega, la de antes, leída con `id:300`.
    espera = 300;
    await act(async () => {
      useAppStore.setState({ selectionGroups: [g("id:301")] });
    });
    expect(qc.isFetching({ queryKey: ["datos"] })).toBeGreaterThan(0);
    expect([...(result.current.byCodigo.get(CLAVE)?.keys() ?? [])]).toEqual(["id:101", "id:102"]);
  });

  it("la clave vieja (la que llena una Serie) no sustituye a una petición con sueltas", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    instalarRedDoble(responderMismoValor);
    // Una Serie ya pidió la ruta vieja de esa pregunta (su clave, sin las sueltas).
    const vieja = { items: [{ clave: "09", entidad_id: Number(BURGOS.slice(3)), valor: 1 }], periodo: PERIODO, licencia: null };
    const { result: sinGrupo } = renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await trasCalma(qc);
    const claves = qc.getQueryCache().findAll({ queryKey: ["indicador"] }).map((q) => q.queryKey);
    void sinGrupo;
    for (const k of claves) qc.setQueryData(k, vieja);
    const { result } = renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await trasCalma(qc);
    expect(result.current.fuera?.byCodigo.get(CLAVE)?.get(MADRID_M)).toBe(VALORES.poblacion.municipio[PERIODO]["28079"]);
    expect(result.current.byCodigo.get(CLAVE)?.get(BURGOS)).toBe(VALORES.poblacion.provincia[PERIODO]["09"]);
  });

  it("con varias fuentes, la combinación conserva lo de los miembros de otro nivel (de la primaria)", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    useAppStore.setState({ dato: { ...useAppStore.getState().dato, dataset: "ine", fuentesExtra: [{ dataset: "otra" }] } });
    instalarRedDoble(responderMismoValor);
    const reqs: IndicadorReq[] = [{ ...POB[0]!, dataset: "ine" }];
    const { result } = renderHook(() => useDatoCombinado(useRef(reqs).current), { wrapper });
    await trasCalma(qc);
    expect(result.current.combinacion).not.toBeNull();
    expect(result.current.fuera?.byCodigo.get(claveDato(reqs[0]!))?.get(MADRID_M)).toBe(VALORES.poblacion.municipio[PERIODO]["28079"]);
  });

  it("la fuente extra se pide por el punto único, como la primaria: ninguna petición de valores a la ruta vieja (D12)", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    useAppStore.setState({ dato: { ...useAppStore.getState().dato, dataset: "ine", fuentesExtra: [{ dataset: "otra" }] } });
    const red = instalarRedDoble(responderMismoValor);
    const reqs: IndicadorReq[] = [{ ...POB[0]!, dataset: "ine" }];
    const { result } = renderHook(() => useDatoCombinado(useRef(reqs).current), { wrapper });
    await trasCalma(qc);
    expect(result.current.combinacion).not.toBeNull();
    expect(red.pedidas().filter((u) => u.startsWith("/api/indicadores?") && u.includes("nivel="))).toEqual([]);
    // Una petición por fuente: la primaria (con sus sueltas) y la extra (sin ellas, como hasta ahora).
    const pedidas = datos(red.pedidas());
    expect(pedidas.filter((u) => u.includes("otra"))).toHaveLength(1);
    expect(pedidas.filter((u) => u.includes("otra"))[0]).not.toContain("u=");
  });

  it("las celdas del contrato (`useCeldasDatos`, el eje de la vista) leen la MISMA petición, con sus sueltas", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    const red = instalarRedDoble(responderMismoValor);
    const medidas = [{ kind: "indicador" as const, codigo: "poblacion", dimensiones: { normalizacion: "total" } }];
    renderHook(() => {
      useIndicadorData(useRef(POB).current);
      return useCeldasDatos({ medidas: useRef(medidas).current, eje: "vista" });
    }, { wrapper });
    await trasCalma(qc);
    expect(datos(red.pedidas())).toHaveLength(1);
    expect(datos(red.pedidas())[0]).toContain(`u=${MADRID_M}`);
  });

  it("el doble de pruebas escribe la pregunta con sus sueltas", async () => {
    aplicar({ nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [GRUPO] });
    const red = instalarRedDoble(responderMismoValor);
    renderHook(() => useIndicadorData(useRef(POB).current), { wrapper });
    await trasCalma(qc);
    expect(traducidas(red.pedidas())).toContain(
      `/api/indicadores?completar=1&dim={"normalizacion":"total"}&entidad=1&indicador=poblacion&nivel=provincia&periodo=${PERIODO}&u=${MADRID_M}`,
    );
  });
});

// ─── Las superficies ──────────────────────────────────────────────────────────
describe("el grupo con sus miembros de otro nivel en el mapa, el hover y la exportación", () => {
  const clave = "poblacion";
  const fila = (c: string, v: number): Fila => (conColumnas({ id: 0, clave: c, nombre: c, indicadores: { [clave]: v } }));
  const JER = {
    ...JERARQUIA, level: (n: string) => JERARQUIA.level(n), parentOf: () => null, childLevel: () => null, ancestros: () => [],
  } as unknown as Hierarchy;
  const g = grupo([{ nivel: "provincia", codigo: "id:1" }, { nivel: "municipio", codigo: "id:3" }]);
  const opts = { fallback: { hierarchy: JER, nivel: "provincia" } };

  it("pinta los de la vista con el valor del grupo, que cuenta los de fuera; los de fuera no se pintan", () => {
    const vista = [fila("id:1", 100), fila("id:2", 50)];
    const p = pintarGruposConFuera(vista, [fila("id:3", 7)], [g], opts);
    expect(p.items.map((i) => i.clave)).toEqual(["id:1", "id:2"]);
    expect(columnas(p.items[0]!).indicadores?.[clave]).toBe(107);
    expect(columnas(p.items[1]!).indicadores?.[clave]).toBe(50);
    // Sin los de fuera, la de siempre.
    expect(columnas(pintarGruposConFuera(vista, [], [g], opts).items[0]!).indicadores?.[clave]).toBe(100);
    expect(agregadosDeGrupos(vista, [fila("id:3", 7)], [g, grupo([], "vacio")], opts).map((a) => columnas(a).indicadores?.[clave])).toEqual([107]);
  });

  it("la ficha de hover: el dato propio y, debajo, el del grupo; la exportación, una fila por grupo", () => {
    const f = construirFicha(fila("id:1", 100), {
      nivelLabel: "Provincia",
      dato: { label: "Población", valor: 100, tipo: "numero" },
      grupo: { label: "G", valor: 107, tipo: "numero", procedencia: { tipo: "reconstruido", nivelOrigen: null, nHijos: 2, nHijosTotal: 2 } },
    }, "es");
    expect(f.filas.map((x) => [x.label, x.valor, x.nota ?? null])).toEqual([
      ["Población", "100", null],
      ["Grupo «G»", "107", "reconstruido desde 2 de 2"],
    ]);
    const exportadas = filasExportadas({
      items: [fila("id:1", 100)], grupos: [{ ...fila("g", 107), nombre: "G" }], metrica: { kind: "indicador", codigo: clave },
      etiquetaValor: "x", nivel: "provincia", creditos: [],
    }, "es");
    expect(exportadas.at(-1)).toEqual({ codigo: "", nombre: "G", valor: 107 });
  });

  it("con comparación no hay filas de grupo: ni por ubicación (dos bloques) ni en el tiempo", () => {
    const clave = "poblacion";
    const fila = (c: string, v: number): Fila => conColumnas({ id: 0, clave: c, nombre: c, indicadores: { [clave]: v } });
    const base = {
      items: [fila("id:1", 100)], grupos: [{ ...fila("g", 107), nombre: "G" }], metrica: { kind: "indicador" as const, codigo: clave },
      etiquetaValor: "x", nivel: "provincia", creditos: [],
    };
    const porUbicacion = filasExportadas({
      ...base, comparacion: { eje: "ubicacion", itemsB: [fila("id:2", 5)], etiquetaA: "A", etiquetaB: "B", tipo: "entero" } as never,
    }, "es");
    expect(porUbicacion.map((f) => [f.nombre, f.valor, (f as { ambito?: string }).ambito])).toEqual([["id:1", 100, "A"], ["id:2", 5, "B"]]);
    const enElTiempo = filasExportadas({
      ...base, comparacion: { eje: "tiempo", itemsB: [fila("id:1", 90)], etiquetaA: "A", etiquetaB: "B", tipo: "entero" } as never,
    }, "es");
    expect(enElTiempo.map((f) => f.nombre)).toEqual(["id:1"]);
  });
});
