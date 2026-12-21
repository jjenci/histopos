import type { NextConfig } from "next";

// Orígenes extra del servidor de desarrollo (hosts o IPs separados por comas): p. ej. la IP de
// una red privada desde la que se abre el `:3000`. Solo dev; sin la variable, ninguno.
const ORIGENES_DEV_EXTRA = (process.env.DEV_ORIGENES_EXTRA ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  // Build de producción autocontenido (`.next/standalone`): solo las dependencias que el
  // servidor usa de verdad, sin node_modules completo ni el compilador. Lo consume
  // `web/Dockerfile` (ver `docker-compose.prod.yml`); en dev no cambia nada.
  output: "standalone",
  // El gancho del comparador de dos builds (`lib/query/territorio/exponerVista.ts`, solo con
  // `NEXT_PUBLIC_E2E_HOOKS=1`). Se fija SIEMPRE al compilar, vacía si no viene: una variable
  // `NEXT_PUBLIC_` sin valor no se sustituye (queda `process.env.…`), la rama del Workbench no se
  // resuelve y el módulo del gancho viajaba en el bundle aunque no se montase. Con valor, Next la
  // sustituye y elimina la rama muerta (`exponerVista.test.tsx`).
  env: { NEXT_PUBLIC_E2E_HOOKS: process.env.NEXT_PUBLIC_E2E_HOOKS ?? "" },
  // Solo dev: Next bloquea por defecto los recursos de desarrollo (HMR, chunks) pedidos
  // desde un host distinto de "localhost", y el server corre dentro de un contenedor. Sin
  // esto, un navegador headless (o el propio :3000 abierto por IP) no llega a hidratar y
  // React Query nunca dispara sus consultas → la UI se queda en "Cargando datos…". No
  // tiene efecto en producción.
  allowedDevOrigins: ["127.0.0.1", "localhost", "dm-wt-web", "dm-gestor-web", "dm-hover-web", "dm-fondo-web", "dm-grupos-web", "dm-inferiores-web", "dm-fusion-web", "datamaps-web", ...ORIGENES_DEV_EXTRA],
  async redirects() {
    return [
      // /simulador (página legacy previa al cockpit/workbench) se retiró: su
      // funcionalidad vive en el workbench (escenarios + editar + reparto).
      { source: "/simulador", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
