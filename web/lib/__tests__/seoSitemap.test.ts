// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RUTAS_LEGALES } from "@/lib/core/identidad";

const sqlMock = vi.fn<(...args: unknown[]) => Promise<Record<string, unknown>[]>>(async () => []);
vi.mock("@/lib/db", () => ({ sql: (...a: unknown[]) => sqlMock(...a) }));

import {
  MAX_URLS_SITEMAP,
  ESPERA_TRAS_FALLO_MS,
  TTL_MEMO_MS,
  consultarIndexables,
  entradasSitemap,
  indexablesMemo,
  sitemapCompleto,
  type EntidadIndexable,
} from "@/lib/seo/sitemap";

const E = (esquema: string, codigo: string): EntidadIndexable => ({ nombre: codigo, esquema, codigo });

beforeEach(() => {
  globalThis._seoSitemapMemo = undefined;
  globalThis._seoSitemapEnVuelo = undefined;
  globalThis._seoSitemapFalloEn = undefined;
  sqlMock.mockReset();
  sqlMock.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());

describe("entradasSitemap", () => {
  it("la portada y las fichas, con URL absoluta y los dos puntos legibles", () => {
    const r = entradasSitemap("https://d.example", [E("iso_3166_1_alpha3", "ESP"), E("ine_municipio", "28079")]);
    expect(r.map((x) => x.url)).toEqual([
      "https://d.example/",
      "https://d.example/en",
      "https://d.example/inicio",
      "https://d.example/en/inicio",
      // Las páginas legales, solo en español: su texto es el mismo en los dos árboles.
      "https://d.example/aviso-legal",
      "https://d.example/privacidad",
      "https://d.example/condiciones-api",
      "https://d.example/licencia-exports",
      "https://d.example/licencias",
      "https://d.example/explorador/entidad:iso_3166_1_alpha3:ESP",
      "https://d.example/en/explorador/entidad:iso_3166_1_alpha3:ESP",
      "https://d.example/explorador/entidad:ine_municipio:28079",
      "https://d.example/en/explorador/entidad:ine_municipio:28079",
    ]);
  });

  it("cada URL dice sus alternativas, para la portada y /inicio también", () => {
    const r = entradasSitemap("https://d.example", [E("iso_3166_1_alpha3", "ESP")]);
    const [portada, , inicio] = r;
    // Entre las portadas y las fichas van las páginas legales, que no tienen gemela que anunciar.
    const legal = r[4];
    const ficha = r[4 + RUTAS_LEGALES.length];
    expect(legal.url).toBe(`https://d.example${RUTAS_LEGALES[0]}`);
    expect(legal.alternates).toBeUndefined();
    expect(portada.alternates?.languages).toEqual({
      es: "https://d.example/",
      en: "https://d.example/en",
      "x-default": "https://d.example/",
    });
    expect(inicio.alternates?.languages).toEqual({
      es: "https://d.example/inicio",
      en: "https://d.example/en/inicio",
      "x-default": "https://d.example/inicio",
    });
    expect(ficha.alternates?.languages).toEqual({
      es: "https://d.example/explorador/entidad:iso_3166_1_alpha3:ESP",
      en: "https://d.example/en/explorador/entidad:iso_3166_1_alpha3:ESP",
      "x-default": "https://d.example/explorador/entidad:iso_3166_1_alpha3:ESP",
    });
  });

  it("sin sitio, vacío", () => {
    expect(entradasSitemap(null, [E("iso_3166_1_alpha3", "ESP")])).toEqual([]);
  });

  it("nunca pasa de 50.000 URL y avisa al acercarse", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const muchas = Array.from({ length: 60_000 }, (_, i) => E("ine_municipio", String(i)));
    expect(entradasSitemap("https://d.example", muchas)).toHaveLength(MAX_URLS_SITEMAP);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("consultarIndexables", () => {
  it("los parámetros salen de la política: esquemas, los que exigen serie y los que exigen frontera", async () => {
    await consultarIndexables();
    const params = sqlMock.mock.calls[0].slice(1);
    expect(params).toContainEqual(["iso_3166_1_alpha3", "ine_ccaa", "ine_provincia", "ine_municipio", "hist_polity"]);
    expect(params).toContainEqual(["ine_municipio"]);
    expect(params).toContainEqual(["hist_polity"]);
  });
});

describe("memo de una hora", () => {
  const una = [E("iso_3166_1_alpha3", "ESP")];
  const otra = [E("iso_3166_1_alpha3", "FRA")];

  it("no repite la consulta dentro de la hora", async () => {
    const consulta = vi.fn(async () => una);
    await indexablesMemo(1000, consulta);
    expect(await indexablesMemo(1000 + TTL_MEMO_MS - 1, consulta)).toEqual(una);
    expect(consulta).toHaveBeenCalledTimes(1);
  });

  it("en frío, las peticiones simultáneas comparten una sola consulta", async () => {
    const consulta = vi.fn(async () => una);
    const [a, b] = await Promise.all([indexablesMemo(1000, consulta), indexablesMemo(1000, consulta)]);
    expect(a).toEqual(una);
    expect(b).toEqual(una);
    expect(consulta).toHaveBeenCalledTimes(1);
  });

  it("pasada la hora sirve la copia vieja y refresca detrás", async () => {
    await indexablesMemo(1000, async () => una);
    const consulta = vi.fn(async () => otra);
    expect(await indexablesMemo(1000 + TTL_MEMO_MS, consulta)).toEqual(una);
    expect(consulta).toHaveBeenCalledTimes(1);
    await globalThis._seoSitemapEnVuelo;
    expect(await indexablesMemo(1000 + TTL_MEMO_MS + 1, consulta)).toEqual(otra);
    expect(consulta).toHaveBeenCalledTimes(1);
  });

  it("si el refresco falla se sigue sirviendo la copia vieja", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await indexablesMemo(1000, async () => una);
    const consulta = vi.fn(async (): Promise<EntidadIndexable[]> => {
      throw new Error("BD caída");
    });
    expect(await indexablesMemo(1000 + TTL_MEMO_MS, consulta)).toEqual(una);
    await new Promise((r) => setTimeout(r, 0));
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("tras un fallo del refresco no se reintenta hasta pasados 60 s, y entonces sí", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await indexablesMemo(1000, async () => una);
    const t0 = 1000 + TTL_MEMO_MS;
    const consulta = vi.fn(async (): Promise<EntidadIndexable[]> => {
      throw new Error("BD caída");
    });
    expect(await indexablesMemo(t0, consulta)).toEqual(una);
    await new Promise((r) => setTimeout(r, 0));
    expect(consulta).toHaveBeenCalledTimes(1);
    // Peticiones dentro de la espera: se sirve la copia vieja y no se vuelve a consultar.
    for (const dt of [1, 1000, ESPERA_TRAS_FALLO_MS - 1]) {
      expect(await indexablesMemo(t0 + dt, consulta)).toEqual(una);
    }
    await new Promise((r) => setTimeout(r, 0));
    expect(consulta).toHaveBeenCalledTimes(1);
    // Cumplida la espera, un nuevo intento.
    expect(await indexablesMemo(t0 + ESPERA_TRAS_FALLO_MS, consulta)).toEqual(una);
    await new Promise((r) => setTimeout(r, 0));
    expect(consulta).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });

  it("un refresco que funciona borra la espera", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await indexablesMemo(1000, async () => una);
    const t0 = 1000 + TTL_MEMO_MS;
    await indexablesMemo(t0, async () => { throw new Error("x"); });
    await new Promise((r) => setTimeout(r, 0));
    const ok = vi.fn(async () => otra);
    await indexablesMemo(t0 + ESPERA_TRAS_FALLO_MS, ok);
    await globalThis._seoSitemapEnVuelo;
    expect(globalThis._seoSitemapFalloEn).toBeUndefined();
    expect(await indexablesMemo(t0 + ESPERA_TRAS_FALLO_MS + 1, ok)).toEqual(otra);
    err.mockRestore();
  });

  it("en frío un fallo de la consulta llega a quien la pidió", async () => {
    await expect(indexablesMemo(1000, async () => { throw new Error("BD caída"); })).rejects.toThrow("BD caída");
  });
});

describe("sitemapCompleto", () => {
  it("sin SITE_URL: urlset vacío, con aviso y sin tocar la BD", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("SITE_URL", "");
    expect(await sitemapCompleto()).toEqual([]);
    expect(sqlMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("SITE_URL"));
    warn.mockRestore();
  });

  it("con SITE_URL: la portada más lo que devuelva la consulta", async () => {
    vi.stubEnv("SITE_URL", "https://d.example/");
    sqlMock.mockResolvedValue([E("ine_ccaa", "09") as unknown as Record<string, unknown>]);
    const r = await sitemapCompleto();
    expect(r.map((x) => x.url)).toEqual([
      "https://d.example/",
      "https://d.example/en",
      "https://d.example/inicio",
      "https://d.example/en/inicio",
      ...RUTAS_LEGALES.map((l) => `https://d.example${l}`),
      "https://d.example/explorador/entidad:ine_ccaa:09",
      "https://d.example/en/explorador/entidad:ine_ccaa:09",
    ]);
  });
});
