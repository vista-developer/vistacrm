# Vista CRM API: NestJS + Prisma 7, with Chromium for the quotation and proforma PDFs.

# ---- build ----
FROM node:24-bookworm-slim AS build
WORKDIR /app
# Chromium comes from Debian in the runtime image, so puppeteer must not download its own.
ENV PUPPETEER_SKIP_DOWNLOAD=true
# prisma.config.ts reads DATABASE_URL; `prisma generate` never connects, so a dummy is enough here.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build

COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# postinstall runs `prisma generate`.
RUN npm ci

COPY . .
RUN npx prisma generate && npm run build

# ---- runtime ----
FROM node:24-bookworm-slim AS runtime
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     chromium \
     fonts-liberation fonts-noto-core fonts-noto-color-emoji fonts-dejavu-core \
     ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PUPPETEER_SKIP_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium \
    STORAGE_PATH=/app/private-uploads

# Full node_modules on purpose: the prisma CLI (migrate deploy) and ts-node (seed) are dev dependencies.
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/assets ./assets
COPY --from=build --chown=node:node /app/package.json /app/prisma.config.ts /app/tsconfig.json ./
COPY --chown=node:node docker-entrypoint.sh ./docker-entrypoint.sh

# The uploads folder exists and belongs to `node`, so a new named volume starts with that owner.
RUN sed -i 's/\r$//' docker-entrypoint.sh \
  && chmod +x docker-entrypoint.sh \
  && mkdir -p /app/private-uploads \
  && chown node:node /app/private-uploads

USER node
EXPOSE 8000
ENTRYPOINT ["./docker-entrypoint.sh"]
