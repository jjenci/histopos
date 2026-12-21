"use client";

// El año al que mira la vista, empujado al store para quien no puede calcularlo.
//
// ¿Por qué vive en el store y no se deriva donde se necesita? Porque con el eje de
// periodos el año del cursor sale del periodo SERVIDO (`periodoActivo` de
// `useDatoActivo`), que es estado de React Query, no del store (`anioDelCursor`,
// `lib/core/ejeTiempo.ts`). La jerarquía efectiva —la que aplica las reasignaciones
// con rango de años— la necesita desde `useHierarchy`, que consumen ~10 sitios y NO
// debe depender del dato activo: arrastraría una petición de indicadores a cada
// consumidor y crearía un ciclo (el dato activo depende de la jerarquía).
//
// Precedente del mismo patrón: `setHierarchy`, que `MapCanvas` empuja al store desde un
// hook de React Query para que `drillDown`/`drillUp` lo lean sin importarlo.
//
// Se monta UNA vez (en `Workbench`, junto a `useVersionGeo`). El `ContextoEje` es el
// mismo que construye `useEjeTiempo`, para que la jerarquía y la cinta nunca discrepen
// sobre «en qué año estamos».

import { useEffect, useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useTiempoDominios } from "@/lib/hooks/useTiempoDominios";
import { useHistorico } from "@/lib/query/useHistorico";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { anioDelCursor, type ContextoEje } from "@/lib/core/ejeTiempo";

export function useSincronizarAnioVigente(): void {
  const dato = useAppStore((s) => s.dato);
  const asOf = useAppStore((s) => s.asOf);
  const anioEje = useAppStore((s) => s.anioEje);
  const representacion = useAppStore((s) => s.representacion);
  const setAnioVigente = useAppStore((s) => s.setAnioVigente);

  // El dominio que lleva el cursor, si lo lleva uno (`Dominio.marcasTiempo`): el mismo que `useEjeTiempo`.
  const cursor = useTiempoDominios().cursor?.cursor ?? null;
  const { activo: historicoActivo } = useHistorico();
  const { periodoActivo } = useDatoActivo();

  // Misma definición que `useEjeTiempo`: el mapa «tiene año» con las fronteras
  // históricas y con los asentamientos (que tienen fecha propia).
  const mapaConTiempo = historicoActivo || representacion === "puntos";

  const ctx = useMemo<ContextoEje>(
    () => ({
      historicoActivo: mapaConTiempo,
      periodo: dato.periodo,
      periodoServido: periodoActivo,
      asOf,
      anioEje,
      // La lente «Gobierno» sin indicador: el año es el del cursor (ver `useEjeTiempo`).
      sinIndicador: cursor === null && dato.metrica === null,
      dominio: cursor,
    }),
    [mapaConTiempo, dato.periodo, dato.metrica, periodoActivo, asOf, anioEje, cursor],
  );

  const anio = anioDelCursor(ctx);
  useEffect(() => {
    setAnioVigente(anio);
  }, [anio, setAnioVigente]);
}
