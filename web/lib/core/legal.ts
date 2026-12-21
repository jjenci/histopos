// ─────────────────────────────────────────────────────────────────────────────
// Lo que las páginas legales saben del titular, leído del entorno: nunca en el repo.
// Lo que falte se pinta como «pendiente» (`PENDIENTE`) y `lib/core/arranque.ts` lo avisa
// al arrancar en producción. Puro: recibe `env` para poder probarse.
// ─────────────────────────────────────────────────────────────────────────────

export type ValoresLegales = {
  titular: string;
  nif: string;
  domicilio: string;
  contacto: string;
  jurisdiccion: string;
  /** Cuánto se guardan los registros del servidor («3 días»). */
  retencionLogs: string;
  /** Quién está delante del servidor y ve la visita («Cloudflare»). */
  proxyOCdn: string;
  /** Las variables que faltaban (nombre de la variable de entorno). */
  faltan: string[];
};

export const PENDIENTE = "[pendiente]";

const CAMPOS = [
  ["titular", "DATAMAPS_TITULAR", null],
  ["nif", "DATAMAPS_NIF", null],
  ["domicilio", "DATAMAPS_DOMICILIO", null],
  ["contacto", "DATAMAPS_CONTACTO", null],
  ["jurisdiccion", "DATAMAPS_JURISDICCION", "los juzgados y tribunales de España"],
  // Coherente con la rotación de logs de Docker (`json-file`, 10 MB × 3, docker-compose.yml).
  ["retencionLogs", "DATAMAPS_RETENCION_LOGS", "unos días (rotación por tamaño: 30 MB por servicio)"],
  ["proxyOCdn", "DATAMAPS_PROXY_O_CDN", "Cloudflare (la red que recibe la petición antes que nuestro servidor)"],
] as const;

export function valoresLegalesDeEnv(env: Record<string, string | undefined>): ValoresLegales {
  const faltan: string[] = [];
  const out: Record<string, string> = {};
  for (const [campo, variable, defecto] of CAMPOS) {
    const v = env[variable]?.trim();
    if (v) out[campo] = v;
    else if (defecto !== null) out[campo] = defecto;
    else {
      out[campo] = PENDIENTE;
      faltan.push(variable);
    }
  }
  return { ...(out as Omit<ValoresLegales, "faltan">), faltan };
}

/** ¿Es un correo, para enlazarlo con `mailto:`? */
export function esCorreo(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}
