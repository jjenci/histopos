/**
 * Los descriptores de las lentes electorales (`DescriptorLente`, `lib/core/medida.ts`): cómo se
 * rotula cada una, cómo viaja en el enlace, cómo se valida, cómo la pinta el mapa y sobre qué
 * cartografías vale. Antes eran listas y `switch` por `kind` repartidos por la app
 * (`LENTES_ELECTORALES` de `vistaHistorica.ts`, `lensToMapMode`, `sanearLente`,
 * `lenteATexto`/`textoALente` y las listas del Gestor y de la ficha «Codificación»).
 *
 * Todas pintan el resultado de la elección activa, y todas dan sus colores fuera del mapa
 * (`coloresLente.ts`, fase 5, P6b): el mapa las pinta en su modo de colores propios
 * (`{ kind: "simulado" }`), como un dato. El orden de la lista es el de oferta.
 */
import type { DescriptorLente, IdIcono, ModoMapa, QueryMetric } from "@/lib/core/medida";
import { SEP_MEDIDA } from "@/lib/core/textoMedida";
import { t, type ClaveI18n } from "@/lib/i18n";
import type { LenteElectoral } from "./lentes";
import { manifiestoElectoral } from "./manifiesto";
import { admiteCartografiaElectoral } from "./cartografia";
import { KIND_RESULTADO } from "./resultado";
import {
  CLASES_PARTICIPACION,
  coloresGanador,
  coloresGanadorGradual,
  coloresPodio,
  conResultado,
} from "./coloresLente";

type De<K extends LenteElectoral["kind"]> = Extract<LenteElectoral, { kind: K }>;

/** La medida que pintan: el resultado electoral de cada ubicación (`resultado.ts`). */
const RESULTADO = KIND_RESULTADO;

/** Lo que dicen de cada ubicación las del ganador (su sigla) y la de participación (su %). */
const GANADOR: QueryMetric = { kind: "ganador" };
const PARTICIPACION: QueryMetric = { kind: "participacion" };

/** Valen donde vale lo electoral: no sobre fronteras históricas (`cartografia.ts`, #51). */
const admiteCartografia = admiteCartografiaElectoral;

/** El modo del mapa de todas: el de colores propios, que dan ellas (`colores` o `clases`). */
const COLORES_PROPIOS = (): ModoMapa => ({ kind: "simulado" });

type KindSimple = "ganador" | "ganador-gradual" | "participacion";

/** Cómo da sus colores cada lente sin parámetros. */
type Pintado = Pick<DescriptorLente<De<KindSimple>>, "colores" | "clases">;

/** Sin parámetros: el texto es el `kind`. */
function simple(
  kind: KindSimple,
  claveRotulo: ClaveI18n,
  claveAyuda: ClaveI18n,
  icono: IdIcono,
  valor: QueryMetric,
  pintado: Pintado,
): DescriptorLente<De<KindSimple>> {
  const nueva = () => ({ kind }) as De<KindSimple>;
  return {
    kind,
    dominio: manifiestoElectoral.id,
    codifica: RESULTADO,
    claveRotulo,
    claveAyuda,
    icono,
    opciones: [nueva()],
    aTexto: () => kind,
    deTexto: (resto) => (resto === null ? nueva() : undefined),
    validar: nueva,
    modoMapa: COLORES_PROPIOS,
    ...pintado,
    conValor: conResultado,
    valor: () => valor,
    admiteCartografia,
  };
}

const PUESTOS = [1, 2, 3] as const;
const esPuesto = (x: unknown): x is De<"podio">["rank"] => x === 1 || x === 2 || x === 3;

/** Podio: el partido en el puesto `rank` por votos. Se ofrece con sus tres puestos. */
const LENTE_PODIO: DescriptorLente<De<"podio">> = {
  kind: "podio",
  dominio: manifiestoElectoral.id,
  codifica: RESULTADO,
  claveRotulo: "nucleo.lens.podio.label",
  icono: "medal",
  opciones: PUESTOS.map((rank) => ({ kind: "podio", rank })),
  rotuloOpcion: (l, locale) => t("panelesDatos.gestor.lente.podioPuesto", { r: l.rank }, locale),
  ayudaOpcion: (l, locale) => t("panelesDatos.gestor.lente.podioAyuda", { r: l.rank }, locale),
  aTexto: (l) => `podio${SEP_MEDIDA}${l.rank}`,
  deTexto(resto) {
    const rank = resto === null ? Number.NaN : Number(resto);
    return esPuesto(rank) ? { kind: "podio", rank } : undefined;
  },
  validar: (raw) => (esPuesto(raw.rank) ? { kind: "podio", rank: raw.rank } : null),
  modoMapa: COLORES_PROPIOS,
  colores: (l, filas) => coloresPodio(filas, l.rank),
  conValor: conResultado,
  admiteCartografia,
};

/** Las lentes electorales, en orden de oferta. */
export const LENTES_ELECTORALES: readonly DescriptorLente[] = [
  simple("ganador", "nucleo.lens.ganador.label", "panelesDatos.gestor.lente.ganadorAyuda", "trophy", GANADOR, {
    colores: (_l, filas) => coloresGanador(filas),
  }),
  // Color del ganador, con intensidad según su ventaja sobre el 2º (fundido con el fondo del tema).
  simple(
    "ganador-gradual",
    "nucleo.lens.ganadorGradual.label",
    "panelesDatos.gestor.lente.ganadorVentajaAyuda",
    "gauge",
    GANADOR,
    { colores: (_l, filas, tema) => coloresGanadorGradual(filas, tema.fuera) },
  ),
  // La participación como medida numérica con clases: las cinco de cortes fijos de siempre, su
  // clasificación por defecto (`CLASES_PARTICIPACION`), por el mecanismo general de clases.
  simple(
    "participacion",
    "nucleo.lens.participacion.label",
    "panelesDatos.gestor.lente.participacionAyuda",
    "users",
    PARTICIPACION,
    { clases: () => ({ medida: PARTICIPACION, clases: CLASES_PARTICIPACION }) },
  ),
  LENTE_PODIO,
];
