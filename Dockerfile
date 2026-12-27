# Homologation only: Cloudflare-compatible local preview, not production.
FROM node:22-bookworm

WORKDIR /app
RUN chown node:node /app

COPY --chown=node:node . .
USER node

ENV CI=true \
    WRANGLER_WRITE_LOGS=false \
    SITES_BUILD_TIMEOUT=10m

RUN npm run install:ci && npm run build
RUN mkdir -p /app/.wrangler/state

EXPOSE 4173
CMD ["./node_modules/.bin/vite", "preview", "--host", "0.0.0.0", "--port", "4173", "--strictPort"]
