// ─────────────────────────────────────────────────────────────────────────────
// Comprobación del entorno al arrancar el servidor (`web/instrumentation.ts`). Puro:
// recibe las variables como objeto para poder probarse.
//
// En producción, lo que haría que la instancia estuviera mal configurada en silencio es
// un ERROR y el servidor no arranca: conectarse con el rol de la ingesta en vez de
// `app_web` (la barrera de escritura de la BD), o no tener token de operador (todo lo
// privado daría 503). Lo que solo degrada (sin `SITE_URL` no se indexa) es un AVISO.
//
// `DATAMAPS_ARRANQUE=avisar` deja los errores en avisos (se imprimen igual y el servidor
// arranca). Es para los arneses de verificación (`scripts/diseno/verificar.sh`,
// `scripts/nucleo/comparar-builds.sh`), que levantan la build de producción contra la BD de
// desarrollo con su `.env`; una instancia pública no la lleva.
// ─────────────────────────────────────────────────────────────────────────────

export type Entorno = Record<string, string | undefined>;

export type ResultadoArranque = { errores: string[]; avisos: string[] };

/** Rol de Postgres con el que debe conectarse la web en producción (migración 148 de la ingesta). */
export const ROL_WEB_DEFECTO = "app_web";

/** Usuario de un DSN `postgres://usuario:clave@host/bd`, o `null` si no se puede leer. */
export function usuarioDeDsn(dsn: string | undefined): string | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    if (!/^postgres(ql)?:$/.test(u.protocol)) return null;
    return u.username ? decodeURIComponent(u.username) : null;
  } catch {
    return null;
  }
}

/** El valor de `DATAMAPS_ARRANQUE` que deja los errores en avisos. Cualquier otro, o ninguno: estricto. */
export const ARRANQUE_AVISAR = "avisar";

/** ¿Hay que parar el servidor si la comprobación da errores? Sí, salvo `DATAMAPS_ARRANQUE=avisar`. */
export function arranqueEstricto(env: Entorno): boolean {
  return env.DATAMAPS_ARRANQUE?.trim() !== ARRANQUE_AVISAR;
}

/** Variables legales que las páginas del aviso legal y la privacidad necesitan. */
export const VARIABLES_LEGALES = ["DATAMAPS_TITULAR", "DATAMAPS_CONTACTO"] as const;

export function comprobarEntorno(env: Entorno, produccion: boolean): ResultadoArranque {
  const errores: string[] = [];
  const avisos: string[] = [];

  const sitio = env.SITE_URL?.trim();
  let sitioValido = false;
  if (sitio) {
    try {
      const u = new URL(sitio);
      sitioValido = u.protocol === "http:" || u.protocol === "https:";
    } catch {
      sitioValido = false;
    }
  }

  if (!produccion) return { errores, avisos };

  if (!env.DATABASE_URL) {
    errores.push("DATABASE_URL no está definida");
  } else {
    const rol = env.DATAMAPS_DB_ROL?.trim() || ROL_WEB_DEFECTO;
    const usuario = usuarioDeDsn(env.DATABASE_URL);
    if (usuario !== rol) {
      errores.push(
        `DATABASE_URL conecta como «${usuario ?? "?"}» y en producción la web debe conectarse como «${rol}» ` +
          "(DATABASE_URL_WEB en el .env; docs/rol-app-web.md de datamaps-ingest). " +
          "Si de verdad hace falta otro rol, DATAMAPS_DB_ROL lo declara.",
      );
    }
  }

  if (!env.DATAMAPS_ADMIN_TOKEN) {
    errores.push("DATAMAPS_ADMIN_TOKEN no está puesta: la instancia no podría autenticar a nadie (503 en todo lo privado)");
  } else if (env.DATAMAPS_ADMIN_TOKEN.length < 32) {
    avisos.push("DATAMAPS_ADMIN_TOKEN tiene menos de 32 caracteres: usa `openssl rand -hex 32`");
  }

  if (!sitioValido) {
    avisos.push(
      "[seo] SITE_URL no está definida (o no es una URL http/https): las fichas salen noindex, robots.txt pide «Disallow: /» y el sitemap va vacío.",
    );
  }

  for (const v of VARIABLES_LEGALES) {
    if (!env[v]?.trim()) avisos.push(`[legal] ${v} no está definida: las páginas legales la muestran como pendiente`);
  }

  return { errores, avisos };
}
