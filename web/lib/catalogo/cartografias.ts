/**
 * EL CATÁLOGO DE CARTOGRAFÍAS, DESDE LA BD (generalización, fase 6, H1; servidor). Lee lo que la
 * migración 187 declara de cada cartografía (`geo.v_cartografia`: capacidades, interpretación,
 * esquemas, `con_lindes` y la licencia efectiva de su fuente de `raw.v_licencia_efectiva`), sus
 * niveles bajo el país (`geo.nivel_local`) y, bajo demanda, su eje de años (`geo.eje_cartografia`),
 * y lo entrega con la forma del contrato del cliente (`lib/core/cartografia.ts`).
 *
 * Quién lo usa:
 *   · el bloque de arranque (`lib/catalogo/metaDatoServidor.ts`): el registro del navegador se llena
 *     de aquí ANTES de hidratar, en la misma petición de siempre (ninguna más);
 *   · `/api/catalogo?tema=cartografias[&eje=<id>]` (`servirCartografias`);
 *   · los adaptadores `/api/geom/fuentes` (`filtrarFuentesOfrecidas`) y `/api/hist/anios`
 *     (`ejeDeLaCartografiaDelModelo`).
 *
 * Qué entra en el registro: las que tienen lindes que dibujar (`con_lindes`), con fecha o sin ella:
 * una con fecha sin lindes no tiene fecha para el navegador, como antes (la regla de la fase 4). Qué
 * se OFRECE (`ofrecida`): las de un dominio encendido (`NEXT_PUBLIC_DOMINIOS_APAGADOS`) cuya
 * licencia deja servirlas aquí (una no comercial solo con `DATAMAPS_PERMITIR_NO_COMERCIAL`, la misma
 * puerta que ya cerraba las interpretaciones). Una no ofrecida sigue en el registro, con sus
 * capacidades: una `fr=` a ella decide lo de siempre; solo no se lista.
 *
 * Una BD anterior a la 187 (sin la vista, o sin una de sus columnas) o sin permiso sobre ella da
 * `null`: quien llama cae a lo de antes (el bloque de la fase 4, las consultas de siempre). La web
 * arranca igual con la BD en la 185.
 *
 * Imports relativos: lo carga `scripts/volcar-meta-dato.ts` con Node a secas.
 */
import { sql } from "../db";
import type {
  AnioEjeCartografia,
  DatoCartografia,
  EntradaCartografia,
  LicenciaFuente,
  ModoTemporal,
  NivelCartografia,
} from "../core/cartografia";
// La puerta de licencia de las capas (fase 6, H2): la misma `decidirCapa` que `/api/geom`.
import { decidirCapa, esCapaNoComercial, seSirvenNoComerciales } from "../datos/licenciaCapa";

type Sql = typeof sql;

/** Errores que significan «la BD aún no tiene esto» (o no deja leerlo): se degrada, no se rompe. */
const SIN_OBJETO = new Set([
  "42P01", // undefined_table: sin la vista (BD antes de la 187)
  "42703", // undefined_column: una vista de otra forma
  "42883", // undefined_function
  "42501", // insufficient_privilege: sin el GRANT a `app_web`
]);
/** `object_not_in_prerequisite_state`: la vista materializada del eje está creada sin datos. */
const SIN_POBLAR = "55000";

const codigo = (e: unknown) => (e as { code?: unknown } | null)?.code;

/** Una fila de `geo.v_cartografia` con la clasificación de licencia de su fuente. */
export type FilaVCartografia = {
  id: string;
  nombre: string;
  orden: number;
  defecto: boolean;
  dominio: string | null;
  con_fecha: boolean;
  modo_temporal: ModoTemporal | null;
  anio_defecto: number | null;
  dato: DatoCartografia;
  interpretacion: string | null;
  esquemas: string[] | null;
  con_lindes: boolean | null;
  licencia_spdx: string | null;
  redistribuible: boolean | null;
  derivable: boolean | null;
  comercial: boolean | null;
  copyleft: boolean | null;
  no_comercial: boolean | null;
  share_alike: boolean | null;
  licencia_clasificacion: string | null;
};

/** Una fila de los niveles de una cartografía bajo el país (`geo.nivel_local`, agregada). */
export type FilaNivelCartografia = {
  cartografia_id: string;
  profundidad: number;
  etiqueta: string | null;
  n_unidades: number | null;
};

/** Lo que decide qué se ofrece: lo lee del entorno `opcionesDelEntorno`. */
export interface OpcionesOferta {
  /** Los dominios apagados en este build. */
  apagados: ReadonlySet<string>;
  /** ¿Se sirven aquí las capas no comerciales? */
  permiteNoComercial: boolean;
}

/**
 * Las del entorno. Los dominios apagados se leen de `NEXT_PUBLIC_DOMINIOS_APAGADOS` igual que
 * `lib/dominios/encendidos.ts` (sin validarlos: un id que no es de ningún dominio no casa con nada);
 * no se importa de allí para que el volcado del bloque corra con Node a secas.
 */
export function opcionesDelEntorno(): OpcionesOferta {
  const apagados = new Set(
    (process.env.NEXT_PUBLIC_DOMINIOS_APAGADOS ?? "")
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t !== ""),
  );
  return { apagados, permiteNoComercial: seSirvenNoComerciales() };
}

/** ¿Se ofrece una cartografía con este dominio y esta licencia? */
export function seOfrece(dominio: string | null, licencia: LicenciaFuente, o: OpcionesOferta): boolean {
  if (dominio !== null && o.apagados.has(dominio)) return false;
  return decidirCapa(licencia, { permiteNoComercial: o.permiteNoComercial }).servir;
}

const clasificacion = (x: string | null): LicenciaFuente["clasificacion"] =>
  x === "evidencia" || x === "inferida" || x === "manual" ? x : null;

/** La licencia de una fila, con la forma del contrato. `noComercial` es el de la vista (`comercial IS NOT TRUE`). */
export function licenciaDeFila(f: FilaVCartografia): LicenciaFuente {
  return {
    spdx: f.licencia_spdx || null,
    redistribuible: f.redistribuible,
    derivable: f.derivable,
    comercial: f.comercial,
    copyleft: f.copyleft,
    clasificacion: clasificacion(f.licencia_clasificacion),
    // La misma regla de la puerta (`esCapaNoComercial`): lo que no consta cierra.
    noComercial: esCapaNoComercial({ comercial: f.comercial, noComercial: f.no_comercial }),
    shareAlike: f.share_alike,
  };
}

/** Las entradas del registro desde las filas: las que tienen lindes, en el orden de las filas. */
export function entradasDeFilas(
  filas: readonly FilaVCartografia[],
  niveles: readonly FilaNivelCartografia[],
  o: OpcionesOferta,
): EntradaCartografia[] {
  const nivelesDe = new Map<string, NivelCartografia[]>();
  for (const n of niveles) {
    const l = nivelesDe.get(n.cartografia_id) ?? [];
    l.push({ profundidad: n.profundidad, etiqueta: n.etiqueta ?? "", nUnidades: n.n_unidades });
    nivelesDe.set(n.cartografia_id, l);
  }
  return filas
    .filter((f) => f.con_lindes === true)
    .map((f) => {
      const licencia = licenciaDeFila(f);
      const interpretacion = f.interpretacion ?? null;
      return {
        id: f.id,
        interpretacion,
        esquemas: interpretacion === null ? [] : (f.esquemas ?? []),
        nombre: f.nombre,
        orden: f.orden,
        defecto: f.defecto,
        dominio: f.dominio,
        conFecha: f.con_fecha,
        ...(f.con_fecha && f.modo_temporal ? { modoTemporal: f.modo_temporal } : {}),
        ...(f.con_fecha && f.anio_defecto !== null ? { anioDefecto: f.anio_defecto } : {}),
        dato: f.dato,
        niveles: (nivelesDe.get(f.id) ?? []).sort((a, b) => a.profundidad - b.profundidad),
        // Aún derivado (`lib/core/cartografia.ts`): `geo.entidad_frontera` va por fuente, no por
        // cartografía, y ningún consumidor lo lee todavía.
        contornoEfectivo: !f.con_fecha,
        licencia,
        ofrecida: seOfrece(f.dominio, licencia, o),
      };
    });
}

/**
 * Las filas del catálogo, o `null` si la BD no tiene la vista (o no deja leerla). Es LA consulta:
 * la misma que apunta el informe de H1 para probarla con la 187 aplicada.
 */
export async function leerFilasCartografias(
  db: Sql = sql,
): Promise<{ filas: FilaVCartografia[]; niveles: FilaNivelCartografia[] } | null> {
  let filas: FilaVCartografia[];
  try {
    filas = [
      ...(await db<FilaVCartografia[]>`
        SELECT v.id, v.nombre, v.orden, v.defecto, v.dominio, v.con_fecha, v.modo_temporal,
               v.anio_defecto, v.dato, v.interpretacion, v.esquemas, v.con_lindes,
               v.licencia_spdx, v.redistribuible, v.derivable, v.comercial, v.copyleft,
               v.no_comercial, v.share_alike, rs.licencia_clasificacion
          FROM geo.v_cartografia v
          LEFT JOIN raw.raw_sources rs ON rs.source_id = v.raw_source_id
         ORDER BY v.orden, v.id
      `),
    ];
  } catch (e) {
    if (SIN_OBJETO.has(codigo(e) as string)) {
      console.warn("[cartografias] sin geo.v_cartografia (BD antes de la 187): se sirve lo de antes", codigo(e));
      return null;
    }
    throw e;
  }
  let niveles: FilaNivelCartografia[] = [];
  try {
    niveles = [
      ...(await db<FilaNivelCartografia[]>`
        SELECT l.cartografia_id, l.profundidad_rel::int AS profundidad,
               mode() WITHIN GROUP (ORDER BY l.label_sing) FILTER (WHERE l.label_sing IS NOT NULL) AS etiqueta,
               sum(l.n_unidades)::int AS n_unidades
          FROM geo.nivel_local l
         GROUP BY l.cartografia_id, l.profundidad_rel
         ORDER BY l.cartografia_id, l.profundidad_rel
      `),
    ];
  } catch (e) {
    if (!SIN_OBJETO.has(codigo(e) as string)) throw e;
  }
  return { filas, niveles };
}

/** Las entradas del registro (con `ofrecida`), o `null` antes de la 187: ver la cabecera. */
export async function leerCatalogoCartografias(
  db: Sql = sql,
  o: OpcionesOferta = opcionesDelEntorno(),
): Promise<EntradaCartografia[] | null> {
  const leido = await leerFilasCartografias(db);
  return leido && entradasDeFilas(leido.filas, leido.niveles, o);
}

/**
 * El eje de años de la cartografía `id` (`geo.eje_cartografia`), en orden. `[]` si no tiene o si la
 * vista está sin poblar (55000: como hoy con `hist.cobertura_anual`); `null` si la BD no la tiene.
 */
export async function leerEjeCartografia(id: string, db: Sql = sql): Promise<AnioEjeCartografia[] | null> {
  try {
    const filas = await db<{ anio: number; n_unidades: number; n_sin_fecha: number; pct: string | number | null }[]>`
      SELECT anio, n_unidades, n_sin_fecha, pct
        FROM geo.eje_cartografia
       WHERE cartografia_id = ${id} AND n_unidades > 0 AND anio <> 0
       ORDER BY anio
    `;
    return filas.map((f) => ({
      anio: f.anio,
      nUnidades: f.n_unidades,
      nSinFecha: f.n_sin_fecha,
      pct: f.pct === null ? null : Number(f.pct),
    }));
  } catch (e) {
    if (codigo(e) === SIN_POBLAR) return [];
    if (SIN_OBJETO.has(codigo(e) as string)) return null;
    throw e;
  }
}

/**
 * Antes de la 187 (para el tema de `/api/catalogo`): `geo.cartografia` tal como está, con la puerta de
 * licencia de hoy (la de las interpretaciones, `hist.v_interpretacion_licencia`). Las con fecha solo
 * si `conFecha(id)` dice que tienen lindes (el registro de la fase 4). `[]` sin las tablas.
 */
export async function leerCartografiasDeAntes(
  conFecha: (id: string) => EntradaCartografia | null,
  db: Sql = sql,
  o: OpcionesOferta = opcionesDelEntorno(),
): Promise<EntradaCartografia[]> {
  let filas: { id: string; nombre: string; orden: number; defecto: boolean; con_fecha: boolean; no_comercial: boolean | null }[];
  try {
    filas = [
      ...(await db<typeof filas>`
        SELECT c.id, c.nombre, c.orden, c.defecto, c.con_fecha, l.no_comercial
          FROM geo.cartografia c
          LEFT JOIN hist.v_interpretacion_licencia l ON l.interpretacion = c.id
         ORDER BY c.orden, c.id
      `),
    ];
  } catch (e) {
    if (SIN_OBJETO.has(codigo(e) as string)) return [];
    throw e;
  }
  return filas.flatMap((f): EntradaCartografia[] => {
    const base = f.con_fecha ? conFecha(f.id) : { id: f.id, interpretacion: null, esquemas: [], conFecha: false };
    if (base === null) return [];
    const ofrecida = decidirCapa({ comercial: null, noComercial: f.no_comercial === true }, { permiteNoComercial: o.permiteNoComercial }).servir;
    return [{ ...base, nombre: f.nombre, orden: f.orden, defecto: f.defecto, ofrecida }];
  });
}
