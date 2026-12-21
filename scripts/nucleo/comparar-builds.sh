#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Comparador de dos builds de la app. Construye desde fuente dos
# lados de la app con `NEXT_PUBLIC_E2E_HOOKS=1`, los arranca como `dm-cmp-a` y `dm-cmp-b` contra la
# misma BD (`datamaps-db`, con el `.env` y el `.env.web-prod` de producción) y abre en los dos las
# vistas de `web/e2e/vistas-comparar.json` con `web/e2e/comparar.mjs`, que compara lo que ve el
# usuario (`window.__dmVista()`).
#
#   scripts/nucleo/comparar-builds.sh <worktree> [--a <ref|dir>] [--b <ref|dir>] [--vistas 'id|id…'] [--limpiar]
#   scripts/nucleo/comparar-builds.sh --help
#
#   --a       el lado A. Por defecto, `git merge-base origin/main HEAD` del worktree: el main de
#             antes del paso (haz `git fetch` antes si hace falta).
#   --b       el lado B. Por defecto, el ÁRBOL DE TRABAJO del worktree (el paso, con lo que aún no
#             esté en commit).
#             <ref> = lo que entienda `git -C <worktree> rev-parse` (sha, rama, origin/main…);
#             <dir> = un checkout o una copia con `web/` (para probar una B mutada a mano).
#   --vistas  solo esas vistas (ids de vistas-comparar.json separados por `|`).
#   --limpiar al acabar borra también la caché de fuentes y builds (por defecto se queda: la
#             siguiente comparación reutiliza node_modules y la caché de Next).
#
# El arnés (`e2e/comparar.mjs`, `vistas-comparar.json`, `comparar-aprobadas.json` y el
# `playwright-core` de node_modules) es el del worktree, que tiene que estar instalado.
# Salida: <worktree>/web/e2e-out/comparar/<fecha>/informe.md (con resumen.json y, por vista, las
# instantánea y capturas de cada lado). La última línea es SIEMPRE `COMPARAR OK` o
# `COMPARAR FALLO en <paso>`, y el código de salida va a juego.
#
# Como `scripts/diseno/verificar.sh` (su cabecera explica el porqué): todo lo pesado bajo el MISMO
# lock (`flock` en /tmp/dm-verificar.lock), topes de memoria por contenedor, nunca dos builds a la
# vez, contenedores efímeros con nombre propio (`dm-cmp-build`, `dm-cmp-a`, `dm-cmp-b`,
# `dm-cmp-run`) que un `trap` borra siempre, y nunca toca los `datamaps-*` ni usa compose. No crea
# imágenes: construye en `node:22-alpine` y sirve el standalone como la etapa runtime del
# Dockerfile. El navegador es el de la imagen local de Playwright 1.48 (Chromium 1140, el que casa
# con el playwright-core 1.48 del repo) con el `node` de node:22-bookworm-slim copiado dentro.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

# ── Configuración (todo se puede cambiar por entorno) ────────────────────────
CACHE=${DM_CMP_DIR:-$HOME/.cache/dm-cmp}
STORE=${DM_PNPM_STORE:-$HOME/.cache/pnpm-store-orq}
CACHE_PNPM=${DM_PNPM_CACHE:-$HOME/.cache/pnpm-cache-orq}
COREPACK_DIR=${DM_COREPACK_HOME:-$HOME/.cache/corepack-orq}
LOCK=${DM_VERIFICAR_LOCK:-/tmp/dm-verificar.lock}
# Solo se pasan a los contenedores con `--env-file`; el script no los lee. Por defecto, los de
# la raíz del repo (este script vive en scripts/nucleo/).
RAIZ_REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)
ENV_FILE=${DM_ENV_FILE:-$RAIZ_REPO/.env}
ENV_FILE_PROD=${DM_ENV_FILE_PROD:-$RAIZ_REPO/.env.web-prod}
RED=${DM_RED:-datamaps_net}
IMG_NODE=${DM_IMG_NODE:-node:22-alpine}
IMG_NODE_GLIBC=${DM_IMG_NODE_GLIBC:-node:22-bookworm-slim}
IMG_E2E=${DM_IMG_E2E:-mcr.microsoft.com/playwright/python:v1.48.0-jammy}
E2E_CHROMIUM=${DM_E2E_CHROMIUM:-/ms-playwright/chromium-1140/chrome-linux/chrome}
MEM_CHECKS=${DM_MEM_CHECKS:-2g}       # install y next build (como verificar.sh)
HEAP_BUILD=${DM_HEAP_BUILD:-1536}
MEM_SERVIDOR=${DM_MEM_SERVIDOR:-640m} # cada servidor, como datamaps-web-prod
HEAP_SERVIDOR=${DM_HEAP_SERVIDOR:-384}
MEM_E2E=${DM_MEM_E2E:-1536m}          # node + Chromium con WebGL por software
LIMITE_PASO=${DM_LIMITE_PASO:-4500}
LIMITE_ARRANQUE=${DM_LIMITE_ARRANQUE:-180}
PUERTO_A=${DM_CMP_PUERTO_A:-3020}     # solo para mirar a mano (127.0.0.1); el corredor va por la red
PUERTO_B=${DM_CMP_PUERTO_B:-3021}
PNPM=(corepack pnpm@11)
C_BUILD=dm-cmp-build
C_A=dm-cmp-a
C_B=dm-cmp-b
C_RUN=dm-cmp-run

ayuda() { sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; }
log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
uso_mal() {
  echo "comparar-builds.sh: $*" >&2
  echo "COMPARAR FALLO en argumentos"
  exit 2
}

# ── Argumentos ───────────────────────────────────────────────────────────────
WT=""
ORIGEN_A=""
ORIGEN_B=""
VISTAS=""
LIMPIAR=0
while [ $# -gt 0 ]; do
  case "$1" in
    -h | --help) ayuda; exit 0 ;;
    --a) ORIGEN_A=${2:?--a necesita un ref o un directorio}; shift ;;
    --b) ORIGEN_B=${2:?--b necesita un ref o un directorio}; shift ;;
    --vistas) VISTAS=${2:?--vistas necesita ids}; shift ;;
    --limpiar) LIMPIAR=1 ;;
    -*) uso_mal "opción desconocida: $1" ;;
    *) [ -z "$WT" ] || uso_mal "sobra «$1»"; WT=$1 ;;
  esac
  shift
done
[ -n "$WT" ] || uso_mal "falta el worktree"
[ -f "$WT/web/package.json" ] || uso_mal "«$WT» no parece un worktree de DataMaps (no hay web/package.json)"
WT=$(cd "$WT" && pwd -P)
WEB=$WT/web
[ -n "$ORIGEN_A" ] || ORIGEN_A=$(git -C "$WT" merge-base origin/main HEAD)
[ -n "$ORIGEN_B" ] || ORIGEN_B=$WT
FECHA=$(date +%Y-%m-%d-%H%M)
SALIDA=$WEB/e2e-out/comparar/$FECHA

# En Docker rootless, root dentro = el usuario fuera (verificar.sh). Si no, los ficheros que se
# crean en los montajes tienen que ser del usuario: `--user`.
USUARIO=()
docker info -f '{{.SecurityOptions}}' 2>/dev/null | grep -q rootless || USUARIO=(--user "$(id -u):$(id -g)")

# ── Pasos, tiempos y salida ──────────────────────────────────────────────────
PASO_ACTUAL=preparación
RESUMEN=()
MEMORIA=()
RESULTADO=fallo
PID_HIJO=""
# Solo quien tiene el lock es dueño de los `dm-cmp-*` y de la caché. Un comparador que sale ANTES de
# conseguirlo (configuración mal, interrumpido o tiempo agotado mientras espera) no puede tocarlos:
# son los del que está en marcha (`prueba-lock-comparar.sh`).
TENGO_LOCK=0
TMP=$(mktemp -d)
T_INICIO=$SECONDS

dk() { docker "$@" 9<&-; } # los hijos no heredan el lock

limpiar() {
  [ -n "$PID_HIJO" ] && kill "$PID_HIJO" 2>/dev/null || true
  rm -rf "$TMP"
  [ "$TENGO_LOCK" = 1 ] || return 0
  local c
  for c in "$C_RUN" "$C_A" "$C_B" "$C_BUILD"; do
    dk container inspect "$c" >/dev/null 2>&1 && dk rm -f "$c" >/dev/null 2>&1 || true
  done
  if [ "$LIMPIAR" = 1 ]; then rm -rf "$CACHE"; fi
}

terminar() {
  local rc=$?
  trap - EXIT INT TERM HUP
  limpiar
  echo
  log "Resumen (total $((SECONDS - T_INICIO)) s):"
  local fila tiempos=""
  for fila in "${RESUMEN[@]}"; do
    IFS='|' read -r p s e <<<"$fila"
    printf '    %-28s %6s s  %s\n' "$p" "$s" "$e"
    tiempos+=" $(printf '%s' "$p" | tr ' ' '_')=$s"
  done
  echo "TIEMPOS$tiempos total=$((SECONDS - T_INICIO))"
  echo "MEMORIA (pico por contenedor) ${MEMORIA[*]:-}"
  [ -f "$SALIDA/informe.md" ] && echo "INFORME $SALIDA/informe.md"
  if [ "$rc" -eq 0 ] && [ "$RESULTADO" = ok ]; then
    echo "COMPARAR OK"
    exit 0
  fi
  echo "COMPARAR FALLO en $PASO_ACTUAL"
  [ "$rc" -eq 0 ] && rc=1
  exit "$rc"
}
trap terminar EXIT
trap 'log "interrumpido"; exit 130' INT TERM HUP

correr() {
  timeout -k 30 "$LIMITE_PASO" "$@" 9<&- &
  PID_HIJO=$!
  local rc=0
  wait "$PID_HIJO" || rc=$?
  PID_HIJO=""
  [ "$rc" -eq 124 ] && log "tiempo agotado (${LIMITE_PASO} s)"
  return "$rc"
}

# paso <nombre> <comando...>. OJO (como en verificar.sh): dentro de `cmd || rc=$?` bash apaga
# `set -e`, así que las funciones de varios pasos devuelven el error a mano (`|| return 1`).
paso() {
  local nombre=$1 t0=$SECONDS rc=0
  shift
  PASO_ACTUAL=$nombre
  log "▶ $nombre"
  "$@" || rc=$?
  local dt=$((SECONDS - t0))
  if [ "$rc" -ne 0 ]; then
    RESUMEN+=("$nombre|$dt|FALLO (código $rc)")
    log "✗ $nombre: FALLO (código $rc) en $dt s"
    exit "$rc"
  fi
  RESUMEN+=("$nombre|$dt|ok")
  log "✓ $nombre ($dt s)"
}

# El pico de memoria de un contenedor vivo (cgroup v2), en MiB, y sus OOM si los hubo. El pico
# cuenta también la caché de páginas: llegar al tope no es un OOM; `oom_kill` sí lo es.
pico() {
  local b oom
  b=$(dk exec "$1" cat /sys/fs/cgroup/memory.peak 2>/dev/null) || { MEMORIA+=("$2=?"); return 0; }
  oom=$(dk exec "$1" sed -n 's/^oom_kill //p' /sys/fs/cgroup/memory.events 2>/dev/null) || oom="?"
  if [ "${oom:-0}" = 0 ]; then MEMORIA+=("$2=$((b / 1048576))MiB"); else MEMORIA+=("$2=$((b / 1048576))MiB(oom_kill=$oom)"); fi
}

# ── Comprobaciones previas (baratas, antes del lock) ─────────────────────────
command -v docker >/dev/null || { log "no hay docker"; exit 1; }
command -v flock >/dev/null || { log "no hay flock"; exit 1; }
command -v rsync >/dev/null || { log "no hay rsync"; exit 1; }
[ -r "$ENV_FILE" ] || { log "no se puede leer $ENV_FILE"; exit 1; }
[ -r "$ENV_FILE_PROD" ] || { log "no se puede leer $ENV_FILE_PROD"; exit 1; }
dk network inspect "$RED" >/dev/null 2>&1 || { log "no existe la red $RED"; exit 1; }
for img in "$IMG_NODE" "$IMG_NODE_GLIBC" "$IMG_E2E"; do
  dk image inspect "$img" >/dev/null 2>&1 || { log "falta la imagen local $img (no se descarga sola)"; exit 1; }
done
[ -f "$WEB/node_modules/playwright-core/package.json" ] ||
  { log "el worktree no tiene node_modules (instálalo antes: verificar.sh o check-app.sh … install)"; exit 1; }
mkdir -p "$CACHE/a" "$CACHE/b" "$CACHE/node22" "$STORE" "$CACHE_PNPM" "$COREPACK_DIR"
CACHE=$(cd "$CACHE" && pwd -P)
VOLS=()
for d in "$CACHE" "$STORE" "$CACHE_PNPM" "$COREPACK_DIR" "$WT"; do VOLS+=(-v "$d:$d"); done

log "worktree: $WT ($(git -C "$WT" rev-parse --abbrev-ref HEAD), $(git -C "$WT" rev-parse --short HEAD))"
log "A: $ORIGEN_A · B: $ORIGEN_B · salida: $SALIDA"

# ── Lock ─────────────────────────────────────────────────────────────────────
PASO_ACTUAL=lock
touch "$LOCK" 2>/dev/null || true
exec 9<"$LOCK"
t_lock=$SECONDS
if ! flock -n 9; then
  log "esperando el lock $LOCK (otra verificación en curso)…"
  flock 9 &
  PID_HIJO=$!
  wait "$PID_HIJO"
  PID_HIJO=""
fi
TENGO_LOCK=1
RESUMEN+=("espera del lock|$((SECONDS - t_lock))|ok")
for c in "$C_RUN" "$C_A" "$C_B" "$C_BUILD"; do
  dk container inspect "$c" >/dev/null 2>&1 && { log "borrando restos: $c"; dk rm -f "$c" >/dev/null; }
done

# ── Fuentes ──────────────────────────────────────────────────────────────────
# Cada lado se copia a $CACHE/<lado>/web conservando node_modules y la caché de Next de la vez
# anterior (filtros `P` de rsync). Un ref sale de `git archive`; un directorio, de su árbol.
ETIQUETA_A=""
ETIQUETA_B=""
preparar_fuente() {
  local lado=$1 origen=$2 destino=$CACHE/$1/web etiqueta src
  if [ -d "$origen/web" ]; then
    src=$(cd "$origen" && pwd -P)/web
    etiqueta="árbol de $origen ($(git -C "$origen" rev-parse --short HEAD 2>/dev/null || echo 'sin git')$(
      [ -n "$(git -C "$origen" status --porcelain -- web 2>/dev/null)" ] && echo ' + cambios sin commit'))"
  else
    local sha
    sha=$(git -C "$WT" rev-parse --verify "$origen^{commit}") || return 1
    mkdir -p "$TMP/$lado" || return 1
    git -C "$WT" archive "$sha" web | tar -x -C "$TMP/$lado" || return 1
    src=$TMP/$lado/web
    etiqueta="$origen ($(git -C "$WT" rev-parse --short "$sha"))"
  fi
  mkdir -p "$destino" || return 1
  # Lo que copia es lo que entra en la imagen de producción: fuera lo de `web/.dockerignore` del
  # propio lado (los tests importan scripts de fuera de web/ y `next build` los comprobaría).
  # node_modules y .next del lado se protegen: se reutilizan de la vez anterior.
  local excluir=() p
  [ -f "$src/.dockerignore" ] || { log "el lado $lado no tiene web/.dockerignore"; return 1; }
  while IFS= read -r p || [ -n "$p" ]; do
    p=${p%%#*}
    p=${p#"${p%%[![:space:]]*}"}
    p=${p%"${p##*[![:space:]]}"}
    case "$p" in
      "") ;;
      '!'*) log "web/.dockerignore del lado $lado: las excepciones (!) no se saben copiar"; return 1 ;;
      '**/'*) excluir+=(--exclude "${p#'**/'}") ;;
      *) excluir+=(--exclude "/${p#/}") ;;
    esac
  done <"$src/.dockerignore"
  rsync -a --delete --delete-excluded --filter='P /node_modules/' --filter='P /.next/' \
    --exclude /node_modules/ --exclude /.next/ --exclude /e2e-out/ "${excluir[@]}" \
    "$src/" "$destino/" || return 1
  # De la build anterior solo se queda la caché de Next.
  if [ -d "$destino/.next" ]; then
    find "$destino/.next" -mindepth 1 -maxdepth 1 ! -name cache -exec rm -rf {} + || return 1
  fi
  if [ "$lado" = a ]; then ETIQUETA_A=$etiqueta; else ETIQUETA_B=$etiqueta; fi
  log "lado $lado: $etiqueta"
}
paso "fuente A" preparar_fuente a "$ORIGEN_A"
paso "fuente B" preparar_fuente b "$ORIGEN_B"

# ── Build de cada lado (uno detrás de otro) ──────────────────────────────────
construir() {
  local lado=$1 dir=$CACHE/$1/web server
  dk run -d --pull never --init --name "$C_BUILD" --network "$RED" --memory "$MEM_CHECKS" "${USUARIO[@]}" \
    "${VOLS[@]}" -w "$dir" -e HOME=/tmp -e CI=true -e NO_COLOR=1 -e NEXT_TELEMETRY_DISABLED=1 \
    -e COREPACK_HOME="$COREPACK_DIR" -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    "$IMG_NODE" tail -f /dev/null >/dev/null || return 1
  correr docker exec "$C_BUILD" "${PNPM[@]}" install --frozen-lockfile --prefer-offline \
    --store-dir "$STORE" --cache-dir "$CACHE_PNPM" || return 1
  # Como el Dockerfile: DATABASE_URL de relleno (las rutas son dinámicas), sin los .env. Y el gancho.
  correr docker exec "$C_BUILD" env NEXT_PUBLIC_E2E_HOOKS=1 NODE_OPTIONS="--max-old-space-size=$HEAP_BUILD" \
    DATABASE_URL=postgres://build:build@localhost:5432/build "${PNPM[@]}" build || return 1
  pico "$C_BUILD" "build_$lado"
  dk rm -f "$C_BUILD" >/dev/null || return 1
  # El build tiene que llevar el gancho: sin él no hay nada que comparar.
  grep -rqF __dmVista "$dir/.next/static" || { log "el build del lado $lado no lleva window.__dmVista"; return 1; }
  # `output: "standalone"`: lo mismo que la etapa runtime del Dockerfile.
  server=$(find "$dir/.next/standalone" -name server.js -not -path '*/node_modules/*' | head -1)
  [ -n "$server" ] || { log "no hay .next/standalone/server.js"; return 1; }
  rm -rf "$(dirname "$server")/.next/static" && mkdir -p "$(dirname "$server")/.next" || return 1
  cp -r "$dir/.next/static" "$(dirname "$server")/.next/static" || return 1
  if [ -d "$dir/public" ]; then rm -rf "$(dirname "$server")/public" && cp -r "$dir/public" "$(dirname "$server")/public" || return 1; fi
  echo "$(dirname "$server")" >"$CACHE/$lado/servidor"
}
paso "build A" construir a
paso "build B" construir b

# ── Servidores ───────────────────────────────────────────────────────────────
arrancar() {
  local lado=$1 nombre=$2 puerto=$3 dir
  dir=$(cat "$CACHE/$lado/servidor")
  dk run -d --pull never --init --name "$nombre" --network "$RED" \
    --env-file "$ENV_FILE" --env-file "$ENV_FILE_PROD" --memory "$MEM_SERVIDOR" "${USUARIO[@]}" \
    -v "$CACHE:$CACHE" -w "$dir" -p "127.0.0.1:$puerto:3000" \
    -e NODE_ENV=production -e HOSTNAME=0.0.0.0 -e PORT=3000 -e NEXT_TELEMETRY_DISABLED=1 \
    -e DATAMAPS_ARRANQUE=avisar \
    -e NODE_OPTIONS="--max-old-space-size=$HEAP_SERVIDOR" \
    "$IMG_NODE" node server.js >/dev/null || return 1
  local limite=$((SECONDS + LIMITE_ARRANQUE))
  until dk exec "$nombre" wget -q -T 20 -O /dev/null http://127.0.0.1:3000/ 2>/dev/null; do
    if [ "$(dk container inspect -f '{{.State.Running}}' "$nombre" 2>/dev/null)" != true ] || [ "$SECONDS" -ge "$limite" ]; then
      log "$nombre no responde; sus últimas líneas:"
      dk logs --tail 40 "$nombre" 2>&1 || true
      return 1
    fi
    sleep 2
  done
}
paso "arrancar A" arrancar a "$C_A" "$PUERTO_A"
paso "arrancar B" arrancar b "$C_B" "$PUERTO_B"

# ── Comparar en el navegador ─────────────────────────────────────────────────
copiar_node() {
  [ -x "$CACHE/node22/node" ] && return 0
  local cid
  cid=$(dk create "$IMG_NODE_GLIBC") || return 1
  dk cp "$cid:/usr/local/bin/node" "$CACHE/node22/node" || { dk rm "$cid" >/dev/null; return 1; }
  dk rm "$cid" >/dev/null
}
paso "node para el corredor" copiar_node

comparar() {
  mkdir -p "$SALIDA" || return 1
  dk run -d --pull never --init --name "$C_RUN" --network "$RED" --memory "$MEM_E2E" --shm-size 256m \
    "${USUARIO[@]}" "${VOLS[@]}" -v "$CACHE/node22:/opt/node:ro" -w "$WEB" -e HOME=/tmp \
    "$IMG_E2E" tail -f /dev/null >/dev/null || return 1
  local rc=0
  correr docker exec -e E2E_CHROMIUM="$E2E_CHROMIUM" \
    -e CMP_A="http://$C_A:3000" -e CMP_B="http://$C_B:3000" \
    -e CMP_ETIQUETA_A="$ETIQUETA_A" -e CMP_ETIQUETA_B="$ETIQUETA_B" \
    -e CMP_OUT="$SALIDA" -e CMP_VISTAS="$VISTAS" \
    "$C_RUN" /opt/node/node e2e/comparar.mjs || rc=$?
  pico "$C_RUN" corredor
  pico "$C_A" servidor_a
  pico "$C_B" servidor_b
  [ "$rc" -eq 1 ] && log "hay diferencias sin aprobar: $SALIDA/informe.md"
  [ "$rc" -eq 2 ] && log "alguna vista no se pudo leer: $SALIDA/informe.md"
  return "$rc"
}
paso "comparar" comparar

RESULTADO=ok
