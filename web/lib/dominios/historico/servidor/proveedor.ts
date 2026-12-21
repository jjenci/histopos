/**
 * EL PROVEEDOR DE «QUIÉN GOBIERNA» de `/api/datos` (generalización, fase 6, H6): la medida
 * `MEDIDA_GOBIERNO` del módulo histórico, servida por la ruta general del dato como medida CATEGÓRICA
 * (el contrato de H5, `lib/core/categoria.ts`). Lo registra el módulo en `lib/dominios/servidor.ts`
 * (`PROVEEDORES_DATOS`); con el dominio apagado su medida es un 404 sin llegar aquí. Es el único camino
 * de quién gobierna: el adaptador `/api/gobierno` se fue en H7.
 *
 *   · LA MEDIDA es la del catálogo (migración 188): sin ella en `indicadores.indicador` con el dominio
 *     del módulo, el proveedor no la reclama (y `/api/datos` contesta como con un indicador que no existe).
 *   · LA CELDA de una unidad en una fecha es su gobierno: la categoría es el partido (valor = su id;
 *     etiqueta, sigla, color y grupo = el bloque, los mismos que pinta la lente), o «sin partido» con el
 *     gris de «sin categoría» si la fuente no lo dice. Si el mandato es de la unidad que la contiene, la
 *     celda lleva la procedencia `heredado` con la clave de esa unidad. El resto (cargo, persona, partido
 *     entero, desde/hasta, fuente, licencias) va en el detalle del dominio de la fila (`filas.d`,
 *     `DetalleGobierno`).
 *   · LOS PERIODOS (frecuencia diaria) son los días en que cambia alguna celda (`hist.gobierno_cambios`):
 *     entre dos de ellos no cambia ninguna. El tiempo de la lente (el 1 de julio de un año, o el día del
 *     mapa) casa con ellos con `regla=vigente`: cada unidad, el gobierno del último cambio hasta ese día.
 *   · LA LECTURA, en lote: `hist.gobierno_celdas` de todas las entidades del lote en cada periodo (con
 *     `vigente`, solo en el último que no es posterior al tiempo: lo de antes no se serviría). Siempre
 *     heredando hacia abajo (`agregacion='heredar'`): hacia arriba no se agrega (`no_agregable`).
 *   · LA LICENCIA es la combinada de las fuentes del registro de las que salen las celdas
 *     (`flagsDeFuentes`, `lib/datos/licencia.ts`), y la decide el núcleo como la de cualquier serie.
 */
import { claveDeEntidad } from "@/lib/core/clave";
import { COLOR_SIN_CATEGORIA, type Categoria } from "@/lib/core/categoria";
import { NO_AGREGABLE, type IndicadorAgg } from "@/lib/core/metaDato";
import { heredado } from "@/lib/core/procedencia";
import { flagsDeFuentes } from "@/lib/datos/licencia";
import { memoria } from "@/lib/datos/memoria";
import type { CeldaProveedor, Disponible, LoteLectura, PreguntaPeriodos, ProveedorDatos } from "@/lib/datos/proveedores";
import type { FlagsLicencia } from "@/lib/core/licencias";
import { t } from "@/lib/i18n";
// El inglés de `t()` en el servidor (el rótulo de «sin partido» con `lang=en`), como la imagen OG de /en.
import "@/lib/i18n/en/registro";
import type { GobiernoEn } from "@/lib/queries";
import { manifiestoHistorico } from "../manifiesto";
import { MEDIDA_GOBIERNO, VALOR_SIN_PARTIDO } from "../medidaGobierno";
import {
  indicadorEnCatalogo,
  leerCeldasGobierno,
  leerDiasDeCambio,
  leerFuentesGobierno,
  type FilaCeldaGobierno,
} from "./sql";

/** Lo que viaja en `filas.d` de una celda de gobierno: el mandato menos lo que ya dice la fila. */
export type DetalleGobierno = Omit<GobiernoEn, "clave" | "entidadId" | "heredado">;

// ─── Una fila de la BD, en las formas de la app ──────────────────────────────

/** La unidad de la que sale el mandato (ella misma si es propio). */
const origenDe = (f: FilaCeldaGobierno): number => f.entidad_origen_id ?? f.entidad_id;

/** El detalle de una celda (`filas.d`): el mandato menos lo que ya dice la fila, en su orden. */
export function detalleDe(f: FilaCeldaGobierno): DetalleGobierno {
  return {
    origen: { id: origenDe(f), nombre: f.origen_nombre },
    rol: f.rol!,
    persona: f.persona,
    qidPersona: f.qid_persona,
    partido: f.partido_id
      ? {
          id: f.partido_id,
          nombre: f.partido,
          sigla: f.sigla,
          color: f.color_hex,
          posicion: f.posicion,
          posicionLabel: f.posicion_label,
          eje: f.posicion_eje,
          bloque: f.bloque,
        }
      : null,
    motivoPartido: f.motivo_partido,
    desde: f.desde,
    hasta: f.hasta,
    precision: f.precision,
    cierto: f.cierto ?? false,
    fuenteMandato: f.fuente_mandato,
    fuentePartido: f.fuente_partido,
    licencias: f.licencias ?? [],
  };
}

/**
 * La categoría de una celda: el partido o, sin él, «sin partido» (gris de «sin categoría»). El nombre del
 * partido llega ya en el idioma pedido (`leerCeldasGobierno`); el rótulo de «sin partido», del diccionario.
 */
export function categoriaDe(f: FilaCeldaGobierno, lang?: "en"): Categoria {
  if (f.valor === null) {
    return {
      valor: VALOR_SIN_PARTIDO, etiqueta: t("nucleo.lenteGobierno.sinPartidoConocido", undefined, lang ?? "es"),
      sigla: null, color: COLOR_SIN_CATEGORIA, grupo: null,
    };
  }
  return {
    valor: f.valor,
    etiqueta: f.partido ?? f.sigla ?? f.valor,
    sigla: f.sigla,
    color: f.color_hex ?? COLOR_SIN_CATEGORIA,
    grupo: f.bloque,
  };
}

/** La celda de `/api/datos` de una fila leída en un periodo (con `lang`, la etiqueta de «sin partido» en ese idioma). */
export function celdaDe(f: FilaCeldaGobierno, periodo: string, lang?: "en"): CeldaProveedor {
  const origen = origenDe(f);
  return {
    entidad: f.entidad_id,
    periodo,
    valor: 0,
    categoria: categoriaDe(f, lang),
    ...(origen !== f.entidad_id ? { procedencia: heredado(claveDeEntidad(origen)) } : {}),
    detalle: detalleDe(f),
  };
}

// ─── El proveedor ────────────────────────────────────────────────────────────

/** Lo que vale media hora: si la medida está en el catálogo, los días de cambio y las fuentes. */
const memoriaCatalogo = memoria<boolean>(1);
const memoriaDias = memoria<string[]>(1, 30 * 60 * 1000);
const memoriaLicencia = memoria<{ fuentes: string[]; flags: FlagsLicencia | null }>(1, 30 * 60 * 1000);

/** Lo preparado (`preparar`): ¿está la medida en el catálogo? */
let enCatalogo = false;

async function licencia(): Promise<{ fuentes: string[]; flags: FlagsLicencia | null }> {
  return memoriaLicencia.leer("licencia", async () => {
    const fuentes = await leerFuentesGobierno();
    return { fuentes, flags: await flagsDeFuentes(fuentes) };
  });
}

/** Las fechas que se leen de un lote: con `vigente`, la última que no es posterior al tiempo; si no, todas. */
export function fechasDelLote(l: Pick<LoteLectura, "periodos" | "vigente" | "posteriores">): string[] {
  if (!l.vigente) return [...l.periodos];
  const ultima = l.periodos[l.periodos.length - 1 - (l.posteriores ?? 0)];
  return ultima !== undefined ? [ultima] : [];
}

/** El proveedor del módulo histórico: «quién gobierna». */
export const proveedorGobierno: ProveedorDatos = {
  id: manifiestoHistorico.id,

  async preparar() {
    enCatalogo = await memoriaCatalogo.leer("catalogo", () => indicadorEnCatalogo(MEDIDA_GOBIERNO, manifiestoHistorico.id));
  },

  /** Su medida, en cualquier nivel: la celda de una unidad sin mandato propio la hereda de la que la contiene. */
  sirve(indicador: string): boolean {
    return enCatalogo && indicador === MEDIDA_GOBIERNO;
  },

  /**
   * Una entidad sin nivel del dato (las que solo son de OpenHistoricalMap) también: `hist.gobierno_celdas`
   * recibe entidades, no niveles (fase 6, H7).
   */
  sirveSinPosicion: true,

  /** Hacia arriba no se agrega: lo heredado (hacia abajo) lo resuelve la BD. */
  regla(): IndicadorAgg {
    return NO_AGREGABLE;
  },

  peso: () => null,

  desglosables: () => [],

  async periodos(p: PreguntaPeriodos): Promise<Disponible> {
    if (p.medida.indicador !== MEDIDA_GOBIERNO) return { frecuencia: "diaria", ediciones: [] };
    const [dias, lic] = await Promise.all([memoriaDias.leer("dias", leerDiasDeCambio), licencia()]);
    if (lic.fuentes.length === 0 || !lic.flags) return { frecuencia: "diaria", ediciones: [] };
    // Una edición: la de las fuentes de las que salen las celdas (su licencia, la combinada).
    const edicion = lic.fuentes.join("+");
    return {
      frecuencia: "diaria",
      ediciones: [{
        sourceId: edicion,
        dataset: MEDIDA_GOBIERNO,
        flags: lic.flags,
        periodos: p.niveles.flatMap((nivel) => dias.map((dia) => ({ nivel, periodo: dia, fecha: dia }))),
      }],
    };
  },

  async leer(l: LoteLectura, emitir: (c: CeldaProveedor) => void): Promise<void> {
    if (l.medida.indicador !== MEDIDA_GOBIERNO) return;
    const fechas = fechasDelLote(l);
    // Con `lang=en`, la persona y el partido en inglés: la misma lectura que daba `/api/gobierno?lang=en`.
    for (const f of await leerCeldasGobierno(l.entidades, fechas, true, l.lang)) {
      if (f.rol === null) continue;
      emitir(celdaDe(f, f.fecha, l.lang));
    }
  },
};

/** Para los tests: olvida lo preparado. */
export function olvidarProveedorGobierno(): void {
  enCatalogo = false;
}
