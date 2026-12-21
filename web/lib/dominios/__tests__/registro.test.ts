// @vitest-environment node
/**
 * El registro de dominios (docs/nucleo.md § 8): `crearRegistro` es puro, conserva el orden de la
 * lista de todos y solo deja los encendidos. Y los manifiestos con los que se arma hoy: ids
 * únicos, estado y rutas de API que existen en `app/api`. Y lo que pregunta la etiqueta «beta»:
 * si un dominio está en beta y de qué dominio es una cartografía.
 */
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n";
import { FUENTES_HIST_INTERPRETACION, FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { MANIFIESTOS } from "@/lib/dominios/encendidos";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import { crearRegistro, REGISTRO, TODOS } from "@/lib/dominios/registro";
import type { Dominio } from "@/lib/dominios/tipos";

const API_DIR = path.join(__dirname, "../../../app/api");

const dominio = (id: string): Dominio => ({ id, claveNombre: "dominios.electoral.nombre", estado: "estable", rutasApi: [] });
const A = dominio("a");
const B = dominio("b");
const C = dominio("c");
const ids = (ds: readonly Dominio[]) => ds.map((d) => d.id);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("crearRegistro", () => {
  it("sin apagados están todos, en el orden de la lista", () => {
    const r = crearRegistro([A, B, C], new Set());
    expect(ids(r.dominios)).toEqual(["a", "b", "c"]);
    expect(["a", "b", "c"].map((id) => r.encendido(id))).toEqual([true, true, true]);
  });

  it("el orden es el de la lista, no el alfabético ni el de los apagados", () => {
    expect(ids(crearRegistro([C, A, B], new Set()).dominios)).toEqual(["c", "a", "b"]);
    expect(ids(crearRegistro([C, A, B], new Set(["b", "c"])).dominios)).toEqual(["a"]);
  });

  it("un dominio apagado no está y no cuenta como encendido", () => {
    const r = crearRegistro([A, B, C], new Set(["b"]));
    expect(ids(r.dominios)).toEqual(["a", "c"]);
    expect(r.encendido("b")).toBe(false);
    expect(r.encendido("a")).toBe(true);
  });

  it("con todos apagados el registro queda vacío", () => {
    const r = crearRegistro([A, B], new Set(["a", "b"]));
    expect(r.dominios).toEqual([]);
    expect(r.encendido("a")).toBe(false);
  });

  it("un id apagado que no es de ningún dominio no apaga nada", () => {
    const r = crearRegistro([A, B], new Set(["inventado"]));
    expect(ids(r.dominios)).toEqual(["a", "b"]);
    expect(r.encendido("inventado")).toBe(false);
  });

  it("es puro: no toca sus argumentos ni lee el entorno", () => {
    vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "a,b,c");
    const todos = Object.freeze([A, B, C]);
    const apagados = new Set(["b"]);
    const r1 = crearRegistro(todos, apagados);
    const r2 = crearRegistro(todos, apagados);
    expect(ids(r1.dominios)).toEqual(["a", "c"]);
    expect(r2.dominios).toEqual(r1.dominios);
    expect(ids(todos)).toEqual(["a", "b", "c"]);
    expect([...apagados]).toEqual(["b"]);
    expect(Object.isFrozen(r1.dominios)).toBe(true);
  });

  it("dos dominios con el mismo id lanzan", () => {
    expect(() => crearRegistro([A, dominio("a")], new Set())).toThrow(/«a»/);
  });

  it("lleva la etiqueta beta lo de un dominio encendido en beta; no el núcleo, uno estable, uno apagado ni uno desconocido", () => {
    const beta: Dominio = { ...dominio("beta"), estado: "beta" };
    const r = crearRegistro([A, beta], new Set());
    expect(r.enBeta("beta")).toBe(true);
    expect(r.enBeta("a")).toBe(false);
    expect(r.enBeta(null)).toBe(false);
    expect(r.enBeta(undefined)).toBe(false);
    expect(r.enBeta("inventado")).toBe(false);
    expect(crearRegistro([A, beta], new Set(["beta"])).enBeta("beta")).toBe(false);
  });

  it("el dominio de una cartografía es el primero que la tiene por propia, entre los encendidos", () => {
    const propia = (id: string, fuentes: string[]): Dominio => ({
      ...dominio(id),
      cartografiaPropia: (f) => f !== null && fuentes.includes(f),
    });
    const r = crearRegistro([A, propia("b", ["x", "y"]), propia("c", ["y", "z"])], new Set());
    expect(r.dominioDeCartografia("x")?.id).toBe("b");
    expect(r.dominioDeCartografia("y")?.id).toBe("b");
    expect(r.dominioDeCartografia("z")?.id).toBe("c");
    expect(r.dominioDeCartografia("moderna")).toBeNull();
    expect(r.dominioDeCartografia(null)).toBeNull();
    expect(r.dominioDeCartografia(undefined)).toBeNull();
    const sinB = crearRegistro([A, propia("b", ["x", "y"]), propia("c", ["y", "z"])], new Set(["b"]));
    expect(sinB.dominioDeCartografia("x")).toBeNull();
    expect(sinB.dominioDeCartografia("y")?.id).toBe("c");
  });
});

describe("registro de este build", () => {
  it("nombra los dominios en el orden de los manifiestos", () => {
    expect(ids(TODOS)).toEqual(ids(MANIFIESTOS));
  });

  it("sin la variable están todos encendidos", () => {
    expect(ids(REGISTRO.dominios)).toEqual(ids(MANIFIESTOS));
  });

  it("las cartografías del mundo de un año son del histórico, en beta; la de por defecto y las modernas, de nadie", () => {
    for (const f of [FUENTE_FRONTERAS_HIST, ...FUENTES_HIST_INTERPRETACION]) {
      expect(REGISTRO.dominioDeCartografia(f)?.id, f).toBe(manifiestoHistorico.id);
    }
    expect(REGISTRO.enBeta(manifiestoHistorico.id)).toBe(true);
    expect(REGISTRO.enBeta(manifiestoElectoral.id)).toBe(false);
    for (const f of [null, "geoboundaries_cgaz", "natural_earth"]) expect(REGISTRO.dominioDeCartografia(f), String(f)).toBeNull();
  });

  it("con el histórico apagado no hay nada histórico que etiquetar", () => {
    const r = crearRegistro(TODOS, new Set([manifiestoHistorico.id]));
    expect(r.enBeta(manifiestoHistorico.id)).toBe(false);
    expect(r.dominioDeCartografia(FUENTE_FRONTERAS_HIST)).toBeNull();
  });
});

describe("manifiestos", () => {
  const rutas = MANIFIESTOS.flatMap((m) => m.rutasApi.map((r) => ({ id: m.id, ruta: r })));

  it("ids únicos, el electoral estable y el histórico en beta", () => {
    expect(new Set(ids(MANIFIESTOS)).size).toBe(MANIFIESTOS.length);
    expect(Object.fromEntries(MANIFIESTOS.map((m) => [m.id, m.estado]))).toEqual({
      electoral: "estable",
      historico: "beta",
    });
  });

  it("el nombre está en el diccionario", () => {
    for (const m of MANIFIESTOS) expect(t(m.claveNombre), m.id).not.toBe(m.claveNombre);
  });

  it("cada ruta de API es un prefijo de `/api/` que existe en app/api", () => {
    expect(rutas.length).toBeGreaterThan(0);
    for (const { id, ruta } of rutas) {
      expect(ruta, id).toMatch(/^\/api\/[a-z0-9-]+(\/[a-z0-9-]+)*$/);
      const dir = path.join(API_DIR, ruta.slice("/api/".length));
      expect(existsSync(dir) && statSync(dir).isDirectory(), `${id}: ${ruta}`).toBe(true);
    }
  });

  it("ninguna ruta la cierran dos dominios", () => {
    for (const a of rutas) {
      for (const b of rutas) {
        if (a.id === b.id) continue;
        const solapa = a.ruta === b.ruta || b.ruta.startsWith(`${a.ruta}/`);
        expect(solapa, `${a.id} ${a.ruta} · ${b.id} ${b.ruta}`).toBe(false);
      }
    }
  });
});
