import { dominioDeMedida } from "@/lib/dominios/servidor";

/**
 * ¿Sirve `codigo` de peso de una media ponderada del NÚCLEO? Tiene que sumarse (`esPesoSumable`) y ser
 * del núcleo: el de un dominio (las medidas electorales de la 180, `censo_electoral`, `votos_validos`)
 * no tiene series en `indicadores.observacion`, de donde la reconstrucción del núcleo lee el peso, así
 * que la media saldría de las hojas sin ponderar (fase 5, P2).
 */
export const pesoDelNucleo = (esPesoSumable: (codigo: string) => Promise<boolean>) =>
  async (codigo: string): Promise<boolean> => (await dominioDeMedida(codigo)) === null && (await esPesoSumable(codigo));
