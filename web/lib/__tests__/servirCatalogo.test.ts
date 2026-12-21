// @vitest-environment node
//
// `/api/catalogo` (fase 5, P3a): el núcleo junta lo que aporta cada dominio encendido sin saber de qué
// es. Aportes de mentira: partes por defecto y pedidas, filtros propios, dominios apagados (su bloque
// no sale y su lectura no se llama) y los 400 de lo que no existe.

import { describe, expect, it, vi } from "vitest";
import { servirCatalogo, type AporteCatalogo, type AporteRegistrado } from "@/lib/catalogo/servirCatalogo";

function aporte(partes: string[], porDefecto: string[], filtros?: string[]) {
  const leer = vi.fn<AporteCatalogo["leer"]>(async ({ partes: pedidas, filtros: f }) =>
    // Devuelve las pedidas en orden inverso y una que no se pidió: el núcleo ordena y filtra.
    Object.fromEntries([...[...pedidas].reverse().map((p) => [p, { p, f }]), ["intrusa", 1]]),
  );
  return { partes, porDefecto, filtros, leer } satisfies AporteCatalogo;
}

const registro = (a: AporteCatalogo, b: AporteCatalogo, apagados: string[] = []): AporteRegistrado[] => [
  { dominio: "a", aporte: a, apagado: apagados.includes("a") },
  { dominio: "b", aporte: b, apagado: apagados.includes("b") },
];

const q = (s: string) => new URLSearchParams(s);

describe("servirCatalogo", () => {
  it("sin parámetros: cada dominio encendido con sus partes por defecto, en el orden que declara", async () => {
    const a = aporte(["x", "y", "z"], ["x", "z"]);
    const b = aporte(["w"], ["w"]);
    const r = await servirCatalogo(q(""), registro(a, b));
    expect(r).toEqual({ ok: true, cuerpo: { dominios: { a: { x: { p: "x", f: {} }, z: { p: "z", f: {} } }, b: { w: { p: "w", f: {} } } } } });
    if (!r.ok) return;
    expect(Object.keys(r.cuerpo.dominios.a!)).toEqual(["x", "z"]);
  });

  it("las partes pedidas (también las que no salen por defecto); un dominio sin ninguna no sale", async () => {
    const a = aporte(["x", "y", "z"], ["x"]);
    const b = aporte(["w"], ["w"]);
    const r = await servirCatalogo(q("partes=z,x"), registro(a, b));
    expect(r.ok && Object.keys(r.cuerpo.dominios)).toEqual(["a"]);
    expect(r.ok && Object.keys(r.cuerpo.dominios.a!)).toEqual(["x", "z"]);
    expect(b.leer).not.toHaveBeenCalled();
  });

  it("un dominio apagado no sale y su lectura no se llama, aunque se pida por nombre", async () => {
    const a = aporte(["x"], ["x"]);
    const b = aporte(["w"], ["w"]);
    expect(await servirCatalogo(q(""), registro(a, b, ["a"]))).toEqual({ ok: true, cuerpo: { dominios: { b: { w: { p: "w", f: {} } } } } });
    expect(await servirCatalogo(q("dominio=a&partes=x"), registro(a, b, ["a"]))).toEqual({ ok: true, cuerpo: { dominios: {} } });
    expect(a.leer).not.toHaveBeenCalled();
  });

  it("`dominio` elige; los filtros llegan solo a quien los declara", async () => {
    const a = aporte(["x"], ["x"], ["j"]);
    const b = aporte(["w"], ["w"]);
    const r = await servirCatalogo(q("dominio=a,b&j=K&otro=1"), registro(a, b));
    expect(r.ok && r.cuerpo.dominios).toEqual({ a: { x: { p: "x", f: { j: "K" } } }, b: { w: { p: "w", f: {} } } });
    const solo = await servirCatalogo(q("dominio=b"), registro(a, b));
    expect(solo.ok && Object.keys(solo.cuerpo.dominios)).toEqual(["b"]);
  });

  it("400 con todos los errores: dominio que no aporta, parte de nadie, vacíos, filtro repetido", async () => {
    const a = aporte(["x"], ["x"], ["j"]);
    const b = aporte(["w"], ["w"]);
    const r = await servirCatalogo(q("dominio=a,zz&partes=x,nada&j=1&j=2"), registro(a, b));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores).toHaveLength(3);
    expect(r.errores.join("\n")).toMatch(/zz/);
    expect(r.errores.join("\n")).toMatch(/nada/);
    expect(r.errores.join("\n")).toMatch(/j: un solo valor/);
    // Una parte de un dominio que no se pidió tampoco vale.
    expect((await servirCatalogo(q("dominio=b&partes=x"), registro(a, b))).ok).toBe(false);
    expect((await servirCatalogo(q("partes="), registro(a, b))).ok).toBe(false);
    expect((await servirCatalogo(q("dominio=a&j="), registro(a, b))).ok).toBe(false);
    expect(a.leer).not.toHaveBeenCalled();
  });

  it("un fallo de la lectura sube tal cual (la ruta decide el 503)", async () => {
    const a = aporte(["x"], ["x"]);
    a.leer.mockRejectedValueOnce(Object.assign(new Error("se fue"), { code: "57014" }));
    await expect(servirCatalogo(q(""), [{ dominio: "a", aporte: a, apagado: false }])).rejects.toThrow("se fue");
  });
});
