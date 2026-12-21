// @vitest-environment node
//
// UN SOLO SITIO DECIDE UN 451 (generalización, fase 4, D4). Recorre `app/`, `lib/` y `proxy.ts` y
// exige que lo único que CONSTRUYE una respuesta 451, o decide «no se sirve por licencia» leyendo los
// flags de licencia de un dato, sea `lib/datos/licencia.ts`. Lo que solo LEE el estado (un cliente
// que trata un 451: `status === 451`) no cuenta, y los tests no se miran.
//
// Qué cuenta como decidir (fuera de comentarios):
//   · «451»: el número 451 en el código, salvo comparado (`=== 451`, `!== 451`, `case 451`).
//   · «primitiva»: llamar a `decidirServicio(` o `puedeServir(` de `lib/core/licencias.ts` (las
//     reglas puras que `licencia.ts` compone; se definen en el núcleo y solo las llama el módulo).
//   · «sql»: un predicado de servicio sobre los flags en SQL (`redistribuible… IS TRUE`,
//     `comercial… IS TRUE`, también con `_efectivo`).
//   · «js»: comparar a mano `.redistribuible` o `.comercial` con `true`.
//
// Los sitios de hoy que no son el módulo están en dos listas, cada uno con sus reglas y su motivo:
// `PENDIENTES_D3` (lo que D3 dejó, para `/api/procedencia`: se va cuando esa ruta pase a `procedencia=1`; D12 no la movió) y `FUERA` (no son licencia de datos, o la definen). El test
// falla si aparece un sitio nuevo, si un sitio listado decide por una regla que no tiene listada, y
// si un sitio listado ya no decide (la lista no se queda rancia).

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

type Regla = "451" | "primitiva" | "sql" | "js";

const WEB = path.join(__dirname, "../..");
const MODULO = "lib/datos/licencia.ts";
/** La mitad de las capas del módulo (fase 6, H2: `decidirCapa`, que el módulo reexporta). */
const esModulo = (f: string) => f === MODULO || f === "lib/datos/licenciaCapa.ts";

/**
 * Lo que queda tras D3 (`/api/indicadores` ya es un adaptador de `servirDatos`, con el 451 de `licencia.ts`): las
 * condiciones de SQL que aún usa `/api/procedencia`. Se van con esa ruta (sigue en D12: tiene consumidor, `useProcedencia.ts`).
 */
export const PENDIENTES_D3: Readonly<Record<string, { reglas: readonly Regla[]; motivo: string }>> = {
  "lib/queries.ts": {
    reglas: ["sql"],
    motivo: "condServibleVista y el `servible` de candidatosFuente filtran en SQL para /api/procedencia (resolverConsulta, getFuentesDeConsulta, getProcedenciaObservacion); se van con esa ruta, que sigue (D12)",
  },
};

/** Sitios que no deciden la licencia de un DATO, o que definen la regla que el módulo compone. */
export const FUERA: Readonly<Record<string, { reglas: readonly Regla[]; motivo: string }>> = {
  "lib/core/licencias.ts": {
    reglas: ["js"],
    motivo: "núcleo puro: define decidirServicio y puedeServir (que solo llama licencia.ts) y las marcas de la ficha",
  },
  "lib/agentes/seoOg.ts": {
    reglas: ["primitiva"],
    motivo: "contornoServible: licencia de la GEOMETRÍA de la imagen OG, no de un dato (fuera de D4)",
  },
  "lib/core/linaje.ts": {
    reglas: ["js"],
    motivo: "solo elige la etiqueta del linaje según el flag; no decide si se sirve",
  },
};

/** El código sin comentarios (`//` de línea y `/* … *\/`), conservando las cadenas. */
export function sinComentarios(src: string): string {
  let out = "";
  let i = 0;
  let cadena: string | null = null;
  while (i < src.length) {
    const c = src[i]!;
    const sig = src[i + 1];
    if (cadena) {
      out += c;
      if (c === "\\") {
        out += sig ?? "";
        i += 2;
        continue;
      }
      if (c === cadena) cadena = null;
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      cadena = c;
      out += c;
      i++;
      continue;
    }
    if (c === "/" && sig === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && sig === "*") {
      const fin = src.indexOf("*/", i + 2);
      i = fin < 0 ? src.length : fin + 2;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

const COMPARADO = /(?:[!=]==?\s*451\b|\b451\s*[!=]==?|\bcase\s+451\b)/g;

/** Las reglas por las que un fichero decide una licencia (vacío si solo lee o no la toca). */
export function reglasDe(src: string): Set<Regla> {
  const codigo = sinComentarios(src);
  const r = new Set<Regla>();
  if (/\b451\b/.test(codigo.replace(COMPARADO, ""))) r.add("451");
  if (/\b(?:decidirServicio|puedeServir)\s*\(/.test(codigo.replace(/export\s+function\s+(?:decidirServicio|puedeServir)\s*\(/g, ""))) {
    r.add("primitiva");
  }
  if (/\b(?:redistribuible|comercial)(?:_efectivo)?\)?\s+IS\s+TRUE\b/i.test(codigo)) r.add("sql");
  if (/\.(?:redistribuible|comercial)\s*[!=]==?\s*true\b/.test(codigo)) r.add("js");
  return r;
}

function ficheros(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "node_modules") continue;
      out.push(...ficheros(full));
    } else if (/\.(?:ts|tsx|js|mjs)$/.test(e.name) && !/\.test\.[a-z]+$/.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

function sitios(): Map<string, Set<Regla>> {
  const lista = [...ficheros(path.join(WEB, "app")), ...ficheros(path.join(WEB, "lib")), path.join(WEB, "proxy.ts")];
  const out = new Map<string, Set<Regla>>();
  for (const f of lista) {
    const r = reglasDe(fs.readFileSync(f, "utf8"));
    if (r.size > 0) out.set(path.relative(WEB, f).split(path.sep).join("/"), r);
  }
  return out;
}

describe("el detector", () => {
  it("caza un 451 construido, una primitiva, un predicado SQL y una comparación a mano", () => {
    expect([...reglasDe("return Response.json(x, { status: 451 });")]).toEqual(["451"]);
    expect([...reglasDe("res.status(451)")]).toEqual(["451"]);
    expect([...reglasDe("const S = 451;")]).toEqual(["451"]);
    expect([...reglasDe("if (!decidirServicio(f, m).servir) return null;")]).toEqual(["primitiva"]);
    expect([...reglasDe("const ok = puedeServir (f, false);")]).toEqual(["primitiva"]);
    expect([...reglasDe("sql`AND COALESCE(fs.redistribuible, rs.redistribuible) IS TRUE`")]).toEqual(["sql"]);
    expect([...reglasDe("sql`AND v.comercial_efectivo is true`")]).toEqual(["sql"]);
    expect([...reglasDe("filas.filter((s) => s.redistribuible === true)")]).toEqual(["js"]);
  });

  it("no cuenta lo que solo lee el estado, ni comentarios, ni decimales, ni combinar flags", () => {
    for (const src of [
      "return statusDe(error) !== 451 && n < 3;",
      "if (r.status === 451) return 'bloqueada';",
      "switch (s) { case 451: return 1 }",
      "// el 451 lo decide licencia.ts\nconst a = 1;",
      "/* decidirServicio(x) y un 451 */ const b = 2;",
      "const m = 0.6806995451 * g;",
      "CASE WHEN bool_or(COALESCE(fs.redistribuible, rs.redistribuible) IS FALSE) THEN false",
      "export function decidirServicio(flags, monetiza) { return 1 }",
    ]) {
      expect([...reglasDe(src)], src).toEqual([]);
    }
  });

  it("un 451 dentro de una cadena cuenta (por si acaso) y un `//` dentro de una cadena no es un comentario", () => {
    expect([...reglasDe("const u = 'http://x'; return new Response(b, { status: 451 });")]).toEqual(["451"]);
    expect([...reglasDe('const s = "451";')]).toEqual(["451"]);
  });
});

describe("un solo sitio decide un 451", () => {
  const hoy = sitios();

  it("el recorrido ve el módulo y los sitios listados (si no, todo lo demás pasaría en falso)", () => {
    expect(hoy.get(MODULO)).toBeDefined();
    expect(hoy.size).toBeGreaterThanOrEqual(1 + Object.keys(PENDIENTES_D3).length);
  });

  it("ningún sitio fuera del módulo y de las listas decide la licencia de un dato", () => {
    const listados = { ...PENDIENTES_D3, ...FUERA };
    const nuevos = [...hoy.keys()].filter((f) => !esModulo(f) && !(f in listados));
    expect(nuevos, "decide en un sitio nuevo: llévalo a lib/datos/licencia.ts").toEqual([]);
    for (const [f, { reglas }] of Object.entries(listados)) {
      const otras = [...(hoy.get(f) ?? [])].filter((r) => !reglas.includes(r));
      expect(otras, `${f} decide por una regla que no está en su lista`).toEqual([]);
    }
  });

  it("cada sitio listado sigue decidiendo por cada regla que lista (si D3 lo arregla, se borra de la lista)", () => {
    for (const [f, { reglas }] of Object.entries({ ...PENDIENTES_D3, ...FUERA })) {
      expect(fs.existsSync(path.join(WEB, f)), `${f} ya no existe`).toBe(true);
      const tiene = hoy.get(f) ?? new Set<Regla>();
      for (const r of reglas) expect(tiene.has(r), `${f}: ya no decide por «${r}»`).toBe(true);
    }
  });

  it("el proxy, la ruta de la faceta, las facetas y el SEO ya no deciden nada", () => {
    for (const f of ["proxy.ts", "app/api/agentes/[urn]/[faceta]/route.ts", "lib/agentes/facetas.ts", "lib/agentes/seo.ts", "lib/datos/rollup.ts"]) {
      expect(hoy.has(f), f).toBe(false);
    }
  });
});

// ── Ampliación (fase 4, D5; fleco de la verificación de D4) ──────────────────────────────────────
// El recorrido de arriba no veía `components/` (hay componentes de servidor, como `PaginaFicha.tsx`,
// que hablan con la BD) ni los `.jsx`, y el detector de SQL solo cazaba `IS TRUE`: un filtro escrito
// `= true` o `IS NOT FALSE` (que además deja pasar el NULL, «no consta») se le escapaba. Va en un
// bloque aparte, con las mismas listas, para que D3 (que cambia las listas a la vez) fusione sin
// conflicto.

/** El filtro SQL de licencia en sus otras formas: `= true` o `IS NOT FALSE` sobre un flag que decide servir. */
const SQL_OTRAS_FORMAS = /\b(?:redistribuible|comercial)(?:_efectivo)?\)?\s*(?:=\s*true\b|IS\s+NOT\s+FALSE\b)/i;

/** Lo que el recorrido ampliado ve y no decide servir: componentes que solo ENSEÑAN los flags. */
export const FUERA_AMPLIADO: Readonly<Record<string, { reglas: readonly Regla[]; motivo: string }>> = {
  "components/procedencia/FichaFuente.tsx": {
    reglas: ["js"],
    motivo: "las insignias de la ficha de una fuente («no redistribuible», «sin uso comercial»): enseña los flags, no decide servir",
  },
  "components/legal/CondicionesApi.tsx": {
    reglas: ["451"],
    motivo: "texto legal: explica a quien usa la API qué significa un 451; no construye ninguna respuesta",
  },
  "components/legal/LicenciasYCreditos.tsx": {
    reglas: ["451"],
    motivo: "texto legal: dice que lo no redistribuible no se sirve (error 451); no construye ninguna respuesta",
  },
};

/** `reglasDe` y, además, las otras formas del filtro SQL. */
export function reglasAmpliadas(src: string): Set<Regla> {
  const r = reglasDe(src);
  if (SQL_OTRAS_FORMAS.test(sinComentarios(src))) r.add("sql");
  return r;
}

function ficherosAmpliados(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "node_modules") continue;
      out.push(...ficherosAmpliados(full));
    } else if (/\.(?:ts|tsx|js|jsx|mjs)$/.test(e.name) && !/\.test\.[a-z]+$/.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

function sitiosAmpliados(): Map<string, Set<Regla>> {
  const lista = [
    ...ficherosAmpliados(path.join(WEB, "app")),
    ...ficherosAmpliados(path.join(WEB, "lib")),
    ...ficherosAmpliados(path.join(WEB, "components")),
    path.join(WEB, "proxy.ts"),
  ];
  const out = new Map<string, Set<Regla>>();
  for (const f of lista) {
    const r = reglasAmpliadas(fs.readFileSync(f, "utf8"));
    if (r.size > 0) out.set(path.relative(WEB, f).split(path.sep).join("/"), r);
  }
  return out;
}

describe("un solo sitio decide un 451 · también components/, .jsx y otras formas del SQL", () => {
  it("el detector ampliado caza `= true` e `IS NOT FALSE`, y no un flag comparado con false", () => {
    expect([...reglasAmpliadas("sql`AND COALESCE(fs.redistribuible, rs.redistribuible) = true`")]).toEqual(["sql"]);
    expect([...reglasAmpliadas("sql`AND v.comercial_efectivo IS NOT FALSE`")]).toEqual(["sql"]);
    expect([...reglasAmpliadas("sql`WHERE rs.redistribuible = TRUE`")]).toEqual(["sql"]);
    expect([...reglasAmpliadas("sql`AND rs.redistribuible = false`")]).toEqual([]);
    expect([...reglasAmpliadas("const ok = fila.redistribuible === true;")]).toEqual(["js"]);
  });

  const ampliado = sitiosAmpliados();

  it("el recorrido ampliado ve components/ y los .jsx (y el módulo)", () => {
    const vistos = [
      ...ficherosAmpliados(path.join(WEB, "components")),
      ...ficherosAmpliados(path.join(WEB, "app")),
    ].map((f) => path.relative(WEB, f).split(path.sep).join("/"));
    expect(vistos).toContain("components/explorador/PaginaFicha.tsx");
    expect(ampliado.get(MODULO)).toBeDefined();
  });

  it("fuera del módulo y de las listas, nada decide la licencia de un dato en ninguna de sus formas", () => {
    const listados: Record<string, { reglas: readonly Regla[] }> = { ...PENDIENTES_D3, ...FUERA, ...FUERA_AMPLIADO };
    const nuevos = [...ampliado.keys()].filter((f) => !esModulo(f) && !(f in listados));
    expect(nuevos, "decide en un sitio nuevo: llévalo a lib/datos/licencia.ts").toEqual([]);
    for (const [f, { reglas }] of Object.entries(listados)) {
      const otras = [...(ampliado.get(f) ?? [])].filter((r) => !reglas.includes(r));
      expect(otras, `${f} decide por una regla que no está en su lista`).toEqual([]);
    }
  });

  it("ningún componente decide nada (salvo los que solo enseñan los flags, y esos siguen ahí)", () => {
    expect([...ampliado.keys()].filter((f) => f.startsWith("components/") && !(f in FUERA_AMPLIADO))).toEqual([]);
    for (const [f, { reglas }] of Object.entries(FUERA_AMPLIADO)) {
      const tiene = ampliado.get(f) ?? new Set<Regla>();
      for (const r of reglas) expect(tiene.has(r), `${f}: ya no lee los flags por «${r}»: quítalo de la lista`).toBe(true);
    }
  });
});

// ── Ampliación (fase 6, H2): UNA PUERTA TAMBIÉN PARA LAS CAPAS ────────────────────────────────────
// Las capas (cartografías, interpretaciones, unidades cartográficas con licencia propia) deciden por
// `decidirCapa` (`lib/datos/licenciaCapa.ts`, reexportada por `lib/datos/licencia.ts`: la mitad que el
// volcado del catálogo carga con Node a secas). La configuración de licencias (`lib/licencias.ts`:
// `monetiza`, `permiteNoComercial`, `CACHE_NO_COMERCIAL`) solo la lee esa puerta: quien enseña si el
// sitio monetiza o lo pasa a una consulta de datos lo toma de `licencia.ts`.

/** La puerta: los dos ficheros de `lib/datos/` que leen la configuración. */
export const PUERTA = ["lib/datos/licencia.ts", "lib/datos/licenciaCapa.ts"] as const;
const CONFIGURACION = "lib/licencias.ts";

/** Los ficheros de `app/`, `lib/`, `components/` y el proxy, por su ruta relativa a `web/`. */
function todosLosFicheros(): string[] {
  return [
    ...ficherosAmpliados(path.join(WEB, "app")),
    ...ficherosAmpliados(path.join(WEB, "lib")),
    ...ficherosAmpliados(path.join(WEB, "components")),
    path.join(WEB, "proxy.ts"),
  ].map((f) => path.relative(WEB, f).split(path.sep).join("/"));
}

/** ¿Importa `fichero` (relativo a `web/`) la configuración de licencias, por alias o por ruta relativa? */
export function importaConfiguracion(fichero: string, src: string): boolean {
  for (const m of sinComentarios(src).matchAll(/\bfrom\s+["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) {
    const esp = m[1] ?? m[2] ?? "";
    const destino = esp.startsWith("@/")
      ? esp.slice(2)
      : esp.startsWith(".")
        ? path.posix.normalize(path.posix.join(path.posix.dirname(fichero), esp))
        : null;
    if (destino !== null && destino.replace(/\.ts$/, "") === CONFIGURACION.replace(/\.ts$/, "")) return true;
  }
  return false;
}

/** ¿Lee `src` la configuración a mano: llama a `permiteNoComercial()` o nombra `CACHE_NO_COMERCIAL`? */
export function leeConfiguracion(src: string): boolean {
  const codigo = sinComentarios(src);
  return /\bpermiteNoComercial\s*\(/.test(codigo.replace(/function\s+permiteNoComercial\s*\(/g, "")) || /\bCACHE_NO_COMERCIAL\b/.test(codigo);
}

describe("una sola puerta de licencia, también para las capas (fase 6, H2)", () => {
  it("el detector caza el import por alias y por ruta relativa, y no confunde el núcleo (`lib/core/licencias.ts`)", () => {
    expect(importaConfiguracion("app/api/x/route.ts", 'import { monetiza } from "@/lib/licencias";')).toBe(true);
    expect(importaConfiguracion("lib/catalogo/x.ts", 'import { permiteNoComercial } from "../licencias";')).toBe(true);
    expect(importaConfiguracion("lib/queries.ts", 'import { monetiza } from "./licencias";')).toBe(true);
    expect(importaConfiguracion("lib/core/linaje.ts", 'import { esCopyleft } from "./licencias";')).toBe(false);
    expect(importaConfiguracion("lib/x.ts", '// import { monetiza } from "@/lib/licencias";')).toBe(false);
    expect(leeConfiguracion("const c = permiteNoComercial() ? CACHE : x;")).toBe(true);
    expect(leeConfiguracion('h["Cache-Control"] = CACHE_NO_COMERCIAL;')).toBe(true);
    expect(leeConfiguracion("decidirCapa(l, { permiteNoComercial: o.permiteNoComercial })")).toBe(false);
  });

  const ficheros = todosLosFicheros();

  it("el recorrido ve la puerta, la configuración y quien antes la leía", () => {
    for (const f of [...PUERTA, CONFIGURACION, "app/api/geom/route.ts", "lib/catalogo/cartografias.ts", "lib/queries.ts"]) {
      expect(ficheros, f).toContain(f);
    }
  });

  it("fuera de la puerta nadie importa `lib/licencias.ts` ni lee el interruptor o la caché de las no comerciales", () => {
    const fuera = ficheros.filter((f) => !(PUERTA as readonly string[]).includes(f) && f !== CONFIGURACION);
    const importan = fuera.filter((f) => importaConfiguracion(f, fs.readFileSync(path.join(WEB, f), "utf8")));
    expect(importan, "lee la configuración de licencias: pásalo por lib/datos/licencia.ts").toEqual([]);
    const leen = fuera.filter((f) => leeConfiguracion(fs.readFileSync(path.join(WEB, f), "utf8")));
    expect(leen, "decide sobre una capa fuera de la puerta: usa decidirCapa").toEqual([]);
  });

  it("la puerta sí la lee (si no, el recorrido pasaría en falso)", () => {
    expect(PUERTA.some((f) => importaConfiguracion(f, fs.readFileSync(path.join(WEB, f), "utf8")))).toBe(true);
    expect(leeConfiguracion(fs.readFileSync(path.join(WEB, "lib/datos/licenciaCapa.ts"), "utf8"))).toBe(true);
  });

  it("el catálogo de cartografías y `/api/geom` deciden con la MISMA `decidirCapa` de la puerta", async () => {
    const licencia = await import("@/lib/datos/licencia");
    const capa = await import("@/lib/datos/licenciaCapa");
    expect(licencia.decidirCapa).toBe(capa.decidirCapa);
    const catalogo = sinComentarios(fs.readFileSync(path.join(WEB, "lib/catalogo/cartografias.ts"), "utf8"));
    expect(catalogo).toMatch(/import\s*\{[^}]*\bdecidirCapa\b[^}]*\}\s*from\s*["']\.\.\/datos\/licenciaCapa["']/);
    expect(catalogo).toMatch(/\bdecidirCapa\s*\(/);
    const geom = sinComentarios(fs.readFileSync(path.join(WEB, "app/api/geom/route.ts"), "utf8"));
    expect(geom).toMatch(/from\s*["']@\/lib\/datos\/licencia["']/);
    expect(geom).toMatch(/respuestaCapaBloqueada\s*\(/);
  });
});
