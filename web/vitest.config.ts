import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    // El registro de dominios instala el catálogo de medidas en el núcleo al cargarse, como en la
    // app (lo importa el store): sin él, un test que no pase por el store vería solo el núcleo.
    setupFiles: ["./vitest.setup.ts", "./lib/dominios/registro.ts"],
    exclude: ["e2e/**", "node_modules/**"],
    // 20 s por test, lo mismo que pasa `check-app.sh`: con la máquina cargada, tests que pasan en
    // quieto (`vistaUrlPersistencia`, `indicadoresReferenciaRoute`, `rutasComprimidas`) caducaban a
    // los 5 s de vitest y en el CI. Un test que necesite más lleva su tiempo propio.
    testTimeout: 20_000,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
});
