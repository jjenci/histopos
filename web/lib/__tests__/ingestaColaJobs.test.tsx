// La cola enseña de dónde viene cada ejecución: `cli` (terminal) y `cron` (el
// vigilante, `watch`). Las lanzadas desde la web no llevan insignia.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ColaJobs } from "@/components/ingesta/procesos/ColaJobs";
import type { JobResumen } from "@/lib/ingesta/tipos";

const AHORA = "2026-08-04T12:00:00Z";

function job(over: Partial<JobResumen>): JobResumen {
  return {
    id: 1,
    comando: "series-ingest",
    args: { source: "ine_datos_abiertos" },
    estado: "succeeded",
    origen: "web",
    solicitado_por: "web",
    creado_en: "2026-08-04T10:00:00Z",
    iniciado_en: "2026-08-04T10:00:01Z",
    finalizado_en: "2026-08-04T10:01:00Z",
    lineas_log: 0,
    ultima_linea: null,
    exit_code: 0,
    error_resumen: null,
    resumen: null,
    ...over,
  };
}

function pintar(recientes: JobResumen[]) {
  return render(
    <ColaJobs
      activos={[]}
      recientes={recientes}
      generadoEn={AHORA}
      seleccionado={null}
      onSeleccionar={() => {}}
    />,
  );
}

describe("ColaJobs · origen", () => {
  it("una ejecución del vigilante lleva la insignia cron, con su explicación", () => {
    pintar([job({ id: 2, comando: "watch", origen: "cron", solicitado_por: "cron" })]);
    const b = screen.getByText("cron");
    expect(b.getAttribute("title")).toBe("Encolada por el vigilante (watch), no por una persona");
  });

  it("una lanzada desde la web no lleva insignia", () => {
    pintar([job({ origen: "web" })]);
    expect(screen.queryByText("cron")).toBeNull();
    expect(screen.queryByText("cli")).toBeNull();
  });

  it("la de la terminal sigue marcándose cli", () => {
    pintar([job({ origen: "cli" })]);
    expect(screen.getByText("cli")).toBeDefined();
    expect(screen.queryByText("cron")).toBeNull();
  });
});
