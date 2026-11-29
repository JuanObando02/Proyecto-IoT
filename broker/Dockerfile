# Construir desde la raíz del repositorio:
#   docker build -f broker/Dockerfile .
FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY compartido/package.json compartido/
COPY broker/package.json broker/
COPY dashboard/backend/package.json dashboard/backend/
COPY dashboard/web/package.json dashboard/web/
COPY simulador/package.json simulador/

FROM base AS compilacion
RUN npm ci -w @iot/compartido -w @iot/broker --include-workspace-root
COPY tsconfig.base.json ./
COPY compartido compartido
COPY broker broker
RUN npx tsc -b broker

FROM base
RUN npm ci --omit=dev -w @iot/compartido -w @iot/broker && npm cache clean --force
COPY --from=compilacion /app/compartido/dist compartido/dist
COPY --from=compilacion /app/broker/dist broker/dist
ENV NODE_ENV=production
USER node
# 1883: gateways (detrás de Traefik). 1884: solo red interna.
EXPOSE 1883 1884
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=2s CMD node -e "require('net').connect(Number(process.env.MQTT_PUERTO_PLATAFORMA||1884),'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"
CMD ["node", "broker/dist/index.js"]
