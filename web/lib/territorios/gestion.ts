// ─────────────────────────────────────────────────────────────────────────────
// Escrituras de /admin/territorios: envoltorios finos sobre `geo.gestion_*`
// (migración 132 de datamaps-ingest). Toda la regla —versionado por vigencia,
// ciclos, espejo en world.* / geo.*, registro— está en SQL y corre en UNA
// transacción; aquí solo se pasan parámetros.
//
// Simular = ejecutar la misma función y deshacer: la previsualización enseña los
// avisos y lo que se espejaría sin duplicar las reglas en TypeScript.
// ─────────────────────────────────────────────────────────────────────────────

import type postgres from "postgres";
import { STATEMENT_TIMEOUT_MANTENIMIENTO, conStatementTimeout, sql } from "@/lib/db";
import type { ResultadoGestion } from "@/lib/core/territorios";

type Tx = postgres.TransactionSql;
type Llamada = (tx: Tx) => Promise<{ r: ResultadoGestion }[]>;

/** Excepción con la que se deshace una simulación llevándose el resultado. */
class Simulacion extends Error {
  constructor(readonly resultado: ResultadoGestion) {
    super("simulacion");
  }
}

async function ejecutar(llamada: Llamada, simular: boolean): Promise<ResultadoGestion> {
  let r: ResultadoGestion;
  try {
    r = await sql.begin(async (tx) => {
      // Las `geo.gestion_*` mueven y espejan geometría (derivar un contorno une el de
      // todos los hijos): pueden pasar del tope de la web (`statement_timeout`, 60 s en
      // `lib/db.ts`), que está para las lecturas anónimas, no para el operador.
      await tx`SELECT set_config('statement_timeout', ${STATEMENT_TIMEOUT_MANTENIMIENTO}, true)`;
      const [fila] = await llamada(tx);
      if (simular) throw new Simulacion(fila.r);
      return fila.r;
    });
  } catch (e) {
    if (e instanceof Simulacion) return { ...e.resultado, simulado: true };
    throw e;
  }
  // Fuera de la transacción: el refresco de la vista de subregiones no debe retener
  // el cerrojo de gestión, y CONCURRENTLY no puede ir dentro de un bloque.
  if (r.refrescar_subregiones) await refrescarSubregiones();
  return r;
}

/**
 * Refresca `world.subregion_boundary`. REFRESH solo lo puede hacer el dueño de la
 * vista, y la web con su rol (`app_web`) no lo es: desde la migración 148 lo hace
 * `world.refrescar_subregiones()`, SECURITY DEFINER. Si la función aún no existe (BD
 * por debajo de la 148, todavía con el rol común), se refresca directamente. La
 * comprobación cuesta una consulta de catálogo y la operación es rara: no se cachea,
 * para que aplicar la migración con la web arrancada baste.
 */
export async function refrescarSubregiones(): Promise<void> {
  const [f] = await sql<{ hay: boolean }[]>`
    SELECT to_regprocedure('world.refrescar_subregiones()') IS NOT NULL AS hay`;
  // Une las fronteras de país de cada subregión: más que el tope de la web. Fuera de
  // transacción (ver arriba), así que el tope se sube en una conexión reservada.
  await conStatementTimeout(STATEMENT_TIMEOUT_MANTENIMIENTO, async (c) => {
    if (f?.hay) await c`SELECT world.refrescar_subregiones()`;
    else await c`REFRESH MATERIALIZED VIEW CONCURRENTLY world.subregion_boundary`;
  });
}

export interface Codigo {
  esquema: string;
  codigo: string;
  primario?: boolean;
}

export function crear(
  p: { nombre: string; tipo: string; desde: string | null; padre: number | null; fuente: string | null; codigos: Codigo[] },
  simular = false,
) {
  return ejecutar(
    // `tx.json`, no `JSON.stringify(...)::jsonb`: con el parámetro tipado jsonb,
    // postgres.js vuelve a serializar la cadena y llega un escalar, no un array.
    (tx) => tx`SELECT geo.gestion_crear(${p.nombre}, ${p.tipo}, ${p.desde}::date, ${p.padre}::bigint,
                                        ${p.fuente}, ${tx.json(p.codigos.map((c) => ({ ...c })))}) AS r`,
    simular,
  );
}

export function editar(
  id: number,
  p: { nombre?: string | null; tipo?: string | null; vigencia?: string | null },
  simular = false,
) {
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_editar(${id}::bigint, ${p.nombre ?? null}, ${p.tipo ?? null},
                                         ${p.vigencia ?? null}::daterange) AS r`,
    simular,
  );
}

export function codigoPoner(
  id: number,
  p: { esquema: string; codigo: string; primario: boolean; desde: string | null },
  simular = false,
) {
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_codigo_poner(${id}::bigint, ${p.esquema}, ${p.codigo}, ${p.primario},
                                               ${p.desde}::date) AS r`,
    simular,
  );
}

export function codigoCerrar(id: number, p: { esquema: string; codigo: string; fecha: string | null }, simular = false) {
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_codigo_cerrar(${id}::bigint, ${p.esquema}, ${p.codigo}, ${p.fecha}::date) AS r`,
    simular,
  );
}

export function mover(
  id: number,
  p: { padre: number; fuentes: string[]; fecha: string | null; transferir: boolean },
  simular = false,
) {
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_mover(${id}::bigint, ${p.padre}::bigint, ${p.fuentes}::text[],
                                        ${p.fecha}::date, ${p.transferir}) AS r`,
    simular,
  );
}

export function cerrar(id: number, p: { fecha: string | null; cascada: boolean }, simular = false) {
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_cerrar(${id}::bigint, ${p.fecha}::date, ${p.cascada}) AS r`,
    simular,
  );
}

export function eliminar(id: number, simular = false) {
  return ejecutar((tx) => tx`SELECT geo.gestion_eliminar(${id}::bigint) AS r`, simular);
}

export function reespejar(id: number, simular = false) {
  return ejecutar((tx) => tx`SELECT geo.gestion_reespejar(${id}::bigint) AS r`, simular);
}

// ── Fronteras ──────────────────────────────────────────────────────────────

export type ModoFrontera = "version" | "correccion";

export function fronteraPoner(
  p: {
    entidad: number;
    fuente: string;
    geojson: unknown;
    desde: string | null;
    modo: ModoFrontera;
    certeza: string | null;
  },
  simular = false,
) {
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_frontera_poner(${p.entidad}::bigint, ${p.fuente},
                 ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(p.geojson)}::text), 4326),
                 ${p.desde}::date, ${p.modo}, ${p.certeza}) AS r`,
    simular,
  );
}

export function fronteraCopiar(
  p: { entidad: number; origen: string; destino: string; desde: string | null; modo: ModoFrontera },
  simular = false,
) {
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_frontera_copiar(${p.entidad}::bigint, ${p.origen}, ${p.destino},
                                                  ${p.desde}::date, ${p.modo}) AS r`,
    simular,
  );
}

export function fronteraDerivar(
  p: { entidad: number; fuenteJerarquia: string; fuenteFrontera: string | null; desde: string | null; modo: ModoFrontera },
  simular = false,
) {
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_frontera_derivar(${p.entidad}::bigint, ${p.fuenteJerarquia},
                                                   ${p.fuenteFrontera}, ${p.desde}::date, ${p.modo}) AS r`,
    simular,
  );
}

export function fronteraTransferir(
  p: {
    de: number;
    a: number;
    fuente: string;
    parteEntidad: number | null;
    parteGeojson: unknown | null;
    fecha: string | null;
    propagar: boolean;
  },
  simular = false,
) {
  const geo = p.parteGeojson == null ? null : JSON.stringify(p.parteGeojson);
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_frontera_transferir(${p.de}::bigint, ${p.a}::bigint, ${p.fuente},
                 CASE WHEN ${geo}::text IS NULL THEN NULL
                      ELSE ST_SetSRID(ST_GeomFromGeoJSON(${geo}::text), 4326) END,
                 ${p.parteEntidad}::bigint, ${p.fecha}::date, ${p.propagar}) AS r`,
    simular,
  );
}

export function fronteraEditar(
  id: number,
  p: { vigencia: string | null; vigenciaCierta: string | null; certeza: string | null; quitarCierta: boolean },
  simular = false,
) {
  return ejecutar(
    (tx) => tx`SELECT geo.gestion_frontera_editar(${id}::bigint, ${p.vigencia}::daterange,
                 ${p.vigenciaCierta}::daterange, ${p.certeza}, ${p.quitarCierta}) AS r`,
    simular,
  );
}

export function fronteraBorrar(id: number, simular = false) {
  return ejecutar((tx) => tx`SELECT geo.gestion_frontera_borrar(${id}::bigint) AS r`, simular);
}
