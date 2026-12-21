// Mismo valor en cinco vistas (generalización, fase 0, paso P5a): mapa, ficha de hover,
// exportación, Tabla y Series leen el MISMO número para la misma ubicación, bajo el
// `TerritoryDataProvider` real y con la red doblada (`_redDoble.ts`). El Inspector es el
// paso P5b (`components/__tests__/mismoValor.test.tsx`).
//
// Red de seguridad, no especificación: las diferencias que se fijaron aquí tal cual (con su
// comentario) las cerró cada fase que las corrigió; desde la fase 4 (D7) no queda ninguna: las
// Series leen de la misma petición y del mismo cierre que el mapa y la Tabla.
//
// Cada vista se reproduce con las MISMAS piezas que la monta en producción:
//   · mapa: `useDatoActivo().enriquecer(useTerritoryData().items)` + `getMetricValue`
//     (`MapCanvas.tsx`, `itemsFuente`); con grupos visibles, el color sale de
//     `pintarGruposConFuera` sobre esos items y los miembros de otro nivel con su dato
//     (`enriquecerFuera(useFilasDeFuera())`, fase 4, D6b);
//   · hover: `construirFicha` con las opciones de `MapCanvas.tsx` (`fichaDeCodigo`): el dato propio
//     y, si la pinta un grupo, el del grupo;
//   · exportación: `filas()` de `lib/export/vista.ts` sobre `enriquecer(items)` y una fila por grupo
//     visible (`agregadosDeGrupos`), como `BotonExportar.tsx` (`ContenidoExportar`);
//   · Tabla: `useAmbitoSlice([metricaDelDato(dato)], { conSujetos: true })`, como
//     `TablaPanel.tsx` con el dato del mapa como única columna (fila y total);
//   · Series: `useSerieDato(sujetos, ctx, { ventana: 12 })` con los sujetos por defecto de
//     `useSujetos()` más la ubicación mirada, como `SeriesDatos.tsx` (desde D7, toda su ventana en UNA
//     petición de `/api/datos` con los miembros de otro nivel de los grupos, `u=`).
//
// Las respuestas de datos son SINTÉTICAS (pequeñas y explícitas, en `_mismoValor.ts`, que
// comparte con el Inspector de P5b), no grabadas de la BD: lo que se prueba es que las vistas
// coinciden entre sí, no qué publica la fuente. La jerarquía, las comunidades y las
// subregiones son las grabadas del P2 (`fixtures/api/`).

import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import type { QueryMetric } from "@/lib/store/types";
import { TerritoryDataProvider } from "@/lib/query/TerritoryDataProvider";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { metricaDelDato, useDatoActivo } from "@/lib/query/useDatoActivo";
import { useAmbitoSlice } from "@/lib/query/useSlice";
import { useSerieDato } from "@/lib/query/useSerieDato";
import { useSujetos } from "@/lib/query/useSujetos";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { useRepartoGrupo } from "@/lib/store/useRepartoGrupo";
import { agregadosDeGrupos, pintarGruposConFuera, useFilasDeFuera } from "@/lib/query/territorio/miembrosDeFuera";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { construirFicha, formatearValor } from "@/lib/core/tooltip";
import { getDescriptor } from "@/lib/core/metrics";
import { claveSujeto, mismoSujeto, type Sujeto } from "@/lib/core/sujeto";
import { filas } from "@/lib/export/vista";
import type { SelectionGroup } from "@/lib/types";
import { esResultado } from "@/lib/dominios/electoral/tipos";
import { INTERFAZ } from "@/lib/dominios/interfaz";
import { idDominioActivo } from "@/lib/core/dominioActivo";
import { celdaDe } from "@/lib/core/fila";
import { instalarRedDoble, trasCalma, traducidas } from "./_redDoble";
import { CLAVE_MUNICIPIO } from "./_paisesPorClave";
import {
  aplicar, claveProvincia, INICIAL, PERIODO, PIB_PC_EUR, POBLACION_TOTAL, VALORES, pob, ponderada, responderMismoValor,
  type Coordenada,
} from "./_mismoValor";
import { columnas } from "@/lib/__tests__/_columnas";

/** Burgos por su clave (fase 3, C6a: las provincias se nombran por su entidad); sus valores, por su INE. */
const BURGOS = claveProvincia("09");

// ── Arnés ────────────────────────────────────────────────────────────────────────

/** Lo que cada superficie monta, en un solo render bajo el provider real. */
function useVistas(extra: Sujeto[]) {
  const td = useTerritoryData();
  const activo = useDatoActivo({ extra: SIN_EXTRA });
  const dato = useAppStore((s) => s.dato);
  const metricas = useMemo(() => {
    const m = metricaDelDato({ metrica: dato.metrica, dimensiones: dato.dimensiones });
    return m ? [m] : [];
  }, [dato.metrica, dato.dimensiones]);
  const tabla = useAmbitoSlice(metricas, { conSujetos: true });
  const { ctx, sujetos: porDefecto } = useSujetos();
  const sujetos = useMemo(() => {
    const todos = [...porDefecto];
    for (const s of extra) if (!todos.some((t) => mismoSujeto(t, s))) todos.push(s);
    return todos;
  }, [porDefecto, extra]);
  const serie = useSerieDato(sujetos, ctx, { ventana: 12 });
  const { hierarchy } = useHierarchy();
  const reparto = useRepartoGrupo();
  const filasFuera = useFilasDeFuera();
  return { td, activo, tabla, serie, hierarchy, reparto, filasFuera };
}

const SIN_EXTRA: QueryMetric[] = [];

async function montar(c: Coordenada, extra: Sujeto[] = []) {
  aplicar(c);
  const red = instalarRedDoble(responderMismoValor);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <TerritoryDataProvider>{children}</TerritoryDataProvider>
    </QueryClientProvider>
  );
  const r = renderHook(() => useVistas(extra), { wrapper });
  await trasCalma(qc);
  return { ...r, qc, red };
}

type Montado = Awaited<ReturnType<typeof montar>>;

/** Las vistas leídas para una ubicación del nivel pintado. */
function leer(m: Montado, codigo: string) {
  const { td, activo, tabla, serie, hierarchy, reparto, filasFuera } = m.result.current;
  const metrica = activo.metrica!;
  const nivel = useAppStore.getState().nivel;
  // Mapa: `itemsFuente = enriquecer(items)` + `getMetricValue`.
  const itemsFuente = activo.enriquecer(td.items);
  // Los grupos (visibles): con los miembros de otro nivel con su dato, como `MapCanvas`.
  const s0 = useAppStore.getState();
  const fuera = activo.enriquecerFuera(filasFuera);
  const opcionesGrupo = { reparto, fallback: { hierarchy, nivel } };
  const pintado = s0.gruposVisibles ? pintarGruposConFuera(itemsFuente, fuera, s0.selectionGroups, opcionesGrupo) : null;
  const pintadoPor = pintado?.porCodigo.get(codigo);
  const item = itemsFuente.find((i) => i.clave === codigo) ?? null;
  const mapa = item ? getMetricValue(item, metrica) : null;
  // Hover: las opciones de `fichaDeCodigo` de `MapCanvas` que tocan al valor.
  const clave = metrica.kind === "indicador" ? claveEfectiva(metrica.codigo, metrica.dimensiones) : undefined;
  const tipo = getDescriptor(metrica, "es").tipo;
  const s = useAppStore.getState();
  const dato = item
    ? {
        label: "dato",
        valor: mapa,
        tipo,
        procedencia: clave ? columnas(item).indicadoresProcedencia?.[clave] : celdaDe(item, metrica)?.origen,
      }
    : null;
  const grupo = pintadoPor
    ? {
        label: pintadoPor.grupo.label,
        valor: getMetricValue(pintadoPor.agregado, metrica),
        tipo,
        procedencia: clave ? columnas(pintadoPor.agregado).indicadoresProcedencia?.[clave] : undefined,
      }
    : null;
  const ficha = item && dato
    ? construirFicha(item, {
        nivelLabel: nivel,
        nombresIndicadores: {},
        codigoDatoActivo: clave,
        // Lo que aporta el dominio activo (con un indicador, ninguno), como en `MapCanvas`.
        aportacion: INTERFAZ.ficha(idDominioActivo(s.dato.metrica, s.lens), item, { dato, comparacion: null, locale: "es" }),
        dato,
        grupo,
      }, "es")
    : null;
  // Exportación: `filas()` sobre los mismos items enriquecidos y los grupos visibles. Una unidad por su
  // clave (`id:N`) se exporta con su código para mostrar (nunca la clave): se busca por su posición
  // entre los items; los grupos van detrás, por su nombre.
  const grupos = s0.gruposVisibles ? agregadosDeGrupos(itemsFuente, fuera, s0.selectionGroups, opcionesGrupo) : [];
  const exportadas = filas({ items: itemsFuente, grupos, metrica, etiquetaValor: "dato", nivel, creditos: [] }, "es");
  const exportada = item ? exportadas[itemsFuente.indexOf(item)] : undefined;
  // Tabla: la fila de la ubicación y la del total del ámbito.
  const fila = tabla.rows.find((r) => r.clave === codigo);
  const total = tabla.filasSujetos.find((f) => f.sujeto?.tipo === "ambito");
  // Series: el periodo activo de la ubicación y del total.
  const enSerie = (s: Sujeto) => serie.series.get(claveSujeto(s))?.[serie.periodoActivoIdx] ?? null;
  return {
    item,
    tipo,
    mapa,
    hover: ficha?.filas[0] ?? null,
    hoverGrupo: grupo ? (ficha?.filas[1] ?? null) : null,
    exportacionGrupos: exportadas.slice(itemsFuente.length),
    aviso: ficha?.aviso ?? null,
    exportacion: exportada?.valor ?? null,
    tabla: fila?.valores[0] ?? null,
    tablaTotal: total?.valores[0] ?? null,
    serie: enSerie({ tipo: "ubicacion", codigo }),
    serieTotal: enSerie({ tipo: "ambito" }),
    periodos: serie.periodos,
    periodoActivoIdx: serie.periodoActivoIdx,
  };
}

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

// ── Casos ────────────────────────────────────────────────────────────────────────

// El punto único pide `/api/datos` (D6a): sus peticiones, escritas como la pregunta de hoy (las mismas medidas).
const indicadoresPedidos = (m: Montado) => traducidas(m.red.pedidas()).filter((u) => u.startsWith("/api/indicadores?") && u.includes("nivel="));

describe("mismo valor en mapa, hover, exportación, Tabla y Series", () => {
  it("1 · extensivo observado: población total de Burgos (provincia 09) con el foco en ella", async () => {
    const m = await montar({ nivel: "provincia", indicador: POBLACION_TOTAL, selectedCodigo: BURGOS });
    try {
      expect(m.red.sinDoble()).toEqual([]);
      const v = leer(m, BURGOS);
      const esperado = pob["09"]; // 357.650, el dato observado de la provincia
      expect(columnas(v.item)?.indicadoresProcedencia?.poblacion).toEqual({ tipo: "observado" });
      expect(v.mapa).toBe(esperado);
      expect(v.hover?.valor).toBe(formatearValor(v.tipo, esperado, "es"));
      expect(v.hover?.valor).toBe("357.650");
      expect(v.hover?.nota).toBeUndefined();
      expect(v.aviso).toBeNull();
      expect(v.exportacion).toBe(esperado);
      expect(v.tabla).toBe(esperado);
      expect(v.periodos[v.periodoActivoIdx]).toBe(PERIODO);
      expect(v.serie).toBe(esperado);
      // El total del ámbito (España): la suma de las provincias, igual en Tabla y Series.
      const suma = Object.values(pob).reduce((s, x) => s + x, 0);
      expect(v.tablaTotal).toBe(suma);
      expect(v.serieTotal).toBe(suma);
    } finally {
      m.unmount();
    }
  }, 30_000);

  it("2 · intensivo reconstruido: PIB per cápita de Castilla y León sin dato propio, desde Burgos y Palencia", async () => {
    // La comunidad se nombra por su entidad (fase 3, C5a), la de la jerarquía grabada.
    const cyl = "id:283077";
    const m = await montar({ nivel: "ccaa", indicador: PIB_PC_EUR, selectedCodigo: cyl }, [{ tipo: "ubicacion", codigo: cyl }]);
    try {
      expect(m.red.sinDoble()).toEqual([]);
      // Se pidió la comunidad por entidad y CON `completar=1`: Castilla y León no publica el suyo y
      // lo reconstruye el SERVIDOR desde sus provincias (S7). El cliente ya no pide las provincias
      // para componerla.
      const dim = JSON.stringify(PIB_PC_EUR.dimensiones);
      expect(indicadoresPedidos(m)).toContain(
        `/api/indicadores?completar=1&dim=${dim}&entidad=1&indicador=pib&nivel=ccaa&periodo=${PERIODO}`,
      );
      expect(indicadoresPedidos(m).some((u) => u.includes("nivel=provincia") && u.includes("indicador=pib&"))).toBe(false);
      const v = leer(m, cyl);
      const esperado = ponderada(["09", "34"]); // 28.768,33 €
      const clave = claveEfectiva(PIB_PC_EUR.codigo, PIB_PC_EUR.dimensiones);
      // Reconstruida desde 2 de las 9 provincias; Ávila tiene población pero no PIB, así que
      // la cobertura del peso es la población de Burgos y Palencia sobre la de las tres.
      expect(columnas(v.item)?.indicadoresProcedencia?.[clave]).toEqual({
        tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 9,
        coberturaPeso: (pob["09"] + pob["34"]) / (pob["05"] + pob["09"] + pob["34"]),
      });
      expect(v.mapa).toBeCloseTo(esperado, 6);
      expect(v.hover?.valor).toBe(formatearValor(v.tipo, esperado, "es"));
      expect(v.hover?.valor).toBe("28.768,33");
      expect(v.hover?.nota).toMatch(/2 de 9/);
      expect(v.aviso).toMatch(/2 de 9/);
      expect(v.aviso).toMatch(/77 %/);
      expect(v.exportacion).toBe(v.mapa);
      expect(v.tabla).toBe(v.mapa);
      // El total de la Tabla: la media ponderada de TODAS las provincias con dato.
      expect(v.tablaTotal).toBeCloseTo(ponderada(["09", "28", "34"]), 6);
      expect(v.periodos[v.periodoActivoIdx]).toBe(PERIODO);
      // Las Series enseñan ya el valor de la comunidad (antes, `null`: no había agregado desde las
      // provincias periodo a periodo): lo reconstruye el servidor (fase 3, C5a, con S7) y
      // `useSerieDato` lo pide, como el mapa, por entidad y con `completar=1`.
      expect(v.serie).toBeCloseTo(v.mapa as number, 6);
      // Y su total es el de la Tabla (antes, solo Madrid: 40.000 €), la media ponderada de las
      // provincias con dato: las dos diferencias de P5a en este caso se cierran.
      expect(v.serieTotal).toBeCloseTo(v.tablaTotal as number, 6);
    } finally {
      m.unmount();
    }
  }, 30_000);

  it("3 · grupo multinivel: provincia 09 + municipio 28079 con la población total en provincias", async () => {
    // El municipio, por su clave (fase 3, C7: los municipios se nombran por su entidad).
    const MADRID_M = CLAVE_MUNICIPIO["28079"];
    const grupo: SelectionGroup = {
      id: "g-mv", label: "Burgos y Madrid ciudad", color: "#1f77b4",
      miembros: [{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: MADRID_M }],
    };
    const sujetoGrupo: Sujeto = { tipo: "grupo", id: grupo.id };
    const m = await montar(
      { nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [grupo] },
      [{ tipo: "ubicacion", codigo: BURGOS }],
    );
    try {
      expect(m.red.sinDoble()).toEqual([]);
      const { activo, td, tabla, serie, filasFuera, hierarchy, reparto } = m.result.current;
      const metrica = activo.metrica!;
      // El municipio entra en la petición del punto único como ubicación suelta (`u=`, fase 4, D6b): UNA
      // petición del nivel de la vista, y ninguna de su nivel entero.
      expect(indicadoresPedidos(m)).toContain(
        `/api/indicadores?completar=1&dim={"normalizacion":"total"}&entidad=1&indicador=poblacion&nivel=provincia&periodo=${PERIODO}&u=${MADRID_M}`,
      );
      expect(indicadoresPedidos(m).some((u) => u.includes("nivel=municipio"))).toBe(false);
      expect(filasFuera.map((f) => f.clave)).toEqual([MADRID_M]);
      // Mapa: con los grupos visibles, el color de Burgos sale del valor del GRUPO, que cuenta el municipio.
      const pintado = pintarGruposConFuera(activo.enriquecer(td.items), activo.enriquecerFuera(filasFuera), [grupo], {
        reparto, fallback: { hierarchy, nivel: "provincia" },
      });
      const colorBurgos = pintado.items.find((i) => i.clave === BURGOS)!;
      // Solo se pintan las ubicaciones de la vista: el municipio no.
      expect(pintado.items.some((i) => i.clave === MADRID_M)).toBe(false);
      const mapaGrupo = getMetricValue(colorBurgos, metrica);
      const tablaGrupo = tabla.filasSujetos.find((f) => f.sujeto?.tipo === "grupo")?.valores[0] ?? null;
      const serieGrupo = serie.series.get(claveSujeto(sujetoGrupo))?.[serie.periodoActivoIdx] ?? null;

      // Burgos + Madrid ciudad (3.689.685) en el mapa, el hover, la exportación y la Tabla, como en el
      // Inspector (P5b): las «diferencias actuales» del grupo se cierran en D6b.
      const conMunicipio = pob["09"] + VALORES.poblacion.municipio[PERIODO]["28079"];
      expect(conMunicipio).toBe(3_689_685);
      expect(mapaGrupo).toBe(conMunicipio);
      // Fase 2, E10: Burgos es una fila neutra (sin bloque electoral, ni vacío), así que el grupo
      // tampoco lo lleva. La procedencia del VALOR que pinta el mapa es la de su indicador: los dos
      // miembros, de un grupo multinivel (sin nivel de origen).
      expect(esResultado(colorBurgos)).toBe(false);
      expect(columnas(colorBurgos).indicadoresProcedencia?.[claveEfectiva(POBLACION_TOTAL.codigo, POBLACION_TOTAL.dimensiones)])
        .toEqual({ tipo: "reconstruido", nivelOrigen: null, nHijos: 2, nHijosTotal: 2 });
      expect(tablaGrupo).toBe(conMunicipio);
      // El total del ámbito, el de sus ubicaciones (las provincias): el municipio solo cuenta en su grupo.
      const tablaTotal = tabla.filasSujetos.find((f) => f.sujeto?.tipo === "ambito")?.valores[0] ?? null;
      expect(tablaTotal).toBe(Object.values(pob).reduce((a, x) => a + x, 0));
      // Y las Series (fase 4, D7): el municipio viene en la petición de la ventana (`u=`), como en la del
      // punto único, y la serie del grupo cuenta a los dos miembros (antes, lo de Burgos sola).
      expect(serieGrupo).toBe(conMunicipio);
      // Una sola petición de la Serie para toda la ventana, con el municipio; ninguna a la ruta vieja.
      const ventanas = m.red.pedidas().filter((u) => u.startsWith("/api/datos?") && u.includes("desde="));
      expect(ventanas).toHaveLength(1);
      expect(ventanas[0]).toContain(`u=${MADRID_M}`);
      expect(m.red.pedidas().filter((u) => u.startsWith("/api/indicadores?") && u.includes("nivel="))).toEqual([]);

      // La ubicación Burgos por su cuenta: su dato propio en las cinco vistas.
      const v = leer(m, BURGOS);
      expect(v.mapa).toBe(pob["09"]);
      expect(v.exportacion).toBe(pob["09"]);
      expect(v.tabla).toBe(pob["09"]);
      expect(v.serie).toBe(pob["09"]);
      // La ficha de hover: la primera línea, el dato PROPIO de Burgos (observado, sin nota); la segunda,
      // el del grupo que le da el color, 3.689.685 («reconstruido desde 2 de 2»).
      expect(v.hover?.valor).toBe(formatearValor(v.tipo, pob["09"], "es"));
      expect(v.hover?.nota).toBeUndefined();
      expect(v.hoverGrupo?.label).toBe("Grupo «Burgos y Madrid ciudad»");
      expect(v.hoverGrupo?.valor).toBe(formatearValor(v.tipo, conMunicipio, "es"));
      expect(v.hoverGrupo?.valor).toBe("3.689.685");
      expect(v.hoverGrupo?.nota).toBe("reconstruido desde 2 de 2");
      // La exportación: una fila por ubicación y una por grupo, con su valor.
      expect(v.exportacion).toBe(v.mapa);
      expect(v.exportacionGrupos).toEqual([{ codigo: "", nombre: "Burgos y Madrid ciudad", valor: conMunicipio }]);
    } finally {
      m.unmount();
    }
  }, 30_000);
});
