// @vitest-environment node
//
// `GET /api/agentes/resolver` (fase 3, S8) con la BD doblada: el par (nivel, código) va al resolutor
// de la ingesta (`indicadores.resolver_entidad`, con la fecha y, si no, sin ella). En el nivel de los
// países (el de esquema ISO-3 en `indicadores.nivel_esquema`: lo dice la BD), una grafía del mapa
// histórico va a la resolución de la ficha (`entidadDeCodigoHist`): antes si no es un ISO-3, después
// si el resolutor no conoce el ISO-3. En otro nivel no: lo que el resolutor no resuelve es 404, como
// en prod. Contra la BD, `busquedaBd.test.ts`.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const bd = vi.hoisted(() => ({
  consultas: [] as unknown[][],
  id: null as number | null,
  /** nivel → esquema, como `indicadores.nivel_esquema`. */
  esquemas: {
    pais: "iso_3166_1_alpha3",
    municipio: "ine_municipio",
    provincia: "ine_provincia",
    adm1: "world_admin_area",
  } as Record<string, string>,
}));
const entidadDeCodigoHist = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  sql: (s: TemplateStringsArray, ...valores: unknown[]) => {
    bd.consultas.push(valores);
    // La existencia de una entidad (`SELECT e.id FROM geo.entidad`): sin fila si `bd.id` es null.
    if (/FROM geo\.entidad e WHERE/.test(s.join("?"))) return Promise.resolve(bd.id === null ? [] : [{ id: bd.id }]);
    return Promise.resolve([{ esquema: bd.esquemas[valores[0] as string] ?? null, id: bd.id }]);
  },
}));
vi.mock("@/lib/dominios/historico/servidor/polity", () => ({ entidadDeCodigoHist }));

import { GET } from "@/app/api/agentes/resolver/route";

const pedir = async (qs: string) => {
  const r = await GET(new NextRequest(`http://x/api/agentes/resolver?${qs}`));
  return { estado: r.status, cuerpo: await r.json() };
};

beforeEach(() => {
  bd.consultas.length = 0;
  bd.id = 7;
  entidadDeCodigoHist.mockReset().mockResolvedValue(9);
});

describe("/api/agentes/resolver", () => {
  it("el resolutor de la ingesta, con la fecha del mapa y, si no, sin ella", async () => {
    expect(await pedir("nivel=municipio&codigo=28079&fecha=1980")).toEqual({ estado: 200, cuerpo: { urn: "entidad:id:7" } });
    expect(bd.consultas).toEqual([["municipio", "municipio", "28079", "1980-07-01", "municipio", "28079"]]);
    expect(entidadDeCodigoHist).not.toHaveBeenCalled();
  });

  it("una división del mundo llega sin el prefijo del mapa", async () => {
    await pedir("nivel=adm1&codigo=ADM:493");
    expect(bd.consultas[0][2]).toBe("493");
  });

  it.each(["entidad:id:282454", "Q142", "ohm:relation/4567", "hist_polity:6f1c2a5e-0b1d-4c3e-9f00-123456789abc"])(
    "en el nivel de los países, una grafía del mapa histórico (%s) va por la ficha",
    async (codigo) => {
      expect(await pedir(`nivel=pais&codigo=${encodeURIComponent(codigo)}`)).toEqual({
        estado: 200,
        cuerpo: { urn: "entidad:id:9" },
      });
      expect(entidadDeCodigoHist).toHaveBeenCalledWith(codigo, null);
    },
  );

  it("una ubicación por su entidad (`id:N`, la de los niveles servidos): esa entidad si existe; si no, 404", async () => {
    bd.id = 564216;
    expect(await pedir("nivel=1&codigo=id:564216")).toEqual({ estado: 200, cuerpo: { urn: "entidad:id:564216" } });
    // Sin el resolutor de la ingesta ni el mapa histórico: solo se mira que la entidad exista.
    expect(bd.consultas).toEqual([[564216]]);
    bd.id = null;
    bd.consultas.length = 0;
    const r = await pedir("nivel=1&codigo=id:999999999");
    expect(r.estado).toBe(404);
    expect(bd.consultas).toEqual([[999999999]]);
    expect(entidadDeCodigoHist).not.toHaveBeenCalled();
  });

  it("en otro nivel, la misma grafía es un código más para el resolutor", async () => {
    expect((await pedir("nivel=provincia&codigo=Q142")).cuerpo).toEqual({ urn: "entidad:id:7" });
    bd.id = null;
    expect((await pedir("nivel=provincia&codigo=Q142")).estado).toBe(404);
    expect(entidadDeCodigoHist).not.toHaveBeenCalled();
  });

  it("un ISO-3 que el resolutor no conoce: la polity del mapa histórico, solo en el nivel de los países", async () => {
    bd.id = null;
    expect((await pedir("nivel=pais&codigo=YUG&fecha=1980")).cuerpo).toEqual({ urn: "entidad:id:9" });
    expect(entidadDeCodigoHist).toHaveBeenCalledWith("YUG", "1980-07-01");
    entidadDeCodigoHist.mockClear();
    expect((await pedir("nivel=municipio&codigo=ESP")).estado).toBe(404);
    expect(entidadDeCodigoHist).not.toHaveBeenCalled();
  });

  it.each([
    "nivel=foo&codigo=ESP",
    "nivel=id&codigo=281531",
    "nivel=wikidata&codigo=Q100",
    "nivel=iso_3166_1_alpha3&codigo=ESP",
  ])("un nivel que no es del catálogo no resuelve nada (%s): 404, como en prod", async (qs) => {
    bd.id = null;
    expect((await pedir(qs)).estado).toBe(404);
    expect(entidadDeCodigoHist).not.toHaveBeenCalled();
  });

  it("sin nivel o sin código: 400", async () => {
    expect((await pedir("nivel=municipio")).estado).toBe(400);
    expect((await pedir("codigo=28079")).estado).toBe(400);
  });
});
