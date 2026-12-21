"use client";

/**
 * LAS CELDAS de una vista (generalización, fase 3, § B.1, pieza 2): las medidas que se miran y su
 * valor en cada ubicación. Es la pieza del punto único que habla con las fuentes de valores; la
 * geometría y las filas son del cargador (`useCargadorNivel`) y lo que el escenario les hace, de
 * `useEscenarioResuelto`.
 *
 * Forma (la de toda la fase): una entrada (las medidas de la vista, con su expresión y la
 * cartografía que las admite) y unos valores por ubicación que casan por la CLAVE de la fila.
 * Mientras la fase 3 migra los niveles, las celdas siguen viajando dentro de la fila (`Fila`,
 * `indicadores` y compañía) y la clave es su `clave` (decisión 4 del plan: lleva la clave);
 * por eso el resultado son los enriquecedores del dato activo (`useDatoActivo`), que ya ponen las
 * celdas en las filas por código. Al pasar el dato a `entidad_id` (C5a), los enriquecedores casan
 * por esa clave. La capa provincial de los agregados (`enriquecerProv`, con el nivel escrito) se fue en
 * C6b: el dato al nivel de las piezas de lo que se compone es `nivelPiezas`, el que diga la jerarquía.
 */

import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import {
  celdasDe,
  claveDeUbicacion,
  ubicacionDeFila,
  urlDatos,
  type CeldaDatos,
  type MedidaServida,
  type RespuestaDatos,
  type TokenUbicacion,
} from "@/lib/core/datos";
import type { ClaveMedida, QueryMetric } from "@/lib/core/medida";
import { peticionDeIndicadores } from "@/lib/core/respuestaIndicadores";
import { conPeriodoCinta, indicadoresDeMetricas } from "@/lib/query/evaluateQuery";
import {
  claveDeReq,
  type EntradaDatos,
  esperaIndicador,
  pedirDatos,
  pedirDatosDelPlan,
  planDePeticion,
  reintentarIndicador,
  useDondePedir,
  useNivelDelDato,
} from "@/lib/query/useIndicadorData";
import { medidaParaCartografia } from "@/lib/core/datoActivo";
import { useMiembrosDeFuera } from "./miembrosDeFuera";
import { claveDeMedidas, medidasDeVista, type MedidaEnVista } from "@/lib/core/vista";
import {
  conExpresion,
  useDatoActivo,
  type DatoActivoResuelto,
  type OpcionesDatoActivo,
} from "@/lib/query/useDatoActivo";

export interface OpcionesCeldas {
  /** La cartografía de la vista: una medida que no la admite no se mira (`medidaParaCartografia`). */
  fuente: string | null;
  /** El dato también al nivel de las piezas de los agregados de la vista (la base de composición). */
  nivelPiezas?: OpcionesDatoActivo["nivelPiezas"];
  /** El dato además a otro nivel (el de los hijos con que se recompone un agregado). */
  nivelOtro?: OpcionesDatoActivo["nivelOtro"];
}

export interface CeldasVista
  extends Pick<DatoActivoResuelto, "metrica" | "periodoActivo" | "enriquecer" | "enriquecerPiezas" | "enriquecerOtro"> {
  /**
   * Las medidas que se miran: la del mapa (la del dato, si su cartografía la admite, con su
   * expresión), o ninguna sin dato. Estables POR CONTENIDO (`claveDeMedidas`): un `dato.metrica`
   * nuevo pero igual no cambia su identidad, que es parte del valor del contexto que leen ~25
   * componentes.
   */
  medidas: readonly MedidaEnVista[];
}

// ─── Las celdas del contrato (fase 4, § 2 del plan; D6a) ────────────────────

/** Una ubicación servida con el valor de cada medida en el periodo pedido (la `Fila` del § 2, sin la geometría). */
export interface FilaCeldas {
  clave: TokenUbicacion;
  entidad: number;
  codigo: string;
  nivel: string;
  /** Por la clave de la medida servida (`MedidaServida.clave`, `claveDePedida`). */
  valores: Readonly<Record<ClaveMedida, CeldaDatos>>;
}

export interface CeldasDatos {
  /** Los periodos servidos por todas las medidas, sin repetir (un periodo es su etiqueta Y su frecuencia). */
  periodos: RespuestaDatos["periodos"];
  /**
   * Las filas en un periodo (por su etiqueta); sin él, cada medida en el suyo servido (el del corte de la
   * vista) o, en una ventana, en el último.
   */
  filasDe(periodo?: string): readonly FilaCeldas[];
  /** Lo resuelto de cada medida, en el orden pedido (las que han llegado). */
  medidas: readonly MedidaServida[];
  cargando: boolean;
  error: Error | null;
}

const SIN_FILAS: readonly FilaCeldas[] = [];

/**
 * LAS CELDAS DEL CONTRATO (§ 2 del plan), al lado de la fachada de hoy (`useCeldas`, que la lee el punto
 * único y no cambia en D6a): las medidas de una vista en `/api/datos`, UNA petición por medida y nivel
 * (como el punto único) y en la MISMA caché (`["datos", urlDatos(p)]`, con la clave del punto único,
 * `planDePeticion`): con `eje: "vista"` la petición es la del punto único (el corte de la cinta), así
 * que no pide nada que el mapa no haya pedido ya.
 * Con `eje: {n}`, la ventana de los `n` periodos hasta el tiempo de la vista (lo que pedirá Series en
 * D7, en una petición). Las celdas salen de `celdasDe`. Sin consumidores en D6a: lo leerán el Inspector
 * (D6b) y Series (D7).
 */
export function useCeldasDatos(p: { medidas: readonly QueryMetric[]; eje: "vista" | { n: number } }): CeldasDatos {
  const periodoVista = useAppStore((s) => s.dato.periodo);
  const nivel = useAppStore((s) => s.nivel);
  const completar = useAppStore((s) => s.autocompletar);
  const dato = useNivelDelDato(nivel);
  const donde = useDondePedir(dato.nivel);
  // Con el eje de la vista, la petición del punto único lleva sus miembros de otro nivel (D6b): la misma.
  const deFuera = useMiembrosDeFuera();
  const claveMedidas = JSON.stringify(p.medidas);
  const claveEje = JSON.stringify(p.eje);
  const pedidas = useMemo(() => {
    if (!donde || donde === "vieja" || dato.nivel === null) return [];
    const reqs = indicadoresDeMetricas([...p.medidas]).map((r) => conPeriodoCinta(r, periodoVista ?? undefined));
    // Por clave de la caché: la del punto único (con la expresión por defecto plegada) y su URL.
    const out = new Map<string, () => Promise<EntradaDatos>>();
    for (const req of reqs) {
      const pl = p.eje === "vista"
        ? planDePeticion(req, claveDeReq(req), dato, nivel, completar, donde, deFuera.claves, deFuera.listo)
        : planDePeticion(req, claveDeReq(req), dato, nivel, completar, donde);
      // Sin saber aún los miembros de otro nivel, se espera (como el punto único).
      if (!pl.datos || !pl.listo) continue;
      if (p.eje === "vista") {
        // La misma petición que el punto único (sin el miembro de otro nivel que el servidor no resuelve).
        const clave = pl.datos.clave[1] as string;
        const datos = pl.datos;
        if (!out.has(clave)) out.set(clave, () => pedirDatosDelPlan(datos));
        continue;
      }
      const corte = peticionDeIndicadores(pl.consulta, { ...donde, nivel: dato.nivel });
      if (!corte || corte.eje.tipo !== "corte") continue;
      // En una ventana la frecuencia de la etiqueta no cuenta (la herencia de la etiqueta es de un corte).
      const medidas = corte.medidas.map((m) => {
        const { frecuencia: _f, ...resto } = m;
        void _f;
        return resto;
      });
      const url = urlDatos({ ...corte, medidas, eje: { tipo: "ventana", hasta: corte.eje.tiempo, n: p.eje.n } });
      if (!out.has(url)) out.set(url, () => pedirDatos(url));
    }
    return [...out];
    // `claveMedidas` y `claveEje` son el contenido de `p`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveMedidas, claveEje, periodoVista, nivel, completar, dato, donde, deFuera]);

  const results = useQueries({
    queries: pedidas.map(([clave, pedir]) => ({
      queryKey: ["datos", clave] as const,
      queryFn: pedir,
      staleTime: Infinity,
      retry: reintentarIndicador,
      retryDelay: esperaIndicador,
    })),
  });
  const updatedKey = results.map((r) => r.dataUpdatedAt).join(",");
  const cargando = results.some((r) => r.isLoading);
  const error = (results.find((r) => r.error)?.error as Error | undefined) ?? null;
  return useMemo(() => {
    const respuestas = results.map((r) => r.data).filter((d): d is RespuestaDatos => !!d && !("error" in d));
    return { ...celdasDeRespuestas(respuestas, p.eje !== "vista"), cargando, error };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updatedKey, cargando, error, claveEje]);
}

/**
 * Las celdas de varias respuestas (una por medida) juntas, por ubicación (`claveDeUbicacion`). Pura.
 * `ventana`: sin periodo, cada medida en su último periodo; si no, en el servido del corte.
 */
export function celdasDeRespuestas(
  respuestas: readonly RespuestaDatos[],
  ventana: boolean,
): Pick<CeldasDatos, "periodos" | "filasDe" | "medidas"> {
  const periodos = new Map<string, RespuestaDatos["periodos"][number]>();
  const medidas: MedidaServida[] = [];
  const porMedida: { clave: ClaveMedida; celdas: Map<TokenUbicacion, Map<string, CeldaDatos>>; propio: string | null }[] = [];
  const ubicaciones = new Map<TokenUbicacion, Omit<FilaCeldas, "valores">>();
  for (const r of respuestas) {
    for (const per of r.periodos) periodos.set(`${per.frecuencia} ${per.periodo}`, per);
    for (const u of r.ubicaciones) {
      const clave = claveDeUbicacion(u);
      if (!ubicaciones.has(clave)) ubicaciones.set(clave, { clave, entidad: u.entidad, codigo: u.codigo, nivel: u.nivel });
    }
    const celdas = celdasDe(r);
    for (const m of r.medidas) {
      medidas.push(m);
      const servidos = Object.values(m.porNivel).map((n) => n.periodoServido).filter((x): x is string => !!x);
      const ultimo = ventana ? [...r.periodos].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0)).at(-1)?.periodo ?? null : null;
      porMedida.push({ clave: m.clave, celdas: celdas.get(m.clave) ?? new Map(), propio: servidos[0] ?? ultimo });
    }
  }
  const lista = [...periodos.values()];
  const memo = new Map<string, readonly FilaCeldas[]>();
  const filasDe = (periodo?: string): readonly FilaCeldas[] => {
    const k = periodo ?? "";
    const ya = memo.get(k);
    if (ya) return ya;
    const valores = new Map<TokenUbicacion, Record<ClaveMedida, CeldaDatos>>();
    for (const m of porMedida) {
      const p = periodo ?? m.propio;
      if (p === null) continue;
      for (const [u, porPeriodo] of m.celdas) {
        const c = porPeriodo.get(p);
        if (!c) continue;
        let v = valores.get(u);
        if (!v) valores.set(u, (v = {}));
        v[m.clave] = c;
      }
    }
    const filas = valores.size === 0
      ? SIN_FILAS
      : [...valores].map(([u, v]) => ({ ...ubicaciones.get(u)!, valores: v }));
    memo.set(k, filas);
    return filas;
  };
  return { periodos: lista, filasDe, medidas };
}

/**
 * EL CORTE DE UNA VENTANA (fase 4, D7): de la respuesta de una ventana o un rango con varias medidas, la de
 * UNA medida (`medida`, su índice) en UN periodo (su etiqueta), con la forma de la de un corte: la medida
 * como única (índice 0), sus filas de ese periodo y, en cada nivel, ese periodo como el servido. Es lo que
 * deja leer cada periodo de una Serie con las MISMAS funciones que leen el corte del mapa
 * (`aRespuestaIndicadores`, `respuestaDeFuera`): la regla de la fuente de cada año (`resolucion`) es la
 * misma en un corte que en un rango, y la de un periodo sin filas es la de su año. Lo que el contrato solo
 * declara en un corte (`MedidaEnNivel.hoy`, la herencia) no viaja en un rango: la licencia es la de la serie
 * que sirve la primera fila, como en un corte sin herencia. Pura; sin copiar las ubicaciones.
 */
export function corteDeRespuesta(r: RespuestaDatos, medida: number, periodo: string): RespuestaDatos {
  const m = r.medidas[medida];
  const s: number[] = [];
  const u: number[] = [];
  const p: number[] = [];
  const v: number[] = [];
  let o: Record<number, NonNullable<RespuestaDatos["filas"]["o"]>[number]> | undefined;
  for (const i of filasDe(r).get(`${medida}\u0000${periodo}`) ?? SIN_INDICES) {
    const proc = r.filas.o?.[i];
    if (proc) (o ??= {})[s.length] = proc;
    s.push(r.filas.s[i]!);
    u.push(ubicacionDeFila(r.filas, i));
    p.push(0);
    v.push(r.filas.v[i]!);
  }
  const per = r.periodos.find((x) => x.periodo === periodo);
  return {
    v: r.v,
    periodos: per ? [per] : [],
    ubicaciones: r.ubicaciones,
    series: seriesDeMedida(r, medida),
    medidas: m
      ? [{
          ...m,
          porNivel: Object.fromEntries(Object.entries(m.porNivel).map(([n, x]) => [n, { ...x, periodoServido: periodo }])),
        }]
      : [],
    filas: { s, u, p, v, ...(o ? { o } : {}) },
  };
}

const SIN_INDICES: readonly number[] = [];

/**
 * Las filas de una respuesta por medida y etiqueta de periodo (`medida\0periodo` → índices, en su orden),
 * una vez por respuesta: una ventana de 60 periodos de los municipios son medio millón de filas, y cortarla
 * periodo a periodo recorriéndola entera serían decenas de millones de pasos.
 */
const FILAS_POR_CORTE = new WeakMap<RespuestaDatos, Map<string, number[]>>();
function filasDe(r: RespuestaDatos): Map<string, number[]> {
  let out = FILAS_POR_CORTE.get(r);
  if (!out) {
    out = new Map();
    for (let i = 0; i < r.filas.s.length; i++) {
      const medida = r.series[r.filas.s[i]!]?.medida;
      const periodo = r.periodos[r.filas.p[i]!]?.periodo;
      if (medida === undefined || periodo === undefined) continue;
      const k = `${medida}\u0000${periodo}`;
      let lista = out.get(k);
      if (!lista) out.set(k, (lista = []));
      lista.push(i);
    }
    FILAS_POR_CORTE.set(r, out);
  }
  return out;
}

/** Las series de una respuesta con la medida `medida` como la única (índice 0): las demás, fuera de rango. */
const SERIES_DE_MEDIDA = new WeakMap<RespuestaDatos, Map<number, RespuestaDatos["series"]>>();
function seriesDeMedida(r: RespuestaDatos, medida: number): RespuestaDatos["series"] {
  let porMedida = SERIES_DE_MEDIDA.get(r);
  if (!porMedida) SERIES_DE_MEDIDA.set(r, (porMedida = new Map()));
  let out = porMedida.get(medida);
  if (!out) {
    out = r.series.map((x) => ({ ...x, medida: x.medida === medida ? 0 : -1 }));
    porMedida.set(medida, out);
  }
  return out;
}

export function useCeldas(o: OpcionesCeldas): CeldasVista {
  const { enriquecer, enriquecerPiezas, enriquecerOtro, metrica, periodoActivo } = useDatoActivo({
    nivelPiezas: o.nivelPiezas,
    nivelOtro: o.nivelOtro,
  });
  // La misma suscripción que la de `useDatoActivo`.
  const metricaDato = useAppStore((s) => s.dato.metrica);
  const dimensionesDato = useAppStore((s) => s.dato.dimensiones);
  const medidaMapa = conExpresion(medidaParaCartografia(metricaDato, o.fuente), dimensionesDato);
  const claveMedidas = claveDeMedidas(medidaMapa);
  // `medidaMapa` es la de `claveMedidas`: depender del objeto rompería la identidad estable.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const medidas = useMemo(() => medidasDeVista(medidaMapa), [claveMedidas]);
  return { medidas, metrica, periodoActivo, enriquecer, enriquecerPiezas, enriquecerOtro };
}
