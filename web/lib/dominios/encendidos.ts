/**
 * Qué dominios están encendidos. Sin React: sirve en el servidor, en `proxy.ts` y en el cliente.
 *
 * `NEXT_PUBLIC_DOMINIOS_APAGADOS` es una lista de ids separados por comas (vacía o sin definir:
 * todos encendidos). Next la incrusta al compilar, así que la lista es constante por build: en la
 * imagen de producción entra por el `ARG` de la etapa de build del `Dockerfile`.
 */
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import type { IdDominio, ManifiestoDominio } from "@/lib/dominios/tipos";

/** Los manifiestos de todos los dominios, en el orden fijo del registro. */
export const MANIFIESTOS: readonly ManifiestoDominio[] = [manifiestoElectoral, manifiestoHistorico];

/**
 * Los ids apagados por la variable. Un id que no es de ningún dominio se avisa y se ignora: no
 * apaga nada. Mayúsculas y espacios alrededor no cuentan.
 */
export function dominiosApagados(
  crudo: string | undefined = process.env.NEXT_PUBLIC_DOMINIOS_APAGADOS,
  manifiestos: readonly ManifiestoDominio[] = MANIFIESTOS,
): ReadonlySet<IdDominio> {
  const conocidos = new Set(manifiestos.map((m) => m.id));
  const apagados = new Set<IdDominio>();
  for (const trozo of (crudo ?? "").split(",")) {
    const id = trozo.trim().toLowerCase();
    if (!id) continue;
    if (conocidos.has(id)) apagados.add(id);
    else
      console.warn(
        `NEXT_PUBLIC_DOMINIOS_APAGADOS: «${id}» no es ningún dominio (${[...conocidos].join(", ")}); se ignora.`,
      );
  }
  return apagados;
}

/**
 * El dominio apagado al que pertenece una ruta (por los prefijos de la API de su manifiesto,
 * `rutasApi`), o `null` si no es de ninguno apagado: con él, `proxy.ts` responde 404, porque en
 * este build la ruta no existe (fase 2, E17). Un prefijo cierra la ruta y sus subrutas por
 * segmentos: `/api/hist` cierra `/api/hist/anios`, no `/api/historia`.
 */
export function dominioApagadoDeRuta(
  pathname: string,
  apagados: ReadonlySet<IdDominio>,
  manifiestos: readonly ManifiestoDominio[] = MANIFIESTOS,
): ManifiestoDominio | null {
  if (apagados.size === 0) return null;
  return (
    manifiestos.find(
      (m) => apagados.has(m.id) && m.rutasApi.some((p) => pathname === p || pathname.startsWith(`${p}/`)),
    ) ?? null
  );
}
