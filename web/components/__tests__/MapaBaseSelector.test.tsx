/**
 * «Mapa base» (`components/map/MapaBaseSelector.tsx`): los dos modos de un toque, cada
 * grupo por separado y la selección de la cartografía histórica, aparte de la de hoy.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import MapaBaseSelector from "@/components/map/MapaBaseSelector";
import { useAppStore } from "@/lib/store";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { CAPAS_BASE_ACTUAL, CAPAS_BASE_GEOGRAFICO } from "@/lib/map/capasBase";
import { t } from "@/lib/i18n";

const abrir = () => fireEvent.click(screen.getByTitle(t("lienzo.mapaBase.ayuda")));
const casilla = (clave: "fronteras" | "ciudades" | "carreteras") =>
  screen.getByLabelText(t(`lienzo.mapaBase.${clave}`)) as HTMLInputElement;

beforeEach(() => {
  useAppStore.setState({ fuenteFronteras: null, mapaBase: CAPAS_BASE_ACTUAL, mapaBaseHist: CAPAS_BASE_GEOGRAFICO });
});
afterEach(cleanup);

describe("MapaBaseSelector", () => {
  it("el botón dice el modo vigente", () => {
    render(<MapaBaseSelector />);
    expect(screen.getByTitle(t("lienzo.mapaBase.ayuda")).textContent).toContain(t("lienzo.mapaBase.actual"));
  });

  it("«Solo geográfico» apaga los tres grupos y «Actual» los enciende", () => {
    render(<MapaBaseSelector />);
    abrir();
    fireEvent.click(screen.getByRole("button", { name: t("lienzo.mapaBase.geografico") }));
    expect(useAppStore.getState().mapaBase).toEqual(CAPAS_BASE_GEOGRAFICO);
    expect(casilla("fronteras").checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: t("lienzo.mapaBase.actual") }));
    expect(useAppStore.getState().mapaBase).toEqual(CAPAS_BASE_ACTUAL);
  });

  it("cada casilla cambia su grupo, y una mezcla se lee «Personalizado»", () => {
    render(<MapaBaseSelector />);
    abrir();
    fireEvent.click(casilla("carreteras"));
    expect(useAppStore.getState().mapaBase).toEqual({ fronteras: true, ciudades: true, carreteras: false });
    expect(screen.getByTitle(t("lienzo.mapaBase.ayuda")).textContent).toContain(t("lienzo.mapaBase.personalizado"));
  });

  it("con la cartografía histórica arranca en solo geográfico y escribe en la suya", () => {
    useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST });
    render(<MapaBaseSelector />);
    abrir();
    expect(screen.getByText(t("lienzo.mapaBase.historico"))).toBeTruthy();
    expect(casilla("fronteras").checked).toBe(false);
    fireEvent.click(casilla("fronteras"));
    expect(useAppStore.getState().mapaBaseHist).toEqual({ fronteras: true, ciudades: false, carreteras: false });
    expect(useAppStore.getState().mapaBase).toEqual(CAPAS_BASE_ACTUAL);
  });
});
