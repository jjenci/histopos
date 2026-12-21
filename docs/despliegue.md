# Despliegue público con Cloudflare Tunnel

Cómo servir Histopos en un dominio propio con HTTPS **sin abrir ningún puerto** en el
servidor. La web escucha solo dentro de la red de Docker; un contenedor `cloudflared` abre
una conexión saliente hacia Cloudflare y le entrega las peticiones.

```mermaid
flowchart LR
  V[Visitante] -->|HTTPS| CF[Cloudflare<br/>DNS · TLS · caché · WAF]
  CF -->|túnel, conexión saliente| CD[cloudflared]
  subgraph S["Servidor · Docker rootless · red datamaps_net"]
    CD -->|http://web:3000| W[web<br/>Next.js, rol app_web]
    W --> DB[(PostgreSQL + PostGIS)]
  end
```

Por qué así:

- **Nada escucha en la IP pública.** Aunque alguien conozca la IP del servidor, no hay forma
  de llegar a la web sin pasar por Cloudflare.
- **No hace falta root** ni un proxy inverso propio: el túnel es un servicio más del compose.
- **La IP del visitante es de fiar.** Con `DATAMAPS_PROXY=cloudflare` la web la lee de
  `CF-Connecting-IP`, que escribe el borde de Cloudflare; como el contenedor no es alcanzable
  por otro camino, nadie puede falsificarla. De esa IP depende el límite de intentos del acceso.

## Antes de abrir

1. **Copias de seguridad** automáticas y un simulacro de restauración en verde
   (`ops/backup/` de [histopos-ingest](https://github.com/jjenci/histopos-ingest)).
2. **Secretos**: ninguno por defecto, ninguno repetido, fichero de entorno con permisos 600.
   `scripts/ops/rotar-secretos.sh --simular` enseña qué cambiaría; `--aplicar` rota la
   contraseña del rol dueño y la de `app_web` (y con `--token`, `DATAMAPS_ADMIN_TOKEN`).
3. **`DATABASE_URL_WEB`** definida: en producción la web se conecta como `app_web`, que solo
   puede escribir lo que la aplicación escribe. El compose de producción se niega a arrancar
   sin ella.
4. **Textos legales** rellenos (titular, contacto, proveedor del proxy) y revisados.
5. **Licencias**: `DATAMAPS_PERMITIR_NO_COMERCIAL` en `false` salvo decisión expresa, y ninguna
   fuente activa sin licencia clasificada (lo que no consta no se sirve).

## Lo que el servidor exige al arrancar en producción

`docker-compose.prod.yml` y el arranque de la aplicación (`web/lib/core/arranque.ts`)
comprueban el entorno. Plantilla de todas las variables: `env.example`.

| Variable | Si falta |
|---|---|
| `DATABASE_URL_WEB` (DSN del rol `app_web`) | El compose no arranca; el servidor sale con error si el usuario del DSN no es `app_web` (`DATAMAPS_DB_ROL` declara otro) |
| `DATAMAPS_ADMIN_TOKEN` (32 caracteres o más) | El servidor sale con error |
| `SITE_URL` (`https://dominio`) | Aviso en el log; el sitio no se indexa (`docs/seo.md`) |
| `DATAMAPS_TITULAR`, `DATAMAPS_CONTACTO`, `DATAMAPS_NIF`, `DATAMAPS_DOMICILIO` | Aviso; las páginas legales enseñan «[pendiente]» |
| `DATAMAPS_CSP` | `aplicar` por defecto; `informe` para diagnosticar una política que bloquea algo |
| `DATAMAPS_BETA` | `1` durante la beta: chip junto a la marca y aviso en la primera visita |
| `DATAMAPS_PROXY` | `cloudflare` detrás del túnel (lo fija `docker-compose.tunel.yml`) |
| `DATAMAPS_ARRANQUE` | Sin ella, estricto. `avisar` convierte los errores de arranque en avisos: solo para arneses de verificación, nunca en una instancia pública |

## Pasos

1. En Cloudflare, con el dominio ya en su DNS: *Zero Trust → Networks → Tunnels → Create*,
   tipo *cloudflared*. Copiar el **token** al fichero de entorno:

   ```
   CLOUDFLARE_TUNNEL_TOKEN=…
   SITE_URL=https://tu-dominio
   ```

2. En el túnel, *Public hostname*: `tu-dominio` → `http://web:3000`. Cloudflare crea el
   registro DNS. Ningún registro A debe apuntar a la IP del servidor.

3. Construir y arrancar:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.tunel.yml \
     up -d --build web cloudflared
   ```

4. En Cloudflare: *Always Use HTTPS*, TLS mínimo 1.2, una regla de *rate limiting* sobre
   `/api/acceso`, y una *Cache Rule* para `/api/*` que respete el `Cache-Control` del origen
   con **bypass cuando la petición lleve la cookie `dm_sesion`**. Cloudflare ignora
   `Vary: Cookie`: una respuesta que dependa de la sesión nunca debe llevar `s-maxage`.
   HSTS, cuando todo funcione. **Apagar Rocket Loader, Email Obfuscation y Browser
   Insights**: inyectan scripts de otro origen y la política de seguridad de contenido los
   bloquea. La primera vez conviene desplegar con `DATAMAPS_CSP=informe` y mirar la consola.

## Comprobaciones

```bash
curl -sI https://tu-dominio | grep -i -E '^(HTTP|cf-ray|content-security-policy)'
curl -s  https://tu-dominio/api/salud
curl -m5 http://IP-DEL-SERVIDOR:3000 ; echo "esperado: no conecta"
```

- `/admin` e `/ingesta` piden acceso.
- El pie enlaza al aviso legal, la privacidad y las licencias; el mapa enseña la atribución
  del mapa base y de cada fuente activa.
- `cf-cache-status: HIT` en estáticos y en las API cacheables; nunca en respuestas con sesión.

## Endurecimiento del contenedor

`docker-compose.tunel.yml` quita todas las *capabilities* a `web` y a `cloudflared`, impide
ganar privilegios, limita procesos y pone techo de CPU a la web. `cloudflared` corre con el
sistema de ficheros en solo lectura. Para la web, `read_only` exige antes probar `tmpfs` en
`/tmp` y en `.next/cache`.
