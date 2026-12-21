// Saneado de lo que llega guardado (un escenario de la BD, el navegador, un enlace): el dato
// activo, su medida, la lente y la comparación. Lo que este build no sabe usar cae a `null` y
// quien llama decide el defecto.

import { resolverAlias } from "@/lib/core/metaDato";
import type { DatoActivo, Lens, QueryMetric } from "./types";
import { bDeGuardada, ejeDe, type Comparison, type CompareModo, type CoordenadaB } from "@/lib/core/compare";
import { fuentesDe, normalizarFuentes } from "@/lib/core/fuentes";
import { catalogo } from "@/lib/core/medida";

/**
 * Valida una `QueryMetric` persistida; `null` si este build no sabe medirla. Mismo
 * motivo que `sanearLente`: un payload de un build más nuevo (o editado a mano) puede
 * traer un `kind` desconocido o sin sus campos, y asignado a ciegas revienta más
 * abajo, donde ya nadie comprueba la forma. La forma de cada `kind` la comprueba su
 * descriptor del catálogo de medidas (`DescriptorMedida.validar`); un `kind` que nadie
 * registra —también el de un dominio apagado— es desconocido.
 */
export function sanearMetrica(raw: unknown): QueryMetric | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.kind !== "string") return null;
  return catalogo().medida(m.kind)?.validar(m) ?? null;
}

/** Valida la forma de un `DatoActivo` persistido; `null` si no es utilizable. */
export function sanearDato(raw: unknown): DatoActivo | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<DatoActivo>;
  const metrica = sanearMetrica(d.metrica);
  const vintage =
    d.vintage && typeof d.vintage === "object" && (d.vintage.modo === "vigente" || d.vintage.modo === "fijado")
      ? d.vintage.modo === "fijado" && typeof d.vintage.sourceId === "string"
        ? { modo: "fijado" as const, sourceId: d.vintage.sourceId }
        : { modo: "vigente" as const }
      : { modo: "vigente" as const };
  const dimsCrudas =
    d.dimensiones && typeof d.dimensiones === "object"
      ? (d.dimensiones as Record<string, string>)
      : null;
  // Un escenario anterior a la fusión del PIB guarda el código retirado
  // (`pib_ppp`) y ninguna dimensión. Se traduce aquí, que es el único punto por
  // el que pasan TODOS los datos activos que se cargan.
  let metricaFinal = metrica;
  let dimensiones = dimsCrudas;
  if (metrica && metrica.kind === "indicador") {
    const r = resolverAlias(metrica.codigo, dimsCrudas ?? metrica.dimensiones);
    if (r.codigo !== metrica.codigo || (r.dimensiones && !dimsCrudas)) {
      metricaFinal = { ...metrica, codigo: r.codigo };
      dimensiones = (r.dimensiones as Record<string, string> | null) ?? dimsCrudas;
    }
  }
  const dataset = typeof d.dataset === "string" ? d.dataset : null;
  // Fuentes extra (schema 11): se validan, se deduplican contra la primaria y se
  // recortan al tope. Sin primaria explícita no se conservan: el orden no tendría
  // cabeza. Un payload anterior no las trae y se lee exactamente igual.
  const lista = Array.isArray(d.fuentesExtra)
    ? fuentesDe({ dataset, vintage, fuentesExtra: normalizarFuentes(d.fuentesExtra) })
    : [];
  return {
    metrica: metricaFinal,
    variante: d.variante && typeof d.variante === "object" ? (d.variante as Record<string, string>) : null,
    dimensiones,
    periodo: typeof d.periodo === "string" ? d.periodo : null,
    dataset,
    vintage,
    ...(lista.length > 1 ? { fuentesExtra: lista.slice(1) } : {}),
    ...(typeof d.color === "string" ? { color: d.color } : {}),
  };
}

/**
 * Valida la forma de una `Lens` persistida; `null` si este build no sabe pintarla. Un
 * escenario guardado por un build más nuevo puede traer una lente desconocida, y
 * asignarla a ciegas dejaba el mapa sin modo y la cabecera sin rótulo. La forma de cada
 * `kind` la comprueba su descriptor del catálogo (`DescriptorLente.validar`), que deja solo
 * los campos de la lente. La de un dominio apagado no es desconocida: se lee como la lente
 * de «sin dato», el mapa político.
 */
export function sanearLente(raw: unknown): Lens | null {
  if (!raw || typeof raw !== "object") return null;
  const l = raw as Record<string, unknown>;
  if (typeof l.kind !== "string") return null;
  const c = catalogo();
  const d = c.lente(l.kind);
  if (d) return d.validar(l);
  return c.apagado(l.kind) ? { kind: "politico" } : null;
}

const MODOS: CompareModo[] = ["delta", "ratio", "flip", "lado_a_lado"];

/**
 * Valida la forma de una `Comparison` persistida (schema ≥ 8); `null` si no es
 * utilizable. El eje se RECALCULA desde la B en vez de creerse el guardado: un payload
 * editado a mano no puede dejar la comparación desacompasada. Si la B es una
 * simulación, quien aplica comprueba además que exista (`existeVersion`).
 */
export function sanearComparacion(
  raw: unknown,
  existeVersion: (id: string) => boolean = () => true,
): Comparison | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { b?: unknown; modo?: unknown };
  const b = r.b as Record<string, unknown> | undefined;
  if (!b || typeof b !== "object") return null;
  // La B de tiempo de un dominio (otra elección), en su forma guardada de siempre o en la de memoria:
  // la lee su dominio (`bDeGuardada`, fase 5, P8c1). Una que dice su medida y ningún dominio reconoce
  // no se lee como otro periodo de un indicador: se descarta.
  let coord: CoordenadaB | null = bDeGuardada(b);
  if (!coord && b.medida !== undefined) return null;
  if (coord) {
    // La de un dominio, ya leída.
  } else if (typeof b.periodo === "string" && b.periodo) coord = { periodo: b.periodo };
  else if (typeof b.versionId === "string" && b.versionId) {
    if (!existeVersion(b.versionId)) return null;
    coord = { versionId: b.versionId };
  } else if (b.fuente && typeof b.fuente === "object") {
    // Otra fuente del mismo dato (eje «fuente»). Misma validación que las extras.
    const [f] = normalizarFuentes([b.fuente]);
    if (f) coord = { fuente: f };
  } else if (b.ambito && typeof b.ambito === "object") {
    const a = b.ambito as { nivel?: unknown; codigo?: unknown };
    if (typeof a.nivel === "string" && a.nivel && typeof a.codigo === "string" && a.codigo)
      coord = { ambito: { nivel: a.nivel, codigo: a.codigo } };
  }
  if (!coord) return null;
  const modo = (MODOS as string[]).includes(r.modo as string) ? (r.modo as CompareModo) : "lado_a_lado";
  return { eje: ejeDe(coord), b: coord, modo };
}
