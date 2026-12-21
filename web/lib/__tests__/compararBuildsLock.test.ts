// El lock de `scripts/nucleo/comparar-builds.sh` (fase 3, S1): un segundo comparador que sale ANTES
// de conseguir el lock (configuración mal, interrumpido o tiempo agotado mientras espera) no borra
// los contenedores `dm-cmp-*` ni la caché del primero. La prueba es un guion de bash con un `docker`
// de mentira (`scripts/nucleo/prueba-lock-comparar.sh`); aquí solo se lanza. Necesita bash, flock y
// timeout: en el CI (ubuntu) corre; en node:22-alpine no hay bash y se salta (allí, a mano:
// `bash scripts/nucleo/prueba-lock-comparar.sh` desde la raíz del repo).

import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const GUION = path.join(__dirname, "..", "..", "..", "scripts", "nucleo", "prueba-lock-comparar.sh");
const hayBash = spawnSync("bash", ["-c", "command -v flock && command -v timeout"], { encoding: "utf8" }).status === 0;

describe.skipIf(!hayBash)("comparar-builds.sh: el lock", () => {
  it("un segundo comparador que sale antes del lock no toca los dm-cmp-* ni la caché del primero", () => {
    const r = spawnSync("bash", [GUION], { encoding: "utf8", timeout: 120_000 });
    const salida = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    expect(salida.trim().split("\n").at(-1), salida).toBe("PRUEBA OK");
    expect(r.status, salida).toBe(0);
  }, 130_000);
});
