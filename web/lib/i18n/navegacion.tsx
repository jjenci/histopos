"use client";

/**
 * El idioma en React y la navegación que lo respeta. El resto de la app importa de aquí, y no de
 * `next/link` ni de `next/navigation`, `Link`, `usePathname` y `useRouter` (lo exige el lint):
 *
 * - `usePathname()` devuelve la ruta SIN prefijo de idioma, de modo que `pathname === "/admin"`
 *   significa lo mismo en los dos árboles.
 * - `Link` y `useRouter()` ponen el prefijo a las rutas internas, así que `href="/admin"` lleva a
 *   `/en/admin` estando en inglés.
 *
 * Una navegación que cambia de idioma tiene que ser dura (`href` completo con `<a>`): los dos
 * árboles tienen layouts raíz distintos.
 */
import NextLink from "next/link";
import { useRouter as useNextRouter, usePathname as useNextPathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import { t as tBase, type ClaveI18n, type ParamsI18n } from ".";
import { suscribirCatalogo, versionCatalogo } from "./catalogo";
import { rutaLocal, sinPrefijoLocale, type Locale } from "./rutas";

const ContextoLocale = createContext<Locale>("es");
const versionServidor = () => 0;

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <ContextoLocale.Provider value={locale}>{children}</ContextoLocale.Provider>;
}

/** El idioma de la página. Repinta al llegar el catálogo traducido, que llega después del primer pintado. */
export function useLocale(): Locale {
  useSyncExternalStore(suscribirCatalogo, versionCatalogo, versionServidor);
  return useContext(ContextoLocale);
}

export type TFn = (clave: ClaveI18n, params?: ParamsI18n) => string;

/** `t()` con el idioma de la página ya puesto. */
export function useT(): TFn {
  const locale = useLocale();
  return useCallback((clave, params) => tBase(clave, params, locale), [locale]);
}

/** La ruta actual sin prefijo de idioma. */
export function usePathname(): string {
  const pathname = useNextPathname();
  return pathname == null ? pathname : sinPrefijoLocale(pathname);
}

/** `useRouter` con el prefijo puesto en `push`, `replace` y `prefetch`. */
export function useRouter(): ReturnType<typeof useNextRouter> {
  const router = useNextRouter();
  const locale = useLocale();
  return useMemo(
    () => ({
      ...router,
      push: (href, ...resto) => router.push(rutaLocal(href, locale), ...resto),
      replace: (href, ...resto) => router.replace(rutaLocal(href, locale), ...resto),
      prefetch: (href, ...resto) => router.prefetch(rutaLocal(href, locale), ...resto),
    }),
    [router, locale],
  );
}

/** `next/link` con el prefijo puesto en las rutas internas. */
export function Link({ href, ...resto }: ComponentProps<typeof NextLink>) {
  const locale = useLocale();
  const destino =
    typeof href === "string"
      ? rutaLocal(href, locale)
      : { ...href, pathname: href.pathname ? rutaLocal(href.pathname, locale) : href.pathname };
  return <NextLink href={destino} {...resto} />;
}
