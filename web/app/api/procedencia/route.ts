import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { esObjetoDeTextos } from "@/lib/core/parametroJson";
import {
  getFuenteEleccion,
  getIndiceProcedenciaEleccion,
  getProcedenciaObservacion,
  getFuentesDeConsulta,
  resolverConsulta,
} from "@/lib/queries";
import { creditoDeNivel } from "@/lib/territorios/creditoCapa";
import { fuenteDeCartografiaDeNivel } from "@/lib/dominios/servidor";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

// De dónde sale un dato: fuente, serie, licencia, atribución y captura.
//
// Ruta APARTE de `/api/indicadores` a propósito. El listado de valores devuelve
// miles de filas y se pide constantemente; la ficha de procedencia se pide al
// abrir la ficha de UN dato y necesita joins que el listado no debe pagar. Con
// una ruta propia, el camino caliente no engorda y esta puede cachearse fuerte:
// la procedencia de una serie no cambia entre peticiones.
//
//   kind=indicador  → la serie que sirvió el dato de una ubicación
//   kind=fuentes    → las fuentes que sirven una consulta (para la atribución)
//   kind=electoral  → el dataset del que salieron los resultados de una elección
//   kind=geom       → el dataset del que salen las geometrías de un nivel (desde la fase 6, H2, del
//                     registro `raw.v_fuente` por `lib/territorios/creditoCapa.ts`, el mismo camino que
//                     el `credito` de `/api/geom`; se queda como adaptador del pie de créditos)
const Query = z
  .object({
    kind: z.enum(["indicador", "fuentes", "electoral", "geom"]),
    indicador: z.string().min(1).optional(),
    nivel: z.string().min(1).optional(),
    /** Código de ubicación (INE, o ISO-3 a nivel país). */
    codigo: z.string().min(1).optional(),
    periodo: z.string().min(1).optional(),
    /** Variante como JSON de metadata, igual que en `/api/indicadores`. */
    variante: z.string().optional(),
    /** Expresión como JSON de dimensiones, igual que en `/api/indicadores`. */
    dim: z.string().optional(),
    fuente: z.string().min(1).optional(),
    dataset: z.string().min(1).optional(),
    eleccion: z.string().min(1).optional(),
  })
  .superRefine((q, ctx) => {
    const falta = (campo: string) =>
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${campo} requerido con kind=${q.kind}`,
      });
    if (q.kind === "indicador" || q.kind === "fuentes") {
      if (!q.indicador) falta("indicador");
      if (!q.nivel) falta("nivel");
      if (q.kind === "indicador" && !q.codigo) falta("codigo");
    }
    if (q.kind === "electoral" && !q.eleccion) falta("eleccion");
    if (q.kind === "geom" && !q.nivel) falta("nivel");
  });

/** Cacheable de sobra: la procedencia de una serie no cambia entre peticiones. */
const CACHE = { "Cache-Control": "public, max-age=3600, s-maxage=86400" };

async function leer(req: NextRequest) {
  const parsed = Query.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: "bad_request", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const q = parsed.data;

  let varianteObj: Record<string, string> | undefined;
  if (q.variante) {
    try {
      const v: unknown = JSON.parse(q.variante);
      // Igual que en `/api/indicadores`: lo que no es un objeto de textos es 400.
      if (!esObjetoDeTextos(v)) throw new Error("forma");
      varianteObj = v;
    } catch {
      return NextResponse.json(
        { error: "bad_request", issues: [{ message: "variante debe ser un objeto JSON con valores de texto" }] },
        { status: 400 },
      );
    }
  }
  // Sin esto la procedencia se pedía SIN expresión y describía la de defecto aunque
  // en pantalla estuviera otra (el PIB per cápita acreditaba al del PIB total).
  let dimObj: Record<string, string> | undefined;
  if (q.dim) {
    try {
      const d: unknown = JSON.parse(q.dim);
      if (!esObjetoDeTextos(d)) throw new Error("forma");
      dimObj = d;
    } catch {
      return NextResponse.json(
        { error: "bad_request", issues: [{ message: "dim debe ser un objeto JSON con valores de texto" }] },
        { status: 400 },
      );
    }
  }
  const opts = {
    variante: varianteObj, periodo: q.periodo, fuente: q.fuente, dataset: q.dataset,
    dimensiones: dimObj,
  };

  // La fuente se adapta al año, igual que en `/api/indicadores`: con `periodo`, la
  // procedencia que se describe es la de la edición que de verdad sirve ese año —que
  // puede no ser el dataset preferido— y con la etiqueta que esa edición publica. Sin
  // esto la ficha acreditaría a una fuente mientras el mapa pinta el dato de otra.
  if ((q.kind === "indicador" || q.kind === "fuentes") && q.periodo) {
    const resuelta = await resolverConsulta(q.indicador!, q.nivel!, opts);
    if (resuelta) {
      opts.fuente = resuelta.fuente;
      opts.dataset = undefined;
      opts.periodo = resuelta.periodo;
    }
  }

  switch (q.kind) {
    case "indicador": {
      const serie = await getProcedenciaObservacion(
        q.indicador!, q.nivel!, q.codigo!, opts,
      );
      return NextResponse.json({ serie }, { headers: CACHE });
    }
    case "fuentes": {
      const fuentes = await getFuentesDeConsulta(q.indicador!, q.nivel!, opts);
      return NextResponse.json({ fuentes }, { headers: CACHE });
    }
    case "electoral": {
      const fuente = await getFuenteEleccion(q.eleccion!);
      // Las elecciones de fuera de España llegaron por el índice de procedencia de
      // Poliwave (119): se acredita el índice como tal, aparte de la fuente primaria.
      const indice = await getIndiceProcedenciaEleccion(q.eleccion!);
      return NextResponse.json(
        indice ? { fuente, indice } : { fuente },
        { headers: CACHE },
      );
    }
    case "geom": {
      // El nivel de la cartografía de un dominio (las circunscripciones de una elección: cada una
      // puede venir de una fuente distinta) lo acredita el gancho de fuente de esa cartografía, con
      // los parámetros de la petición (API-93; qué fuente acredita, en su cabecera).
      const deDominio = fuenteDeCartografiaDeNivel(q.nivel!);
      if (deDominio) {
        const r = await deDominio.fuente(q);
        if (!r.ok) {
          return NextResponse.json({ error: "bad_request", issues: [{ message: r.mensaje }] }, { status: 400 });
        }
        return NextResponse.json({ fuente: r.fuente }, { headers: CACHE });
      }
      // `fuente` aquí es la fuente de FRONTERAS elegida (nivel país), no el vintage de
      // una serie: el crédito tiene que citar el mapa que se está viendo. Una capa que la puerta de
      // licencia no deja servir no se acredita (`null`), así que lo que sale se cachea como siempre.
      const fuente = await creditoDeNivel(q.nivel!, q.fuente ?? null);
      return NextResponse.json({ fuente }, { headers: CACHE });
    }
  }
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
