/**
 * Los niveles de unas elecciones en el registro del catálogo electoral (fase 5, P9b), para los tests
 * que eligen elecciones en el store: desde P9b el nivel al que se va una vista al cambiar de elección
 * (y el país de sus circunscripciones) los declara el catálogo, que en la app se registra antes de
 * pintar (`esperaDeArranqueElectoral`).
 *
 * Solo registra lo que decide los niveles: cada jurisdicción con sus niveles y sus elecciones (por id),
 * sin vocabulario, plantillas, veredicto ni capacidades (lo demás, como sin catálogo). Los niveles, los
 * que declararía la BD (`dominios/electoral/__tests__/fixtures/niveles/jurisdicciones.json`); una
 * jurisdicción que no está ahí, como las de fuera: sus circunscripciones, en su cartografía.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { jurisdiccionDe } from "@/lib/core/eleccion";
import {
  registrarCatalogoElectoral,
  type JurisdiccionCatalogo,
  type NivelCatalogo,
  type PeriodoCatalogo,
} from "@/lib/dominios/electoral/catalogo";
import type { Eleccion } from "@/lib/types";

const NIVELES_BD = JSON.parse(
  readFileSync(path.join(__dirname, "../dominios/electoral/__tests__/fixtures/niveles/jurisdicciones.json"), "utf8"),
) as Record<string, [string, boolean][]>;

const DE_FUERA: [string, boolean][] = [["circunscripcion", true]];

type ConJurisdiccion = Pick<Eleccion, "id" | "fecha" | "jurisdiccion_id">;

export function registrarNivelesDe(elecciones: readonly ConJurisdiccion[]): void {
  const porJurisdiccion = new Map<string, ConJurisdiccion[]>();
  for (const e of elecciones) {
    const j = jurisdiccionDe(e);
    porJurisdiccion.set(j, [...(porJurisdiccion.get(j) ?? []), e]);
  }
  const periodos = [...porJurisdiccion].map(([id, es]): JurisdiccionCatalogo => ({
    id, orden: null, rotulo: null, camara: null, pais_iso2: null, pais_iso3: null, pais_clave: null,
    sistema: null, color_partido: null, consulta_defecto: null, tiers: [],
    niveles: (NIVELES_BD[id] ?? DE_FUERA).map(([nivel, esCircunscripcion]): NivelCatalogo => ({ nivel, esCircunscripcion })),
    periodos: es.map((e) => ({ id: e.id, fecha: e.fecha }) as PeriodoCatalogo),
  }));
  registrarCatalogoElectoral({ periodos, vocabulario: {} });
}
