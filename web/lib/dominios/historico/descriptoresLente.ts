/**
 * Los descriptores de las lentes del dominio histórico (`DescriptorLente`, `lib/core/medida.ts`):
 * la lente Gobierno, que pinta quién gobierna cada unidad en el año de la cinta.
 */
import type { DescriptorLente } from "@/lib/core/medida";
import type { LenteHistorica } from "./lentes";
import { manifiestoHistorico } from "./manifiesto";
import { MEDIDA_GOBIERNO, VALOR_SIN_PARTIDO } from "./medidaGobierno";
import { atribucionDeDetalles, fichaGobierno } from "./textoGobierno";

const gobierno = (): LenteHistorica => ({ kind: "gobierno" });

/**
 * Gobierno: el color del partido de quien gobierna cada unidad. Desde la fase 6 (H7) es la medida
 * categórica `gobierno` del módulo (`medidaGobierno.ts`), pedida por unidad a `/api/datos` y pintada
 * por el camino general de las categóricas (`deUnidades`): sin camino propio. Se ofrece como el mapa
 * político y quita el dato al elegirla.
 */
export const LENTE_GOBIERNO: DescriptorLente<LenteHistorica> = {
  kind: "gobierno",
  dominio: manifiestoHistorico.id,
  codifica: null,
  claveRotulo: "nucleo.lens.gobierno.label",
  claveAyuda: "panelesDatos.gestor.lente.gobiernoAyuda",
  icono: "landmark",
  opciones: [gobierno()],
  aTexto: () => "gobierno",
  deTexto: (resto) => (resto === null ? gobierno() : undefined),
  validar: gobierno,
  // Los colores de quien gobierna los calcula el mapa (`coloresOverride`): el modo base es el de
  // colores propios.
  modoMapa: () => ({ kind: "simulado" }),
  // Vale donde la cartografía admite dato (`dato !== "ninguno"`: las de hoy y la del modelo, cuyas
  // unidades son entidades del catálogo), y no con una interpretación propia: sus unidades no casan
  // con ningún dato, y pintar sobre ellas lo que dice Wikidata de la entidad equivalente mezclaría
  // dos fuentes bajo la licencia de una (también NC).
  admiteCartografia: (c) => c === null || c.dato !== "ninguno",
  deUnidades: {
    indicador: MEDIDA_GOBIERNO,
    // «Sin partido conocido» va aparte, al final, como la leyenda de siempre.
    sinCategoria: [VALOR_SIN_PARTIDO],
    leyenda: {
      titulo: "leyenda.gobierno.titulo",
      mas: "leyenda.gobierno.masPartidos",
      sinCategoria: "leyenda.gobierno.sinPartido",
      sinDato: "leyenda.gobierno.sinDatos",
      heredado: "leyenda.gobierno.heredado",
      cargando: "leyenda.gobierno.cargando",
      vacia: "leyenda.gobierno.sinGobiernos",
      fuente: "leyenda.gobierno.fuente",
    },
    atribucion: atribucionDeDetalles,
    ficha: fichaGobierno,
  },
};

/** Las lentes del dominio histórico, en orden de oferta. */
export const LENTES_HISTORICAS: readonly DescriptorLente[] = [LENTE_GOBIERNO];
