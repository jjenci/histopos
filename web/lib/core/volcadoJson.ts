// ─────────────────────────────────────────────────────────────────────────────
// Volcado JSON para depurar: convierte CUALQUIER valor de la app (estado del store,
// resultados de react-query, DTOs del explorador) en algo que `JSON.stringify`
// acepta y que cabe en un `<pre>`.
//
// No es un `replacer`: un replacer no ve a los ancestros (no puede cortar ciclos)
// ni puede sustituir un array por uno recortado sin desplazar índices. Aquí se
// recorre una vez, con una pila de ancestros, y se devuelve un objeto nuevo. Puro
// y sin DOM: se prueba sin jsdom y el mismo objeto sirve para «Copiar».
// ─────────────────────────────────────────────────────────────────────────────

import { t, type Locale } from "@/lib/i18n";

export interface OpcionesVolcado {
  /** Más elementos que esto en un array se resumen. */
  maxArray?: number;
  /** Más niveles que esto se sustituyen por «[…]». */
  maxProfundidad?: number;
  /** Idioma del resumen de un array recortado. */
  locale?: Locale;
}

const MAX_ARRAY = 200;
const MAX_PROFUNDIDAD = 12;

/** Claves cuyo valor es una geometría: se dice su tipo y se omite el resto. Mismo
 *  criterio que `CAMPOS_OCULTOS` en `components/explorador/FichaAgente.tsx`. */
const CLAVES_GEOMETRIA = new Set(["geometry", "geom", "geom_simple", "geom_simplificada"]);

function esObjetoPlano(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Devuelve un valor equivalente y serializable: `Map` → objeto, `Set` → array,
 * `Date` → ISO, `Error` → {name, message}; funciones, `undefined` y símbolos se
 * omiten en objetos (y quedan como `null` en arrays, para no mover índices); los
 * ciclos se marcan como «[circular]»; las geometrías GeoJSON se resumen.
 */
export function aSerializable(valor: unknown, opciones: OpcionesVolcado = {}): unknown {
  const maxArray = opciones.maxArray ?? MAX_ARRAY;
  const maxProfundidad = opciones.maxProfundidad ?? MAX_PROFUNDIDAD;
  const locale = opciones.locale ?? "es";
  const ancestros = new WeakSet<object>();

  const visitar = (v: unknown, profundidad: number, clave: string | null): unknown => {
    if (v === null) return null;
    const tipo = typeof v;
    if (tipo === "function" || tipo === "undefined" || tipo === "symbol") return undefined;
    if (tipo === "bigint") return String(v);
    if (tipo !== "object") return v;
    const obj = v as object;

    if (obj instanceof Date) return isNaN(obj.getTime()) ? null : obj.toISOString();
    if (obj instanceof Error) return { name: obj.name, message: obj.message };
    if (ancestros.has(obj)) return "[circular]";
    if (profundidad > maxProfundidad) return "[…]";

    // Geometrías: por la forma (GeoJSON suelto) o por la clave (una fila con `geom`).
    // Una colección se cuenta ANTES de mirar la clave: «1.200 features» dice más que
    // «omitida», venga bajo el nombre que venga.
    if (esObjetoPlano(obj) && obj.type === "FeatureCollection" && Array.isArray(obj.features)) {
      return { type: "FeatureCollection", features: obj.features.length };
    }
    if (clave !== null && CLAVES_GEOMETRIA.has(clave)) {
      const tipo = esObjetoPlano(obj) && typeof obj.type === "string" ? obj.type : typeof v;
      return { type: tipo, omitida: true };
    }
    if (esObjetoPlano(obj)) {
      if (obj.type === "Feature" && "geometry" in obj) {
        ancestros.add(obj);
        const r = {
          type: "Feature",
          ...("id" in obj ? { id: visitar(obj.id, profundidad + 1, "id") } : {}),
          properties: visitar(obj.properties, profundidad + 1, "properties"),
        };
        ancestros.delete(obj);
        return r;
      }
    }

    ancestros.add(obj);
    let resultado: unknown;
    if (obj instanceof Map) {
      const o: Record<string, unknown> = {};
      for (const [k, val] of obj) {
        const r = visitar(val, profundidad + 1, String(k));
        if (r !== undefined) o[String(k)] = r;
      }
      resultado = o;
    } else if (obj instanceof Set) {
      resultado = visitarLista(Array.from(obj), profundidad, maxArray, visitar, locale);
    } else if (Array.isArray(obj)) {
      resultado = visitarLista(obj, profundidad, maxArray, visitar, locale);
    } else {
      const o: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(obj as Record<string, unknown>)) {
        const r = visitar(val, profundidad + 1, k);
        if (r !== undefined) o[k] = r;
      }
      resultado = o;
    }
    ancestros.delete(obj);
    return resultado;
  };

  return visitar(valor, 0, null);
}

/** Se recorta ANTES de visitar: no tiene sentido serializar lo que se va a tirar. */
function visitarLista(
  lista: unknown[],
  profundidad: number,
  maxArray: number,
  visitar: (v: unknown, profundidad: number, clave: string | null) => unknown,
  locale: Locale,
): unknown[] {
  const cabeza = lista.length > maxArray ? lista.slice(0, maxArray) : lista;
  const visitados = cabeza.map((val) => visitar(val, profundidad + 1, null) ?? null);
  return lista.length > maxArray
    ? [...visitados, t("nucleo.volcado.mas", { n: lista.length - maxArray }, locale)]
    : visitados;
}

/** El texto que se enseña y se copia: `aSerializable` con sangría de dos espacios. */
export function volcarJson(valor: unknown, opciones?: OpcionesVolcado): string {
  const s = aSerializable(valor, opciones);
  return s === undefined ? "null" : JSON.stringify(s, null, 2);
}
