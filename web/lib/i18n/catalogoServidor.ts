/**
 * El catálogo traducido, desde la BD. Solo servidor (arrastra `lib/db`).
 *
 * Los países (por su ISO-3) y las regiones y subregiones del mundo (por su nombre en español) ya
 * tienen su inglés en `world.*`: con él nombran un país o una zona el explorador y el servidor
 * (`nombreDeUbicacion`: `/api/ubicaciones` y `/api/geom` con `lang`). El mapa ya no traduce nada
 * por código: sus nombres llegan en el idioma de la página (fase 3, C4).
 */
import { sql } from "@/lib/db";
import { AMBITO_PAISES, catalogoRegistrado, registrarCatalogo, type CatalogoI18n } from "./catalogo";
import type { Locale } from "./rutas";

export async function leerCatalogo(locale: Locale): Promise<CatalogoI18n> {
  const catalogo: CatalogoI18n = {};
  const poner = (ambito: string, campo: string, clave: string, texto: string) => {
    ((catalogo[ambito] ??= {})[campo] ??= {})[clave] = texto;
  };
  if (locale === "es") return catalogo;
  const [filas, paises, subregiones, ejes] = await Promise.all([
    sql<{ ambito: string; clave: string; campo: string; texto: string }[]>`
      SELECT ambito, clave, campo, texto FROM meta.traduccion WHERE idioma = ${locale}
    `,
    sql<{ iso3: string; nombre: string }[]>`
      SELECT trim(iso_a3) AS iso3, name_en AS nombre FROM world.country
       WHERE iso_a3 IS NOT NULL AND name_en IS NOT NULL
    `,
    sql<{ nombre: string; nombre_es: string; region_es: string; region: string }[]>`
      SELECT name_en AS nombre, name_es AS nombre_es, region_es, region_en AS region
        FROM world.subregion
    `,
    // El orden de los ejes: los rótulos de expresión se recomponen en el cliente (`rotuloExpresionEn`).
    // Sin los de un dominio (fase 5, migración 180: `dominio`; `NULL` sin la columna).
    sql<{ clave: string; orden: number }[]>`
      SELECT d.clave, d.orden::int AS orden FROM indicadores.dimension d WHERE to_jsonb(d) ->> 'dominio' IS NULL
    `,
  ]);
  for (const f of filas) poner(f.ambito, f.campo, f.clave, f.texto);
  for (const e of ejes) poner("dimension", "orden", e.clave, String(e.orden));
  for (const p of paises) poner(AMBITO_PAISES, "nombre", p.iso3, p.nombre);
  for (const s of subregiones) {
    poner("region", "nombre", s.region_es, s.region);
    // Por su nombre en español: es lo único que traen las entidades «Europa Meridional» del grafo.
    if (s.nombre_es) poner("region", "nombre", s.nombre_es, s.nombre);
  }
  return catalogo;
}

const VIGENCIA_MS = 60 * 60 * 1000;
let cargado: Partial<Record<Locale, number>> = {};

/**
 * Deja registrado el catálogo de `locale` para pintar en servidor. Se refresca cada hora, sin tumbar
 * la página si la BD no contesta: sin catálogo los textos salen en español.
 */
export async function asegurarCatalogo(locale: Locale): Promise<void> {
  if (locale === "es") return;
  const ahora = Date.now();
  if (catalogoRegistrado(locale) && ahora - (cargado[locale] ?? 0) < VIGENCIA_MS) return;
  try {
    registrarCatalogo(locale, await leerCatalogo(locale));
    cargado = { ...cargado, [locale]: ahora };
  } catch (e) {
    console.error("[i18n] no se pudo leer el catálogo traducido", e);
  }
}
