# Rodo / standard store — production image (Next.js standalone output).
# Store identity, presentation, public URL and review mode (deploy/site.env) are baked into prerendered pages,
# so they are build arguments and become the image's runtime env as well.
# Normally built by GitHub Actions and pulled from ghcr.io; deploy/update.sh can also build on the server.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-bookworm-slim AS build
WORKDIR /app
ARG STORE_ID=standard
ARG PUBLIC_BASE_URL=http://localhost:3000
ARG REVIEW_MODE=0
ARG STOREFRONT_PRESENTATION=standard
ENV STORE_ID=$STORE_ID PUBLIC_BASE_URL=$PUBLIC_BASE_URL REVIEW_MODE=$REVIEW_MODE STOREFRONT_PRESENTATION=$STOREFRONT_PRESENTATION \
    NEXT_TELEMETRY_DISABLED=1 DATABASE_URL=pglite:memory
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ARG STORE_ID=standard
ARG PUBLIC_BASE_URL=http://localhost:3000
ARG REVIEW_MODE=0
ARG STOREFRONT_PRESENTATION=standard
ARG BUILD_SHA=dev
# the same identity the pages were prerendered with — not overridable from .env.production by accident
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 BUILD_SHA=$BUILD_SHA \
    STORE_ID=$STORE_ID PUBLIC_BASE_URL=$PUBLIC_BASE_URL REVIEW_MODE=$REVIEW_MODE STOREFRONT_PRESENTATION=$STOREFRONT_PRESENTATION
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/data ./data
COPY --from=build --chown=node:node /app/drizzle ./drizzle
# product photos are mounted here (see docker-compose.yml); the image itself carries none
RUN mkdir -p public/media .data/home-media .data/reviewed-media && chown -R node:node public/media .data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
