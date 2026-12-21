/**
 * El catálogo electoral de la BD del PC en la 181 para los tests que pintan rótulos (fase 5, P5): las 9
 * jurisdicciones de `elections.jurisdiccion` (orden, rótulo de la cámara, sistema, tiers;
 * `fixtures/capacidades/jurisdicciones-bd.json`) sin elecciones, el vocabulario
 * (`fixtures/catalogo/filas-vocabulario.json`) y su inglés de `meta.traduccion`
 * (`fixtures/capacidades/traducciones-en.json`). Sin periodos: las capacidades salen de la fila de la
 * elección (`capacidadesEleccion` sin catálogo). Cada jurisdicción con los valores por defecto de sus
 * plantillas de consulta (`lib/__tests__/fixtures/familias/consulta-defecto.json`, la vista
 * `elections.v_consulta_defecto` de la 183; P10b).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { registrarCatalogo, type CatalogoI18n } from "@/lib/i18n/catalogo";
import { registrarCatalogoElectoral, type ConsultaDefecto, type JurisdiccionCatalogo, type PeriodoCatalogo } from "../catalogo";

const DIR = path.join(__dirname, "fixtures");
const leer = (n: string): unknown => JSON.parse(readFileSync(path.join(DIR, n), "utf8"));

interface FilaJurisdiccion {
  id: string;
  sistema: string;
  camara: string;
  rotulo_camara: string;
  orden: number | null;
  color_partido: string;
  tiers_rotulo: Record<string, string> | null;
}

/** Los valores por defecto de las plantillas de cada jurisdicción (`v_consulta_defecto`), por su id. */
export const CONSULTA_DEFECTO_BD: ReadonlyMap<string, ConsultaDefecto> = new Map(
  (leer("../../../../__tests__/fixtures/familias/consulta-defecto.json") as ({ jurisdiccion_id: string } & ConsultaDefecto)[]).map(
    ({ jurisdiccion_id, ...d }) => [jurisdiccion_id, d],
  ),
);

/** Las jurisdicciones de la BD, sin elecciones. */
export const JURISDICCIONES_BD: JurisdiccionCatalogo[] = (leer("capacidades/jurisdicciones-bd.json") as FilaJurisdiccion[]).map((j) => ({
  id: j.id,
  orden: j.orden,
  rotulo: j.rotulo_camara,
  camara: j.camara,
  pais_iso2: null,
  pais_iso3: null,
  pais_clave: null,
  sistema: j.sistema,
  color_partido: j.color_partido,
  consulta_defecto: CONSULTA_DEFECTO_BD.get(j.id) ?? null,
  tiers: Object.entries(j.tiers_rotulo ?? {}).map(([tier, rotulo]) => ({ tier: Number(tier), rotulo })),
  periodos: [],
}));

/** El vocabulario de la BD, por tipo y en su orden (como lo sirve `/api/catalogo`). */
export function vocabularioBd(): Record<string, { clave: string; rotulo: string; motor?: boolean }[]> {
  const filas = leer("../../../../__tests__/fixtures/catalogo/filas-vocabulario.json") as {
    tipo: string;
    clave: string;
    rotulo: string;
    motor: boolean;
  }[];
  const out: Record<string, { clave: string; rotulo: string; motor?: boolean }[]> = {};
  for (const f of filas) (out[f.tipo] ??= []).push(f.tipo === "metodo" ? { clave: f.clave, rotulo: f.rotulo, motor: f.motor } : { clave: f.clave, rotulo: f.rotulo });
  return out;
}

/** El inglés de los textos del catálogo electoral (`meta.traduccion`). */
export const TRADUCCIONES_EN = leer("capacidades/traducciones-en.json") as CatalogoI18n;

/** Un periodo con lo mínimo (sin regla ni veredicto que cuenten): para las plantillas, su fecha. */
export function periodoMinimo(id: string, fecha: string): PeriodoCatalogo {
  return {
    id,
    tipo: "generales",
    fecha,
    denominacion: id,
    vueltas: 1,
    escanos_totales: null,
    tiers: null,
    regla: null,
    fuente: null,
    fuente_indice: null,
    veredicto: { veredicto: "sin_resultados", motivo: null, comparadas: 0, diferencias: 0, fijas: 0 },
    capacidades: { simulable: false, motivo: "sin_resultados" },
  };
}

/**
 * El catálogo de la BD con la elección de referencia de las plantillas (el 10N, en su jurisdicción):
 * lo que necesitan las plantillas de consulta para ofrecerse todas, como hoy.
 */
export function registrarCatalogoConPlantillas(): void {
  const ref = CONSULTA_DEFECTO_BD.get("ES-CD")!.eleccion_referencia!;
  const periodos = JURISDICCIONES_BD.map((j) =>
    j.id === "ES-CD" ? { ...j, periodos: [periodoMinimo(ref, ref.slice(-10))] } : j,
  );
  registrarCatalogoElectoral({ periodos, vocabulario: vocabularioBd() });
}

/** Registra el catálogo electoral de la BD y, si se pide, su inglés. */
export function registrarCatalogoDeLaBd({ ingles = true }: { ingles?: boolean } = {}): void {
  registrarCatalogoElectoral({ periodos: JURISDICCIONES_BD, vocabulario: vocabularioBd() });
  if (ingles) registrarCatalogo("en", TRADUCCIONES_EN);
}
