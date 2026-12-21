"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Navegación global (docs/diseno-producto.md §3.3, D7): la marca «Histopos» es un
// botón de menú, no un enlace a `/`, y abre la portada y las cuatro apps (Workbench,
// Explorador, Ingesta, Administración), el tema y el idioma. Vive a la izquierda de TODAS
// las cabeceras, así que las superficies se cruzan sin los «← Mapa» sueltos.
//
// - Atajos de dos teclas `g h/w/e/i/a` en todo el documento, salvo con el foco en un
//   campo de texto (o editable) o con un diálogo modal abierto.
// - Sin sesión, Ingesta y Administración salen deshabilitadas CON motivo y con un
//   «Acceder» que lleva a `/acceso?destino=…`. La cookie es `httpOnly`: la sesión la
//   cuenta `GET /api/acceso` (con la misma decisión que `proxy.ts`). Mientras no se sabe,
//   son enlaces normales y, si hiciera falta, el proxy redirige a /acceso igual.
// - El tema se lee de `<html>` (`lib/tema.ts`), no del store: fuera del workbench el
//   store no se rehidrata y nace en oscuro, así que su `theme` mentiría.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useId, type ReactNode } from "react";
import { Link, useLocale, usePathname, useRouter, useT } from "@/lib/i18n/navegacion";
import { COOKIE_IDIOMA } from "@/lib/core/idioma";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  ChevronDown,
  DatabaseZap,
  House,
  Languages,
  Map as MapaIcono,
  Scale,
  Settings2,
  type LucideIcon,
} from "lucide-react";
import { Popover } from "@/components/ui/Popover";
import { navegarMenu } from "@/components/ui/navegarMenu";
import { cn } from "@/components/ui/cn";
import { propsDeshabilitado } from "@/components/ui/deshabilitadoConMotivo";
import { rutaEnIdioma, type ClaveI18n, type Locale } from "@/lib/i18n";
import { PAGINAS_LEGALES } from "@/lib/core/identidad";
import { useConfigPublica } from "@/lib/hooks/useConfigPublica";
import { Badge } from "@/components/ui/Badge";
import { aplicarTema, type Tema } from "@/lib/tema";
import { OpcionesTema, useTemaDocumento } from "./OpcionesTema";
import Topo, { ALTO_TOPO_CABECERA } from "@/components/marca/Topo";

export type AppId = "inicio" | "workbench" | "explorador" | "ingesta" | "admin";

interface App {
  id: AppId;
  /** A dónde lleva: la entrada de la app (Ingesta entra por Procesos sin pasar por el redirect). */
  href: string;
  /** Raíz de sus rutas, para saber en qué app se está. */
  raiz: string;
  /** Segunda tecla del atajo `g <tecla>`. */
  tecla: string;
  icono: LucideIcon;
  /** Exige sesión (`PAGINAS_PRIVADAS` de `lib/core/acceso.ts`). */
  privada: boolean;
  titulo: ClaveI18n;
  detalle: ClaveI18n;
}

export const APPS: readonly App[] = [
  {
    // La portada pública (`/inicio`): qué es Histopos. `h` de «home»: la `i` es Ingesta.
    id: "inicio",
    href: "/inicio",
    raiz: "/inicio",
    tecla: "h",
    icono: House,
    privada: false,
    titulo: "appNav.apps.inicio.titulo",
    detalle: "appNav.apps.inicio.detalle",
  },
  {
    id: "workbench",
    href: "/",
    raiz: "/",
    tecla: "w",
    icono: MapaIcono,
    privada: false,
    titulo: "appNav.apps.workbench.titulo",
    detalle: "appNav.apps.workbench.detalle",
  },
  {
    id: "explorador",
    href: "/explorador",
    raiz: "/explorador",
    tecla: "e",
    icono: BookOpen,
    privada: false,
    titulo: "appNav.apps.explorador.titulo",
    detalle: "appNav.apps.explorador.detalle",
  },
  {
    id: "ingesta",
    href: "/ingesta/procesos",
    raiz: "/ingesta",
    tecla: "i",
    icono: DatabaseZap,
    privada: true,
    titulo: "appNav.apps.ingesta.titulo",
    detalle: "appNav.apps.ingesta.detalle",
  },
  {
    id: "admin",
    href: "/admin",
    raiz: "/admin",
    tecla: "a",
    icono: Settings2,
    privada: true,
    titulo: "appNav.apps.admin.titulo",
    detalle: "appNav.apps.admin.detalle",
  },
];

/** La app a la que pertenece una ruta; `null` fuera de las cinco (p. ej. `/acceso`). */
export function appDeRuta(pathname: string | null): AppId | null {
  if (!pathname) return null;
  if (pathname === "/") return "workbench";
  const app = APPS.find((a) => a.raiz !== "/" && (pathname === a.raiz || pathname.startsWith(`${a.raiz}/`)));
  return app?.id ?? null;
}

/** El enlace de acceso que vuelve a `destino` tras entrar. */
export function enlaceAcceso(destino: string): string {
  return `/acceso?destino=${encodeURIComponent(destino)}`;
}

const TIPOS_NO_TEXTO = new Set(["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"]);
const ROLES_TEXTO = new Set(["textbox", "searchbox", "combobox", "spinbutton"]);

/**
 * ¿Escribir aquí es teclear texto? Entonces `g` es una letra, no un atajo. `isContentEditable`
 * no existe en jsdom (ni en algún navegador viejo): de ahí el `closest`.
 */
export function esCampoDeTexto(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.closest('[contenteditable]:not([contenteditable="false"])')) return true;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return !TIPOS_NO_TEXTO.has(el.type);
  return ROLES_TEXTO.has(el.getAttribute("role") ?? "");
}

/** Tiempo para la segunda tecla tras la `g`. */
const ESPERA_ATAJO_MS = 1500;

/**
 * `g` y luego `h/w/e/i/a` llevan a cada app. Escucha en `document` (en burbuja): quien ya
 * atendió la tecla la marca con `preventDefault` y aquí no se mira. Ninguna otra escucha
 * global usa letras sueltas (Ctrl+K, F6, F8, Escape, Enter).
 */
function useAtajosApps(pathname: string | null) {
  const router = useRouter();
  useEffect(() => {
    let pendienteDesde = 0;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === "Shift") return;
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        esCampoDeTexto(e.target) ||
        document.querySelector('[aria-modal="true"]')
      ) {
        pendienteDesde = 0;
        return;
      }
      const tecla = e.key.toLowerCase();
      if (pendienteDesde && Date.now() - pendienteDesde <= ESPERA_ATAJO_MS) {
        pendienteDesde = 0;
        const app = APPS.find((a) => a.tecla === tecla);
        if (app) {
          e.preventDefault();
          if (pathname !== app.href) router.push(app.href);
          return;
        }
      }
      pendienteDesde = tecla === "g" && !e.repeat ? Date.now() : 0;
    };
    document.addEventListener("keydown", alPulsar);
    return () => document.removeEventListener("keydown", alPulsar);
  }, [router, pathname]);
}

/** Lo que dice `GET /api/acceso`. `paginasPrivadas` falta en servidores anteriores. */
interface EstadoAcceso {
  autenticado: boolean;
  paginasPrivadas?: boolean;
}

async function pedirAcceso(): Promise<EstadoAcceso> {
  const r = await fetch("/api/acceso", { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as EstadoAcceso;
}

/**
 * ¿Abrirían ahora Ingesta y Administración? `null` mientras no se sabe (o si falla): ahí
 * se muestran como enlaces y decide el proxy. Se pregunta cada vez que se abre el menú
 * (`staleTime: 0`): tras entrar en /acceso el cliente no recarga y la respuesta vieja mentiría.
 */
function useAccesoPrivado(): boolean | null {
  const { data } = useQuery({ queryKey: ["acceso"], queryFn: pedirAcceso, staleTime: 0, retry: false });
  if (!data) return null;
  return data.paginasPrivadas ?? data.autenticado;
}

const FILA =
  "flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left outline-none focus-visible:foco";

function OpcionApp({
  app,
  actual,
  pathname,
  acceso,
  cerrar,
}: {
  app: App;
  actual: AppId | null;
  pathname: string | null;
  acceso: boolean | null;
  cerrar: () => void;
}) {
  const t = useT();
  const id = useId();
  const Icono = app.icono;
  const titulo = t(app.titulo);
  const bloqueada = app.privada && acceso === false;
  const esActual = actual === app.id;
  const teclas = `g ${app.tecla}`;

  const textos = (
    <span className="min-w-0 flex-1">
      <span id={`${id}-titulo`} className={cn("block", bloqueada ? "text-fg-subtle" : "text-fg", esActual && "font-medium")}>
        {titulo}
      </span>
      <span id={`${id}-detalle`} className={cn("block text-xs", bloqueada ? "text-fg-subtle" : "text-fg-muted")}>
        {bloqueada ? t("appNav.requiereAcceso") : t(app.detalle)}
      </span>
    </span>
  );
  // El atajo se ve en una `kbd` y se lee como descripción: `aria-keyshortcuts` no sabe
  // decir «g y luego w» (un espacio separa atajos alternativos, no una secuencia).
  const atajo = (
    <span id={`${id}-atajo`} hidden>
      {t("appNav.atajo", { teclas })}
    </span>
  );

  if (bloqueada) {
    return (
      <div className="flex items-center gap-1">
        <button
          type="button"
          role="menuitem"
          aria-labelledby={`${id}-titulo`}
          className={cn(FILA, "cursor-not-allowed")}
          {...propsDeshabilitado(t("appNav.requiereAcceso"), `${id}-detalle`, {}, `${id}-atajo`)}
        >
          <Icono className="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />
          {textos}
          {atajo}
        </button>
        <Link
          role="menuitem"
          href={enlaceAcceso(app.href)}
          aria-label={t("appNav.accederA", { app: titulo })}
          onClick={cerrar}
          className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-accent hover:bg-surface-2 outline-none focus-visible:foco"
        >
          {t("appNav.acceder")}
        </Link>
      </div>
    );
  }

  return (
    <Link
      role="menuitem"
      href={app.href}
      aria-current={esActual ? "page" : undefined}
      aria-labelledby={`${id}-titulo`}
      aria-describedby={`${id}-detalle ${id}-atajo`}
      onClick={(e) => {
        // Volver a la entrada en la que ya se está no navega: en el workbench borraría
        // de la URL la vista que se está mirando.
        if (pathname === app.href) e.preventDefault();
        cerrar();
      }}
      className={cn(FILA, esActual ? "bg-accent-soft" : "hover:bg-surface-2")}
    >
      <Icono className={cn("mt-0.5 h-4 w-4 shrink-0", esActual ? "text-accent" : "text-fg-muted")} aria-hidden />
      {textos}
      <kbd
        aria-hidden
        className="mt-0.5 shrink-0 rounded border border-border px-1 font-mono text-xs leading-4 text-fg-muted"
      >
        {teclas}
      </kbd>
      {atajo}
    </Link>
  );
}

function MenuApps({
  cerrar,
  tema,
  fijarTema,
}: {
  cerrar: () => void;
  tema: Tema;
  fijarTema: (tema: Tema) => void;
}) {
  const t = useT();
  const pathname = usePathname();
  const locale = useLocale();
  const actual = appDeRuta(pathname);
  const acceso = useAccesoPrivado();
  const id = useId();

  const otroIdioma: Locale = locale === "es" ? "en" : "es";
  const publicas = APPS.filter((a) => !a.privada);
  const privadas = APPS.filter((a) => a.privada);

  return (
    // Flechas, Inicio y Fin entre las opciones (las apagadas también: se enfocan para
    // poder leer su motivo). Tab sale del menú y lo cierra.
    <div onKeyDown={navegarMenu} className="flex flex-col gap-0.5" data-testid="appnav-menu">
      {publicas.map((a) => (
        <OpcionApp key={a.id} app={a} actual={actual} pathname={pathname} acceso={acceso} cerrar={cerrar} />
      ))}
      <div role="separator" className="mx-2 my-1 h-px bg-border" />
      <div role="group" aria-labelledby={`${id}-sesion`} className="flex flex-col gap-0.5">
        <div id={`${id}-sesion`} role="presentation" className="px-2 text-xs text-fg-subtle">
          {t("appNav.conSesion")}
        </div>
        {privadas.map((a) => (
          <OpcionApp key={a.id} app={a} actual={actual} pathname={pathname} acceso={acceso} cerrar={cerrar} />
        ))}
      </div>
      <div role="separator" className="mx-2 my-1 h-px bg-border" />
      {/* Las páginas legales (`PAGINAS_LEGALES`): en el workbench no hay pie donde ponerlas. */}
      <div role="group" aria-labelledby={`${id}-legal`} className="flex flex-col gap-0.5">
        <div id={`${id}-legal`} role="presentation" className="px-2 text-xs text-fg-subtle">
          {t("pie.legal")}
        </div>
        {PAGINAS_LEGALES.map((p) => (
          <Link
            key={p.clave}
            role="menuitem"
            href={p.ruta}
            onClick={cerrar}
            className={cn(FILA, "items-center text-fg hover:bg-surface-2")}
          >
            <Scale className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
            {t(`legal.${p.clave}.titulo`)}
          </Link>
        ))}
      </div>
      <div role="separator" className="mx-2 my-1 h-px bg-border" />
      <OpcionesTema tema={tema} fijarTema={fijarTema} />
      {/* Navegación DURA: cada idioma tiene su layout raíz. El `href` lleva la ruta; al pulsar se
          añade la query, para no perder la vista (leerla aquí obligaría a un Suspense en el build). */}
      <a
        role="menuitem"
        href={rutaEnIdioma(pathname, otroIdioma)}
        hrefLang={otroIdioma}
        lang={otroIdioma}
        className={cn(FILA, "items-center hover:bg-surface-2")}
        onClick={(e) => {
          e.preventDefault();
          const { pathname: ruta, search, hash } = window.location;
          // Un año: el selector gana a lo que diga el navegador (`lib/core/idioma.ts`).
          document.cookie = `${COOKIE_IDIOMA}=${otroIdioma}; path=/; max-age=31536000; samesite=lax`;
          window.location.assign(rutaEnIdioma(`${ruta}${search}${hash}`, otroIdioma));
        }}
      >
        <Languages className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
        <span className="text-fg">{t("appNav.otroIdioma")}</span>
      </a>
    </div>
  );
}

export interface AppNavProps {
  /**
   * Cómo se cambia el tema. Por defecto se aplica a `<html>` y se guarda (`lib/tema.ts`);
   * el workbench pasa el `setTheme` de su store para que su estado no se quede atrás.
   */
  fijarTema?: (tema: Tema) => void;
  /**
   * El isotipo delante del nombre. Por defecto el topo de España hoy (`Topo`); el
   * workbench pasa `TopoMarca`, que cambia con el ámbito y la cinta. Decorativo: el
   * nombre accesible del botón sigue siendo la marca.
   */
  marca?: ReactNode;
}

/** La marca-menú de todas las cabeceras (§3.3). */
export function AppNav({
  fijarTema = aplicarTema,
  marca = <Topo detalle="compacto" tamano={ALTO_TOPO_CABECERA} />,
}: AppNavProps) {
  const t = useT();
  const pathname = usePathname();
  useAtajosApps(pathname);
  const tema = useTemaDocumento();
  // `DATAMAPS_BETA=1` (`lib/core/configPublica.ts`): el chip dura lo que dure la beta.
  const { beta } = useConfigPublica();

  return (
    <Popover
      rol="menu"
      placement="bottom-start"
      className="z-popover w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-border-strong bg-surface-3 p-1.5 text-sm text-fg shadow-3"
      content={(cerrar) => <MenuApps cerrar={cerrar} tema={tema} fijarTema={fijarTema} />}
    >
      <button
        type="button"
        className="-ml-1 inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-1.5 text-base font-semibold tracking-tight text-fg outline-none hover:bg-surface-2 focus-visible:foco"
      >
        {marca}
        {t("appNav.marca")}
        {beta && (
          <Badge tono="acento" title={t("beta.chipTitulo")} className="ml-1">
            {t("beta.chip")}
          </Badge>
        )}
        <ChevronDown className="h-3.5 w-3.5 text-fg-muted" aria-hidden />
      </button>
    </Popover>
  );
}
