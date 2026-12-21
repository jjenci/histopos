// ─────────────────────────────────────────────────────────────────────────────
// La página pública «Licencias y créditos» (`/licencias`), en servidor: las fuentes que SE
// SIRVEN con su licencia literal, su evidencia y sus flags; las series con excepción de
// licencia; las licencias de las unidades de fronteras del mundo; y las fuentes de fronteras
// históricas con su atribución literal. Nada escrito a mano: si cambia una licencia en el
// catálogo, cambia la página.
//
// Qué se sirve lo decide la puerta única (`lib/datos/licencia.ts`): `bloqueoDe` para las
// fuentes de datos y `decidirCapa` para las capas. Lo que la puerta corta no se lista como
// servido.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { bloqueoDe, decidirCapa } from "@/lib/datos/licencia";
import { conObjetoOpcional } from "@/lib/esquemaOpcional";
import type { ClasificacionLicencia, FlagsLicencia } from "@/lib/core/licencias";

export interface FuenteServida {
  sourceId: string;
  proveedor: string | null;
  nombre: string | null;
  licencia: string;
  /** Enlace a la licencia o a las condiciones (la evidencia leída). */
  evidenciaUrl: string | null;
  leidaEl: string | null;
  /** La fórmula de atribución que pide el proveedor, si la declara. */
  atribucion: string | null;
  urlOficial: string | null;
  flags: FlagsLicencia;
}

export interface SerieConExcepcion {
  sourceId: string;
  serie: string;
  nombre: string | null;
  licencia: string | null;
  flags: Pick<FlagsLicencia, "redistribuible" | "derivable" | "comercial" | "copyleft">;
}

export interface LicenciaFronteras {
  fuente: string;
  licencia: string;
  clase: string | null;
  unidades: number;
}

/** Una fuente de fronteras históricas con licencia propia (`hist.v_interpretacion_licencia`). */
export interface FuenteHistorica {
  clave: string;
  nombre: string;
  /** El texto LITERAL que fija la fuente: se enseña tal cual. */
  atribucion: string;
  licencia: string;
  licenciaUrl: string | null;
  origenUrl: string | null;
  aviso: string | null;
}

export interface FuentesServidas {
  fuentes: FuenteServida[];
  excepciones: SerieConExcepcion[];
  fronteras: LicenciaFronteras[];
  historicas: FuenteHistorica[];
}

type FilaFuente = {
  source_id: string; provider: string | null; name: string | null; license: string;
  official_url: string | null; evidence_url: string | null; leida_el: string | null;
  attribution_text: string | null; redistribuible: boolean | null; derivable: boolean | null;
  comercial: boolean | null; copyleft: boolean | null; licencia_clasificacion: string | null;
};

type FilaExcepcion = {
  source_id: string; serie_externa: string; nombre: string | null; licencia: string | null;
  redistribuible: boolean | null; derivable: boolean | null; comercial: boolean | null; copyleft: boolean | null;
};

type FilaFronteras = { fuente: string; license: string; license_class: string | null; unidades: number };

type FilaHistorica = {
  interpretacion: string; label: string; atribucion: string; licencia_spdx: string;
  licencia_url: string | null; origen_url: string | null; aviso: string | null;
  comercial: boolean | null; no_comercial: boolean | null;
};

const clasificacion = (x: string | null): ClasificacionLicencia | null =>
  x === "evidencia" || x === "inferida" || x === "manual" ? x : null;

/** Las tablas de las fronteras del mundo y de las fuentes históricas: una BD anterior puede no tenerlas. */
const OBJETOS_FRONTERAS = ["world.dataset_unit", "world.source"] as const;
const OBJETOS_HISTORICAS = ["hist.v_interpretacion_licencia"] as const;

export async function getFuentesServidas(): Promise<FuentesServidas> {
  const [fuentes, excepciones, fronteras, historicas] = await Promise.all([
    sql<FilaFuente[]>`
      SELECT rs.source_id, rs.provider, rs.name, rs.license, rs.official_url,
             ev.evidence_url, ev.observed_at::date::text AS leida_el, ev.attribution_text,
             rs.redistribuible, rs.derivable, rs.comercial, rs.copyleft, rs.licencia_clasificacion
        FROM raw.raw_sources rs
        LEFT JOIN raw.raw_license_evidence ev ON ev.id = rs.licencia_evidencia_id
       WHERE rs.ingestion_status = 'active'
       ORDER BY rs.provider NULLS LAST, rs.name NULLS LAST, rs.source_id`,
    sql<FilaExcepcion[]>`
      SELECT fs.source_id, fs.serie_externa, fs.nombre, fs.licencia,
             fs.redistribuible, fs.derivable, fs.comercial, fs.copyleft
        FROM indicadores.fuente_serie fs
       WHERE fs.redistribuible IS NOT NULL OR fs.derivable IS NOT NULL
          OR fs.comercial IS NOT NULL OR fs.copyleft IS NOT NULL
       ORDER BY fs.source_id, fs.serie_externa`,
    conObjetoOpcional(
      OBJETOS_FRONTERAS,
      () => sql<FilaFronteras[]>`
        SELECT s.name AS fuente, u.license, u.license_class, count(*)::int AS unidades
          FROM world.dataset_unit u JOIN world.source s USING (source_id)
         WHERE u.status = 'cargado'
         GROUP BY s.name, u.license, u.license_class
         ORDER BY u.license_class NULLS LAST, unidades DESC, u.license`,
      [] as FilaFronteras[],
    ),
    conObjetoOpcional(
      OBJETOS_HISTORICAS,
      () => sql<FilaHistorica[]>`
        SELECT l.interpretacion, l.label, l.atribucion, l.licencia_spdx, l.licencia_url, l.origen_url,
               NULLIF(btrim(l.aviso), '') AS aviso, l.comercial, l.no_comercial
          FROM hist.v_interpretacion_licencia l
         ORDER BY l.label`,
      [] as FilaHistorica[],
    ),
  ]);
  return {
    // Solo las que se sirven: lo que la puerta corta no se acredita como servido.
    fuentes: fuentes
      .map((r) => ({
        sourceId: r.source_id,
        proveedor: r.provider,
        nombre: r.name,
        licencia: r.license,
        evidenciaUrl: r.evidence_url,
        leidaEl: r.leida_el,
        atribucion: r.attribution_text,
        urlOficial: r.official_url,
        flags: {
          redistribuible: r.redistribuible,
          derivable: r.derivable,
          comercial: r.comercial,
          copyleft: r.copyleft,
          clasificacion: clasificacion(r.licencia_clasificacion),
        },
      }))
      .filter((f) => bloqueoDe(f.flags) === null),
    excepciones: excepciones.map((r) => ({
      sourceId: r.source_id,
      serie: r.serie_externa,
      nombre: r.nombre,
      licencia: r.licencia,
      flags: { redistribuible: r.redistribuible, derivable: r.derivable, comercial: r.comercial, copyleft: r.copyleft },
    })),
    fronteras: fronteras.map((r) => ({ fuente: r.fuente, licencia: r.license, clase: r.license_class, unidades: r.unidades })),
    // Las capas no comerciales solo si este servidor las sirve (`DATAMAPS_PERMITIR_NO_COMERCIAL`).
    historicas: historicas
      .filter((r) => decidirCapa({ comercial: r.comercial, noComercial: r.no_comercial }).servir)
      .map((r) => ({
        clave: r.interpretacion,
        nombre: r.label,
        atribucion: r.atribucion,
        licencia: r.licencia_spdx,
        licenciaUrl: r.licencia_url,
        origenUrl: r.origen_url,
        aviso: r.aviso,
      })),
  };
}

/** Lo que dura la lista en memoria: el catálogo solo cambia con una carga de la ingesta. */
export const TTL_FUENTES_MS = 60 * 60 * 1000;

let memo: { hasta: number; valor: Promise<FuentesServidas> } | null = null;

/**
 * `getFuentesServidas` memoizada una hora en el proceso (cuatro consultas al catálogo por visita
 * serían cuatro consultas de más). Un fallo no se guarda: la siguiente visita vuelve a intentarlo.
 */
export function fuentesServidasMemo(
  ahora: number = Date.now(),
  leer: () => Promise<FuentesServidas> = getFuentesServidas,
): Promise<FuentesServidas> {
  if (memo && ahora < memo.hasta) return memo.valor;
  const valor = leer();
  memo = { hasta: ahora + TTL_FUENTES_MS, valor };
  valor.catch(() => {
    if (memo?.valor === valor) memo = null;
  });
  return valor;
}

/** Olvida lo memoizado (pruebas). */
export function olvidarFuentesServidas(): void {
  memo = null;
}
