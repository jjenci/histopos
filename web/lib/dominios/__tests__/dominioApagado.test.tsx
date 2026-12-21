/**
 * Con el dominio electoral APAGADO por `NEXT_PUBLIC_DOMINIOS_APAGADOS`, la aplicación no pide
 * NADA electoral (generalización, fase 2, E17): ninguna URL
 * de `/api/results`, `/api/elections` ni `/api/simulador-baseline`, ni ninguna otra de las rutas
 * que declara su manifiesto (la clasificación del sistema, la administración de partidos…), que
 * con él apagado `proxy.ts` responde con 404.
 *
 * Montado: el pipeline y todo lo que pide al abrir la aplicación (`_montajeApagado.tsx`: el
 * shell, la cabecera, el mapa, la cinta, el Inspector, la Tabla, las Series y el Gestor). En:
 *  · el aterrizaje y las seis vistas de fábrica;
 *  · un indicador en `pais`, `ccaa`, `provincia`, `municipio`, `seccion` (con ámbito) y `adm1`,
 *    con una ubicación seleccionada y el desglose por inferiores en el Inspector (que enumeraba
 *    las hijas con `/api/results`) y, en provincias, un grupo fijado con un municipio de otro
 *    nivel (los miembros externos, que los traían igual). Las dos vías piden ahora las hijas a
 *    `/api/ubicaciones` (fase 3, C12b; desde E17 y hasta C12b, la geometría), y el escenario
 *    comprueba que las piden (`esperadas`): sin eso, un desglose que no se montara pasaría el test;
 *  · el mapa histórico con un año y la lente Gobierno;
 *  · el enlace `?d=resultado`;
 *  · una vista rancia, guardada con el dominio encendido y puesta tal cual en el store: el
 *    resultado electoral, la lente del ganador, un escenario activo y la comparación con otra
 *    elección.
 * Además, nada lanza al pintar (con el dominio apagado, una medida suya es la de un `kind` que el
 * catálogo no describe: enmienda 11 del plan).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { DrillStep } from "@/lib/store/types";
import type { InspectorItem } from "@/lib/core/inspectorFields";
import type { SelectionGroup } from "@/lib/types";
import { versionDePrueba } from "@/lib/dominios/electoral/__tests__/_version";
// Datos, sin el store: se puede importar arriba aunque los módulos se recarguen.
import configVistas from "@/lib/config/vistasSistema.json";
import { cargarAplicacion, pedidasDelDominio, type Aplicacion } from "./_montajeApagado";
import { CLAVE_MUNICIPIO, CLAVE_PROVINCIA } from "@/lib/__tests__/_paisesPorClave";

vi.mock("@/components/ElectionMap", () => ({ default: () => <div data-testid="mapa-doble" /> }));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 28,
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, start: i * 28, size: 28, key: i })),
    scrollToIndex: () => {},
    measureElement: () => {},
  }),
}));

/** Lo que el «hecho cuando» nombra: lo electoral que ninguna vista puede pedir. */
const ELECTORAL = /^\/api\/(results|elections|simulador-baseline)(\?|$|\/)/;

const POBLACION = { kind: "indicador", codigo: "poblacion" } as const;
const PIB = { kind: "indicador", codigo: "pib" } as const;

/** El Inspector con el desglose por inferiores y, rancias, secciones de los dos dominios. */
const ITEMS_INSPECTOR: InspectorItem[] = [
  { tipo: "relacion", relacion: "inferiores" },
  { tipo: "relacion", relacion: "ultima_eleccion" },
  { tipo: "relacion", relacion: "escanos" },
  { tipo: "relacion", relacion: "partidos" },
  { tipo: "relacion", relacion: "gobierno" },
];

const SIM = versionDePrueba({
  id: "sim-rancio", label: "Swing", eleccionId: "generales-2023-07-23", method: "dhondt", umbralPct: 3,
});

// Las provincias por su clave (fase 3, C6a): Burgos.
const BURGOS = CLAVE_PROVINCIA["09"];
const PROV_09: DrillStep = { nivel: "provincia", codigo: BURGOS };
// Los municipios por su clave (fase 3, C7).
const MUNI_09059: DrillStep = { nivel: "municipio", codigo: CLAVE_MUNICIPIO["09059"] };
const FRA: DrillStep = { nivel: "pais", codigo: "FRA" };

/** Un grupo con una provincia y un municipio: el municipio vive fuera del nivel de provincias. */
const GRUPO: SelectionGroup = {
  id: "g-externo", label: "Burgos y Madrid ciudad", color: "#1f77b4",
  miembros: [{ nivel: "provincia", codigo: BURGOS }, { nivel: "municipio", codigo: CLAVE_MUNICIPIO["28079"] }],
};

interface Escenario {
  id: string;
  preparar(a: Aplicacion): void | Promise<void>;
  /**
   * Lo que tiene que pedirse por la otra vía, la neutra: las hijas del desglose o los miembros de
   * fuera del nivel, a `/api/ubicaciones` del padre (fase 3, C12b). Sin esto, un desglose que no se
   * montara pasaría el test.
   */
  esperadas?: string[];
}

/** Un indicador en `nivel`, con `codigo` seleccionado y el desglose en el Inspector. */
function indicador(
  nivel: string,
  codigo: string,
  drillPath: DrillStep[] = [],
  opciones: { id?: string; extra?: Record<string, unknown>; esperadas?: string[] } = {},
): Escenario {
  return {
    id:
      opciones.id ??
      `indicador · ${nivel}${drillPath.length ? ` (${drillPath.map((d) => d.codigo).join(" › ")})` : ""} · ${codigo}`,
    preparar(a) {
      const dato = { ...a.inicial.dato, metrica: nivel === "pais" || nivel === "adm1" ? PIB : POBLACION };
      a.useAppStore.setState({
        nivel: nivel as never,
        drillPath,
        dato,
        datosSeleccion: [dato],
        datoEnMapa: 0,
        inspectorPresetManual: true,
        inspectorItems: ITEMS_INSPECTOR,
        vistaUrlPendiente: false,
        ...opciones.extra,
      });
      a.useAppStore.getState().select(codigo);
    },
    esperadas: opciones.esperadas,
  };
}

/** Las vistas de fábrica, las del fichero de configuración (`lib/config/vistasSistema.json`). */
const VISTAS_DE_FABRICA: string[] = configVistas.vistas.map((v) => v.id);

const ESCENARIOS: Escenario[] = [
  {
    id: "aterrizaje",
    preparar(a) {
      a.useAppStore.setState({ vistaUrlPendiente: false });
    },
  },
  ...VISTAS_DE_FABRICA.map<Escenario>((id) => ({
    id: `vista de fábrica · ${id}`,
    async preparar(a) {
      await a.aplicarVistaDeFabrica(id);
      a.useAppStore.setState({ vistaUrlPendiente: false });
      a.useAppStore.getState().select("ESP");
    },
  })),
  indicador("pais", "ESP"),
  indicador("ccaa", "07"),
  // Los municipios de Burgos: el desglose los pide por su padre (antes, sus resultados; hasta C12b, su
  // geometría).
  indicador("provincia", BURGOS, [], {
    id: "indicador · provincia · 09",
    esperadas: [`/api/ubicaciones?ambito=${BURGOS}`],
  }),
  // Un grupo fijado con un municipio de Madrid: los miembros de fuera del nivel se piden por su padre.
  indicador("provincia", BURGOS, [], {
    id: "indicador · provincia · grupo con un municipio de otro nivel",
    extra: { selectionGroups: [GRUPO], gruposVisibles: true, inspectorFocoGrupoId: GRUPO.id },
    // Su provincia, la de su padre servido (`/api/ubicaciones` de su clave; fase 3, C7).
    // Su identidad, de esa misma respuesta (fase 3, C12b, ronda 1): nada de su provincia.
    esperadas: [`/api/ubicaciones?ambito=${CLAVE_MUNICIPIO["28079"]}`],
  }),
  // Las secciones del municipio de Burgos, por el desglose (por `/api/ubicaciones`, fase 3, C12b).
  indicador("municipio", CLAVE_MUNICIPIO["09059"], [PROV_09], {
    id: "indicador · municipio (09) · 09059",
    esperadas: [`/api/ubicaciones?ambito=${CLAVE_MUNICIPIO["09059"]}`],
  }),
  indicador("seccion", "0905901001", [PROV_09, MUNI_09059], { id: "indicador · seccion (09 › 09059) · 0905901001" }),
  indicador("adm1", "ADM:1", [FRA]),
  {
    id: "mapa histórico · openhistoricalmap 1900 · lente Gobierno",
    preparar(a) {
      a.useAppStore.setState({
        nivel: "pais",
        fuenteFronteras: "openhistoricalmap",
        asOf: "1900",
        lens: { kind: "gobierno" } as never,
        vistaUrlPendiente: false,
      });
      a.useAppStore.getState().select("FRA");
    },
  },
  {
    id: "enlace ?d=resultado",
    preparar(a) {
      a.aplicarEnlace("d=resultado&n=provincia");
    },
  },
  {
    id: "vista rancia: resultado, ganador, escenario y comparación con otra elección",
    preparar(a) {
      a.useAppStore.setState({
        nivel: "provincia",
        dato: { ...a.inicial.dato, metrica: { kind: "resultado" } as never },
        lens: { kind: "ganador" } as never,
        simVersions: [SIM],
        activeVersionId: SIM.id,
        // Otra elección es otro periodo con la medida del resultado (fase 5, P8c1); escrita a mano para no
        // cargar el dominio electoral desde aquí.
        comparacion: {
          eje: "tiempo",
          b: { periodo: "generales-2019-11-10", medida: { kind: "resultado" }, eleccionId: "generales-2019-11-10" } as never,
          modo: "delta",
        },
        inspectorPresetManual: true,
        inspectorItems: ITEMS_INSPECTOR,
        vistaUrlPendiente: false,
      });
      a.useAppStore.getState().select(BURGOS);
    },
    esperadas: [`/api/ubicaciones?ambito=${BURGOS}`],
  },
];

let a: Aplicacion;

beforeAll(async () => {
  a = await cargarAplicacion("electoral");
}, 120_000);

afterEach(() => {
  vi.unstubAllGlobals();
  a.reiniciar();
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("con el dominio electoral apagado no se pide nada electoral", () => {
  it("el build no lo tiene", () => {
    expect(a.REGISTRO.encendido("electoral")).toBe(false);
    expect(a.REGISTRO.encendido("historico")).toBe(true);
  });

  it("se montan las seis vistas de fábrica del fichero, y todas se resuelven", async () => {
    expect(VISTAS_DE_FABRICA).toHaveLength(6);
    for (const id of VISTAS_DE_FABRICA) await expect(a.aplicarVistaDeFabrica(id)).resolves.toBeUndefined();
  });

  // ELL-28: la clasificación de los partidos (la del sistema y el pactómetro) la siembra el
  // dominio electoral; sin él, la sesión arranca sin ninguna.
  it("la sesión arranca sin la clasificación de los partidos", () => {
    expect(a.inicial.clasificaciones).toEqual([]);
    expect(a.inicial.activeClasificacionId).toBeNull();
  });

  it.each(ESCENARIOS.map((e) => [e.id, e] as const))(
    "%s",
    async (_id, escenario) => {
      await escenario.preparar(a);
      const { red, errores, desmontar } = await a.montar();
      try {
        const pedidas = red.pedidas();
        // No es un paso en falso: el pipeline ha pedido su geometría.
        expect(pedidas.some((u) => u.startsWith("/api/geom")), pedidas.join("\n")).toBe(true);
        for (const u of escenario.esperadas ?? []) expect(pedidas, u).toContain(u);
        // Las tres cosas a la vez, para que un fallo las enseñe todas.
        expect({
          electorales: pedidas.filter((u) => ELECTORAL.test(u)),
          delManifiesto: pedidasDelDominio(a, "electoral", pedidas),
          errores,
        }).toEqual({ electorales: [], delManifiesto: [], errores: [] });
      } finally {
        desmontar();
      }
    },
    60_000,
  );
});
