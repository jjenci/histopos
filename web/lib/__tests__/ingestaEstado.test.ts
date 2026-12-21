import { describe, expect, it } from "vitest";
import {
  capturaCaducada,
  claseDia,
  compacto,
  contadores,
  duracion,
  hace,
  jobVivo,
  motivoNoComprobar,
  motivoSalud,
  puedeComprobar,
  saludFuente,
  textoProxima,
  textoRetraso,
} from "@/lib/ingesta/estado";
import type { FuenteEstado, Vigilancia } from "@/lib/ingesta/tipos";

const AHORA = new Date("2026-08-04T12:00:00Z");

function fuente(over: Partial<FuenteEstado> = {}): FuenteEstado {
  return {
    source_id: "imf_weo_2026_04",
    nombre: "FMI — World Economic Outlook",
    provider: "FMI",
    ingestion_status: "active",
    descarte_motivo: "",
    licencia: "IMF Terms",
    licencia_ok: true,
    tiene_adaptador: true,
    soporta_descubrimiento: true,
    update_frequency: "semestral",
    prioridad: 1,
    series_catalogadas: 5,
    series_publicadas: 195,
    observaciones: 9295,
    sin_mapear: 0,
    filtradas: 0,
    ultima_captura: "2026-08-04T10:00:00Z",
    ultimo_run_estado: "published",
    ultimo_run_en: "2026-08-04T10:00:00Z",
    ultimo_job_estado: "succeeded",
    ultimo_job_en: "2026-08-04T10:00:00Z",
    job_activo: null,
    comprobando: null,
    vigilancia: null,
    dias: [],
    ...over,
  };
}

/** Una vigilancia sana (api_fecha, mensual, comprobada ayer). */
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
    retraso_dias: -27,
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

describe("saludFuente", () => {
  it("una fuente al día está en ok", () => {
    expect(saludFuente(fuente(), AHORA)).toBe("ok");
  });

  // ── El invariante del panel ────────────────────────────────────────────────

  it("series filtradas NO son un fallo, por muchas que sean", () => {
    // Filtrar = fuera de alcance y bien clasificada (agregados "World" del FMI).
    // Si esto virase a ámbar, el panel gritaría por 34 series que nadie quiere.
    const f = saludFuente(fuente({ filtradas: 3400 }), AHORA);
    expect(f).toBe("ok");
    expect(f).not.toBe("atencion");
    expect(f).not.toBe("error");
  });

  it("filtradas no cambian el motivo mostrado", () => {
    expect(motivoSalud(fuente({ filtradas: 3400 }), AHORA)).toBe("Al día");
  });

  // ── Errores ────────────────────────────────────────────────────────────────

  it("un run fallido es error", () => {
    expect(saludFuente(fuente({ ultimo_run_estado: "failed" }), AHORA)).toBe("error");
  });

  it("un job fallido también, aunque no haya run", () => {
    // Los fallos de captura (404 de la fuente) no dejan run: no hay snapshot al
    // que colgarlo. Sin mirar el job, la fuente parecería sana.
    expect(
      saludFuente(
        fuente({ ultimo_run_estado: null, ultimo_job_estado: "failed" }),
        AHORA,
      ),
    ).toBe("error");
  });

  it("un timeout es error", () => {
    expect(saludFuente(fuente({ ultimo_job_estado: "timeout" }), AHORA)).toBe("error");
  });

  it("activa sin licencia trazable es error", () => {
    expect(saludFuente(fuente({ licencia_ok: false }), AHORA)).toBe("error");
  });

  it("sin licencia pero no activa, no alarma", () => {
    expect(
      saludFuente(
        fuente({ licencia_ok: false, ingestion_status: "candidate", series_catalogadas: 0 }),
        AHORA,
      ),
    ).toBe("inactiva");
  });

  // ── Atención ───────────────────────────────────────────────────────────────

  it("series sin mapear piden revisión humana", () => {
    expect(saludFuente(fuente({ sin_mapear: 3 }), AHORA)).toBe("atencion");
  });

  it("pausada es atención, no error", () => {
    expect(saludFuente(fuente({ ingestion_status: "paused" }), AHORA)).toBe("atencion");
  });

  it("una descartada es inactiva y dice por qué, pase lo que pase debajo", () => {
    // Se mira antes que "sin capturas" o "sin adaptador": sobre una fuente ya
    // evaluada, esas reglas no tienen nada que reclamar.
    const f = fuente({
      ingestion_status: "descartada",
      descarte_motivo: "Solo texto normativo",
      tiene_adaptador: false,
      series_catalogadas: 0,
      licencia_ok: false,
      ultima_captura: null,
    });
    expect(saludFuente(f, AHORA)).toBe("inactiva");
    expect(motivoSalud(f, AHORA)).toContain("Solo texto normativo");
  });

  it("el error gana a la atención", () => {
    expect(
      saludFuente(fuente({ sin_mapear: 3, ultimo_run_estado: "failed" }), AHORA),
    ).toBe("error");
  });

  // ── Inactiva ───────────────────────────────────────────────────────────────

  it("catalogada sin adaptador es inactiva, no un error", () => {
    // 17 de las 22 fuentes están así. Pintarlas en rojo haría que el panel
    // naciera alarmado y dejara de significar nada.
    expect(
      saludFuente(
        fuente({
          tiene_adaptador: false,
          ingestion_status: "candidate",
          series_catalogadas: 0,
          ultimo_run_estado: null,
          ultimo_job_estado: null,
          ultima_captura: null,
        }),
        AHORA,
      ),
    ).toBe("inactiva");
  });

  it("retirada nunca alarma, ni con un run fallido viejo", () => {
    expect(
      saludFuente(fuente({ ingestion_status: "retired", ultimo_run_estado: "failed" }), AHORA),
    ).toBe("inactiva");
  });
});

describe("capturaCaducada", () => {
  it("marca la fuente anual sin capturar en dos años", () => {
    expect(
      capturaCaducada(
        fuente({ update_frequency: "anual", ultima_captura: "2023-01-01T00:00:00Z" }),
        AHORA,
      ),
    ).toBe(true);
  });

  it("tolera un ciclo de retraso", () => {
    expect(
      capturaCaducada(
        fuente({ update_frequency: "mensual", ultima_captura: "2026-07-10T00:00:00Z" }),
        AHORA,
      ),
    ).toBe(false);
  });

  it("una frecuencia que no sabemos interpretar no alarma", () => {
    expect(
      capturaCaducada(
        fuente({ update_frequency: "irregular", ultima_captura: "2001-01-01T00:00:00Z" }),
        AHORA,
      ),
    ).toBe(false);
  });

  it("no haber capturado nunca no es una caducidad", () => {
    expect(capturaCaducada(fuente({ ultima_captura: null }), AHORA)).toBe(false);
  });
});

describe("vigilancia en la salud", () => {
  const con = (v: Partial<Vigilancia>, over: Partial<FuenteEstado> = {}) =>
    fuente({ vigilancia: vig(v), ...over });

  it("al día, pausada y sin calendario no cambian nada", () => {
    for (const estado of ["al_dia", "pausada", "sin_calendario"] as const) {
      const f = con({ estado_vigilancia: estado });
      expect(saludFuente(f, AHORA)).toBe("ok");
      expect(motivoSalud(f, AHORA)).toBe("Al día");
    }
  });

  it("error de comprobación es error, con las veces y el motivo", () => {
    const f = con({ estado_vigilancia: "error", errores_consecutivos: 3, ultimo_error: "HTTP 403" });
    expect(saludFuente(f, AHORA)).toBe("error");
    expect(motivoSalud(f, AHORA)).toBe("La última comprobación falló (3 seguidas): HTTP 403");
  });

  it("un solo error y sin texto se dice sin inventar nada", () => {
    const f = con({ estado_vigilancia: "error", errores_consecutivos: 1 });
    expect(motivoSalud(f, AHORA)).toBe("La última comprobación falló (1 seguida)");
  });

  it("pide revisión, vencida y retrasada son atención", () => {
    const rev = con({ estado_vigilancia: "revision", requiere_revision: true, motivo_revision: "cambió la forma" });
    expect(saludFuente(rev, AHORA)).toBe("atencion");
    expect(motivoSalud(rev, AHORA)).toBe("Pide revisión: cambió la forma");

    const venc = con({ estado_vigilancia: "vencida", vencida: true, dias_vencida: 5 });
    expect(saludFuente(venc, AHORA)).toBe("atencion");
    expect(motivoSalud(venc, AHORA)).toBe("Comprobación vencida hace 5 d");
    expect(motivoSalud(con({ estado_vigilancia: "vencida", vencida: true, dias_vencida: 0 }), AHORA)).toBe(
      "Comprobación vencida hoy",
    );

    const retr = con({ estado_vigilancia: "retrasada", retraso_dias: 12 });
    expect(saludFuente(retr, AHORA)).toBe("atencion");
    expect(motivoSalud(retr, AHORA)).toBe("Con retraso de 12 d sobre su periodo");
  });

  it("saludFuente y motivoSalud cuentan lo mismo en cada estado", () => {
    const estados = ["sin_calendario", "pausada", "revision", "error", "vencida", "retrasada", "al_dia"] as const;
    for (const e of estados) {
      const f = con({ estado_vigilancia: e, dias_vencida: 2, retraso_dias: 4, errores_consecutivos: 2 });
      const salud = saludFuente(f, AHORA);
      const motivo = motivoSalud(f, AHORA);
      expect(motivo === "Al día", `${e}: ${salud} / ${motivo}`).toBe(salud === "ok");
    }
  });

  describe("precedencias", () => {
    it("un run o un job fallido ganan al error de vigilancia (el motivo es el de ingesta)", () => {
      const f = con({ estado_vigilancia: "error", ultimo_error: "x" }, { ultimo_run_estado: "failed" });
      expect(saludFuente(f, AHORA)).toBe("error");
      expect(motivoSalud(f, AHORA)).toBe("La última normalización falló");
    });

    it("el error de vigilancia gana a sin_mapear (error antes que atención)", () => {
      const f = con({ estado_vigilancia: "error", ultimo_error: "x" }, { sin_mapear: 4 });
      expect(saludFuente(f, AHORA)).toBe("error");
      expect(motivoSalud(f, AHORA)).toContain("La última comprobación falló");
    });

    it("sin_mapear y pausada se explican antes que la revisión", () => {
      const f = con({ estado_vigilancia: "revision", motivo_revision: "m" }, { sin_mapear: 4 });
      expect(motivoSalud(f, AHORA)).toContain("sin mapear");
    });

    it("una fuente pausada o descartada no se juzga por su vigilancia", () => {
      const e = { estado_vigilancia: "error" as const, errores_consecutivos: 5, ultimo_error: "x" };
      expect(saludFuente(con(e, { ingestion_status: "paused" }), AHORA)).toBe("atencion");
      expect(motivoSalud(con(e, { ingestion_status: "paused" }), AHORA)).toBe("Ingesta pausada");
      expect(saludFuente(con(e, { ingestion_status: "descartada", descarte_motivo: "no" }), AHORA)).toBe("inactiva");
      expect(saludFuente(con(e, { ingestion_status: "retired" }), AHORA)).toBe("inactiva");
    });

    it("con la vigilancia no vigilada (calendario apagado) no cuenta, aunque diga error", () => {
      const f = con({ estado_vigilancia: "error", vigilada: false, errores_consecutivos: 2 });
      expect(saludFuente(f, AHORA)).toBe("ok");
    });
  });

  describe("capturaCaducada pasa a ser el plan B", () => {
    const vieja = { update_frequency: "anual", ultima_captura: "2023-01-01T00:00:00Z" };

    it("sin vigilancia, o con periodo irregular, sigue valiendo", () => {
      expect(capturaCaducada(fuente({ ...vieja, vigilancia: null }), AHORA)).toBe(true);
      expect(capturaCaducada(fuente({ ...vieja, vigilancia: vig({ periodo_dias: null }) }), AHORA)).toBe(true);
      expect(saludFuente(fuente({ ...vieja, vigilancia: vig({ periodo_dias: null }) }), AHORA)).toBe("atencion");
    });

    it("con periodo declarado en el calendario, manda la vista y esta regla se calla", () => {
      const f = fuente({ ...vieja, vigilancia: vig({ periodo_dias: 366 }) });
      expect(capturaCaducada(f, AHORA)).toBe(false);
      expect(saludFuente(f, AHORA)).toBe("ok");
      expect(motivoSalud(f, AHORA)).toBe("Al día");
    });
  });
});

describe("textoProxima", () => {
  it("futuro: «toca el 3 nov», en hora de Madrid", () => {
    const v = vig({ proxima_comprobacion: "2026-11-03T08:00:00Z" });
    expect(textoProxima(v, AHORA)).toEqual({ texto: "toca el 3 nov" });
    // 23:30 UTC del 2 es ya el 3 en Madrid.
    expect(textoProxima(vig({ proxima_comprobacion: "2026-11-02T23:30:00Z" }), AHORA).texto).toBe(
      "toca el 3 nov",
    );
  });

  it("otro año lleva el año", () => {
    expect(textoProxima(vig({ proxima_comprobacion: "2027-01-15T08:00:00Z" }), AHORA).texto).toBe(
      "toca el 15 ene 2027",
    );
  });

  it("dentro de la gracia: «toca ya»", () => {
    const v = vig({ proxima_comprobacion: "2026-08-04T06:00:00Z", vencida: false });
    expect(textoProxima(v, AHORA).texto).toBe("toca ya");
  });

  it("vencida: hace N días, o hoy si son 0", () => {
    expect(textoProxima(vig({ estado_vigilancia: "vencida", vencida: true, dias_vencida: 3, proxima_comprobacion: "2026-08-01T08:00:00Z" }), AHORA).texto).toBe("vencida hace 3 d");
    expect(textoProxima(vig({ estado_vigilancia: "vencida", vencida: true, dias_vencida: 0, proxima_comprobacion: "2026-08-04T01:00:00Z" }), AHORA).texto).toBe("vencida hoy");
  });

  it("manual: la fecha, y un title que explica que nadie la comprueba", () => {
    const r = textoProxima(vig({ metodo: "manual", proxima_comprobacion: "2026-11-03T08:00:00Z" }), AHORA);
    expect(r.texto).toBe("3 nov");
    expect(r.title).toBe("No se vigila: hay que capturarla a mano");
  });

  it("sin calendario, pausada, sin fecha o sin vigilancia: —", () => {
    expect(textoProxima(null, AHORA).texto).toBe("—");
    expect(textoProxima(vig({ estado_vigilancia: "sin_calendario", proxima_comprobacion: null }), AHORA).texto).toBe("—");
    expect(textoProxima(vig({ estado_vigilancia: "pausada", vigilada: false }), AHORA).texto).toBe("—");
    expect(textoProxima(vig({ proxima_comprobacion: null }), AHORA).texto).toBe("—");
  });
});

describe("textoRetraso", () => {
  it("positivo: +N d; cero o negativo: faltan N d; sin dato: —", () => {
    expect(textoRetraso(vig({ retraso_dias: 12 }))).toBe("+12 d");
    expect(textoRetraso(vig({ retraso_dias: -27 }))).toBe("faltan 27 d");
    expect(textoRetraso(vig({ retraso_dias: 0 }))).toBe("faltan 0 d");
    expect(textoRetraso(vig({ retraso_dias: null }))).toBe("—");
    expect(textoRetraso(null)).toBe("—");
  });
});

describe("puedeComprobar", () => {
  const f = (v: Partial<Vigilancia> | null, over: Partial<FuenteEstado> = {}) =>
    fuente({ vigilancia: v ? vig(v) : null, ...over });

  it("una fuente vigilada, con adaptador y sin comprobación en curso, sí", () => {
    expect(puedeComprobar(f({}), true)).toBe(true);
    expect(motivoNoComprobar(f({}), true)).toBeNull();
  });

  it("no, y dice por qué", () => {
    expect(motivoNoComprobar(f({}), false)).toMatch(/migración 146/);
    expect(motivoNoComprobar(f(null), true)).toMatch(/sin calendario|no tiene calendario/i);
    expect(puedeComprobar(f({ estado_vigilancia: "sin_calendario", vigilada: false, metodo: null }), true)).toBe(false);
    expect(motivoNoComprobar(f({ estado_vigilancia: "pausada", vigilada: false }), true)).toMatch(/pausa/);
    expect(motivoNoComprobar(f({ metodo: "manual" }), true)).toBe("No se vigila: hay que capturarla a mano");
    expect(motivoNoComprobar(f({}, { comprobando: 9 }), true)).toMatch(/en curso/);
    expect(motivoNoComprobar(f({}, { tiene_adaptador: false }), true)).toMatch(/adaptador/);
  });

  it("una ingesta en curso no impide comprobar (son carriles distintos)", () => {
    expect(puedeComprobar(f({}, { job_activo: 5 }), true)).toBe(true);
  });
});

describe("claseDia", () => {
  it("un solo fallo tiñe el día, aunque haya publicaciones", () => {
    expect(claseDia({ publicados: 20, fallidos: 1 })).toBe("bg-danger");
  });
  it("día sin runs es fondo neutro, no verde", () => {
    expect(claseDia({ publicados: 0, fallidos: 0 })).toBe("bg-surface-2");
  });
});

describe("formato", () => {
  it("compacta miles y millones", () => {
    expect(compacto(842)).toBe("842");
    expect(compacto(9295)).toBe("9,3 k");
    expect(compacto(554_155)).toBe("554 k");
    expect(compacto(1_234_567)).toBe("1,2 M");
  });

  it("hace() dice 'nunca' en vez de dejar un hueco", () => {
    expect(hace(null, AHORA)).toBe("nunca");
  });

  it("hace() usa unidades legibles", () => {
    expect(hace("2026-08-04T09:00:00Z", AHORA)).toContain("3");
  });

  it("duracion cuenta hasta ahora si el job sigue vivo", () => {
    expect(duracion("2026-08-04T11:59:00Z", null)).toMatch(/s|min/);
  });
});

describe("contadores", () => {
  it("lee los cinco del validations", () => {
    expect(
      contadores({
        series_total: 229,
        series_publicadas: 195,
        series_no_mapeadas: 0,
        series_filtradas: 34,
        observaciones: 9295,
      }),
    ).toEqual({ total: 229, publicadas: 195, no_mapeadas: 0, filtradas: 34, observaciones: 9295 });
  });

  it("los runs viejos sin validations no rompen la pantalla", () => {
    expect(contadores(null).observaciones).toBe(0);
    expect(contadores({ otra_cosa: "x" }).total).toBe(0);
  });
});

describe("jobVivo", () => {
  it("distingue en vuelo de terminado", () => {
    expect(jobVivo("running")).toBe(true);
    expect(jobVivo("queued")).toBe(true);
    expect(jobVivo("succeeded")).toBe(false);
    expect(jobVivo("cancelled")).toBe(false);
  });
});
