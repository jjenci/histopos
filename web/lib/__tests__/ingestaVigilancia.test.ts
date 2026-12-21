// La vigilancia (ops.v_calendario, migración 146 de la ingesta) llega a la pantalla
// de Procesos por una consulta APARTE de la de fuentes, porque la vista puede no
// existir todavía: la web y la ingesta se despliegan por separado. Lo que se fija
// aquí: qué errores se tragan (solo «falta esa vista»), que la pantalla sigue viva
// sin ella, y que los `watch` no se cuelan en las columnas de ingesta.

import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const textos: string[] = [];
  const estado: { responder: (texto: string) => unknown } = { responder: () => [] };
  const sql = (strings: TemplateStringsArray) => {
    const texto = strings.join("?");
    textos.push(texto);
    try {
      return Promise.resolve(estado.responder(texto));
    } catch (e) {
      return Promise.reject(e);
    }
  };
  return { sql, textos, estado };
});
vi.mock("@/lib/db", () => ({ sql: db.sql }));

import { conVistaOpcional, faltaLaVista } from "@/lib/ingesta/tolerancia";
import { getResumenProcesos, getVigilancia } from "@/lib/ingesta/queries/procesos";

function pgError(code: string | undefined, message: string): Error {
  return Object.assign(new Error(message), code === undefined ? {} : { code });
}

const FALTA_VISTA = () => pgError("42P01", 'relation "ops.v_calendario" does not exist');

const FILA_FUENTE = {
  source_id: "ine_datos_abiertos",
  nombre: "INE",
  provider: "INE",
  ingestion_status: "active",
  descarte_motivo: "",
  licencia: "CC BY 4.0",
  licencia_ok: true,
  update_frequency: "mensual",
  prioridad: 1,
  tiene_adaptador: true,
  soporta_descubrimiento: false,
  series_catalogadas: "3",
  sin_mapear: "0",
  ultima_captura: new Date("2026-10-20T10:00:00Z"),
  ultimo_run_estado: "published",
  ultimo_run_en: new Date("2026-10-20T10:00:00Z"),
  observaciones: "10",
  series_publicadas: "3",
  filtradas: "0",
  ultimo_job_estado: "succeeded",
  ultimo_job_en: new Date("2026-10-20T10:00:00Z"),
  job_activo: null,
  comprobando: "77",
};

const FILA_VISTA = {
  source_id: "ine_datos_abiertos",
  estado_vigilancia: "vencida",
  metodo: "api_fecha",
  intervalo_dias: 7,
  periodo_dias: "31",
  vigilada: true,
  ultima_comprobacion: new Date("2026-10-10T08:00:00Z"),
  proxima_comprobacion: new Date("2026-10-17T08:00:00Z"),
  vencida: true,
  dias_vencida: "8",
  retraso_dias: null,
  ultimo_resultado: "sin_cambio",
  ultimo_cambio_en: null,
  requiere_revision: false,
  motivo_revision: null,
  errores_consecutivos: 0,
  ultimo_error: null,
  job_id: null,
};

/** Responde como una BD con las migraciones 037+ y, según `vista`, la 146. */
function bd(vista: () => unknown) {
  return (texto: string): unknown => {
    if (texto.includes("ops.v_calendario")) return vista();
    if (texto.includes("AS comprobando")) return [FILA_FUENTE];
    if (texto.includes("GROUP BY 1, 2")) return [];
    if (texto.includes("LIMIT 500")) return [];
    if (texto.includes("count(DISTINCT source_id)"))
      return [{ c: "1", d: "0", a: "1", s: "1", p: "3" }];
    if (texto.includes("max(fetched_at) FROM raw.raw_snapshots"))
      return [{ cap: null, jf: "0", sm: "0" }];
    return []; // jobs y fragmentos
  };
}

beforeEach(() => {
  db.textos.length = 0;
  db.estado.responder = () => [];
});

describe("conVistaOpcional: qué se traga y qué se relanza", () => {
  const leer = (e: unknown) => () => Promise.reject(e);

  it("si lee bien, devuelve los datos y disponible", async () => {
    expect(await conVistaOpcional(async () => 5, 0, "v_calendario")).toEqual({
      datos: 5,
      disponible: true,
    });
  });

  it("42P01 que nombra la vista: vacío y no disponible", async () => {
    expect(await conVistaOpcional(leer(FALTA_VISTA()), [] as number[], "v_calendario")).toEqual({
      datos: [],
      disponible: false,
    });
  });

  it("42P01 sin esquema delante también nombra la vista", async () => {
    const e = pgError("42P01", 'relation "v_calendario" does not exist');
    expect((await conVistaOpcional(leer(e), 0, "v_calendario")).disponible).toBe(false);
  });

  it("42P01 de OTRA relación se relanza (es «faltan migraciones», no «sin vigilancia»)", async () => {
    const e = pgError("42P01", 'relation "ops.job" does not exist');
    await expect(conVistaOpcional(leer(e), 0, "v_calendario")).rejects.toBe(e);
  });

  it("42P01 de una relación con nombre parecido se relanza", async () => {
    const e = pgError("42P01", 'relation "ops.v_calendario_viejo" does not exist');
    await expect(conVistaOpcional(leer(e), 0, "v_calendario")).rejects.toBe(e);
  });

  it("42703 (columna que falta: un bug de la consulta) se relanza aunque nombre la vista", async () => {
    const e = pgError("42703", 'column "estado_vigilancia" does not exist in v_calendario');
    await expect(conVistaOpcional(leer(e), 0, "v_calendario")).rejects.toBe(e);
  });

  it("42501 (sin permiso) se relanza", async () => {
    const e = pgError("42501", "permission denied for view v_calendario");
    await expect(conVistaOpcional(leer(e), 0, "v_calendario")).rejects.toBe(e);
  });

  it("un error sin código se relanza, diga lo que diga", async () => {
    const e = pgError(undefined, 'relation "ops.v_calendario" does not exist');
    await expect(conVistaOpcional(leer(e), 0, "v_calendario")).rejects.toBe(e);
    await expect(conVistaOpcional(leer("boom"), 0, "v_calendario")).rejects.toBe("boom");
  });

  it("faltaLaVista no se deja engañar por valores que no son errores", () => {
    expect(faltaLaVista(null, "v_calendario")).toBe(false);
    expect(faltaLaVista({ code: "42P01" }, "v_calendario")).toBe(false);
  });
});

describe("getVigilancia", () => {
  it("lee con columnas explícitas, aparte de las fuentes, y convierte tipos", async () => {
    db.estado.responder = () => [FILA_VISTA];
    const { datos, disponible } = await getVigilancia();

    expect(disponible).toBe(true);
    const v = datos.get("ine_datos_abiertos");
    expect(v).toMatchObject({
      estado_vigilancia: "vencida",
      metodo: "api_fecha",
      periodo_dias: 31,
      dias_vencida: 8,
      retraso_dias: null,
      errores_consecutivos: 0,
      job_id: null,
      proxima_comprobacion: "2026-10-17T08:00:00.000Z",
    });
    expect(v?.ultimo_cambio_en).toBeNull();

    const consulta = db.textos.at(-1) ?? "";
    expect(consulta).toContain("FROM ops.v_calendario");
    expect(consulta).not.toMatch(/SELECT\s+\*/i);
    expect(consulta).not.toMatch(/\bJOIN\b/i);
  });

  it("sin la vista: mapa vacío y no disponible", async () => {
    db.estado.responder = () => {
      throw FALTA_VISTA();
    };
    const r = await getVigilancia();
    expect(r.disponible).toBe(false);
    expect(r.datos.size).toBe(0);
  });
});

describe("getResumenProcesos con y sin la migración 146", () => {
  it("con la vista, cada fuente trae su vigilancia", async () => {
    db.estado.responder = bd(() => [FILA_VISTA]);
    const r = await getResumenProcesos();
    expect(r.vigilancia_disponible).toBe(true);
    expect(r.fuentes).toHaveLength(1);
    expect(r.fuentes[0].vigilancia?.estado_vigilancia).toBe("vencida");
    expect(r.fuentes[0].comprobando).toBe(77);
  });

  it("sin la vista (42P01 solo ante v_calendario) el resto de la pantalla se pinta", async () => {
    db.estado.responder = bd(() => {
      throw FALTA_VISTA();
    });
    const r = await getResumenProcesos();
    expect(r.vigilancia_disponible).toBe(false);
    expect(r.fuentes).toHaveLength(1);
    expect(r.fuentes[0].vigilancia).toBeNull();
    expect(r.fuentes[0].source_id).toBe("ine_datos_abiertos");
    expect(r.embudo.catalogadas).toBe(1);
  });

  it("una fuente que la vista no conoce queda con vigilancia null, sin romper", async () => {
    db.estado.responder = bd(() => []);
    const r = await getResumenProcesos();
    expect(r.vigilancia_disponible).toBe(true);
    expect(r.fuentes[0].vigilancia).toBeNull();
  });

  it("otro 42P01 (falta ops.job) sigue siendo un error de la pantalla", async () => {
    const e = pgError("42P01", 'relation "ops.job" does not exist');
    db.estado.responder = (texto) => {
      if (texto.includes("AS comprobando")) throw e;
      return bd(() => [FILA_VISTA])(texto);
    };
    await expect(getResumenProcesos()).rejects.toBe(e);
  });

  it("un 42703 de la vista no se disfraza de «sin vigilancia»", async () => {
    const e = pgError("42703", 'column "estado_vigilancia" does not exist');
    db.estado.responder = bd(() => {
      throw e;
    });
    await expect(getResumenProcesos()).rejects.toBe(e);
  });
});

describe("getFuentes y los jobs watch (regresión)", () => {
  // Con la 146, `watch {source}` también casa con `args->>'source'`. Sin esta
  // exclusión, una comprobación en curso bloquearía el botón de ingerir y un
  // watch fallido taparía el estado de la última ingesta.
  it("job_activo y el último job excluyen los watch, y comprobando solo los incluye a ellos", async () => {
    db.estado.responder = bd(() => []);
    await getResumenProcesos();

    const texto = db.textos.find((t) => t.includes("AS comprobando")) ?? "";
    expect(texto).not.toBe("");
    const exclusiones = texto.match(/comando <> 'watch'/g) ?? [];
    expect(exclusiones).toHaveLength(2);

    const entre = (desde: string, hasta: string) =>
      texto.slice(texto.indexOf(desde), texto.indexOf(hasta));
    expect(entre("j2.estado", "AS job_activo")).toContain("j2.comando <> 'watch'");
    expect(entre("j3.estado", "AS comprobando")).toContain("j3.comando = 'watch'");
    expect(entre("SELECT j.estado", "uj ON true")).toContain("j.comando <> 'watch'");
  });
});
