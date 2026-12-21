/**
 * Los descriptores de las lentes del núcleo (`DescriptorLente`, `lib/core/medida.ts`): el mapa
 * político y la consulta resaltada. Son las que se pintan sin ningún dominio; el catálogo sin
 * instalar tiene solo estas. Ninguna pinta una medida y las dos valen sobre cualquier cartografía.
 */
import type { DescriptorLente, LenteNucleo } from "./medida";

type Politico = Extract<LenteNucleo, { kind: "politico" }>;
type Consulta = Extract<LenteNucleo, { kind: "query" }>;

const politico = (): Politico => ({ kind: "politico" });

/**
 * Mapa político: cada ubicación con un color plano que la distingue de sus vecinas, sin dato
 * detrás. Es la lente de «sin dato» y aquella a la que cae la vista cuando la suya no vale.
 */
export const LENTE_POLITICO: DescriptorLente<Politico> = {
  kind: "politico",
  dominio: null,
  codifica: null,
  claveRotulo: "nucleo.lens.politico.label",
  claveAyuda: "panelesDatos.gestor.lente.politicoAyuda",
  icono: "map",
  opciones: [politico()],
  aTexto: () => "politico",
  deTexto: (resto) => (resto === null ? politico() : undefined),
  validar: politico,
  modoMapa: politico,
  admiteCartografia: () => true,
};

/**
 * Consulta resaltada: los territorios que pasan una consulta. Se pone desde Consultas, no de una
 * lista, y apunta a una consulta local que quien recibe el enlace no tiene: no viaja en él. Se
 * evalúa sobre el dato que se mira (`superpuesta`): elegirla no lo cambia.
 */
export const LENTE_CONSULTA: DescriptorLente<Consulta> = {
  kind: "query",
  dominio: null,
  codifica: null,
  superpuesta: true,
  claveRotulo: "nucleo.lens.query.label",
  opciones: [],
  aTexto: () => null,
  deTexto: () => undefined,
  validar: (raw) =>
    typeof raw.queryId === "string" && raw.queryId ? { kind: "query", queryId: raw.queryId } : null,
  // Los colores los calcula el mapa para la consulta (`coloresOverride`): el modo base es el de
  // colores propios.
  modoMapa: () => ({ kind: "simulado" }),
  admiteCartografia: () => true,
};

/** Las lentes del núcleo, en orden de oferta: el mapa político encabeza las listas. */
export const LENTES_NUCLEO: readonly DescriptorLente[] = [LENTE_POLITICO, LENTE_CONSULTA];
