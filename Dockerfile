# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 STANDALONE=1
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY next.config.ts tsconfig.json postcss.config.mjs ./
COPY app ./app
COPY game ./game
COPY shared ./shared
COPY public ./public
ARG NEXT_PUBLIC_LOBBY_URL
ENV NEXT_PUBLIC_LOBBY_URL=$NEXT_PUBLIC_LOBBY_URL
COPY build-info.cjs ./
ARG BUILD_SHA
ARG BUILD_NUMBER
ARG BUILD_TIMESTAMP
ARG BUILD_ENV
RUN node -e "if(new URL(process.env.NEXT_PUBLIC_LOBBY_URL).protocol!=='wss:')process.exit(1)" && npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
