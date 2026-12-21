# Imagen de PRODUCCIÓN de la web (`docker-compose.prod.yml`). En desarrollo el compose base
# sigue montando el código y corriendo `next dev`.
#
# Tres etapas: dependencias → build → runtime. El runtime solo lleva `.next/standalone`
# (servidor + las dependencias que de verdad importa) y los estáticos: ni el compilador ni
# node_modules completo, que es lo que hace que `next dev` ronde 1,5–2 GB de RSS.

FROM node:22-alpine AS deps
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@11 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Los parches de dependencias (`patchedDependencies` de pnpm-workspace.yaml): sin ellos no instala.
COPY patches ./patches
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@11 --activate
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Dominios apagados en este build (`lib/dominios/encendidos.ts`): ids separados por comas; vacía,
# todos encendidos. Es `NEXT_PUBLIC_`, así que Next la incrusta al compilar y no se cambia en
# ejecución: `docker build --build-arg NEXT_PUBLIC_DOMINIOS_APAGADOS=historico …`.
ARG NEXT_PUBLIC_DOMINIOS_APAGADOS=""
ENV NEXT_PUBLIC_DOMINIOS_APAGADOS=$NEXT_PUBLIC_DOMINIOS_APAGADOS
# `lib/db.ts` exige DATABASE_URL al cargarse; en el build basta una de relleno (las rutas
# son dinámicas y no consultan la BD). La real llega en tiempo de ejecución.
RUN DATABASE_URL=postgres://build:build@localhost:5432/build pnpm build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
# Qué commit corre: lo enseña `/api/config` (`version`). Lo pasa el compose con
# `--build-arg GIT_SHA=$(git rev-parse --short HEAD)`; sin él, "dev".
ARG GIT_SHA=dev
ENV DATAMAPS_VERSION=$GIT_SHA
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
# Salud (docs/arquitectura.md, «Salud y operación»): `/api/salud` sin parámetros no toca la BD,
# así que una BD lenta o reiniciándose no marca la web como enferma. `wget` es el de busybox
# de la imagen alpine; corre con el usuario `node`.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/salud || exit 1
CMD ["node", "server.js"]
