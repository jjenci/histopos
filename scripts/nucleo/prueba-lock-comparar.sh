#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Prueba del lock de `comparar-builds.sh`: un segundo comparador que sale ANTES de conseguir el lock
# (configuración mal, interrumpido o tiempo agotado mientras espera) no toca los contenedores
# `dm-cmp-*` ni la caché del primero, que sigue en marcha. Y, de control, uno que sí tiene el lock
# limpia lo suyo al salir: la prueba ve las limpiezas cuando las hay.
#
#   bash scripts/nucleo/prueba-lock-comparar.sh        → última línea «PRUEBA OK» o «PRUEBA FALLO»
#
# Sin Docker de verdad: un `docker` de mentira en el PATH apunta cada llamada en un registro y dice
# que los `dm-cmp-*` existen. El «primer comparador» es un `flock` que retiene el lock. Lo corre
# también `web/lib/__tests__/compararBuildsLock.test.ts` donde haya bash (el CI).
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

AQUI=$(cd "$(dirname "$0")" && pwd -P)
SCRIPT=$AQUI/comparar-builds.sh
T=$(mktemp -d)
PID_LOCK=""
trap '[ -n "$PID_LOCK" ] && kill "$PID_LOCK" 2>/dev/null; rm -rf "$T"' EXIT

mkdir -p "$T/bin" "$T/wt/web/node_modules/playwright-core" "$T/cache"
echo '{}' >"$T/wt/web/package.json"
echo '{}' >"$T/wt/web/node_modules/playwright-core/package.json"
: >"$T/env"
: >"$T/env-prod"
touch "$T/cache/marca"

cat >"$T/bin/docker" <<'DOCKER'
#!/bin/sh
echo "$*" >>"$PRUEBA_LOG_DOCKER"
case "$1" in
  info) echo "[]" ;;
  run) exit 1 ;; # nada pesado: el primer `docker run` falla
esac
exit 0
DOCKER
# rsync solo se mira con `command -v` antes del lock.
printf '#!/bin/sh\nexit 0\n' >"$T/bin/rsync"
chmod +x "$T/bin/docker" "$T/bin/rsync"

export PATH="$T/bin:$PATH" PRUEBA_LOG_DOCKER="$T/docker.log"
export DM_VERIFICAR_LOCK="$T/lock" DM_CMP_DIR="$T/cache" DM_ENV_FILE="$T/env" DM_ENV_FILE_PROD="$T/env-prod" \
  DM_PNPM_STORE="$T/store" DM_PNPM_CACHE="$T/pnpm-cache" DM_COREPACK_HOME="$T/corepack"
ARGS=("$T/wt" --a no-es-un-ref --b "$T/wt" --limpiar)

FALLOS=0
mal() {
  echo "✗ $*"
  FALLOS=$((FALLOS + 1))
}
bien() { echo "✓ $*"; }

# Lo que el segundo comparador no puede haber hecho: borrar contenedores ni la caché.
sin_limpiar() {
  local caso=$1
  if grep -q '^rm ' "$T/docker.log"; then mal "$caso: ha borrado contenedores: $(grep '^rm ' "$T/docker.log" | tr '\n' ' ')"; else bien "$caso: no borra contenedores"; fi
  if [ -f "$T/cache/marca" ]; then bien "$caso: la caché sigue"; else mal "$caso: ha borrado la caché"; fi
}

# Espera (hasta 20 s) a que una condición se cumpla.
esperar() {
  local i
  for i in $(seq 1 100); do
    if "$@"; then return 0; fi
    sleep 0.2
  done
  return 1
}
lock_ocupado() { ! flock -n "$T/lock" true; }

# ── El primer comparador: retiene el lock ────────────────────────────────────
# El proceso que retiene el lock ES el que se mata al final (`exec`): con `flock <fichero> sleep`,
# matar flock dejaba a `sleep` con el descriptor y el lock retenido.
touch "$T/lock"
(
  exec 8<"$T/lock"
  flock 8
  exec sleep 300
) &
PID_LOCK=$!
esperar lock_ocupado || { echo "no se pudo retener el lock"; echo "PRUEBA FALLO"; exit 1; }

# ── 1. Configuración mal (falta un .env): sale antes del lock ────────────────
: >"$T/docker.log"
rc=0
DM_ENV_FILE="$T/no-existe" bash "$SCRIPT" "${ARGS[@]}" >"$T/salida1" 2>&1 || rc=$?
[ "$rc" -ne 0 ] && bien "configuración mal: sale con $rc" || mal "configuración mal: salió con 0"
sin_limpiar "configuración mal"

# ── 2. Interrumpido (SIGTERM) mientras espera el lock ────────────────────────
: >"$T/docker.log"
bash "$SCRIPT" "${ARGS[@]}" >"$T/salida2" 2>&1 &
pid=$!
if esperar grep -q "esperando el lock" "$T/salida2"; then
  kill -TERM "$pid"
  rc=0
  wait "$pid" || rc=$?
  [ "$rc" -ne 0 ] && bien "interrumpido: sale con $rc" || mal "interrumpido: salió con 0"
  sin_limpiar "interrumpido"
else
  kill "$pid" 2>/dev/null || true
  mal "interrumpido: no llegó a esperar el lock ($(tail -1 "$T/salida2"))"
fi

# ── 3. Tiempo agotado mientras espera el lock (`timeout`) ───────────────────
: >"$T/docker.log"
rc=0
timeout 3 bash "$SCRIPT" "${ARGS[@]}" >"$T/salida3" 2>&1 || rc=$?
grep -q "esperando el lock" "$T/salida3" && bien "tiempo agotado: estaba esperando el lock" || mal "tiempo agotado: no esperaba el lock"
[ "$rc" -ne 0 ] && bien "tiempo agotado: sale con $rc" || mal "tiempo agotado: salió con 0"
sin_limpiar "tiempo agotado"

# ── 4. Control: con el lock libre, el comparador sí limpia lo suyo ───────────
kill "$PID_LOCK" 2>/dev/null || true
wait "$PID_LOCK" 2>/dev/null || true
PID_LOCK=""
: >"$T/docker.log"
rc=0
timeout 60 bash "$SCRIPT" "${ARGS[@]}" >"$T/salida4" 2>&1 || rc=$?
grep -q "fuente A" "$T/salida4" && bien "control: consigue el lock" || mal "control: no consiguió el lock ($(tail -1 "$T/salida4"))"
grep -q '^rm -f dm-cmp-' "$T/docker.log" && bien "control: borra sus dm-cmp-*" || mal "control: no borró sus dm-cmp-*"
[ -d "$T/cache" ] && mal "control: no borró su caché (--limpiar)" || bien "control: borra su caché (--limpiar)"

if [ "$FALLOS" -eq 0 ]; then
  echo "PRUEBA OK"
else
  echo "PRUEBA FALLO ($FALLOS)"
  exit 1
fi
