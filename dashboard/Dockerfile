# Web, API y suscriptor MQTT. Construir desde la raíz del repositorio:
#   docker build -f dashboard/Dockerfile .
FROM node:22-alpine AS base
# El motor de migraciones de Prisma necesita OpenSSL.
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
COPY compartido/package.json compartido/
COPY broker/package.json broker/
COPY dashboard/backend/package.json dashboard/backend/
COPY dashboard/web/package.json dashboard/web/
COPY simulador/package.json simulador/

FROM base AS compilacion
RUN npm ci -w @iot/compartido -w @iot/backend -w @iot/web --include-workspace-root
COPY tsconfig.base.json ./
COPY compartido compartido
COPY dashboard dashboard
# Nombre visible en la web; vacío, el provisional.
ARG VITE_NOMBRE_APP
RUN npm run generar -w @iot/backend && npx tsc -b dashboard/backend && npm run build -w @iot/web

FROM base
RUN npm ci --omit=dev -w @iot/compartido -w @iot/backend && npm cache clean --force
COPY --from=compilacion /app/compartido/dist compartido/dist
COPY --from=compilacion /app/dashboard/backend/dist dashboard/backend/dist
COPY --from=compilacion /app/dashboard/web/dist dashboard/web/dist
COPY dashboard/backend/prisma dashboard/backend/prisma
COPY dashboard/backend/prisma.config.ts dashboard/backend/
ENV NODE_ENV=production
USER node
WORKDIR /app/dashboard/backend
# 3000: web y API (detrás de Traefik). 3001: solo red interna, para el broker.
EXPOSE 3000 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --start-interval=2s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PUERTO||3000)+'/api/salud').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Primero aplica las migraciones pendientes; si fallan, no arranca.
CMD ["sh", "-c", "node /app/node_modules/prisma/build/index.js migrate deploy && exec node dist/index.js"]
