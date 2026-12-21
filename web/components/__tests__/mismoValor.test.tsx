// Mismo valor en el Inspector (generalización, fase 0, paso P5b): el primer test que
// renderiza `InspectorPanel` entero. Para los MISMOS tres casos que P5a
// (`lib/__tests__/mismoValor.test.tsx`: mapa, hover, exportación, Tabla y Series), monta el
// panel bajo el `TerritoryDataProvider` real, con la misma red doblada (`_redDoble.ts`) y los
// mismos datos sintéticos (`lib/__tests__/_mismoValor.ts`), lee la cifra principal de la
// franja (`data-testid="franja-cifra"`, `FranjaCifra.tsx`) y la compara con `formatearNumero`
// (el formato con el que el Inspector la escribe, `cifraDe`) del valor que dan las otras
// vistas en P5a, escrito aquí como número.
//
// Red de seguridad, no especificación: las diferencias que se fijaron aquí tal cual (con su
// comentario) las cerró cada fase que las corrigió; desde la fase 4 (D7) no queda ninguna, y
// todas las vistas dan la misma cifra.
//
// Lo único que se simula son hooks AJENOS al valor, que piden a rutas sin doble y no
// intervienen en la cifra:
//   · `useCeldasDeUnidades` (lo usa `SeccionGobiernoEn`): pide la medida `gobierno` de
//     `/api/datos` para la ubicación enfocada, con `retry: 1` y su espera real, de modo que la red
//     no se calmaría; aquí responde sin celdas, y la sección no se pinta.
//   · `useFronterasHist` (el Inspector solo lee `principal`, para el texto de un año en que
//     la ubicación no existía): pide `/api/geom/fuentes`, que no tiene doble; aquí responde
//     sin fuente histórica, que es lo que hace con `fuenteFronteras: null`.
// Se quedan REALES, porque con `fuenteFronteras: null` no piden nada: `useHistorico`
// (inactivo), `useFichaEntidad` de `SeccionHistoria` (inactivo) y `LinajePopover` (la ficha del
// `BadgeProcedencia` solo se monta al abrirla). Todo lo demás también es real: el store, el
// provider, `useDatoActivo`, `useMiembrosExternos`, `useUnidadesDeLaRaiz`, `useHierarchy`…
//
// Además del doble de P5a, la red sirve las ubicaciones de las provincias de los casos, solo aquí
// (`/api/ubicaciones?ambito=<la clave de la provincia>`: sus municipios, sin geometría): la de Burgos,
// sin municipios, la que pide el desglose del Inspector de la provincia seleccionada. La identidad del
// miembro de otro nivel de un grupo (el municipio 28079, para nombrarlo) es su `/api/ubicaciones` de su
// clave (grabada, la de su padre servido: `useMiembrosExternos`); su DATO, desde la fase 4 (D6b), viene
// en la petición del punto único del nivel de la vista, como ubicación suelta (`u=`), la misma que
// leen el mapa, la Tabla y la exportación de P5a.
//
// Y una más (fase 3, C9a: la nación es el país España, por su clave): la raíz por defecto del Inspector
// (sin selección, por comunidades) es el agregado COMPUESTO de la base, no el dato propio de la raíz, que
// desde C9a se llama igual que ella (su clave) y que la red sirve aquí con otra cifra a propósito.
// Para nombrarla, la ruta del Inspector («Europa Meridional › País») pide el nombre de la subregión de
// la raíz por su clave si la caché no lo tiene (fase 3, C12a, NIV-64: `/api/ubicaciones?ambito=<su
// clave>`, grabada); antes salía de la lista de subregiones que pedía el buscador de nombres.

import { act, cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { TerritoryDataProvider } from "@/lib/query/TerritoryDataProvider";
import InspectorPanel from "@/components/panels/InspectorPanel";
import { formatearNumero } from "@/lib/i18n/formato";
import { t } from "@/lib/i18n";
import { rotuloProcedencia, type Procedencia } from "@/lib/core/procedencia";
import type { SelectionGroup } from "@/lib/types";
import { instalarRedDoble, trasCalma, traducidas } from "@/lib/__tests__/_redDoble";
import { CLAVE_MUNICIPIO, CLAVE_PAIS } from "@/lib/__tests__/_paisesPorClave";
import {
  aplicar, claveProvincia, INICIAL, PERIODO, PIB_PC_EUR, POBLACION_TOTAL, VALORES, pob, ponderada, responderMismoValor,
  type Coordenada,
} from "@/lib/__tests__/_mismoValor";

/** Burgos y Madrid por su clave (fase 3, C6a: las provincias se nombran por su entidad); sus valores, por su INE. */
const BURGOS = claveProvincia("09");
const MADRID = claveProvincia("28");
/** Madrid ciudad por su clave (fase 3, C7: los municipios también). */
const MADRID_M = CLAVE_MUNICIPIO["28079"];

vi.mock("@/lib/query/useCeldasDeUnidades", async (original) => ({
  ...(await original<typeof import("@/lib/query/useCeldasDeUnidades")>()),
  useCeldasDeUnidades: () => ({ porToken: new Map(), cargando: false, error: null }),
}));
vi.mock("@/lib/query/useFronterasHist", () => ({
  useFronterasHist: () => ({ principal: null, segunda: null, creditos: [], estado: "ok" }),
}));

/** Las ubicaciones de una provincia de los casos: sus municipios (Madrid, solo el 28079; Burgos, ninguno). */
function responderInspector(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  const p = u.searchParams;
  const provincia = p.get("ambito");
  if (u.pathname === "/api/ubicaciones" && (provincia === MADRID || provincia === BURGOS) && [...p].length === 1) {
    const municipios =
      provincia === MADRID
        ? [{ clave: MADRID_M, nombre: "Madrid", codigo: "28079", esquema: "ine_municipio", padre: MADRID, nHijos: 2450, profundidad: 3 }]
        : [];
    return {
      status: 200,
      cuerpo: {
        ambito: { clave: provincia, nombre: provincia === MADRID ? "Madrid" : "Burgos", codigo: provincia === MADRID ? "28" : "09", esquema: "ine_provincia", clase: "division", profundidad: 2, padre: null, bbox: null },
        cartografia: { id: "ign_es", conFecha: false },
        niveles: [{ clave: "3", etiqueta: "Municipio", etiquetaPlural: "Municipios", nUnidades: municipios.length, conFrontera: true, nivelDato: "municipio" }],
        ubicaciones: municipios,
      },
    };
  }
  return responderMismoValor(url);
}

type Estado = ReturnType<typeof useAppStore.getState>;

/** Monta el Inspector en la coordenada `c` (más lo propio del panel en `extra`) y espera a la red. */
async function montar(c: Coordenada, extra: Partial<Estado> = {}) {
  aplicar(c);
  useAppStore.setState(extra);
  const red = instalarRedDoble(responderInspector);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <TerritoryDataProvider>
        <InspectorPanel />
      </TerritoryDataProvider>
    </QueryClientProvider>,
  );
  await trasCalma(qc);
  return { qc, red };
}

/** La franja de la cifra principal: su estado, la cifra sin la unidad y el badge de procedencia. */
function leerFranja() {
  const franja = screen.getByTestId("inspector-franja");
  const cifra = within(franja).queryByTestId("franja-cifra");
  return {
    franja,
    estado: franja.getAttribute("data-estado"),
    // El primer nodo es el número; la unidad, si la hay, va aparte en un `<span>`.
    cifra: cifra?.firstChild?.textContent ?? null,
    badge: within(franja).queryByTestId("badge-procedencia")?.textContent ?? null,
  };
}

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

describe("mismo valor en el Inspector", () => {
  it("1 · extensivo observado: población total de Burgos (provincia 09) con el foco en ella", async () => {
    const m = await montar({ nivel: "provincia", indicador: POBLACION_TOTAL, selectedCodigo: BURGOS });
    expect(m.red.sinDoble()).toEqual([]);
    // P5a: mapa, hover, exportación, Tabla y Series dan 357.650 (el dato observado).
    const otrasVistas = pob["09"];
    const f = leerFranja();
    expect(f.estado).toBe("valor");
    expect(f.cifra).toBe(formatearNumero(otrasVistas, undefined, "es"));
    expect(f.cifra).toBe("357.650");
    // Observado: el badge no lleva «≈».
    expect(f.badge).not.toContain("≈");
  }, 30_000);

  it("2 · intensivo reconstruido: PIB per cápita de Castilla y León sin dato propio, desde Burgos y Palencia", async () => {
    // La comunidad se nombra por su entidad (fase 3, C5a).
    const cyl = "id:283077";
    const m = await montar({ nivel: "ccaa", indicador: PIB_PC_EUR, selectedCodigo: cyl });
    expect(m.red.sinDoble()).toEqual([]);
    // P5a: mapa, hover, exportación y Tabla dan Σ(v·w)/Σw de Burgos y Palencia, 28.768,33 €, el
    // que reconstruye el servidor (`completar=1`, S7). El Inspector agrega además la comunidad por
    // su cuenta (`agregarComunidades` sobre sus provincias), y el dato del servidor manda: coincide.
    const otrasVistas = ponderada(["09", "34"]);
    const f = leerFranja();
    expect(f.estado).toBe("valor");
    expect(f.cifra).toBe(formatearNumero(otrasVistas, undefined, "es"));
    expect(f.cifra).toBe("28.768,333");
    // La misma marca de reconstruido que P5a lee en la procedencia del item.
    const procedencia: Procedencia = {
      tipo: "reconstruido", nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 9,
      coberturaPeso: (pob["09"] + pob["34"]) / (pob["05"] + pob["09"] + pob["34"]),
    };
    expect(f.badge).toContain(`≈ ${rotuloProcedencia(procedencia, "es")}`);
  }, 30_000);

  it("3 · grupo multinivel: provincia 09 + municipio 28079 con la población total en provincias", async () => {
    const grupo: SelectionGroup = {
      id: "g-mv", label: "Burgos y Madrid ciudad", color: "#1f77b4",
      miembros: [{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: MADRID_M }],
    };
    // P5a (desde D6b): el color del grupo en el mapa, la segunda línea del hover, su fila de la Tabla y
    // su fila de la exportación valen Burgos + Madrid ciudad, «2 de 2» miembros (y su serie, desde D7).
    const otrasVistas = pob["09"] + VALORES.poblacion.municipio[PERIODO]["28079"];
    const conMunicipio = otrasVistas;

    // a) El grupo FIJADO en el Inspector (clic en su chip de la pestaña Grupos).
    const m = await montar(
      { nivel: "provincia", indicador: POBLACION_TOTAL, grupos: [grupo] },
      { inspectorFocoGrupoId: grupo.id },
    );
    expect(m.red.sinDoble()).toEqual([]);
    // Su identidad (para nombrarlo): `useMiembrosExternos`, con un indicador no son resultados
    // electorales (fase 2, E17). Su provincia, por su padre servido; su identidad, de esa misma respuesta
    // (`/api/ubicaciones` de su clave: fase 3, C12b, ronda 1): no se pide nada de su provincia.
    expect(m.red.pedidas()).toContain(`/api/ubicaciones?ambito=${MADRID_M}`);
    expect(m.red.pedidas()).not.toContain(`/api/ubicaciones?ambito=${MADRID}`);
    expect(m.red.pedidas().filter((u) => u.startsWith("/api/geom") && u.includes("nivel=3"))).toEqual([]);
    expect(m.red.pedidas().filter((u) => u.startsWith("/api/results"))).toEqual([]);
    // Su dato, en la petición del punto único del nivel de la vista (D6b: `u=`); ya no se pide el
    // nivel entero del municipio (antes, `useDatoEnNiveles`).
    expect(traducidas(m.red.pedidas())).toContain(
      `/api/indicadores?completar=1&dim={"normalizacion":"total"}&entidad=1&indicador=poblacion&nivel=provincia&periodo=${PERIODO}&u=${MADRID_M}`,
    );
    expect(traducidas(m.red.pedidas()).some((u) => u.startsWith("/api/indicadores?") && u.includes("nivel=municipio"))).toBe(false);
    let f = leerFranja();
    expect(f.estado).toBe("valor");
    // El Inspector cuenta el municipio (`enriquecerFuera` en su `baseAgrupable`) y el grupo vale Burgos +
    // Madrid ciudad, 3.689.685, sobre 2 ubicaciones: lo mismo que el mapa, el hover, la Tabla y la
    // exportación de P5a (D6b).
    expect(f.cifra).toBe(formatearNumero(conMunicipio, undefined, "es"));
    expect(f.cifra).toBe("3.689.685");
    expect(f.cifra).toBe(formatearNumero(otrasVistas, undefined, "es"));
    expect(within(f.franja).getByText(t("inspector.franja.grupo", { count: 2 }, "es"))).toBeDefined();

    // b) Sin fijarlo, con Burgos seleccionada: el Inspector promociona el foco al grupo que la
    // pinta, con la MISMA función que colorea el mapa (`pintarPorGrupo`), pero sobre su propia
    // base, que lleva el municipio.
    await act(async () => {
      useAppStore.setState({ inspectorFocoGrupoId: null, selectedCodigo: BURGOS });
    });
    await trasCalma(m.qc);
    expect(m.red.sinDoble()).toEqual([]);
    f = leerFranja();
    expect(f.estado).toBe("valor");
    // El mapa pinta Burgos con el color del grupo, 3.689.685 (P5a), y el Inspector, al clicarla, enseña
    // el grupo con 3.689.685.
    expect(f.cifra).toBe(formatearNumero(conMunicipio, undefined, "es"));
    expect(f.cifra).toBe(formatearNumero(otrasVistas, undefined, "es"));
    expect(within(f.franja).getByText(t("inspector.franja.grupo", { count: 2 }, "es"))).toBeDefined();
  }, 30_000);
});

describe("la raíz por defecto del Inspector (fase 3, C9a)", () => {
  /** El dato propio de la raíz al nivel de su escalera, por su entidad: otra cifra que la compuesta. */
  const PROPIO_DE_LA_RAIZ = 47_385_107;
  const responderConLaRaiz = (url: string) => {
    const u = new URL(url, "http://doble");
    const p = u.searchParams;
    if (u.pathname === "/api/indicadores" && p.get("nivel") === "nacion" && p.has("indicador")) {
      // La entidad de la raíz de la jerarquía grabada (`fixtures/api/hierarchy.json`): España, por su clave.
      const entidad = p.get("entidad") === "1" ? { entidad_id: Number(CLAVE_PAIS.ESP.slice(3)) } : {};
      return {
        status: 200,
        cuerpo: { items: [{ clave: "ES", ...entidad, valor: PROPIO_DE_LA_RAIZ }], periodo: PERIODO, licencia: null },
      };
    }
    return responderInspector(url);
  };

  it("sin selección, por comunidades: el agregado compuesto de las provincias, aunque la raíz tenga dato propio", async () => {
    aplicar({ nivel: "ccaa", indicador: POBLACION_TOTAL });
    const red = instalarRedDoble(responderConLaRaiz);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <TerritoryDataProvider>
          <InspectorPanel />
        </TerritoryDataProvider>
      </QueryClientProvider>,
    );
    await trasCalma(qc);
    expect(red.sinDoble()).toEqual([]);
    const f = leerFranja();
    expect(f.estado).toBe("valor");
    // La suma de las cuatro provincias con dato (la base del Inspector), no el dato propio de la raíz.
    const compuesta = Object.values(pob).reduce((s, v) => s + v, 0);
    expect(f.cifra).toBe(formatearNumero(compuesta, undefined, "es"));
    expect(f.cifra).not.toBe(formatearNumero(PROPIO_DE_LA_RAIZ, undefined, "es"));
  }, 30_000);
});
