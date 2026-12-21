# web: interfaz y API de Histopos

Aplicación Next.js 16 (App Router) de [Histopos](../README.md): la interfaz que explora la
base de datos de datos ligados a una ubicación y a un tiempo, más las API routes que la
sirven.

No se ejecuta suelta: corre en el contenedor `datamaps-web` del compose de la raíz, contra
la BD `datamaps`. Ver el [README de la raíz](../README.md) para levantar el stack.

## Mapa rápido

| Ruta | Qué es |
|---|---|
| `app/(es)/page.tsx` | `/` → **Workbench**, la única UI |
| `app/(es)/admin/page.tsx` | CRUD de entidades persistentes |
| `app/api/**/route.ts` | API routes (ver tabla en el README de la raíz) |
| `components/workbench/` | Shell: header, sidebar, dock, cajón, timeline |
| `components/panels/` | Contenido de los paneles + `registry.tsx` (dueño de `PanelId`) |
| `components/map/` | `MapCanvas` (mapa singleton) y controles superpuestos |
| `lib/core/` | Núcleo puro y testeado, sin React |
| `lib/store/` | Zustand por slices (+ persist) |
| `lib/query/` | React Query; `useTerritoryData` resuelve nivel + periodo + fuente + escenario |
| `lib/queries.ts` | SQL tipado contra PostgreSQL/PostGIS |

Documentación: [docs/guia.md](../docs/guia.md) ·
[docs/ux-workbench.md](../docs/ux-workbench.md) ·
[docs/modelo-datos.md](../docs/modelo-datos.md)

## Comandos

Dentro del contenedor (`docker exec datamaps-web sh -c "cd /app && …"`):

```bash
npx tsc --noEmit     # tipos
npx vitest run       # tests
npx eslint .         # lint
next build           # build de producción (necesita DATABASE_URL, aunque sea dummy)
```

El dev server ya corre en el contenedor con hot reload en <http://127.0.0.1:3000>.
