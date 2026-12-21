// ─────────────────────────────────────────────────────────────────────────────
// El urn de un agente: `tipo:esquema:codigo`. Estable y enlazable.
//
//   entidad:iso_3166_1_alpha3:ESP     España
//   entidad:ine_municipio:28079       Madrid
//   entidad:id:1234                   por clave primaria (siempre vale)
//   raw_source:source_id:imf_weo_2026_04  el FMI (la clave del objeto en meta.objeto)
//   indicador:codigo:pib              el PIB
//
//   entidad:ohm_relation:12           una relación de OpenHistoricalMap (número desnudo)
//
// Se parte en tres por los DOS primeros separadores y el resto es el código, así que
// un código que llevase dos puntos dentro llega entero. Puro y testeado.
// ─────────────────────────────────────────────────────────────────────────────

export interface Urn {
  tipo: string;
  esquema: string;
  codigo: string;
}

const IDENT = /^[a-z][a-z0-9_]*$/;
export const CODIGO_MAX = 200;

export function parsearUrn(s: string | null | undefined): Urn | null {
  if (!s) return null;
  // Next ya entrega los segmentos decodificados; un `%` suelto en el código hacía
  // lanzar a `decodeURIComponent` y la ruta respondía 500 en vez de «no existe».
  let texto: string;
  try {
    texto = decodeURIComponent(s).trim();
  } catch {
    texto = s.trim();
  }
  const i = texto.indexOf(":");
  if (i <= 0) return null;
  const j = texto.indexOf(":", i + 1);
  if (j <= i + 1) return null;
  const tipo = texto.slice(0, i);
  const esquema = texto.slice(i + 1, j);
  const codigo = texto.slice(j + 1);
  if (!IDENT.test(tipo) || !IDENT.test(esquema)) return null;
  if (codigo.length === 0 || codigo.length > CODIGO_MAX) return null;
  // Un código con espacios o saltos de línea no es un identificador de nada.
  if (/\s/.test(codigo)) return null;
  return { tipo, esquema, codigo };
}

export function formatearUrn(u: Urn): string {
  return `${u.tipo}:${u.esquema}:${u.codigo}`;
}

/** Para meterlo en un segmento de ruta (`/explorador/[urn]`). */
export function urnAPath(u: Urn | string): string {
  return encodeURIComponent(typeof u === "string" ? u : formatearUrn(u));
}
