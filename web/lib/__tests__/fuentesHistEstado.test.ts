/**
 * Lo que las fuentes históricas le piden al estado: una selección no cruza de una fuente a otra
 * (los códigos son de cada una), un mapa de un año siempre tiene año y `subregion` no se ofrece.
 */
import { describe, expect, it } from "vitest";
import { createStore } from "zustand";
import { createViewSlice } from "../store/viewSlice";
import { createTiempoSlice } from "../store/tiempoSlice";
import { createContextoSlice } from "../store/contextoSlice";
import { SCHEMA_WORKSPACE, createWorkspaceSlice } from "../store/workspaceSlice";
import type { AppState } from "../store/types";
import { useAppStore } from "../store";
import { esCodigoDeInterpretacion } from "../core/asOf";
import { ANIO_DEFECTO_CON_FECHA, codigoCabeEnCartografia } from "../core/cartografia";
import { nivelAdmiteFuente } from "../core/vistaHistorica";
import { paramsAVista } from "../vista/urlVista";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";

function makeStore() {
  return createStore<AppState>()((...a) => ({
    ...createViewSlice(...a),
    ...createTiempoSlice(...a),
    ...createContextoSlice(...a),
    ...createWorkspaceSlice(...a),
  }) as AppState);
}

const leer = (qs: string) => paramsAVista(new URLSearchParams(qs));
const ROMA = "cliopatria:Roman Empire";

describe("los códigos de una interpretación son suyos", () => {
  it("se reconocen por su prefijo", () => {
    for (const c of [ROMA, "cshapes_gw:355", "hbm_name:Byzantine Empire"]) expect(esCodigoDeInterpretacion(c)).toBe(true);
    for (const c of ["USA", "entidad:id:7", "hist_polity:x", "08", "ADM:12"]) expect(esCodigoDeInterpretacion(c)).toBe(false);
  });

  it("cada fuente solo admite los suyos", () => {
    expect(codigoCabeEnCartografia(ROMA, "cliopatria")).toBe(true);
    expect(codigoCabeEnCartografia("cshapes_gw:355", "cshapes_2_0")).toBe(true);
    expect(codigoCabeEnCartografia("hbm_name:Rome", "historical_basemaps")).toBe(true);
    expect(codigoCabeEnCartografia(ROMA, "cshapes_2_0")).toBe(false);
    expect(codigoCabeEnCartografia("USA", "cliopatria")).toBe(false);
    expect(codigoCabeEnCartografia(ROMA, FUENTE_FRONTERAS_HIST)).toBe(false);
    expect(codigoCabeEnCartografia(ROMA, null)).toBe(false);
    // Lo de siempre sigue viajando entre OHM y las modernas.
    expect(codigoCabeEnCartografia("USA", FUENTE_FRONTERAS_HIST)).toBe(true);
    expect(codigoCabeEnCartografia("USA", null)).toBe(true);
  });
});

describe("cambiar de fuente con una ubicación seleccionada", () => {
  const conSeleccion = (fuente: string | null, codigo: string) => {
    useAppStore.setState({
      nivel: "pais",
      fuenteFronteras: fuente,
      asOf: "100",
      selectedCodigo: codigo,
      seleccion: { nivel: "pais", codigo },
    });
  };

  it("de una interpretación a otra fuente se quita: el Inspector afirmaría algo falso de la nueva", () => {
    for (const destino of [FUENTE_FRONTERAS_HIST, "cshapes_2_0", null]) {
      conSeleccion("cliopatria", ROMA);
      useAppStore.getState().setFuenteFronteras(destino);
      expect(useAppStore.getState().selectedCodigo).toBeNull();
      expect(useAppStore.getState().seleccion).toBeNull();
    }
  });

  it("de OHM a una interpretación, también", () => {
    conSeleccion(FUENTE_FRONTERAS_HIST, "USA");
    useAppStore.getState().setFuenteFronteras("cliopatria");
    expect(useAppStore.getState().selectedCodigo).toBeNull();
  });

  it("entre OHM y las modernas sigue viajando, que es lo que se hacía", () => {
    conSeleccion(FUENTE_FRONTERAS_HIST, "USA");
    useAppStore.getState().setFuenteFronteras(null);
    expect(useAppStore.getState().selectedCodigo).toBe("USA");
  });

  it("volver a pulsar la misma fuente no la pierde", () => {
    conSeleccion("cliopatria", ROMA);
    useAppStore.getState().setFuenteFronteras("cliopatria");
    expect(useAppStore.getState().selectedCodigo).toBe(ROMA);
  });

  it("en un nivel español la selección no es de la fuente: se queda", () => {
    useAppStore.setState({ nivel: "ccaa", fuenteFronteras: "cliopatria", selectedCodigo: "09", seleccion: { nivel: "ccaa", codigo: "09" } });
    useAppStore.getState().setFuenteFronteras(null);
    expect(useAppStore.getState().selectedCodigo).toBe("09");
  });
});

describe("un `sel` del enlace que no es de esa fuente", () => {
  it("se ignora", () => {
    expect(leer("n=pais&fr=cliopatria&as=1900&sel=USA").selectedCodigo).toBeNull();
    expect(leer(`n=pais&fr=openhistoricalmap&as=100&sel=${encodeURIComponent(ROMA)}`).selectedCodigo).toBeNull();
    expect(leer(`n=pais&fr=cshapes_2_0&as=1900&sel=${encodeURIComponent(ROMA)}`).selectedCodigo).toBeNull();
  });

  it("el suyo se conserva, y fuera del nivel país no se mira", () => {
    expect(leer(`n=pais&fr=cliopatria&as=100&sel=${encodeURIComponent(ROMA)}`).selectedCodigo).toBe(ROMA);
    expect(leer("n=pais&fr=openhistoricalmap&as=1900&sel=USA").selectedCodigo).toBe("USA");
    expect(leer("n=ccaa&fr=cliopatria&as=1900&sel=09").selectedCodigo).toBe("09");
  });
});

describe("un mapa de un año siempre tiene año", () => {
  const aplicar = (vista: Record<string, unknown>) => {
    const s = makeStore();
    s.getState().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista } as never);
    return s.getState();
  };

  it.each(["cliopatria", "cshapes_2_0", "historical_basemaps", FUENTE_FRONTERAS_HIST])(
    "%s sin año válido abre en el de defecto, en vez de en la pantalla de error",
    (fuente) => {
      for (const asOf of [null, undefined, "abc", "0"]) {
        expect(aplicar({ nivel: "pais", fuenteFronteras: fuente, asOf }).asOf).toBe(String(ANIO_DEFECTO_CON_FECHA));
      }
    },
  );

  it("con un año válido se respeta, y sin fuente histórica sigue siendo «hoy»", () => {
    expect(aplicar({ nivel: "pais", fuenteFronteras: "cliopatria", asOf: "-500" }).asOf).toBe("-500");
    expect(aplicar({ nivel: "pais", fuenteFronteras: null, asOf: null }).asOf).toBeNull();
    expect(aplicar({ nivel: "pais", fuenteFronteras: "geoboundaries_cgaz", asOf: "abc" }).asOf).toBeNull();
  });
});

describe("las subregiones unen países de hoy: no existen con una fuente histórica", () => {
  it("nivelAdmiteFuente", () => {
    expect(nivelAdmiteFuente("subregion", "cliopatria")).toBe(false);
    expect(nivelAdmiteFuente("subregion", FUENTE_FRONTERAS_HIST)).toBe(false);
    expect(nivelAdmiteFuente("subregion", null)).toBe(true);
    expect(nivelAdmiteFuente("subregion", "geoboundaries_cgaz")).toBe(true);
    expect(nivelAdmiteFuente("pais", "cliopatria")).toBe(true);
    expect(nivelAdmiteFuente("ccaa", "cliopatria")).toBe(true);
  });

  it("un enlace con las dos cosas se abre por países, no en un 400", () => {
    expect(leer("n=subregion&fr=cliopatria&as=1500").vista.nivel).toBe("pais");
    expect(leer("n=subregion&fr=geoboundaries_cgaz").vista.nivel).toBe("subregion");
  });
});
