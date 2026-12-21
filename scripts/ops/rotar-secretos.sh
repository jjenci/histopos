#!/usr/bin/env bash
# Rota las contraseñas de la BD de Histopos (rol dueño y rol de la web) y, si se pide, el token
# de administración. No imprime ningún secreto ni los deja en la línea de órdenes.
#
# Quién lo ejecuta: el usuario dueño del Docker donde corre la BD, nunca root.
#
#   ./rotar-secretos.sh --simular            # no cambia nada: dice qué tocaría
#   ./rotar-secretos.sh --aplicar            # rota las dos contraseñas de la BD
#   ./rotar-secretos.sh --aplicar --token    # además rota DATAMAPS_ADMIN_TOKEN (cierra las sesiones)
#
# Qué hace `--aplicar`, en este orden:
#   1. Lee del fichero de entorno de la web el usuario, la BD y la contraseña actuales.
#   2. Genera contraseñas nuevas (hex de 32 bytes) y las guarda en un fichero 600 de rescate.
#   3. `ALTER ROLE` de los dos roles en una sola transacción, por stdin (no sale en `ps`).
#   4. Reescribe la contraseña en todos los ficheros de entorno que la usen (copia previa 600).
#   5. Comprueba que los dos roles entran por TCP con la contraseña nueva.
#   6. Borra el fichero de rescate y dice qué contenedores hay que recrear.
#
# Variables (todas opcionales):
#   WEB_DIR       directorio del compose de la web             (la raíz de este repositorio)
#   BUSCAR_EN     directorios donde buscar ficheros de entorno  (WEB_DIR y ../histopos-ingest)
#   DB_CONTAINER  contenedor de Postgres                       (datamaps-db)
#   ROL_WEB       rol de la web                                (app_web)
#   ENV_NOMBRE    nombre del fichero de entorno                (.env)
set -euo pipefail
umask 077

RAIZ_REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)
WEB_DIR=${WEB_DIR:-$RAIZ_REPO}
BUSCAR_EN=${BUSCAR_EN:-"$WEB_DIR $(dirname "$WEB_DIR")/histopos-ingest"}
DB_CONTAINER=${DB_CONTAINER:-datamaps-db}
ROL_WEB=${ROL_WEB:-app_web}
ENV_NOMBRE=${ENV_NOMBRE:-.env}

MODO=""; ROTAR_TOKEN=0
for a in "$@"; do
  case "$a" in
    --simular) MODO=simular ;;
    --aplicar) MODO=aplicar ;;
    --token)   ROTAR_TOKEN=1 ;;
    *) echo "Argumento desconocido: $a" >&2; exit 2 ;;
  esac
done
[ -n "$MODO" ] || { sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
[ "$(id -u)" -ne 0 ] || { echo "No lo ejecutes como root: usa el usuario dueño del Docker de la BD." >&2; exit 1; }

ENV_WEB="$WEB_DIR/$ENV_NOMBRE"
[ -r "$ENV_WEB" ] || { echo "No puedo leer $ENV_WEB" >&2; exit 1; }
for b in docker openssl python3; do command -v "$b" >/dev/null || { echo "Falta $b" >&2; exit 1; }; done

# Ficheros de entorno candidatos (sin node_modules ni copias de seguridad).
mapfile -t FICHEROS < <(
  # shellcheck disable=SC2086
  find $BUSCAR_EN -maxdepth 4 -name "$ENV_NOMBRE" -type f -not -path '*/node_modules/*' 2>/dev/null | sort -u
)

# --- El trabajo sobre los ficheros lo hace Python: lee, decide y reescribe sin imprimir valores.
# Recibe los secretos nuevos por el entorno (no por argumentos).
reescribir() {  # $1 = simular | aplicar | leer
  ACCION="$1" ENV_WEB="$ENV_WEB" ROL_WEB="$ROL_WEB" ROTAR_TOKEN="$ROTAR_TOKEN" \
  python3 -I - "${FICHEROS[@]}" <<'PY'
import os, re, shutil, stat, sys, time
from urllib.parse import urlsplit, urlunsplit, quote

accion, env_web, rol_web = os.environ["ACCION"], os.environ["ENV_WEB"], os.environ["ROL_WEB"]
rotar_token = os.environ.get("ROTAR_TOKEN") == "1"
nueva_duenio, nueva_web, nuevo_token = (os.environ.get(k, "") for k in ("NUEVA_DUENIO", "NUEVA_WEB", "NUEVO_TOKEN"))
LINEA = re.compile(r"^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(.*?)(\s*)$")

def partir(valor):
    """Devuelve (comilla, contenido) de un valor de fichero de entorno."""
    if len(valor) >= 2 and valor[0] == valor[-1] and valor[0] in "\"'":
        return valor[0], valor[1:-1]
    return "", valor

def leer(ruta):
    with open(ruta, encoding="utf-8", errors="surrogateescape") as f:
        return f.read().splitlines(keepends=True)

def variables(lineas):
    out = {}
    for l in lineas:
        m = LINEA.match(l.rstrip("\n"))
        if m and not l.lstrip().startswith("#"):
            out[m.group(2)] = partir(m.group(4))[1]
    return out

def es_pg(v):
    return v.startswith(("postgres://", "postgresql://"))

def con_clave(url, usuario, clave):
    u = urlsplit(url)
    host = u.hostname or ""
    if ":" in host:
        host = f"[{host}]"
    red = f"{quote(usuario, safe='')}:{quote(clave, safe='')}@{host}" + (f":{u.port}" if u.port else "")
    return urlunsplit((u.scheme, red, u.path, u.query, u.fragment))

web = variables(leer(env_web))
duenio, bd, vieja_duenio = web.get("POSTGRES_USER", ""), web.get("POSTGRES_DB", ""), web.get("POSTGRES_PASSWORD", "")
if not (duenio and bd and vieja_duenio):
    sys.exit(f"En {env_web} faltan POSTGRES_USER, POSTGRES_DB o POSTGRES_PASSWORD.")
url_web_actual = web.get("DATABASE_URL_WEB", "")
vieja_web = (urlsplit(url_web_actual).password or "") if es_pg(url_web_actual) else ""

if accion == "leer":          # solo nombres, para el shell
    print(duenio); print(bd); print("si" if web.get("DATAMAPS_ADMIN_TOKEN") else "no")
    sys.exit(0)

total = 0
for ruta in sys.argv[1:]:
    try:
        lineas = leer(ruta)
    except OSError as e:
        print(f"  ! {ruta}: no se puede leer ({e.strerror}); revísalo a mano"); continue
    cambios, nuevas, vistas = [], [], set()
    for l in lineas:
        fin = "\n" if l.endswith("\n") else ""
        m = LINEA.match(l.rstrip("\n"))
        if not m or l.lstrip().startswith("#"):
            nuevas.append(l); continue
        pre, clave, igual, valor, cola = m.groups()
        comilla, v = partir(valor)
        vistas.add(clave)
        nuevo = None
        if clave == "POSTGRES_PASSWORD" and v == vieja_duenio:
            nuevo = nueva_duenio
        elif es_pg(v):
            u = urlsplit(v)
            if u.username == duenio and (u.password or "") == vieja_duenio:
                nuevo = con_clave(v, duenio, nueva_duenio)
            elif u.username == rol_web and (not vieja_web or (u.password or "") == vieja_web):
                nuevo = con_clave(v, rol_web, nueva_web)
        elif clave == "DATAMAPS_ADMIN_TOKEN" and ruta == env_web and (rotar_token or not v):
            nuevo = nuevo_token
        if nuevo is None:
            nuevas.append(l)
        else:
            cambios.append(clave)
            nuevas.append(f"{pre}{clave}{igual}{comilla}{nuevo}{comilla}{cola}{fin}")
    if ruta == env_web:
        if nuevas and not nuevas[-1].endswith("\n"):
            nuevas[-1] += "\n"
        if "DATABASE_URL_WEB" not in vistas and es_pg(web.get("DATABASE_URL", "")):
            nuevas.append(f"DATABASE_URL_WEB={con_clave(web['DATABASE_URL'], rol_web, nueva_web)}\n")
            cambios.append("DATABASE_URL_WEB (nueva)")
        if "DATAMAPS_ADMIN_TOKEN" not in vistas:
            nuevas.append(f"DATAMAPS_ADMIN_TOKEN={nuevo_token}\n")
            cambios.append("DATAMAPS_ADMIN_TOKEN (nueva)")
    if not cambios:
        continue
    total += len(cambios)
    print(f"  {ruta}: {', '.join(cambios)}")
    if accion == "aplicar":
        copia = f"{ruta}.antes-rotacion-{time.strftime('%Y%m%d-%H%M%S')}"
        shutil.copy2(ruta, copia); os.chmod(copia, 0o600)
        tmp = f"{ruta}.tmp-rotacion"
        with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w",
                  encoding="utf-8", errors="surrogateescape") as f:
            f.writelines(nuevas)
        os.replace(tmp, ruta); os.chmod(ruta, 0o600)
if total == 0:
    print("  (ningún fichero usa la contraseña actual: ¿ya estaba rotada?)")
PY
}

mapfile -t BASE < <(reescribir leer)
DUENIO=${BASE[0]}; BD=${BASE[1]}; HAY_TOKEN=${BASE[2]}

psql_db() { docker exec -i "$DB_CONTAINER" psql -U "$DUENIO" -d "$BD" -v ON_ERROR_STOP=1 -qAt "$@"; }

echo "BD: contenedor $DB_CONTAINER, base $BD, rol dueño $DUENIO, rol de la web $ROL_WEB"
docker inspect -f '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null | grep -qx true \
  || { echo "El contenedor $DB_CONTAINER no está en marcha (¿DOCKER_HOST apunta al Docker correcto?)." >&2; exit 1; }
HAY_ROL_WEB=$(psql_db -c "SELECT count(*) FROM pg_roles WHERE rolname = '$ROL_WEB'")
[ "$HAY_ROL_WEB" = 1 ] || echo "AVISO: el rol $ROL_WEB no existe todavía (migración 148 sin aplicar): solo se rota el dueño."
[ "$HAY_TOKEN" = si ] || echo "AVISO: DATAMAPS_ADMIN_TOKEN está vacío o no existe: se generará uno."

export NUEVA_DUENIO NUEVA_WEB NUEVO_TOKEN
NUEVA_DUENIO=$(openssl rand -hex 32); NUEVA_WEB=$(openssl rand -hex 32); NUEVO_TOKEN=$(openssl rand -hex 32)

if [ "$MODO" = simular ]; then
  echo "Ficheros de entorno y variables que se tocarían:"
  reescribir simular
  echo "Simulación: no se ha cambiado nada."
  exit 0
fi

RESCATE="$HOME/.histopos-rotacion-$(date +%Y%m%d-%H%M%S).secreto"
printf 'duenio=%s\nweb=%s\ntoken=%s\n' "$NUEVA_DUENIO" "$NUEVA_WEB" "$NUEVO_TOKEN" > "$RESCATE"
echo "Secretos nuevos guardados de forma provisional en $RESCATE (600) por si algo falla a medias."

{
  echo "SET log_statement = 'none';"
  echo "BEGIN;"
  echo "SET LOCAL password_encryption = 'scram-sha-256';"
  echo "ALTER ROLE \"$DUENIO\" PASSWORD '$NUEVA_DUENIO';"
  [ "$HAY_ROL_WEB" = 1 ] && echo "ALTER ROLE \"$ROL_WEB\" LOGIN PASSWORD '$NUEVA_WEB';"
  echo "COMMIT;"
} | psql_db
echo "Contraseñas cambiadas en Postgres."

echo "Ficheros de entorno reescritos (copia previa junto a cada uno):"
reescribir aplicar

probar() {  # $1 rol, $2 contraseña: entra por TCP, que es donde se pide contraseña
  printf '%s\n' "$2" | docker exec -i "$DB_CONTAINER" sh -c \
    'read -r PGPASSWORD; export PGPASSWORD; psql -h 127.0.0.1 -U "$0" -d "$1" -qAt -c "SELECT 1"' "$1" "$BD" 2>/dev/null
}
[ "$(probar "$DUENIO" "$NUEVA_DUENIO")" = 1 ] && echo "OK: $DUENIO entra con la contraseña nueva." \
  || { echo "ERROR: $DUENIO no entra con la contraseña nueva. Los secretos siguen en $RESCATE." >&2; exit 1; }
if [ "$HAY_ROL_WEB" = 1 ]; then
  [ "$(probar "$ROL_WEB" "$NUEVA_WEB")" = 1 ] && echo "OK: $ROL_WEB entra con la contraseña nueva." \
    || { echo "ERROR: $ROL_WEB no entra con la contraseña nueva. Los secretos siguen en $RESCATE." >&2; exit 1; }
fi

rm -f "$RESCATE"
cat <<FIN

Hecho. Falta, a mano:
  1. Recrear los contenedores que usan la BD para que lean el entorno nuevo (web y worker):
       cd $WEB_DIR && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d web
       cd <repo de ingesta> && docker compose up -d worker
  2. Comprobar la web (/api/salud) y que el worker late.
  3. Cuando todo funcione, borrar las copias con los secretos viejos:
       find $BUSCAR_EN -maxdepth 4 -name '$ENV_NOMBRE.antes-rotacion-*' -delete
  4. Si algún cliente de BD guarda la contraseña antigua, actualizarla allí.
FIN
