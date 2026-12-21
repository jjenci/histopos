// El catálogo electoral que trae EXACTAMENTE una lista de elecciones (fase 5, P11): desde que se borró
// `/api/elections`, la lista sale del catálogo (`eleccionesDeCatalogo`), así que el doble de red de una
// prueba que antes servía la lista sirve ahora este catálogo en `/api/catalogo`. Solo lo que rehace la
// lista: cada jurisdicción con las columnas de la fila (`eleccion`) y cada periodo con su `posicion`; sin
// veredicto ni capacidades (las provisionales de la regla, como sin catálogo), sin niveles ni
// vocabulario, y con las reglas de familia del arranque de las pruebas (`vitest.setup.ts`): al llegar el
// catálogo se registran las suyas, y unas vacías dejarían cada sigla como su propia familia.
import type { Eleccion } from "@/lib/types";
import familias from "@/lib/__tests__/fixtures/familias/reglas.json";
import entornoTiempo from "@/lib/__tests__/fixtures/tiempoHoy/entorno.json";
import type { QueryClient } from "@tanstack/react-query";
import { CONSULTA_CATALOGO_ELECTORAL, type CatalogoElectoral, type FamiliasCatalogo, type JurisdiccionCatalogo, type PeriodoCatalogo } from "../catalogo";

export function catalogoDeElecciones(lista: readonly Eleccion[]): CatalogoElectoral {
  const por = new Map<string | null, JurisdiccionCatalogo>();
  lista.forEach((e, posicion) => {
    const id = e.jurisdiccion_id ?? null;
    let j = por.get(id);
    if (!j) {
      j = {
        id,
        orden: null,
        rotulo: null,
        camara: e.camara ?? null,
        pais_iso2: e.pais ?? null,
        pais_iso3: e.pais_iso3 ?? null,
        pais_clave: e.pais_clave ?? null,
        sistema: e.sistema ?? null,
        color_partido: null,
        consulta_defecto: null,
        tiers: [],
        eleccion: {
          jurisdiccion_id: e.jurisdiccion_id,
          pais: e.pais ?? null,
          pais_iso3: e.pais_iso3 ?? null,
          pais_clave: e.pais_clave ?? null,
          sistema: e.sistema ?? null,
          camara: e.camara ?? null,
        },
        periodos: [],
      };
      por.set(id, j);
    }
    j.periodos.push({
      id: e.id,
      tipo: e.tipo,
      fecha: e.fecha,
      denominacion: e.denominacion,
      vueltas: e.vueltas,
      escanos_totales: e.escanos_totales ?? null,
      tiers: e.tiers ?? null,
      regla: e.regla ? { ...e.regla, umbral_base: null, vigente_desde: null } : null,
      fuente: null,
      fuente_indice: null,
      posicion,
    } as unknown as PeriodoCatalogo);
  });
  return { periodos: [...por.values()], vocabulario: {}, familias: familias as unknown as FamiliasCatalogo[] };
}

/** El cuerpo de `/api/catalogo` con ese catálogo (lo que sirve el doble de red). */
export function cuerpoCatalogoDeElecciones(lista: readonly Eleccion[]): { dominios: { electoral: CatalogoElectoral } } {
  return { dominios: { electoral: catalogoDeElecciones(lista) } };
}

/**
 * Siembra en una caché el catálogo electoral con esa lista (por defecto, la de la BD del PC: las 10
 * generales de `fixtures/tiempoHoy/entorno.json`), como lo tiene la app cuando pide un resultado: el
 * resultado lo espera para saber qué preguntar a `/api/datos` (sin él, desde P11, un error; antes, la
 * ruta vieja). No lo registra (`registrarCatalogoElectoral`): la elección por defecto y las capacidades
 * siguen como sin catálogo.
 */
export function sembrarCatalogoDeElecciones(qc: QueryClient, lista: readonly Eleccion[] = entornoTiempo.elecciones as unknown as Eleccion[]): void {
  qc.setQueryData(CONSULTA_CATALOGO_ELECTORAL.queryKey, catalogoDeElecciones(lista));
}
