import type { ManifiestoDominio } from "@/lib/dominios/tipos";

/**
 * El dominio histórico sin React: lo que necesitan el servidor y `proxy.ts`. En beta: la interfaz
 * marca lo que aporta (la lente Gobierno, las cartografías históricas, sus secciones del
 * Inspector) con la etiqueta «beta», sin ocultar nada.
 */
export const manifiestoHistorico: ManifiestoDominio = {
  id: "historico",
  claveNombre: "dominios.historico.nombre",
  estado: "beta",
  rutasApi: ["/api/hist", "/api/admin/hist"],
};
