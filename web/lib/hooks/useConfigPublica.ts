// La configuración pública del servidor en el cliente (`lib/core/configPublica.ts`): un
// almacén de módulo, no una consulta ni un contexto, para que quien la lee (la marca-menú)
// no necesite ningún provider. Hasta que llega (o si falla) vale el defecto: sin beta.

import { useSyncExternalStore } from "react";
import { CONFIG_PUBLICA_DEFECTO, configPublicaDe, type ConfigPublica } from "@/lib/core/configPublica";

export const URL_CONFIG = "/api/config";

let actual: ConfigPublica = CONFIG_PUBLICA_DEFECTO;
let pedida = false;
const oyentes = new Set<() => void>();

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

const leer = () => actual;
const leerEnServidor = () => CONFIG_PUBLICA_DEFECTO;

export function fijarConfigPublica(config: ConfigPublica): void {
  actual = config;
  for (const oyente of oyentes) oyente();
}

/** Vuelve al defecto y permite pedirla otra vez (pruebas). */
export function olvidarConfigPublica(): void {
  pedida = false;
  fijarConfigPublica(CONFIG_PUBLICA_DEFECTO);
}

/** Pide la configuración una vez por carga de página. Nunca lanza: si falla, se queda el defecto. */
export async function pedirConfigPublica(pedir: typeof fetch = fetch): Promise<void> {
  if (pedida) return;
  pedida = true;
  try {
    const r = await pedir(URL_CONFIG);
    if (!r.ok) return;
    const config = configPublicaDe(await r.json());
    if (config) fijarConfigPublica(config);
  } catch {
    /* sin red: el defecto */
  }
}

export function useConfigPublica(): ConfigPublica {
  return useSyncExternalStore(suscribir, leer, leerEnServidor);
}
