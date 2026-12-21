// @vitest-environment node
//
// La puerta (`proxy.ts`) cierra con 404 las rutas de la API de un dominio apagado (generalización,
// fase 2, E17): las que declara su manifiesto (`rutasApi`), con sus subrutas, con cualquier método
// y con o sin credencial. Con el dominio encendido no cambia nada: la puerta decide como siempre.
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it, vi } from "vitest";
import { decidir, type Deps } from "@/proxy";
import { dominioApagadoDeRuta, MANIFIESTOS } from "@/lib/dominios/encendidos";

function mkDeps(over: Partial<Deps> = {}): Deps {
  return {
    credencialValida: () => false,
    tokenConfigurado: () => true,
    produccion: () => false,
    ...over,
  };
}

function mkReq(url: string, metodo = "GET"): NextRequest {
  return new NextRequest(new URL(`http://localhost:3000${url}`), {
    method: metodo,
    headers: { host: "localhost:3000" },
  });
}

const apagados = (...ids: string[]) => () => new Set(ids);

const rutasDe = (id: string) => MANIFIESTOS.find((m) => m.id === id)!.rutasApi;

/** Una ruta concreta de cada prefijo del manifiesto: el prefijo, con consulta, y una subruta. */
const concretas = (id: string) =>
  rutasDe(id).flatMap((p) => [p, `${p}?eleccion=generales-2023-07-23&nivel=provincia`, `${p}/1`]);

describe("las rutas de un dominio apagado responden 404", () => {
  it("cada dominio declara sus rutas", () => {
    // Las de resultados, elecciones y baseline se borraron (fase 5, P11): lo electoral va por `/api/datos` y
    // `/api/catalogo`, que son del núcleo.
    expect(rutasDe("electoral")).toEqual(
      expect.arrayContaining(["/api/clasificacion-sistema", "/api/admin/partidos", "/api/admin/bloques", "/api/admin/espectro"]),
    );
    for (const borrada of ["/api/results", "/api/elections", "/api/simulador-baseline"]) expect(rutasDe("electoral")).not.toContain(borrada);
    expect(rutasDe("historico")).toEqual(expect.arrayContaining(["/api/hist"]));
    // `/api/gobierno` se fue en la fase 6 (H7): quién gobierna es la medida `gobierno` de `/api/datos`.
    expect(rutasDe("historico")).not.toContain("/api/gobierno");
  });

  it.each(["electoral", "historico"])("%s apagado: las suyas, 404 con cualquier método y credencial", async (id) => {
    for (const ruta of concretas(id)) {
      for (const [metodo, credencial] of [["GET", false], ["GET", true], ["POST", true], ["DELETE", false]] as const) {
        const res = await decidir(
          mkReq(ruta, metodo),
          mkDeps({ dominiosApagados: apagados(id), credencialValida: () => credencial }),
        );
        expect(res.status, `${metodo} ${ruta}`).toBe(404);
        expect(await res.json()).toEqual({ error: "dominio_apagado", dominio: id });
        expect(res.headers.get("cache-control")).toBe("no-store");
      }
    }
  });

  it("con uno apagado, las del otro y las del núcleo deciden como siempre", async () => {
    const soloElectoral = mkDeps({ dominiosApagados: apagados("electoral") });
    for (const ruta of ["/api/hist/anios", "/api/geom?nivel=pais", "/api/indicadores"]) {
      expect((await decidir(mkReq(ruta), soloElectoral)).status, ruta).toBe(200);
    }
    const soloHistorico = mkDeps({ dominiosApagados: apagados("historico") });
    expect((await decidir(mkReq("/api/clasificacion-sistema"), soloHistorico)).status).toBe(200);
    // Una escritura sin credencial sigue cortada por la puerta (401), no por el apagado.
    expect((await decidir(mkReq("/api/admin/partidos", "POST"), soloHistorico)).status).toBe(401);
  });

  it("un prefijo cierra por segmentos: `/api/hist` no cierra `/api/historia` ni `/api/clasificacion-sistema` cierra `/api/clasificacion-sistemax`", async () => {
    const todos = mkDeps({ dominiosApagados: apagados("electoral", "historico") });
    for (const ruta of ["/api/historia", "/api/clasificacion-sistemax", "/api/geom"]) {
      expect((await decidir(mkReq(ruta), todos)).status, ruta).toBe(200);
    }
    expect(dominioApagadoDeRuta("/api/hist", new Set(["historico"]))?.id).toBe("historico");
    expect(dominioApagadoDeRuta("/api/historia", new Set(["historico"]))).toBeNull();
  });
});

describe("con todos encendidos no cambia nada", () => {
  it.each(["electoral", "historico"])("las rutas de %s deciden como siempre", async (id) => {
    for (const deps of [mkDeps({ dominiosApagados: apagados() }), mkDeps()]) {
      for (const ruta of concretas(id).filter((r) => !r.startsWith("/api/admin"))) {
        expect((await decidir(mkReq(ruta), deps)).status, ruta).toBe(200);
      }
      // Las de administración, cerradas sin credencial como siempre (401), no con 404.
      for (const ruta of rutasDe(id).filter((r) => r.startsWith("/api/admin"))) {
        expect((await decidir(mkReq(ruta), deps)).status, ruta).toBe(401);
      }
    }
  });
});

describe("sin dependencias inyectadas, los apagados del build", () => {
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("`NEXT_PUBLIC_DOMINIOS_APAGADOS=electoral` cierra las suyas", async () => {
    vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "electoral");
    vi.resetModules();
    const proxy = await import("@/proxy");
    const deps = mkDeps();
    expect((await proxy.decidir(mkReq("/api/clasificacion-sistema"), deps)).status).toBe(404);
    expect((await proxy.decidir(mkReq("/api/admin/partidos"), deps)).status).toBe(404);
    expect((await proxy.decidir(mkReq("/api/hist/anios"), deps)).status).toBe(200);
  });
});
