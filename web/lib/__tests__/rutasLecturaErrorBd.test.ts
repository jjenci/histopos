// @vitest-environment node
//
// Las rutas de lectura cuando la BD no puede contestar (fase 7, R09). Antes solo unas pocas
// (`/api/indicadores`, `/api/datos`, `/api/geom`, `/api/ubicaciones`, `/api/catalogo`…) convertían
// un `statement_timeout` o la BD sin conexión en un 503 con `Retry-After`; el resto daba un 500, que
// el cliente no reintenta. Aquí: el envoltorio de las respuestas con forma propia, una ruta por
// familia (pública, admin, explorador de agentes, ingesta) y una regla sobre el árbol: todo `GET`
// de `app/api` pasa por alguno de los envoltorios, salvo las rutas que se quedan fuera a sabiendas.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { REINTENTAR_TRAS_S, conReintento } from "@/lib/errorBd";
import { error, errorTransitorioLectura } from "@/lib/ingesta/respuesta";
import { getVocabularioDimensiones, listEscenarios } from "@/lib/queries";
import { listarTipos } from "@/lib/agentes/registro";
import { getResumenProcesos } from "@/lib/ingesta/queries/procesos";

vi.mock("@/lib/queries", () => ({
  listEscenarios: vi.fn(),
  getVocabularioDimensiones: vi.fn(),
}));
vi.mock("@/lib/agentes/registro", async (original) => ({
  ...(await original<typeof import("@/lib/agentes/registro")>()),
  listarTipos: vi.fn(),
  publico: (t: unknown) => t,
}));
vi.mock("@/lib/ingesta/queries/procesos", () => ({ getResumenProcesos: vi.fn() }));

const errorBd = (code: string) => Object.assign(new Error(`error ${code}`), { code });

/** El 503 de «ahora no»: estado, `Retry-After` y sin caché. */
function esNoDisponible(r: Response) {
  expect(r.status).toBe(503);
  expect(r.headers.get("retry-after")).toBe(String(REINTENTAR_TRAS_S));
  expect(r.headers.get("cache-control")).toBe("no-store");
}

beforeEach(() => {
  vi.mocked(listEscenarios).mockReset();
  vi.mocked(getVocabularioDimensiones).mockReset();
  vi.mocked(listarTipos).mockReset();
  vi.mocked(getResumenProcesos).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("los envoltorios de las respuestas con forma propia", () => {
  it("conReintento añade Retry-After y no-store sin tocar estado ni cuerpo", async () => {
    const r = conReintento(error("timeout", "tardó", 503));
    esNoDisponible(r);
    expect(await r.json()).toEqual({ error: "timeout", message: "tardó" });
  });

  it("errorTransitorioLectura: lo transitorio es un 503; lo demás, null (sigue su camino)", async () => {
    const r = errorTransitorioLectura(errorBd("57014"));
    expect(r).not.toBeNull();
    esNoDisponible(r!);
    expect((await r!.json()).error).toBe("bd_no_disponible");
    expect(errorTransitorioLectura(errorBd("CONNECTION_CLOSED"))?.status).toBe(503);
    expect(errorTransitorioLectura(errorBd("42P01"))).toBeNull();
    expect(errorTransitorioLectura(new TypeError("x"))).toBeNull();
  });
});

describe("una ruta por familia", () => {
  it("pública (/api/escenarios): 503 con lo transitorio, 500 con lo demás, y el 200 igual que antes", async () => {
    const { GET } = await import("@/app/api/escenarios/route");
    const pedir = () => GET(new NextRequest("http://x/api/escenarios"));
    vi.mocked(listEscenarios).mockRejectedValueOnce(errorBd("57014"));
    const r = await pedir();
    esNoDisponible(r);
    expect(await r.json()).toEqual({ error: "bd_no_disponible" });
    vi.mocked(listEscenarios).mockRejectedValueOnce(new TypeError("fallo de programación"));
    await expect(pedir()).rejects.toThrow("fallo de programación");
    vi.mocked(listEscenarios).mockResolvedValueOnce([]);
    const ok = await pedir();
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(ok.headers.get("retry-after")).toBeNull();
    expect(await ok.json()).toEqual([]);
  });

  it("admin (/api/admin/dimensiones): sin conexión, 503", async () => {
    const { GET } = await import("@/app/api/admin/dimensiones/route");
    vi.mocked(getVocabularioDimensiones).mockRejectedValueOnce(errorBd("ECONNREFUSED"));
    esNoDisponible(await GET());
  });

  it("explorador de agentes (/api/agentes/tipos): 57014 con su cuerpo de siempre y Retry-After; sin conexión, también 503", async () => {
    const { GET } = await import("@/app/api/agentes/tipos/route");
    vi.mocked(listarTipos).mockRejectedValueOnce(errorBd("57014"));
    const r = await GET();
    esNoDisponible(r);
    expect((await r.json()).error).toBe("timeout");
    vi.mocked(listarTipos).mockRejectedValueOnce(errorBd("CONNECTION_ENDED"));
    esNoDisponible(await GET());
    vi.mocked(listarTipos).mockRejectedValueOnce(new TypeError("x"));
    expect((await GET()).status).toBe(500);
  });

  it("ingesta (/api/ingesta/procesos/resumen): 503; un esquema pendiente sigue siendo su 503 sin Retry-After", async () => {
    const { GET } = await import("@/app/api/ingesta/procesos/resumen/route");
    vi.mocked(getResumenProcesos).mockRejectedValueOnce(errorBd("57014"));
    esNoDisponible(await GET());
    vi.mocked(getResumenProcesos).mockRejectedValueOnce(errorBd("42P01"));
    const pendiente = await GET();
    expect(pendiente.status).toBe(503);
    expect(pendiente.headers.get("retry-after")).toBeNull();
    expect((await pendiente.json()).error).toBe("esquema_pendiente");
  });
});

/**
 * Las que se quedan fuera, con su motivo. Las demás rutas con `GET` tienen que pasar por un
 * envoltorio: una nueva que no lo haga rompe este test.
 */
const FUERA: Record<string, string> = {
  "salud/route.ts": "tiene su propio tope y su 503",
  "acceso/route.ts": "no lee la BD",
  "config/route.ts": "no lee la BD: sirve la configuración pública del entorno",
};

const ENVOLTORIO = /conBdNoDisponible|esErrorTransitorioBd|respuestaNoDisponible|responderAgentes\(|responder\(|errorTransitorioLectura/;

function rutas(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return rutas(p);
    return n === "route.ts" ? [p] : [];
  });
}

describe("todo GET de app/api pasa por un envoltorio de la BD no disponible", () => {
  it("salvo las de FUERA", () => {
    const raiz = join(__dirname, "../../app/api");
    const sin = rutas(raiz)
      .filter((p) => /export (async function|const) GET\b/.test(readFileSync(p, "utf8")))
      .map((p) => relative(raiz, p).split("\\").join("/"))
      .filter((r) => !(r in FUERA) && !ENVOLTORIO.test(readFileSync(join(raiz, r), "utf8")));
    expect(sin).toEqual([]);
  });
});
