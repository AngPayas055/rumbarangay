# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
ENV npm_config_install_links=true
COPY backend/compat/package.json backend/compat/index.js ./compat/
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY backend/tsconfig.json backend/*.ts ./
COPY game ../game
COPY shared ../shared
COPY public/geo/juanico.json public/geo/marilaque.json public/geo/highland.json ../public/geo/
COPY build-info.cjs package.json ../
ARG BUILD_SHA
ARG BUILD_NUMBER
ARG BUILD_TIMESTAMP
ARG BUILD_ENV
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app/backend
ENV NODE_ENV=production PORT=2567
COPY --from=build /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist/backend ./dist/backend
COPY --from=build /app/backend/dist/shared ./dist/shared
COPY --from=build /app/backend/dist/game ./dist/game
COPY --from=build /app/public/geo /app/public/geo
COPY backend/migrations ./migrations
RUN mkdir outbox && chown node:node outbox
USER node
EXPOSE 2567
CMD ["node", "dist/backend/server.js"]
