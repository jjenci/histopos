#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Verificación estándar de un worktree del repo en un servidor con Docker. Ver docs/e2e.md,
# «Verificación estándar (`scripts/diseno/verificar.sh`)».
#
#   scripts/diseno/verificar.sh <worktree>                 install + tsc + lint + vitest
#   scripts/diseno/verificar.sh <worktree> --e2e           lo anterior + build + smoke e2e
#   scripts/diseno/verificar.sh <worktree> --vitest <f>... install + vitest de esos ficheros
#   scripts/diseno/verificar.sh <worktree> --solo-e2e      install + build + smoke e2e (iterar)
#   scripts/diseno/verificar.sh --help
#
# La última línea es SIEMPRE `VERIFICAR OK` o `VERIFICAR FALLO en <paso>`, y el código de
# salida va a juego (0 / distinto de 0).
#
# Por qué así:
# - Pensado para un servidor pequeño con Docker rootless, donde los contenedores, Postgres y
#   el resto de procesos del usuario comparten los límites de su `user.slice` (del orden de
#   un núcleo y 5 GB). Dos verificaciones a la vez lo tumban, así que TODO lo pesado va bajo un único lock
#   (`flock`, bloqueante). Dentro de una verificación nunca hay dos contenedores pesados a
#   la vez, salvo el servidor de la app y el corredor e2e, que caben juntos.
# - Mismo toolchain que el CI (`.github/workflows/ci.yml`): Node 22, pnpm 11 vía corepack,
#   `pnpm install --frozen-lockfile`, `npx tsc --noEmit`, `pnpm lint`, `pnpm test`.
# - En rootless, root dentro del contenedor = el usuario de fuera: nada de `--user`, y los
#   ficheros que se crean (node_modules, .next, capturas) quedan del usuario correcto.
# - Los contenedores son efímeros y con nombre propio (`dm-verif-NN`, `dm-e2e-NN`,
#   `dm-e2e-NN-run`); un `trap` los borra siempre, también si algo falla o se interrumpe.
#   Nunca toca los contenedores `datamaps-*` ni usa `docker compose`.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

# ── Configuración (todo se puede cambiar por entorno) ────────────────────────
# Raíz del repo (este script vive en scripts/diseno/): de ahí sale el `.env` por defecto.
RAIZ_REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)
# Directorio de trabajo de la verificación: store y cachés de pnpm y corepack.
RAIZ_DISENO=${DM_RAIZ_VERIFICAR:-$HOME/.cache/dm-verificar}
# Store de pnpm compartido entre worktrees. Si el worktree cuelga del mismo directorio que
# el store, se monta ese padre entero y pnpm enlaza con hardlinks; si no, pnpm copia.
STORE=${DM_PNPM_STORE:-$RAIZ_DISENO/.pnpm-store}
# Caché de metadatos de pnpm. pnpm 11 revisa la política de cadena de suministro del lockfile
# contra el registro en cada install (~50 s en frío); con la caché persistente y
# `--prefer-offline` solo pregunta por lo que no tenga ya.
CACHE_PNPM=${DM_PNPM_CACHE:-$RAIZ_DISENO/.pnpm-cache}
COREPACK_DIR=${DM_COREPACK_HOME:-$RAIZ_DISENO/.corepack}
LOCK=${DM_VERIFICAR_LOCK:-/tmp/dm-verificar.lock}
# Solo se pasa a los contenedores con `--env-file` (DATABASE_URL y demás); el script no lo lee.
ENV_FILE=${DM_ENV_FILE:-$RAIZ_REPO/.env}
RED=${DM_RED:-datamaps_net}
IMG_NODE=${DM_IMG_NODE:-node:22-alpine}
# Node 22.20 + Chromium 1194. El cliente es el playwright-core 1.48 de web/node_modules, que
# lanza Chromium con `--headless=old`; Chrome 132+ ya no trae ese modo y aborta al arrancar.
# Por eso se usa `headless_shell` (la implementación aparte del headless de siempre, y más
# ligera). Si se apunta a un `chrome` completo, el script pide el headless nuevo
# (PLAYWRIGHT_CHROMIUM_USE_HEADLESS_NEW=1), que también funciona.
IMG_E2E=${DM_IMG_E2E:-mcr.microsoft.com/playwright:v1.56.0-noble}
E2E_CHROMIUM_IMG=${DM_E2E_CHROMIUM:-/ms-playwright/chromium_headless_shell-1194/chrome-linux/headless_shell}
TEMA=${E2E_TEMA:-ambos}
MEM_CHECKS=${DM_MEM_CHECKS:-2g}      # install, tsc, lint, vitest y build
MEM_SERVIDOR=${DM_MEM_SERVIDOR:-768m} # next start (standalone) en producción
MEM_E2E=${DM_MEM_E2E:-1536m}          # node --test + Chromium con WebGL por software
# Montón de V8 para `next build`: deja aire dentro de los 2 GB a los workers y a Turbopack.
HEAP_BUILD=${DM_HEAP_BUILD:-1536}
# Tope por paso (segundos): un paso colgado no puede retener el lock para siempre.
LIMITE_PASO=${DM_LIMITE_PASO:-4500}
LIMITE_ARRANQUE=${DM_LIMITE_ARRANQUE:-180} # espera máxima a que el servidor responda
PNPM=(corepack pnpm@11)

ayuda() {
  cat <<'EOF'
Uso:
  scripts/diseno/verificar.sh <worktree> [--e2e]
  scripts/diseno/verificar.sh <worktree> --vitest <fichero>...
  scripts/diseno/verificar.sh --help

Sin opciones: pnpm install --frozen-lockfile, npx tsc --noEmit, pnpm lint y pnpm test, en un
contenedor node:22-alpine efímero (2 GB) en datamaps_net con el .env de la app.

  --e2e       además: pnpm build, servidor de producción en el contenedor dm-e2e-NN y el
              smoke test (pnpm e2e) con E2E_TEMA (por defecto «ambos»). Las capturas quedan
              en <worktree>/web/e2e-out/<fecha>/<flujo>-<tema>.png.
  --vitest    iteración rápida: install + vitest SOLO de esos ficheros (rutas relativas a
              web/, a la raíz del worktree o absolutas).
  --solo-e2e  iteración rápida de lo visual: install + build + e2e, SIN tsc, lint ni vitest.
              No vale como verificación final (lo dice su última línea).
  -h, --help  esta ayuda.

Todo lo pesado espera a un único lock (/tmp/dm-verificar.lock): si otra verificación está en
marcha, esta espera («esperando el lock…»). La última línea es «VERIFICAR OK» o
«VERIFICAR FALLO en <paso>», con código de salida 0 / distinto de 0.

Variables (opcionales): E2E_TEMA=oscuro|claro|ambos, DM_RAIZ_VERIFICAR, DM_PNPM_STORE, DM_PNPM_CACHE, DM_COREPACK_HOME,
DM_VERIFICAR_LOCK, DM_ENV_FILE, DM_RED, DM_IMG_NODE, DM_IMG_E2E, DM_E2E_CHROMIUM,
DM_MEM_CHECKS, DM_MEM_SERVIDOR, DM_MEM_E2E, DM_HEAP_BUILD, DM_LIMITE_PASO, DM_LIMITE_ARRANQUE.
EOF
}

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
uso_mal() {
  echo "verificar.sh: $*" >&2
  echo "Prueba «scripts/diseno/verificar.sh --help»." >&2
  echo "VERIFICAR FALLO en argumentos"
  exit 2
}

# ── Argumentos ───────────────────────────────────────────────────────────────
WT=""
E2E=0
SOLO_E2E=0
MODO=completo
VITEST=()
while [ $# -gt 0 ]; do
  case "$1" in
    -h | --help) ayuda; exit 0 ;;
    --e2e) E2E=1 ;;
    --solo-e2e) E2E=1; SOLO_E2E=1 ;;
    --vitest)
      MODO=vitest
      shift
      while [ $# -gt 0 ] && [[ $1 != --* ]]; do VITEST+=("$1"); shift; done
      continue
      ;;
    -*) uso_mal "opción desconocida: $1" ;;
    *)
      [ -z "$WT" ] || uso_mal "sobra el argumento «$1» (el worktree ya es «$WT»)"
      WT=$1
      ;;
  esac
  shift
done
[ -n "$WT" ] || uso_mal "falta el worktree"
[ -d "$WT/web" ] && [ -f "$WT/web/package.json" ] || uso_mal "«$WT» no parece un worktree de DataMaps (no hay web/package.json)"
WT=$(cd "$WT" && pwd -P)
WEB=$WT/web
if [ "$MODO" = vitest ]; then
  [ "$E2E" = 0 ] || uso_mal "--vitest no se combina con --e2e ni con --solo-e2e"
  [ ${#VITEST[@]} -gt 0 ] || uso_mal "--vitest necesita al menos un fichero"
  # Vitest filtra por ruta relativa a web/: se aceptan también rutas desde la raíz o absolutas.
  for i in "${!VITEST[@]}"; do
    f=${VITEST[$i]}
    case "$f" in
      "$WEB"/*) f=${f#"$WEB"/} ;;
      web/*) f=${f#web/} ;;
    esac
    VITEST[i]=$f
  done
fi
case "$TEMA" in oscuro | claro | ambos) ;; *) uso_mal "E2E_TEMA=$TEMA no vale (oscuro, claro o ambos)" ;; esac

# NN = prefijo numérico del worktree (`00-linea-base` → 00); si no lo tiene, un sufijo único
# derivado de su ruta, para que dos árboles distintos no compartan nombres de contenedor.
BASE_WT=$(basename "$WT")
if [[ $BASE_WT =~ ^([0-9]+)- ]]; then
  NN=${BASH_REMATCH[1]}
else
  NN=$(printf '%s' "$BASE_WT" | tr -c 'a-zA-Z0-9-' '-' | tr 'A-Z' 'a-z' | cut -c1-20)-$(printf '%s' "$WT" | cksum | cut -c1-6)
fi
C_CHECKS=dm-verif-$NN
C_SERVIDOR=dm-e2e-$NN
C_E2E=dm-e2e-$NN-run

# ── Montajes ─────────────────────────────────────────────────────────────────
# Todo se monta en su MISMA ruta absoluta: node_modules de pnpm guarda rutas al store, y el
# servidor standalone y el corredor e2e reutilizan el node_modules del paso de checks.
dentro_de() { case "$1/" in "$2"/*) return 0 ;; *) return 1 ;; esac; }
MONTADOS=()
montar() {
  local d
  for d in "${MONTADOS[@]}"; do dentro_de "$1" "$d" && return 0; done
  MONTADOS+=("$1")
}
mkdir -p "$STORE" "$CACHE_PNPM" "$COREPACK_DIR"
STORE=$(cd "$STORE" && pwd -P)
CACHE_PNPM=$(cd "$CACHE_PNPM" && pwd -P)
COREPACK_DIR=$(cd "$COREPACK_DIR" && pwd -P)
PADRE_STORE=$(dirname "$STORE")
if dentro_de "$WT" "$PADRE_STORE"; then
  montar "$PADRE_STORE" # mismo bind mount para worktree y store: hardlinks
else
  montar "$WT"
  montar "$STORE" # otro árbol: funciona igual, pnpm copia en vez de enlazar
fi
montar "$CACHE_PNPM"
montar "$COREPACK_DIR"
VOLS=()
for d in "${MONTADOS[@]}"; do VOLS+=(-v "$d:$d"); done

# ── Pasos, tiempos y salida ──────────────────────────────────────────────────
PASO_ACTUAL=preparación
RESUMEN=()        # «paso|segundos|estado»
RESULTADO=fallo
PID_HIJO=""
TMP=$(mktemp -d)
T_INICIO=$SECONDS

dk() { docker "$@" 9<&-; } # los hijos no heredan el lock

limpiar() {
  [ -n "$PID_HIJO" ] && kill "$PID_HIJO" 2>/dev/null || true
  local c
  for c in "$C_E2E" "$C_SERVIDOR" "$C_CHECKS"; do
    if dk container inspect "$c" >/dev/null 2>&1; then
      dk rm -f "$c" >/dev/null 2>&1 || true
    fi
  done
  rm -rf "$TMP"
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
  if [ "$rc" -eq 0 ] && [ "$RESULTADO" = ok ]; then
    if [ "$SOLO_E2E" = 1 ]; then
      echo "VERIFICAR OK (solo e2e: sin tsc, lint ni vitest; no vale como verificación final)"
    else
      echo "VERIFICAR OK"
    fi
    exit 0
  fi
  echo "VERIFICAR FALLO en $PASO_ACTUAL"
  [ "$rc" -eq 0 ] && rc=1
  exit "$rc"
}
trap terminar EXIT
trap 'log "interrumpido"; exit 130' INT TERM HUP

# Corre un comando en segundo plano y lo espera: así una señal llega al trap al momento
# (con el comando en primer plano, bash no atendería SIGTERM hasta que acabase).
correr() {
  timeout -k 30 "$LIMITE_PASO" "$@" 9<&- &
  PID_HIJO=$!
  local rc=0
  wait "$PID_HIJO" || rc=$?
  PID_HIJO=""
  [ "$rc" -eq 124 ] && log "tiempo agotado (${LIMITE_PASO} s)"
  return "$rc"
}

# paso <nombre> <comando...>: lo registra con su duración; si falla, la verificación acaba aquí.
# OJO: el comando corre como `cmd || rc=$?`, y ahí bash desactiva `set -e`: las funciones de
# varios pasos tienen que devolver el error a mano (`|| return 1`).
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

# Ejecuta dentro del contenedor de checks, en web/. Sin NODE_ENV (como el CI): el .env de
# la app no debe decidir si pnpm instala devDependencies ni el modo de vitest.
en_checks() { correr docker exec "$C_CHECKS" env -u NODE_ENV "$@"; }

# ── Comprobaciones previas (baratas, antes del lock) ─────────────────────────
command -v docker >/dev/null || { log "no hay docker"; exit 1; }
command -v flock >/dev/null || { log "no hay flock"; exit 1; }
[ -r "$ENV_FILE" ] || { log "no se puede leer $ENV_FILE"; exit 1; }
dk network inspect "$RED" >/dev/null 2>&1 || { log "no existe la red $RED"; exit 1; }
IMAGENES=("$IMG_NODE")
[ "$E2E" = 1 ] && IMAGENES+=("$IMG_E2E")
for img in "${IMAGENES[@]}"; do
  # No se descargan imágenes: si falta una, se dice y se para.
  dk image inspect "$img" >/dev/null 2>&1 || { log "falta la imagen local $img (no se descarga sola)"; exit 1; }
done

log "worktree: $WT (rama $(git -C "$WT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?'), $(git -C "$WT" rev-parse --short HEAD 2>/dev/null || echo '?'))"
log "modo: $([ "$SOLO_E2E" = 1 ] && echo "solo e2e" || echo "$MODO")$([ "$E2E" = 1 ] && echo " + e2e (tema: $TEMA)"); contenedores: $C_CHECKS$([ "$E2E" = 1 ] && echo ", $C_SERVIDOR, $C_E2E")"
log "montajes: ${MONTADOS[*]}"

# ── Lock ─────────────────────────────────────────────────────────────────────
# Descriptor de solo lectura: `flock` no necesita escritura, y así sirve aunque el fichero
# lo haya creado otro usuario.
PASO_ACTUAL=lock
touch "$LOCK" 2>/dev/null || true
exec 9<"$LOCK"
t_lock=$SECONDS
if ! flock -n 9; then
  log "esperando el lock $LOCK (otra verificación en curso)…"
  # En segundo plano + wait para que una señal no espere a que se libere el lock. Vale igual:
  # el lock es de la descripción de fichero abierta, que el hijo comparte con este proceso.
  flock 9 &
  PID_HIJO=$!
  wait "$PID_HIJO"
  PID_HIJO=""
fi
RESUMEN+=("espera del lock|$((SECONDS - t_lock))|ok")
log "lock conseguido"

# Restos de una verificación anterior matada con SIGKILL (el trap no llegó a correr).
limpiar_restos() {
  local c
  for c in "$C_E2E" "$C_SERVIDOR" "$C_CHECKS"; do
    if dk container inspect "$c" >/dev/null 2>&1; then
      log "borrando restos: $c"
      dk rm -f "$c" >/dev/null
    fi
  done
}
limpiar_restos

# ── Contenedor de checks ─────────────────────────────────────────────────────
arrancar_checks() {
  dk run -d --pull never --init --name "$C_CHECKS" \
    --network "$RED" --env-file "$ENV_FILE" --memory "$MEM_CHECKS" \
    "${VOLS[@]}" -w "$WEB" \
    -e CI=true -e NO_COLOR=1 -e NEXT_TELEMETRY_DISABLED=1 \
    -e COREPACK_HOME="$COREPACK_DIR" -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    "$IMG_NODE" tail -f /dev/null >/dev/null
}
paso "arrancar contenedor" arrancar_checks
# CI=true: pnpm no pregunta si tiene que rehacer node_modules (no hay TTY) y todo se porta
# como en GitHub Actions.
paso "install" en_checks "${PNPM[@]}" install --frozen-lockfile --prefer-offline \
  --store-dir "$STORE" --cache-dir "$CACHE_PNPM"

if [ "$MODO" = vitest ]; then
  paso "vitest (${#VITEST[@]} ficheros)" en_checks "${PNPM[@]}" exec vitest run "${VITEST[@]}"
  RESULTADO=ok
  exit 0
fi

if [ "$SOLO_E2E" = 0 ]; then
  paso "tsc" en_checks npx tsc --noEmit
  paso "lint" en_checks "${PNPM[@]}" lint
  paso "vitest" en_checks "${PNPM[@]}" test
fi

if [ "$E2E" = 0 ]; then
  RESULTADO=ok
  exit 0
fi

# ── Build de producción ──────────────────────────────────────────────────────
# Como web/Dockerfile: DATABASE_URL de relleno (lib/db.ts la exige al cargarse; las rutas
# son dinámicas y no consultan la BD en el build).
paso "build" en_checks env NODE_OPTIONS="--max-old-space-size=$HEAP_BUILD" \
  DATABASE_URL=postgres://build:build@localhost:5432/build "${PNPM[@]}" build

# El contenedor de checks se va ANTES de arrancar el servidor: nunca dos pesados a la vez.
parar_checks() { dk rm -f "$C_CHECKS" >/dev/null; }
paso "parar contenedor" parar_checks

# `output: "standalone"` (next.config.ts): `next start` no sirve ese build. Se hace lo mismo
# que la etapa runtime del Dockerfile: `node server.js` dentro de .next/standalone, con los
# estáticos (.next/static y public/) copiados a su lado.
preparar_standalone() {
  local server
  server=$(find "$WEB/.next/standalone" -name server.js -not -path '*/node_modules/*' 2>/dev/null | head -1)
  [ -n "$server" ] || { log "no hay .next/standalone/server.js: ¿cambió output en next.config.ts?"; return 1; }
  DIR_SERVIDOR=$(dirname "$server")
  rm -rf "$DIR_SERVIDOR/.next/static" || return 1
  mkdir -p "$DIR_SERVIDOR/.next" || return 1
  cp -r "$WEB/.next/static" "$DIR_SERVIDOR/.next/static" || return 1
  if [ -d "$WEB/public" ]; then
    rm -rf "$DIR_SERVIDOR/public" || return 1
    cp -r "$WEB/public" "$DIR_SERVIDOR/public" || return 1
  fi
  log "servidor: $server"
}
paso "preparar standalone" preparar_standalone

# ── Servidor de producción ───────────────────────────────────────────────────
arrancar_servidor() {
  # En producción, sin DATAMAPS_ADMIN_TOKEN la puerta de `proxy.ts` corta /admin e /ingesta
  # con 503 (fail-closed), y el explorador precarga un enlace a /ingesta/datos: el e2e
  # fallaría por la configuración, no por la app. El .env de desarrollo no la trae, así que
  # se pone una de usar y tirar, como la que tiene producción (las páginas privadas
  # redirigen a /acceso). Se pasa por nombre para que no salga en `ps`.
  # `DATAMAPS_ARRANQUE=avisar`: el servidor de producción comprueba al arrancar que se conecta
  # como `app_web` (`web/lib/core/arranque.ts`) y sale si no; este arnés usa el .env de
  # desarrollo, que trae el DSN común, así que aquí la comprobación solo avisa.
  local token
  token=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n') || return 1
  # Sin --rm: si muere al arrancar, sus logs siguen ahí para enseñarlos. El trap lo borra.
  DATAMAPS_ADMIN_TOKEN=$token dk run -d --pull never --init --name "$C_SERVIDOR" \
    --network "$RED" --env-file "$ENV_FILE" --memory "$MEM_SERVIDOR" \
    "${VOLS[@]}" -w "$DIR_SERVIDOR" \
    -e NODE_ENV=production -e HOSTNAME=0.0.0.0 -e PORT=3000 -e NEXT_TELEMETRY_DISABLED=1 \
    -e DATAMAPS_ADMIN_TOKEN -e DATAMAPS_ARRANQUE=avisar \
    "$IMG_NODE" node server.js >/dev/null || return 1
  # Espera activa a que `/` conteste 2xx (wget de busybox, dentro del propio contenedor).
  local limite=$((SECONDS + LIMITE_ARRANQUE))
  while :; do
    if [ "$(dk container inspect -f '{{.State.Running}}' "$C_SERVIDOR" 2>/dev/null)" != true ]; then
      log "el servidor se ha parado al arrancar; sus últimas líneas:"
      dk logs --tail 60 "$C_SERVIDOR" 2>&1 || true
      return 1
    fi
    if dk exec "$C_SERVIDOR" wget -q -T 20 -O /dev/null http://127.0.0.1:3000/ 2>/dev/null; then
      return 0
    fi
    if [ "$SECONDS" -ge "$limite" ]; then
      log "el servidor no responde tras ${LIMITE_ARRANQUE} s; sus últimas líneas:"
      dk logs --tail 60 "$C_SERVIDOR" 2>&1 || true
      return 1
    fi
    sleep 2
  done
}
paso "arrancar servidor" arrancar_servidor

# ── Smoke e2e ────────────────────────────────────────────────────────────────
correr_e2e() {
  touch "$TMP/marca"
  local rc=0 headless=()
  [ "$(basename "$E2E_CHROMIUM_IMG")" = headless_shell ] || headless=(-e PLAYWRIGHT_CHROMIUM_USE_HEADLESS_NEW=1)
  # Sin --env-file: el corredor no necesita la BD ni secretos, solo la URL del servidor.
  # --shm-size por si acaso; lib.mjs ya pasa --disable-dev-shm-usage a Chromium.
  correr docker run --pull never --init --name "$C_E2E" \
    --network "$RED" --memory "$MEM_E2E" --shm-size 256m \
    "${VOLS[@]}" -w "$WEB" \
    -e CI=true -e NO_COLOR=1 -e COREPACK_HOME="$COREPACK_DIR" -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    -e E2E_BASE_URL="http://$C_SERVIDOR:3000" -e E2E_CHROMIUM="$E2E_CHROMIUM_IMG" \
    -e E2E_TEMA="$TEMA" -e E2E_OUT="$WEB/e2e-out" "${headless[@]}" \
    "$IMG_E2E" "${PNPM[@]}" e2e || rc=$?
  if [ "$rc" -ne 0 ]; then
    log "e2e en rojo; últimas líneas del servidor:"
    dk logs --tail 40 "$C_SERVIDOR" 2>&1 || true
  fi
  log "capturas de esta ejecución:"
  find "$WEB/e2e-out" -name '*.png' -newer "$TMP/marca" 2>/dev/null | sort | sed 's/^/    /'
  return "$rc"
}
paso "e2e" correr_e2e

RESULTADO=ok
