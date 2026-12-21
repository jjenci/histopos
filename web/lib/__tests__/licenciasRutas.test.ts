// @vitest-environment node
//
// El barrido de las rutas de lectura: toda `app/api/**/route.ts` con GET pasa por la puerta
// única de licencias (`lib/datos/licencia.ts`), o está en `RUTAS_SIN_LICENCIA` con su motivo, o
// es un hueco DECLARADO (`RUTAS_PENDIENTES_DE_PUERTA`). Mismo gesto que el barrido de
// escrituras de `acceso.test.ts`: una ruta nueva no se puede olvidar. Y las listas no pueden
// nombrar rutas que ya no existen, ni crecer los huecos sin que este test lo diga.

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PREFIJOS_SIN_LICENCIA,
  RUTAS_PENDIENTES_DE_PUERTA,
  RUTAS_SIN_LICENCIA,
  rutaPendienteDePuerta,
  rutaSinLicencia,
} from "@/lib/core/licenciasRutas";

const API_DIR = path.join(__dirname, "../../app/api");

type Ruta = { ruta: string; src: string };

function barrer(dir: string, base: string): Ruta[] {
  const out: Ruta[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...barrer(full, `${base}/${entry.name}`));
    else if (entry.name === "route.ts") out.push({ ruta: base, src: fs.readFileSync(full, "utf8") });
  }
  return out;
}

/** `export async function GET`, `export function GET` o `export const GET = …`. */
const RE_GET = /export\s+(?:async\s+function|function|const)\s+GET\b/;
/** La puerta: quien importa de `lib/datos/licencia` decide con ella (o lleva su caché de capas). */
const RE_PUERTA = /from "@\/lib\/datos\/licencia"/;

const RUTAS = barrer(API_DIR, "/api");
const CON_GET = RUTAS.filter((r) => RE_GET.test(r.src));
const PUBLICAS = CON_GET.filter((r) => !PREFIJOS_SIN_LICENCIA.some((p) => r.ruta.startsWith(`${p}/`)));

describe("barrido de app/api · lectura", () => {
  it("encuentra las rutas con GET, también las que exportan `const GET`", () => {
    expect(CON_GET.length).toBeGreaterThanOrEqual(40);
    expect(PUBLICAS.length).toBeGreaterThanOrEqual(25);
    expect(CON_GET.map((r) => r.ruta)).toContain("/api/hist/anios");
    expect(CON_GET.map((r) => r.ruta)).toContain("/api/config");
  });

  it("las rutas de datos usan la puerta única", () => {
    const conPuerta = PUBLICAS.filter((r) => RE_PUERTA.test(r.src)).map((r) => r.ruta);
    for (const ruta of ["/api/datos", "/api/indicadores", "/api/geom", "/api/catalogo", "/api/agentes/[urn]/[faceta]"]) {
      expect(conPuerta, ruta).toContain(ruta);
    }
  });

  it("toda ruta con GET pasa por la puerta, está en la lista blanca con motivo o es un hueco declarado", () => {
    const sinClasificar = CON_GET.filter(
      (r) => !RE_PUERTA.test(r.src) && !rutaSinLicencia(r.ruta) && !rutaPendienteDePuerta(r.ruta),
    ).map((r) => r.ruta);
    expect(sinClasificar).toEqual([]);
  });

  it("una ruta de las listas existe, tiene GET, lleva motivo y no usa la puerta (sería contradictorio)", () => {
    for (const [ruta, motivo] of [...RUTAS_SIN_LICENCIA, ...RUTAS_PENDIENTES_DE_PUERTA]) {
      const r = CON_GET.find((x) => x.ruta === ruta);
      expect(r, `${ruta} no existe o no tiene GET`).toBeDefined();
      expect(motivo.length, ruta).toBeGreaterThan(10);
      expect(RE_PUERTA.test(r!.src), `${ruta} está en una lista y usa la puerta`).toBe(false);
    }
    for (const ruta of RUTAS_PENDIENTES_DE_PUERTA.keys()) expect(RUTAS_SIN_LICENCIA.has(ruta), ruta).toBe(false);
    for (const p of PREFIJOS_SIN_LICENCIA) expect(RUTAS.some((r) => r.ruta.startsWith(`${p}/`)), p).toBe(true);
  });

  it("los huecos declarados son los que son: la lista solo puede encoger", () => {
    expect([...RUTAS_PENDIENTES_DE_PUERTA.keys()].sort()).toEqual(["/api/asentamientos", "/api/geom/efectiva"]);
  });
});
