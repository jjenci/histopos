// Render de la matriz de fuentes a partir de una foto realista del estado.
//
// La captura headless de esta pantalla solo muestra el shell (react-query no
// hidrata bajo el chromium de dev, documentado en la skill run-datamaps), así
// que la verificación del contenido vive aquí.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MatrizFuentes } from "@/components/ingesta/procesos/MatrizFuentes";
import { EmbudoFuentes } from "@/components/ingesta/procesos/EmbudoFuentes";
import type { FuenteEstado, Vigilancia } from "@/lib/ingesta/tipos";

const AHORA = "2026-08-04T12:00:00Z";

function fuente(over: Partial<FuenteEstado>): FuenteEstado {
  return {
    source_id: "x",
    nombre: "Fuente X",
    provider: "Proveedor",
    ingestion_status: "candidate",
    descarte_motivo: "",
    licencia: "CC BY 4.0",
    licencia_ok: true,
    tiene_adaptador: false,
    soporta_descubrimiento: false,
    update_frequency: null,
    prioridad: 3,
    series_catalogadas: 0,
    series_publicadas: 0,
    observaciones: 0,
    sin_mapear: 0,
    filtradas: 0,
    ultima_captura: null,
    ultimo_run_estado: null,
    ultimo_run_en: null,
    ultimo_job_estado: null,
    ultimo_job_en: null,
    job_activo: null,
    comprobando: null,
    vigilancia: null,
    dias: [],
    ...over,
  };
}

const SANA = fuente({
  source_id: "imf_weo_2026_04",
  nombre: "FMI — World Economic Outlook",
  ingestion_status: "active",
  tiene_adaptador: true,
  soporta_descubrimiento: true,
  series_catalogadas: 5,
  series_publicadas: 195,
  observaciones: 9295,
  filtradas: 34,
  ultima_captura: "2026-08-04T10:00:00Z",
  ultimo_run_estado: "published",
  ultimo_job_estado: "succeeded",
  dias: [{ dia: "2026-08-04", publicados: 1, fallidos: 0 }],
});

const ROTA = fuente({
  source_id: "ine_datos_abiertos",
  nombre: "INE — datos abiertos",
  ingestion_status: "active",
  tiene_adaptador: true,
  series_catalogadas: 58,
  ultimo_run_estado: null,
  ultimo_job_estado: "failed",
});

const SIN_ADAPTADOR = fuente({
  source_id: "datacomex_estadisticas",
  nombre: "DataComex",
});

const DESCARTADA = fuente({
  source_id: "boe_opendata",
  nombre: "BOE OpenData",
  ingestion_status: "descartada",
  descarte_motivo: "Solo texto normativo: ninguna serie numérica que quepa en indicadores",
});

describe("MatrizFuentes", () => {
  it("pinta una fila por fuente con su id", () => {
    render(
      <MatrizFuentes fuentes={[SANA, ROTA, SIN_ADAPTADOR]} generadoEn={AHORA} />,
    );
    expect(screen.getByText("imf_weo_2026_04")).toBeDefined();
    expect(screen.getByText("ine_datos_abiertos")).toBeDefined();
    expect(screen.getByText("datacomex_estadisticas")).toBeDefined();
  });

  it("ordena poniendo primero lo que va mal", () => {
    render(
      <MatrizFuentes fuentes={[SANA, SIN_ADAPTADOR, ROTA]} generadoEn={AHORA} />,
    );
    const filas = screen.getAllByRole("row").slice(1); // fuera la cabecera
    expect(within(filas[0]).getByText("ine_datos_abiertos")).toBeDefined();
    expect(within(filas[2]).getByText("datacomex_estadisticas")).toBeDefined();
  });

  // El motivo por el que existe el descarte: una fuente evaluada y sin series no
  // es trabajo pendiente, así que no compite por la atención con las que sí lo son.
  it("no pinta las descartadas, pero las cuenta y las deja ver", () => {
    render(<MatrizFuentes fuentes={[SANA, DESCARTADA]} generadoEn={AHORA} />);

    expect(screen.queryByText("boe_opendata")).toBeNull();

    const conmutador = screen.getByRole("button", { name: /1 fuente descartada/ });
    fireEvent.click(conmutador);
    expect(screen.getByText("boe_opendata")).toBeDefined();
    expect(screen.getByRole("button", { name: /Ocultar 1 fuente descartada/ })).toBeDefined();
  });

  it("sin descartadas no aparece el conmutador", () => {
    render(<MatrizFuentes fuentes={[SANA]} generadoEn={AHORA} />);
    expect(screen.queryByText(/fuentes? descartadas?/)).toBeNull();
  });

  it("las series filtradas se muestran sin color de estado", () => {
    // El invariante del panel: filtrar es "fuera de alcance", no un fallo. Si
    // esta celda cogiera text-warning, 34 series irrelevantes harían ruido.
    const { container } = render(<MatrizFuentes fuentes={[SANA]} generadoEn={AHORA} />);
    const celda = container.querySelector('td[title*="fuera de alcance"]');
    expect(celda?.textContent).toBe("34");
    expect(celda?.className).toContain("text-fg-subtle");
    expect(celda?.className).not.toContain("warning");
    expect(celda?.className).not.toContain("danger");
  });

  it("muestra publicadas sobre catalogadas", () => {
    render(<MatrizFuentes fuentes={[SANA]} generadoEn={AHORA} />);
    expect(screen.getByText("195")).toBeDefined();
    expect(screen.getByText("/ 5")).toBeDefined();
  });

  it("compacta los volúmenes grandes", () => {
    render(<MatrizFuentes fuentes={[SANA]} generadoEn={AHORA} />);
    expect(screen.getByText("9,3 k")).toBeDefined();
  });

  it("sin adaptador no ofrece botón de ejecución utilizable", () => {
    render(
      <MatrizFuentes fuentes={[SIN_ADAPTADOR]} generadoEn={AHORA} onLanzar={() => {}} />,
    );
    const boton = screen.getByTitle(/Sin adaptador/);
    expect((boton as HTMLButtonElement).disabled).toBe(true);
  });

  it("con un job en curso el botón queda bloqueado con explicación", () => {
    render(
      <MatrizFuentes
        fuentes={[{ ...SANA, job_activo: 42 }]}
        generadoEn={AHORA}
        onLanzar={() => {}}
      />,
    );
    const boton = screen.getByTitle(/Ya hay una ejecución en curso/);
    expect((boton as HTMLButtonElement).disabled).toBe(true);
  });

  it("en modo solo lectura no hay botones de ejecución", () => {
    render(<MatrizFuentes fuentes={[SANA]} generadoEn={AHORA} />);
    expect(screen.queryByTitle(/Ingerir esta fuente/)).toBeNull();
  });
});

function vig(over: Partial<Vigilancia> = {}): Vigilancia {
  return {
    estado_vigilancia: "al_dia",
    metodo: "api_fecha",
    intervalo_dias: 7,
    periodo_dias: 31,
    vigilada: true,
    ultima_comprobacion: "2026-08-03T08:00:00Z",
    proxima_comprobacion: "2026-08-10T08:00:00Z",
    vencida: false,
    dias_vencida: null,
    retraso_dias: -20,
    ultimo_resultado: "sin_cambio",
    ultimo_cambio_en: null,
    requiere_revision: false,
    motivo_revision: null,
    errores_consecutivos: 0,
    ultimo_error: null,
    job_id: null,
    ...over,
  };
}

describe("MatrizFuentes · vigilancia", () => {
  const VIGILADA = { ...SANA, vigilancia: vig() };

  it("las columnas «Próxima» y «Retraso» solo existen con la vista disponible", () => {
    const { rerender } = render(<MatrizFuentes fuentes={[VIGILADA]} generadoEn={AHORA} />);
    expect(screen.queryByText("Próxima")).toBeNull();
    expect(screen.queryByText("Retraso")).toBeNull();
    expect(screen.queryByText(/toca el/)).toBeNull();

    rerender(<MatrizFuentes fuentes={[VIGILADA]} generadoEn={AHORA} vigilanciaDisponible />);
    expect(screen.getByText("Próxima")).toBeDefined();
    expect(screen.getByText("Retraso")).toBeDefined();
    expect(screen.getByText("toca el 10 ago")).toBeDefined();
    expect(screen.getByText("faltan 20 d")).toBeDefined();
  });

  it("una fuente sin vigilancia pinta guiones, sin romper", () => {
    render(<MatrizFuentes fuentes={[SANA]} generadoEn={AHORA} vigilanciaDisponible />);
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("la revisión y el error llevan su insignia delante", () => {
    const rev = {
      ...SANA,
      source_id: "a_rev",
      vigilancia: vig({ estado_vigilancia: "revision", requiere_revision: true, motivo_revision: "cambió la forma" }),
    };
    const err = {
      ...SANA,
      source_id: "b_err",
      vigilancia: vig({ estado_vigilancia: "error", errores_consecutivos: 2, ultimo_error: "HTTP 403" }),
    };
    render(<MatrizFuentes fuentes={[rev, err]} generadoEn={AHORA} vigilanciaDisponible />);
    const bRev = screen.getByText("revisión");
    expect(bRev.className).toContain("text-warning");
    expect(bRev.getAttribute("title")).toBe("cambió la forma");
    const bErr = screen.getByText("error ×2");
    expect(bErr.className).toContain("text-danger");
    expect(bErr.getAttribute("title")).toBe("HTTP 403");
  });

  it("vencida y retrasada se leen en ámbar", () => {
    const f = {
      ...SANA,
      vigilancia: vig({
        estado_vigilancia: "vencida",
        vencida: true,
        dias_vencida: 4,
        proxima_comprobacion: "2026-07-31T08:00:00Z",
        retraso_dias: 9,
      }),
    };
    render(<MatrizFuentes fuentes={[f]} generadoEn={AHORA} vigilanciaDisponible />);
    expect(screen.getByText("vencida hace 4 d").className).toContain("text-warning");
    expect(screen.getByText("+9 d")).toBeDefined();
  });

  describe("«Comprobar ahora»", () => {
    const boton = () => screen.getByRole("button", { name: /Comprobar ahora/ }) as HTMLButtonElement;
    const pintar = (f: FuenteEstado, onComprobar = () => {}) =>
      render(
        <MatrizFuentes
          fuentes={[f]}
          generadoEn={AHORA}
          vigilanciaDisponible
          onComprobar={onComprobar}
        />,
      );

    it("llama a onComprobar con la fuente", () => {
      const onComprobar = vi.fn();
      pintar(VIGILADA, onComprobar);
      expect(boton().disabled).toBe(false);
      fireEvent.click(boton());
      expect(onComprobar).toHaveBeenCalledWith(expect.objectContaining({ source_id: "imf_weo_2026_04" }));
    });

    it("deshabilitado en una fuente manual, con la razón", () => {
      pintar({ ...SANA, vigilancia: vig({ metodo: "manual" }) });
      expect(boton().disabled).toBe(true);
      expect(boton().title).toBe("No se vigila: hay que capturarla a mano");
    });

    it("deshabilitado sin calendario", () => {
      pintar({
        ...SANA,
        vigilancia: vig({ estado_vigilancia: "sin_calendario", vigilada: false, metodo: null }),
      });
      expect(boton().disabled).toBe(true);
      expect(boton().title).toMatch(/calendario/);
    });

    it("deshabilitado mientras ya se está comprobando", () => {
      pintar({ ...VIGILADA, comprobando: 12 });
      expect(boton().disabled).toBe(true);
      expect(boton().title).toMatch(/en curso/);
    });

    it("no se pinta sin la vista, ni en solo lectura", () => {
      const { rerender } = render(
        <MatrizFuentes fuentes={[VIGILADA]} generadoEn={AHORA} onComprobar={() => {}} />,
      );
      expect(screen.queryByRole("button", { name: /Comprobar ahora/ })).toBeNull();
      rerender(<MatrizFuentes fuentes={[VIGILADA]} generadoEn={AHORA} vigilanciaDisponible />);
      expect(screen.queryByRole("button", { name: /Comprobar ahora/ })).toBeNull();
    });

    it("convive con ▸ y una ingesta en curso no bloquea la comprobación", () => {
      render(
        <MatrizFuentes
          fuentes={[{ ...VIGILADA, job_activo: 3 }]}
          generadoEn={AHORA}
          vigilanciaDisponible
          onLanzar={() => {}}
          onComprobar={() => {}}
        />,
      );
      expect(boton().disabled).toBe(false);
      expect((screen.getByTitle(/Ya hay una ejecución en curso/) as HTMLButtonElement).disabled).toBe(true);
    });
  });

  it("el orden por salud no cambia por tener vigilancia al día", () => {
    render(
      <MatrizFuentes
        fuentes={[VIGILADA, ROTA]}
        generadoEn={AHORA}
        vigilanciaDisponible
      />,
    );
    const filas = screen.getAllByRole("row").slice(1);
    expect(within(filas[0]).getByText("ine_datos_abiertos")).toBeDefined();
  });
});

describe("EmbudoFuentes", () => {
  const embudo = {
    catalogadas: 22,
    descartadas: 0,
    con_adaptador: 7,
    con_series: 4,
    series_publicadas: 52408,
  };
  const pulso = { ultima_captura: AHORA, jobs_fallidos_7d: 2, sin_mapear_total: 0 };

  it("muestra el embudo y las caídas entre etapas", () => {
    render(
      <EmbudoFuentes
        embudo={embudo}
        pulso={pulso}
        generadoEn={AHORA}
        filtro={null}
        onFiltro={() => {}}
      />,
    );
    expect(screen.getByText("22")).toBeDefined();
    expect(screen.getByText("7")).toBeDefined();
    expect(screen.getByText("4")).toBeDefined();
    expect(screen.getByText("52 k")).toBeDefined();
    // La pérdida es la información: 22 catalogadas suena bien hasta ver el −15.
    expect(screen.getByText("-15")).toBeDefined();
    expect(screen.getByText("-3")).toBeDefined();
  });

  it("las descartadas solo ocupan sitio cuando las hay", () => {
    const { rerender } = render(
      <EmbudoFuentes
        embudo={embudo}
        pulso={pulso}
        generadoEn={AHORA}
        filtro={null}
        onFiltro={() => {}}
      />,
    );
    expect(screen.queryByText("descartadas")).toBeNull();

    rerender(
      <EmbudoFuentes
        embudo={{ ...embudo, descartadas: 2 }}
        pulso={pulso}
        generadoEn={AHORA}
        filtro={null}
        onFiltro={() => {}}
      />,
    );
    expect(screen.getByText("descartadas")).toBeDefined();
  });

  it("los fallos recientes se marcan y el cero no", () => {
    const { rerender } = render(
      <EmbudoFuentes
        embudo={embudo}
        pulso={pulso}
        generadoEn={AHORA}
        filtro={null}
        onFiltro={() => {}}
      />,
    );
    expect(screen.getByText("2").className).toContain("text-danger");

    rerender(
      <EmbudoFuentes
        embudo={embudo}
        pulso={{ ...pulso, jobs_fallidos_7d: 0 }}
        generadoEn={AHORA}
        filtro={null}
        onFiltro={() => {}}
      />,
    );
    expect(screen.getAllByText("0")[0].className).toContain("text-fg-subtle");
  });
});
