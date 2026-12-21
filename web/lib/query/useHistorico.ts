"use client";

import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { anioDeAsOf } from "@/lib/core/asOf";
import { cartografiaDe, tieneInterpretacion } from "@/lib/core/cartografia";
import type { AnioHist, CoberturaHist } from "@/lib/core/historico";
import { errorHttp } from "@/lib/query/errorHttp";
import { historicoEncendido } from "@/lib/dominios/historico/encendido";

async function fetchJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw errorHttp(r.status, url);
  return r.json();
}

/**
 * El eje de años del mapa histórico y la cobertura del año activo.
 *
 * UNA SOLA PETICIÓN para las dos cosas, y a propósito: la serie completa son ~676 filas
 * (20 KB) y se pide una vez por sesión; la cobertura del año activo se BUSCA en ella en
 * vez de pedirla. Si cada movimiento de la cinta pidiera su cobertura al servidor,
 * arrastrarla de 1500 a 1900 serían cuatrocientas peticiones para dibujar un rótulo.
 *
 * `activo` es `false` cuando la cartografía elegida no es histórica: entonces no se
 * pide nada. Tener OHM cargado no debe costarle una petición a quien mira el mundo de
 * hoy.
 *
 * Con una interpretación (Cliopatria…) el eje sigue siendo este, que es el que marca la
 * cinta, pero la COBERTURA es `null`: `hist.cobertura_anual` solo mide las lindes de OHM,
 * y contar su porcentaje bajo otra fuente sería atribuirle un dato que no es suyo. Lo que
 * se sepa de ella lo dice `useFronterasHist`.
 *
 * El eje es del dominio histórico (`/api/hist`): con él apagado no se pide (fase 2, E17) y no hay
 * años; la cartografía histórica se sigue dibujando, con su `asOf`.
 */
export function useHistorico() {
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const asOf = useAppStore((s) => s.asOf);
  const cartografia = cartografiaDe(fuenteFronteras);
  const activo = cartografia?.conFecha === true;
  // `hist.cobertura_anual` mide las lindes de la interpretación por defecto: solo la cartografía con
  // fecha sin interpretación propia.
  const esOhm = activo && !tieneInterpretacion(cartografia);

  const { data, isLoading } = useQuery({
    enabled: activo && historicoEncendido(),
    queryKey: ["hist", "anios"],
    queryFn: () => fetchJSON<{ anios: AnioHist[] }>("/api/hist/anios"),
    // Solo cambia cuando se recarga OHM, que es un acto de ingesta, no de navegación.
    staleTime: Infinity,
  });

  const anios = data?.anios ?? [];
  const anioActivo = anioDeAsOf(asOf);

  // El eje es IRREGULAR (décadas hasta 1500, años después), así que la cobertura de un
  // año que no está en la tabla es la de la última fila por debajo: el rótulo dice
  // «lindes de 1490» cuando el mapa es de 1495, en vez de inventarse una interpolación.
  let cobertura: CoberturaHist | null = null;
  if (esOhm && anioActivo !== null) {
    let fila: AnioHist | null = null;
    for (const a of anios) {
      if (a.anio <= anioActivo) fila = a;
      else break;
    }
    cobertura = fila
      ? { anio: fila.anio, pct: fila.pct, km2: null, nLindes: fila.nLindes, nSinFecha: fila.nSinFecha }
      : { anio: anioActivo, pct: null, km2: null, nLindes: null, nSinFecha: null };
  }

  return {
    /** ¿Se está mirando un mapa histórico (el de OHM o una interpretación)? */
    activo,
    /** El año del mapa, si es uno. */
    anioActivo,
    /** Los años con lindes, ordenados. Vacío si la matview no está poblada. */
    anios,
    aniosNumeros: anios.map((a) => a.anio),
    /** Lo que el rótulo tiene que contar del año activo; `null` fuera de OHM. */
    cobertura,
    cargando: isLoading,
  };
}
