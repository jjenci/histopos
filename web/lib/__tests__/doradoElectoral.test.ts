// Dorado de las 10 generales (generalización, fase 5, P0), sin red: lo que la app sirve HOY de cada
// elección por circunscripciones (escaños por circunscripción y total, votos por sigla, participación a
// 12 cifras), desde las respuestas grabadas contra producción (`fixtures/electoral/`, ver
// `_doradoElectoral.ts`). Es el «viejo» contra el que se medirá la ruta nueva de lo electoral (el
// proveedor de `/api/datos` y el adaptador de celdas): `fixtures/electoral/viejo/<eleccion>.tsv`.
//
// Regrabar las respuestas (solo GET, contra la producción local):
//   docker run --rm --cpus 4 --user 1001:1001 --network datamaps_net -v <checkout>:/repo -w /repo/web \
//     node:22-alpine node scripts/nucleo/grabar-api.mjs --destino electoral http://datamaps-web-prod:3000 \
//     '/api/results?eleccion=<id>&nivel=provincia&entidad=1' '/api/simulador-baseline?eleccion=<id>&entidad=1' …
// y regenerar el dorado (revisando el diff: cada línea que cambie es una cifra electoral que ha cambiado):
//   vitest run -u lib/__tests__/doradoElectoral.test.ts
//
// El «nuevo» (fase 5, P2): lo mismo desde `/api/datos` con el proveedor electoral, grabado en
// `fixtures/electoral/nuevo/` (`<eleccion>.json`, `<eleccion>.ccaa.json` —la magnitud de cada
// comunidad por `completar`— y `partidos.json`, las siglas de los ids del eje `partido`) con `scripts/electoral/dorado-nuevo.mjs` contra la build que lo sirve:
//   docker run --rm --cpus 4 --user 1001:1001 --network datamaps_net --env-file <repo>/.env \
//     --env-file <repo>/.env.web-prod -v <checkout>:/repo -w /repo/web node:22-alpine \
//     node scripts/electoral/dorado-nuevo.mjs http://<build>:3000
// Su resumen tiene que ser EXACTAMENTE el viejo (mismos escaños por circunscripción y total, mismos
// votos por sigla, participación a 12 cifras, porcentaje redondeado como hoy).

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DIR_ELECTORAL,
  ELECCIONES_DORADO,
  baselineGrabada,
  comunidadesGrabadas,
  datosGrabados,
  resultadosDeDatos,
  resultadosGrabados,
  resumenEleccion,
} from "./_doradoElectoral";

describe("dorado de las 10 generales (grabadas contra producción)", () => {
  it("son las 10, cada una con sus 52 circunscripciones", () => {
    expect(ELECCIONES_DORADO).toHaveLength(10);
    for (const e of ELECCIONES_DORADO) {
      const r = resultadosGrabados(e);
      expect(r.eleccion.id).toBe(e);
      expect(r.nivel).toBe("provincia");
      expect(new Set(r.items.map((it) => it.clave)).size).toBe(r.items.length);
      expect(r.items).toHaveLength(52);
    }
  });

  it.each(ELECCIONES_DORADO)("%s: los escaños repartidos suman la magnitud de cada circunscripción y la de la cámara", (e) => {
    const r = resultadosGrabados(e);
    let magnitudes = 0;
    let repartidos = 0;
    for (const it of r.items) {
      const escanos = it.partidos.reduce((s, p) => s + p.escanos, 0);
      expect(escanos, it.nombre).toBe(it.escanos_circunscripcion);
      magnitudes += it.escanos_circunscripcion ?? 0;
      repartidos += escanos;
    }
    expect(magnitudes).toBe(r.eleccion.escanos_totales);
    expect(repartidos).toBe(r.eleccion.escanos_totales);
  });

  it.each(ELECCIONES_DORADO)("%s: la baseline del simulador trae las mismas circunscripciones, magnitudes, válidos y votos", (e) => {
    const r = resultadosGrabados(e);
    const b = baselineGrabada(e);
    expect(b.eleccion.id).toBe(e);
    const porClave = new Map(b.circunscripciones.map((c) => [c.clave, c]));
    expect(porClave.size).toBe(r.items.length);
    for (const it of r.items) {
      const c = porClave.get(it.clave)!;
      expect(c, it.nombre).toBeDefined();
      expect(c.entidad_id).toBe(it.entidad_id);
      expect(c.escanos).toBe(it.escanos_circunscripcion);
      expect(c.votos_validos).toBe(it.participacion?.validos);
      const conVotos = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v > 0));
      expect(conVotos(c.votos_por_partido)).toEqual(conVotos(Object.fromEntries(it.partidos.map((p) => [p.sigla, p.votos]))));
    }
  });

  it.each(ELECCIONES_DORADO)("%s: coincide con su dorado", async (e) => {
    await expect(resumenEleccion(resultadosGrabados(e))).toMatchFileSnapshot(path.join(DIR_ELECTORAL, "viejo", `${e}.tsv`));
  });
});

describe("dorado nuevo: las 10 generales desde /api/datos (el proveedor electoral, fase 5, P2)", () => {
  it.each(ELECCIONES_DORADO)("%s: la petición grabada es la de las 52 circunscripciones y las 19 comunidades", (e) => {
    const r = datosGrabados(e);
    expect(r.periodos.map((p) => p.periodo)).toEqual([e.slice(-10)]);
    expect(r.ubicaciones.filter((u) => u.nivel === "provincia")).toHaveLength(52);
    expect(r.medidas.every((m) => m.estado === "ok")).toBe(true);
    const c = comunidadesGrabadas(e);
    expect(c.ubicaciones).toHaveLength(19);
    expect(c.filas.v).toHaveLength(19);
  });

  it.each(ELECCIONES_DORADO)("%s: nuevo == viejo", (e) => {
    const viejo = readFileSync(path.join(DIR_ELECTORAL, "viejo", `${e}.tsv`), "utf8");
    expect(resumenEleccion(resultadosDeDatos(e))).toBe(viejo);
  });
});
