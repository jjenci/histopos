// @vitest-environment node
//
// «Antes = después» de la ficha única (fase 6, H8) contra una BD de verdad: la ficha que compone el
// Inspector desde las facetas de `/api/agentes/<urn>` (`cargarFichaEntidad`, por las rutas de
// verdad) frente a la que daba la ficha propia del histórico (`/api/hist/polity/<código>`, ya
// borrada), grabada de producción antes de borrarla, campo a campo.
//
// OPT-IN: solo corre con `CHECK_FICHA_ENTIDAD_DB` = el directorio de las grabaciones (un
// `casos.txt` con `nombre|código|asOf|lang` por línea y un `<nombre>.json` por caso) y un
// `DATABASE_URL` a la misma BD. En la suite normal se salta; la composición la cubre
// `fichaEntidad.test.ts`, con filas fijas.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { cargarFichaEntidad } from "../useFichaEntidad";

const DIR = process.env.CHECK_FICHA_ENTIDAD_DB ?? "";

/** Un `fetch` que despacha a las rutas de la app sin servidor. */
async function fetchRutas(url: string): Promise<Response> {
  const req = new NextRequest(`http://x${url}`);
  const ruta = new URL(`http://x${url}`).pathname;
  if (ruta === "/api/agentes/resolver") {
    const { GET } = await import("@/app/api/agentes/resolver/route");
    return GET(req);
  }
  const m = /^\/api\/agentes\/([^/]+)\/([^/]+)$/.exec(ruta);
  if (!m) throw new Error(`ruta inesperada: ${url}`);
  const { GET } = await import("@/app/api/agentes/[urn]/[faceta]/route");
  return GET(req, { params: Promise.resolve({ urn: decodeURIComponent(m[1]!), faceta: decodeURIComponent(m[2]!) }) });
}

const casos = DIR
  ? fs.readFileSync(path.join(DIR, "casos.txt"), "utf8").split("\n").filter(Boolean).map((l) => {
      const [nombre, codigo, asOf, lang] = l.split("|");
      return { nombre: nombre!, codigo: codigo!, asOf: asOf || null, lang: lang === "en" ? ("en" as const) : ("es" as const) };
    })
  : [];

describe.skipIf(!DIR)("ficha única contra la BD: lo mismo que daba /api/hist/polity", () => {
  it.each(casos)("$nombre", async ({ nombre, codigo, asOf, lang }) => {
    const antes = JSON.parse(fs.readFileSync(path.join(DIR, "antes", `${nombre}.json`), "utf8"));
    // Cada respuesta se guarda (`paginas/<caso>/`): son los fijos de `fichaEntidad.test.ts`.
    const dirPaginas = path.join(DIR, "paginas", nombre);
    fs.mkdirSync(dirPaginas, { recursive: true });
    const grabando = async (url: string) => {
      const r = await fetchRutas(url);
      const texto = await r.text();
      const ruta = new URL(`http://x${url}`).pathname.split("/").at(-1)!;
      fs.writeFileSync(path.join(dirPaginas, `${ruta}.json`), texto);
      return new Response(texto, { status: r.status });
    };
    const despues = await cargarFichaEntidad(codigo, asOf, lang, grabando as unknown as typeof fetch);
    fs.mkdirSync(path.join(DIR, "despues"), { recursive: true });
    fs.writeFileSync(path.join(DIR, "despues", `${nombre}.json`), JSON.stringify(despues, null, 1));
    expect(despues).not.toBeNull();
    // Campo a campo, para que el fallo diga cuál.
    for (const campo of Object.keys(antes)) {
      expect((despues as unknown as Record<string, unknown>)[campo], `${nombre}.${campo}`).toEqual(antes[campo]);
    }
    expect(Object.keys(despues!).sort()).toEqual(Object.keys(antes).sort());
  }, 60_000);
});

// Sin fecha, las facetas del explorador no cambian: `facetas.txt` (`nombre|urn[/faceta]?query`) y
// `antes-facetas/<nombre>.json`, grabados de producción. La ficha entera, igual salvo nada.
const facetas = DIR && fs.existsSync(path.join(DIR, "facetas.txt"))
  ? fs.readFileSync(path.join(DIR, "facetas.txt"), "utf8").split("\n").filter(Boolean).map((l) => {
      const [nombre, ruta] = l.split("|");
      return { nombre: nombre!, ruta: ruta! };
    })
  : [];

describe.skipIf(facetas.length === 0)("sin fecha, las facetas del explorador dan lo mismo que antes", () => {
  it.each(facetas)("$nombre", async ({ nombre, ruta }) => {
    const antes = JSON.parse(fs.readFileSync(path.join(DIR, "antes-facetas", `${nombre}.json`), "utf8"));
    const [camino, query = ""] = ruta.split("?");
    const [urn, faceta] = camino!.split("/");
    const req = new NextRequest(`http://x/api/agentes/${camino}?${query}`);
    const r = faceta
      ? await (await import("@/app/api/agentes/[urn]/[faceta]/route")).GET(req, { params: Promise.resolve({ urn: urn!, faceta }) })
      : await (await import("@/app/api/agentes/[urn]/route")).GET(req, { params: Promise.resolve({ urn: urn! }) });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(antes);
  }, 60_000);
});
