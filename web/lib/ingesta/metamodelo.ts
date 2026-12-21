// ─────────────────────────────────────────────────────────────────────────────
// Del metamodelo al formulario y al grid. Puro, sin React y sin fetch, al estilo
// de `lib/core/`.
//
// La idea que sostiene todo el CRUD: `meta.campo` es la ÚNICA fuente de verdad,
// y de ella salen dos consumidores que tienen que estar de acuerdo — el esquema
// zod que valida en la API y los inputs que se pintan en el formulario. Por eso
// `objetoAZod` es una función y no dos: la misma corre en la ruta (autoritativa)
// y en el cliente (feedback inmediato), así que es imposible que el formulario
// acepte algo que la API rechaza.
//
// No hay generación de código en ninguna parte: el metamodelo se interpreta en
// tiempo de ejecución. Añadir un campo es una fila, no un despliegue.
// ─────────────────────────────────────────────────────────────────────────────

import { z, type ZodTypeAny } from "zod";
import { t, type Locale } from "@/lib/i18n";
import { formatearFechaHora, formatearNumero, parsearNumero } from "@/lib/i18n/formato";
import type { MetaCampo, MetaObjeto, TipoCampo } from "./tipos";
import { RegistroInvalidoError } from "./errores";

const ISO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Tipos que la app nunca escribe, decida lo que decida el metamodelo.
 *  La geometría necesita editor de mapa, SRID y validación PostGIS, y su dueño
 *  es el pipeline; un input de texto con un MultiPolygon dentro solo puede
 *  corromperla. */
export const TIPOS_SOLO_LECTURA: ReadonlySet<TipoCampo> = new Set(["geometria"]);

/** `locale`: el del mensaje propio. La ruta de API usa el defecto: su respuesta sigue en español. */
export function campoAZod(c: MetaCampo, locale: Locale = "es"): ZodTypeAny {
  const o = c.opciones ?? {};
  let base: ZodTypeAny;

  switch (c.tipo) {
    case "texto":
      base = z.string().max(o.max ?? 500);
      if (o.patron) base = (base as z.ZodString).regex(new RegExp(o.patron));
      break;
    case "texto_largo":
      base = z.string().max(o.max ?? 20_000);
      break;
    case "entero": {
      let n = z.number().int();
      if (o.min !== undefined) n = n.min(o.min);
      if (o.max !== undefined) n = n.max(o.max);
      base = n;
      break;
    }
    case "numero": {
      let n = z.number();
      if (o.min !== undefined) n = n.min(o.min);
      if (o.max !== undefined) n = n.max(o.max);
      base = n;
      break;
    }
    case "booleano":
      base = z.boolean();
      break;
    case "fecha":
      base = z.string().regex(ISO_FECHA, t("ingestaUi.parseo.fechaZod", undefined, locale));
      break;
    case "fecha_hora":
      base = z.string().datetime({ offset: true });
      break;
    case "enum": {
      const valores = (o.valores ?? []).map((v) => v.valor);
      // Un enum sin valores declarados no puede validar nada; degradar a texto
      // es más honesto que aceptarlo todo con cara de enum.
      base = valores.length > 0 ? z.enum(valores as [string, ...string[]]) : z.string();
      break;
    }
    case "referencia":
      // La existencia se comprueba en la API con una consulta: aquí solo se
      // valida la forma. El destino puede ser un uuid de entities o una PK.
      base = z.union([z.string().min(1), z.number()]);
      break;
    case "uuid":
      base = z.string().uuid();
      break;
    case "json":
      base = z.unknown();
      break;
    case "geometria":
      base = z.never();
      break;
  }

  // Un campo no requerido acepta null explícito: vaciar una celda es una
  // operación legítima y distinta de no enviarla.
  return c.requerido ? base : base.nullable().optional();
}

export function objetoAZod(
  objeto: MetaObjeto,
  campos: MetaCampo[],
  { parcial = false, locale = "es" }: { parcial?: boolean; locale?: Locale } = {},
): z.ZodObject<Record<string, ZodTypeAny>> {
  const forma: Record<string, ZodTypeAny> = {};
  for (const c of campos) {
    if (!esEditable(objeto, c)) continue;
    forma[c.clave] = campoAZod(c, locale);
  }
  const esquema = z.object(forma);
  // `strict`: una clave que no está en meta.campo no se ignora en silencio, se
  // rechaza. Aceptarla y descartarla haría creer que se guardó algo que no.
  return parcial ? esquema.partial().strict() : esquema.strict();
}

/**
 * Valida el cuerpo de un alta EN EL SERVIDOR, con el mismo esquema que el
 * formulario. Sin esto la promesa de la cabecera era falsa: un POST directo
 * guardaba tipos equivocados, enums inventados o registros sin sus obligatorios.
 *
 * Solo cuentan los campos activos, que son los que el formulario pinta: un
 * obligatorio desactivado no puede exigirse a quien no tiene dónde escribirlo.
 *
 * El cuerpo vacío se rechaza aparte porque zod lo acepta cuando no hay ningún
 * obligatorio, y en un objeto mapeado acababa en un `INSERT` sin columnas.
 */
export function validarAlta(
  objeto: MetaObjeto,
  campos: MetaCampo[],
  datos: Record<string, unknown>,
): Record<string, unknown> {
  const r = objetoAZod(
    objeto,
    campos.filter((c) => c.activo),
  ).safeParse(datos);
  if (!r.success) throw new RegistroInvalidoError("Registro no válido", r.error.issues);
  if (Object.keys(r.data).length === 0) {
    throw new RegistroInvalidoError("El registro no trae ningún campo");
  }
  return r.data;
}

/**
 * Fila de un objeto nativo tal como sale en el listado: el documento jsonb
 * aplanado junto a las columnas de la fila. Las columnas van DESPUÉS: un campo
 * nativo llamado `id` pisaba el id real, y con él la edición y el cursor
 * apuntaban a un registro que no existe.
 */
export function filaDeNativo(r: Record<string, unknown>): Record<string, unknown> {
  return {
    ...((r.valores as Record<string, unknown> | null) ?? {}),
    id: r.id,
    entity_id: r.entity_id,
    clave_natural: r.clave_natural,
  };
}

/** ¿Se puede escribir este campo desde la web?
 *
 * Cuatro condiciones acumulativas, y la del esquema no se puede desactivar desde
 * la UI: `raw` y `staging` son evidencia y linaje, y editarlos rompería la
 * trazabilidad de la que cuelga todo lo demás. */
export const ESQUEMAS_ESCRIBIBLES: ReadonlySet<string> = new Set([
  "geo",
  "elections",
  "indicadores",
  "analysis",
  "world",
  "meta",
]);

export function esEditable(objeto: MetaObjeto, campo: MetaCampo): boolean {
  if (!objeto.editable) return false;
  if (campo.solo_lectura) return false;
  if (TIPOS_SOLO_LECTURA.has(campo.tipo)) return false;
  if (objeto.clase === "nativo") return true;
  return objeto.esquema_fisico !== null && ESQUEMAS_ESCRIBIBLES.has(objeto.esquema_fisico);
}

/**
 * ¿De este objeto se puede reconstruir el origen del dato?
 *
 * Se deduce del propio metamodelo — tener columna `snapshot_id` — en vez de
 * mantener una lista de tablas. Así, el día que una migración añada trazabilidad
 * a `elections.*`, el panel de linaje aparece solo tras un `meta-sync`, sin que
 * nadie tenga que acordarse de actualizar un array.
 */
export function tieneLinaje(campos: MetaCampo[]): boolean {
  return campos.some((c) => c.activo && c.clave === "snapshot_id");
}

export interface ColumnaGrid {
  clave: string;
  label: string;
  tipo: TipoCampo;
  ancho: number | null;
  numerica: boolean;
  ayuda: string;
}

const NUMERICOS: ReadonlySet<TipoCampo> = new Set(["entero", "numero"]);

/** Columnas del grid, en orden, solo las marcadas para listado. Las geometrías
 *  nunca entran: ocuparían la fila entera con coordenadas ilegibles. */
export function columnasGrid(campos: MetaCampo[]): ColumnaGrid[] {
  return campos
    .filter((c) => c.activo && c.en_listado && c.tipo !== "geometria")
    .sort((a, b) => a.orden - b.orden || a.clave.localeCompare(b.clave))
    .map((c) => ({
      clave: c.clave,
      label: c.label,
      tipo: c.tipo,
      ancho: c.ancho_listado,
      numerica: NUMERICOS.has(c.tipo),
      ayuda: c.ayuda,
    }));
}

/** Valor de BD → texto para una celda. */
export function formatearValor(campo: MetaCampo, v: unknown, locale: Locale = "es"): string {
  if (v === null || v === undefined) return "—";
  switch (campo.tipo) {
    case "booleano":
      return t(v ? "ingestaUi.valor.si" : "ingestaUi.valor.no", undefined, locale);
    case "entero":
    case "numero":
      return typeof v === "number" ? formatearNumero(v, undefined, locale) : String(v);
    case "fecha":
      return String(v).slice(0, 10);
    case "fecha_hora":
      return formatearFechaHora(new Date(String(v)), undefined, locale);
    case "json":
      return JSON.stringify(v);
    case "geometria":
      // Nunca el WKT entero: son megabytes para un municipio.
      return t("ingestaUi.valor.geometria", undefined, locale);
    default:
      return String(v);
  }
}

export interface ErrorParseo {
  error: string;
}

export function esErrorParseo(v: unknown): v is ErrorParseo {
  return typeof v === "object" && v !== null && "error" in v;
}

/** Texto del formulario → valor para la API.
 *
 * La cadena vacía se convierte en `null`, no en `""`: en un formulario, borrar
 * el contenido de una celda significa "sin valor", y guardar la cadena vacía
 * crearía una tercera categoría que nadie quiere distinguir. */
export function parsearValor(campo: MetaCampo, raw: string, locale: Locale = "es"): unknown | ErrorParseo {
  const texto = raw.trim();
  if (texto === "") return campo.requerido ? { error: t("ingestaUi.parseo.obligatorio", undefined, locale) } : null;

  switch (campo.tipo) {
    case "entero": {
      const n = parsearNumero(texto, locale);
      if (n === null || !Number.isInteger(n)) return { error: t("ingestaUi.parseo.entero", undefined, locale) };
      return n;
    }
    case "numero": {
      // Con los separadores del idioma: es lo que teclea cada cual (`3,5` / `3.5`).
      const n = parsearNumero(texto, locale);
      if (n === null) return { error: t("ingestaUi.parseo.numero", undefined, locale) };
      return n;
    }
    case "booleano":
      return ["true", "sí", "si", "1", t("ingestaUi.valor.si", undefined, locale)].includes(texto.toLowerCase());
    case "fecha":
      if (!ISO_FECHA.test(texto)) return { error: t("ingestaUi.parseo.formatoFecha", undefined, locale) };
      return texto;
    case "json":
      try {
        return JSON.parse(texto);
      } catch {
        return { error: t("ingestaUi.parseo.jsonInvalido", undefined, locale) };
      }
    default:
      return texto;
  }
}
