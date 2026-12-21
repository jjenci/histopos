// ─────────────────────────────────────────────────────────────────────────────
// Lo que el servidor cuenta al cliente de su configuración: si el sitio está en beta, cómo
// contactar y qué versión corre. Se lee del entorno EN EJECUCIÓN (no `NEXT_PUBLIC_*`: la
// imagen se construye una vez y el flag tiene que poder cambiar sin reconstruir) y, como
// las páginas se prerenderizan (`app/raiz.tsx`), no viaja en el HTML: la sirve
// `GET /api/config` y el cliente la pide al montar (`lib/hooks/useConfigPublica.ts`). Puro.
// ─────────────────────────────────────────────────────────────────────────────

export type ConfigPublica = {
  /** `DATAMAPS_BETA=1`: chip «beta» junto a la marca y aviso único en la primera visita. */
  beta: boolean;
  /** `DATAMAPS_CONTACTO`, para el aviso de beta; `null` si no está. */
  contacto: string | null;
  /** `DATAMAPS_VERSION` (el `GIT_SHA` con el que se construyó la imagen); `null` fuera de ella. */
  version: string | null;
};

export const CONFIG_PUBLICA_DEFECTO: ConfigPublica = Object.freeze({ beta: false, contacto: null, version: null });

export function configPublicaDeEnv(env: Record<string, string | undefined>): ConfigPublica {
  return {
    beta: env.DATAMAPS_BETA === "1",
    contacto: env.DATAMAPS_CONTACTO?.trim() || null,
    version: env.DATAMAPS_VERSION?.trim() || null,
  };
}

/** Lo que llegó de `GET /api/config`, comprobado; `null` si no tiene la forma esperada. */
export function configPublicaDe(json: unknown): ConfigPublica | null {
  if (typeof json !== "object" || json === null) return null;
  const j = json as Record<string, unknown>;
  if (typeof j.beta !== "boolean") return null;
  return {
    beta: j.beta,
    contacto: typeof j.contacto === "string" && j.contacto ? j.contacto : null,
    version: typeof j.version === "string" && j.version ? j.version : null,
  };
}

/** Clave de `localStorage` que recuerda que el aviso de beta ya se vio en este navegador. */
export const CLAVE_BETA_VISTO = "datamaps-beta-visto";
